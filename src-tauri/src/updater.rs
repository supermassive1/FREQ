use crate::logger;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::process::Command;
use std::time::Instant;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const REPO_OWNER: &str = "supermassive1";
const REPO_NAME: &str = "FREQ";

#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub download_url: String,
    pub release_url: String,
    pub asset_api_url: String,
    pub asset_name: String,
    pub is_installer: bool,
    pub status_note: String,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: Option<String>,
    assets: Option<Vec<GhAsset>>,
}

#[derive(Deserialize, Clone)]
struct GhAsset {
    name: String,
    url: String,
    browser_download_url: String,
}

fn parse_semver(v: &str) -> (u64, u64, u64) {
    let clean = v.trim().trim_start_matches('v').trim_start_matches('V');
    let mut parts = clean.split('.');
    let major = parts
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let minor = parts
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let patch = parts
        .next()
        .and_then(|s| s.split('-').next())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    (major, minor, patch)
}

fn resolve_github_token(saved_token: &str) -> Option<String> {
    let trimmed = saved_token.trim();
    if !trimmed.is_empty() {
        return Some(trimmed.to_string());
    }
    if let Ok(env_tok) = std::env::var("GH_TOKEN").or_else(|_| std::env::var("GITHUB_TOKEN")) {
        let t = env_tok.trim().to_string();
        if !t.is_empty() {
            return Some(t);
        }
    }
    // Transparent fallback to GitHub CLI (`gh auth token`) if installed and logged in
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "token"]);
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let tok = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !tok.is_empty() {
                return Some(tok);
            }
        }
    }
    None
}

/// Strictly select the standalone `freq.exe` desktop application binary first so we NEVER
/// accidentally overwrite `freq.exe` with `FREQ-vX.Y.Z-Setup.exe`.
/// Only if a release genuinely lacks `freq.exe`, fall back to a `*Setup.exe` flagged with `is_installer = true`,
/// which is executed from %TEMP% rather than overwriting `freq.exe`.
fn select_release_asset(assets: &[GhAsset]) -> Option<(GhAsset, bool)> {
    // Pass 1: Exact `freq.exe` app binary (preferred, clean in-place swap)
    if let Some(a) = assets.iter().find(|a| a.name.eq_ignore_ascii_case("freq.exe")) {
        return Some((a.clone(), false));
    }
    // Pass 2: Any non-installer, non-uninstaller `.exe`
    if let Some(a) = assets.iter().find(|a| {
        let low = a.name.to_lowercase();
        low.ends_with(".exe")
            && !low.contains("setup")
            && !low.contains("install")
            && !low.contains("uninst")
    }) {
        return Some((a.clone(), false));
    }
    // Pass 3: Installer fallback (`*Setup.exe`), explicitly marked `is_installer = true`
    if let Some(a) = assets.iter().find(|a| {
        let low = a.name.to_lowercase();
        low.ends_with(".exe") && low.contains("setup") && !low.contains("uninst")
    }) {
        return Some((a.clone(), true));
    }
    None
}

pub fn check_for_github_update(saved_token: &str) -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let url = format!("https://api.github.com/repos/{REPO_OWNER}/{REPO_NAME}/releases/latest");
    let token = resolve_github_token(saved_token);

    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent(&format!("FREQ/{current} (Windows)"))
        .build();

    let mut req = agent
        .get(&url)
        .set("Accept", "application/vnd.github+json")
        .set("X-GitHub-Api-Version", "2022-11-28");
    if let Some(ref tok) = token {
        req = req.set("Authorization", &format!("Bearer {tok}"));
    }

    let resp = match req.call() {
        Ok(r) => r,
        Err(ureq::Error::Status(404, _)) => {
            return Ok(UpdateInfo {
                available: false,
                current_version: current.clone(),
                latest_version: current,
                download_url: String::new(),
                release_url: format!("https://github.com/{REPO_OWNER}/{REPO_NAME}/releases"),
                asset_api_url: String::new(),
                asset_name: String::new(),
                is_installer: false,
                status_note: "No published GitHub Releases found yet (or private repo needs GitHub auth).".to_string(),
            });
        }
        Err(e) => return Err(format!("Update check failed: {e}")),
    };

    let rel: GhRelease = resp
        .into_json()
        .map_err(|e| format!("Failed to parse GitHub release JSON: {e}"))?;

    let latest_clean = rel
        .tag_name
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .to_string();

    let assets = rel.assets.unwrap_or_default();
    let selected = select_release_asset(&assets);

    let available = parse_semver(&latest_clean) > parse_semver(&current) && selected.is_some();
    let (download_url, asset_api_url, asset_name, is_installer) = match selected {
        Some((a, is_inst)) => (a.browser_download_url, a.url, a.name, is_inst),
        None => (String::new(), String::new(), String::new(), false),
    };

    logger::log_event(
        "UPDATER",
        &format!(
            "Checked GitHub releases: current=v{current} latest=v{latest_clean} available={available} asset={asset_name} is_installer={is_installer}"
        ),
    );

    Ok(UpdateInfo {
        available,
        current_version: current,
        latest_version: latest_clean.clone(),
        download_url,
        release_url: rel
            .html_url
            .unwrap_or_else(|| format!("https://github.com/{REPO_OWNER}/{REPO_NAME}/releases")),
        asset_api_url,
        asset_name,
        is_installer,
        status_note: if available {
            format!("FREQ v{latest_clean} is ready to download.")
        } else {
            format!("You are on the latest version (v{latest_clean}).")
        },
    })
}

/// Fetches a GitHub release asset binary reliably for both public and private repos.
/// For private/authenticated API asset URLs, resolves the 302 redirect manually and strips
/// the GitHub Authorization header before requesting the pre-signed S3 URL (prevents HTTP 400).
fn fetch_asset_response(
    asset_api_url: &str,
    download_url: &str,
    token: Option<&str>,
) -> Result<ureq::Response, String> {
    let ua = format!("FREQ/{} (Windows)", env!("CARGO_PKG_VERSION"));

    if let Some(tok) = token {
        if !asset_api_url.trim().is_empty() {
            let no_redir_agent = ureq::AgentBuilder::new()
                .redirects(0)
                .timeout(std::time::Duration::from_secs(30))
                .user_agent(&ua)
                .build();

            let first = no_redir_agent
                .get(asset_api_url)
                .set("Accept", "application/octet-stream")
                .set("Authorization", &format!("Bearer {tok}"))
                .set("X-GitHub-Api-Version", "2022-11-28")
                .call();

            match first {
                Ok(resp) => {
                    let status = resp.status();
                    if matches!(status, 301 | 302 | 303 | 307 | 308) {
                        if let Some(loc) = resp.header("location").map(|s| s.to_string()) {
                            let dl_agent = ureq::AgentBuilder::new()
                                .timeout(std::time::Duration::from_secs(180))
                                .user_agent(&ua)
                                .build();
                            return dl_agent
                                .get(&loc)
                                .set("Accept", "application/octet-stream")
                                .call()
                                .map_err(|e| format!("Failed to download update from release CDN: {e}"));
                        }
                    }
                    if status >= 200 && status < 300 {
                        return Ok(resp);
                    }
                    return Err(format!("GitHub returned unexpected HTTP {status} for update asset."));
                }
                Err(e) => {
                    logger::log_event(
                        "UPDATER",
                        &format!("Authenticated asset API request failed ({e}); falling back to browser_download_url."),
                    );
                }
            }
        }
    }

    if download_url.trim().is_empty() {
        return Err("No executable download URL available in this release.".to_string());
    }

    let public_agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(180))
        .user_agent(&ua)
        .build();

    public_agent
        .get(download_url)
        .set("Accept", "application/octet-stream")
        .call()
        .map_err(|e| format!("Failed to download update binary: {e}"))
}

pub fn download_and_relaunch<F>(
    info: &UpdateInfo,
    saved_token: &str,
    mut on_progress: F,
) -> Result<(), String>
where
    F: FnMut(u8, u64, u64, &str),
{
    let current_exe =
        std::env::current_exe().map_err(|e| format!("Could not resolve current_exe: {e}"))?;
    let exe_dir = current_exe
        .parent()
        .ok_or_else(|| "Could not resolve executable directory".to_string())?;

    // Separate staging targets:
    // - Direct `freq.exe` app update stages beside `freq.exe` for safe atomic swap.
    // - Legacy installer fallback stages to %TEMP% and runs Setup separately (NEVER overwrites `freq.exe`).
    let staged_exe = if info.is_installer {
        let safe_ver = info
            .latest_version
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
            .collect::<String>();
        std::env::temp_dir().join(format!("FREQ-v{safe_ver}-Setup.exe"))
    } else {
        exe_dir.join("freq-update.exe")
    };

    let token = resolve_github_token(saved_token);
    let label_asset = if info.asset_name.is_empty() {
        "freq.exe"
    } else {
        info.asset_name.as_str()
    };

    on_progress(
        2,
        0,
        0,
        &format!("Connecting to GitHub Releases ({label_asset})..."),
    );

    logger::log_event(
        "UPDATER",
        &format!(
            "Downloading update v{} ({label_asset}, is_installer={}) -> {}",
            info.latest_version,
            info.is_installer,
            staged_exe.display()
        ),
    );

    let resp = fetch_asset_response(&info.asset_api_url, &info.download_url, token.as_deref())?;
    let total_bytes: u64 = resp
        .header("content-length")
        .and_then(|v| v.trim().parse::<u64>().ok())
        .unwrap_or(0);

    let _ = fs::remove_file(&staged_exe);
    let mut out_file = File::create(&staged_exe)
        .map_err(|e| format!("Failed to create staged update file: {e}"))?;

    let mut reader = resp.into_reader();
    let mut buf = [0u8; 65_536];
    let mut downloaded: u64 = 0;
    let mut first_two = [0u8; 2];
    let mut have_header = 0usize;
    let mut last_emit = Instant::now();
    let mut last_pct: u8 = 0;

    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| {
                let _ = fs::remove_file(&staged_exe);
                format!("Network read failed while downloading update: {e}")
            })?;
        if n == 0 {
            break;
        }
        if have_header < 2 {
            let need = (2 - have_header).min(n);
            first_two[have_header..have_header + need].copy_from_slice(&buf[..need]);
            have_header += need;
        }
        out_file.write_all(&buf[..n]).map_err(|e| {
            let _ = fs::remove_file(&staged_exe);
            format!("Disk write failed while saving update: {e}")
        })?;
        downloaded += n as u64;

        let pct: u8 = if total_bytes > 0 {
            ((downloaded.saturating_mul(95)) / total_bytes).clamp(3, 95) as u8
        } else {
            // Indeterminate progress ramp up to 90%
            ((downloaded / 250_000).min(85) as u8).saturating_add(5)
        };

        if pct >= last_pct.saturating_add(2) || last_emit.elapsed().as_millis() >= 180 {
            last_pct = pct;
            last_emit = Instant::now();
            let mb_done = (downloaded as f64) / (1024.0 * 1024.0);
            let msg = if total_bytes > 0 {
                let mb_tot = (total_bytes as f64) / (1024.0 * 1024.0);
                format!("Downloading FREQ v{} ({mb_done:.1} / {mb_tot:.1} MB)...", info.latest_version)
            } else {
                format!("Downloading FREQ v{} ({mb_done:.1} MB)...", info.latest_version)
            };
            on_progress(pct, downloaded, total_bytes, &msg);
        }
    }

    out_file.flush().map_err(|e| {
        let _ = fs::remove_file(&staged_exe);
        format!("Failed to flush downloaded update: {e}")
    })?;
    drop(out_file);

    on_progress(96, downloaded, total_bytes, "Verifying downloaded binary...");

    // Validate binary integrity: must be a real Windows PE executable ('MZ') and complete
    if downloaded < 500_000 {
        let _ = fs::remove_file(&staged_exe);
        return Err(format!(
            "Downloaded file was too small ({downloaded} bytes) and appears incomplete."
        ));
    }
    if total_bytes > 0 && downloaded != total_bytes {
        let _ = fs::remove_file(&staged_exe);
        return Err(format!(
            "Download ended early ({downloaded} of {total_bytes} bytes). Please try again."
        ));
    }
    if have_header < 2 || first_two != [b'M', b'Z'] {
        let _ = fs::remove_file(&staged_exe);
        return Err(
            "Downloaded file is not a valid Windows executable (GitHub may have returned an error page)."
                .to_string(),
        );
    }

    on_progress(
        98,
        downloaded,
        total_bytes,
        "Preparing clean update & relaunch...",
    );

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let my_pid = std::process::id();

        if info.is_installer {
            // Never overwrite freq.exe with Setup.exe — run the downloaded Setup installer cleanly!
            Command::new(&staged_exe)
                .spawn()
                .map_err(|e| format!("Failed to launch FREQ Setup installer: {e}"))?;
        } else {
            let script_path = std::env::temp_dir().join("freq_self_update.cmd");
            let cur_str = current_exe.to_string_lossy();
            let staged_str = staged_exe.to_string_lossy();
            let bak_str = format!("{cur_str}.bak");

            // Safe, retry-hardened swap script:
            // 1. Waits cleanly for this exact PID to exit (releases WebView2 & single-instance mutex)
            // 2. Backs up freq.exe -> freq.exe.bak before replacing
            // 3. Retries move /Y up to 15 times (handles Defender scan locks)
            // 4. Restores freq.exe.bak if replacement fails so desktop shortcut never breaks
            // 5. Relaunches the updated freq.exe directly
            let script = format!(
                "@echo off\r\n\
                 setlocal enabledelayedexpansion\r\n\
                 set \"PID={my_pid}\"\r\n\
                 set \"CUR={cur_str}\"\r\n\
                 set \"STAGED={staged_str}\"\r\n\
                 set \"BAK={bak_str}\"\r\n\
                 for /L %%i in (1,1,20) do (\r\n\
                   tasklist /FI \"PID eq %PID%\" 2>nul | find \"%PID%\" >nul\r\n\
                   if errorlevel 1 goto :pid_gone\r\n\
                   ping -n 2 127.0.0.1 >nul\r\n\
                 )\r\n\
                 taskkill /F /PID %PID% /T >nul 2>&1\r\n\
                 ping -n 2 127.0.0.1 >nul\r\n\
                 :pid_gone\r\n\
                 if not exist \"%STAGED%\" goto :cleanup\r\n\
                 copy /Y \"%CUR%\" \"%BAK%\" >nul 2>&1\r\n\
                 set \"SWAPPED=0\"\r\n\
                 for /L %%r in (1,1,15) do (\r\n\
                   move /Y \"%STAGED%\" \"%CUR%\" >nul 2>&1\r\n\
                   if not errorlevel 1 (\r\n\
                     set \"SWAPPED=1\"\r\n\
                     goto :after_swap\r\n\
                   )\r\n\
                   ping -n 2 127.0.0.1 >nul\r\n\
                 )\r\n\
                 :after_swap\r\n\
                 if \"%SWAPPED%\"==\"1\" (\r\n\
                   del /F /Q \"%BAK%\" >nul 2>&1\r\n\
                   start \"\" \"%CUR%\"\r\n\
                 ) else (\r\n\
                   if not exist \"%CUR%\" if exist \"%BAK%\" move /Y \"%BAK%\" \"%CUR%\" >nul 2>&1\r\n\
                   del /F /Q \"%STAGED%\" >nul 2>&1\r\n\
                 )\r\n\
                 :cleanup\r\n\
                 del /F /Q \"%~f0\" >nul 2>&1\r\n"
            );

            fs::write(&script_path, script)
                .map_err(|e| format!("Failed to write updater helper script: {e}"))?;

            Command::new("cmd")
                .args(["/C", &script_path.to_string_lossy()])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Failed to spawn updater script: {e}"))?;
        }
    }

    on_progress(100, downloaded, total_bytes, "Update verified — relaunching FREQ...");
    logger::log_event(
        "UPDATER",
        &format!(
            "Update v{} verified ({downloaded} bytes) and staged; exiting current instance to relaunch.",
            info.latest_version
        ),
    );
    Ok(())
}
