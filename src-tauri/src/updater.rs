use crate::logger;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io;
use std::process::Command;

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
    pub status_note: String,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: Option<String>,
    assets: Option<Vec<GhAsset>>,
}

#[derive(Deserialize)]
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
        const CREATE_NO_WINDOW: u32 = 0x08000000;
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

    let exe_asset = rel
        .assets
        .unwrap_or_default()
        .into_iter()
        .find(|a| a.name.eq_ignore_ascii_case("freq.exe") || a.name.to_lowercase().ends_with(".exe"));

    let available = parse_semver(&latest_clean) > parse_semver(&current) && exe_asset.is_some();
    let (download_url, asset_api_url) = match exe_asset {
        Some(a) => (a.browser_download_url, a.url),
        None => (String::new(), String::new()),
    };

    logger::log_event(
        "UPDATER",
        &format!("Checked GitHub releases: current=v{current} latest=v{latest_clean} available={available}"),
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
        status_note: if available {
            format!("Update v{latest_clean} is ready to install.")
        } else {
            format!("You are on the latest version (v{latest_clean}).")
        },
    })
}

pub fn download_and_relaunch(
    asset_api_url: &str,
    download_url: &str,
    saved_token: &str,
) -> Result<(), String> {
    let current_exe =
        std::env::current_exe().map_err(|e| format!("Could not resolve current_exe: {e}"))?;
    let exe_dir = current_exe
        .parent()
        .ok_or_else(|| "Could not resolve executable directory".to_string())?;
    let staged_exe = exe_dir.join("freq-update.exe");

    let token = resolve_github_token(saved_token);
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(120))
        .user_agent(&format!("FREQ/{} (Windows)", env!("CARGO_PKG_VERSION")))
        .build();

    // For private repos, GitHub requires downloading via the asset API URL with Accept: application/octet-stream
    let target_url = if token.is_some() && !asset_api_url.trim().is_empty() {
        asset_api_url
    } else if !download_url.trim().is_empty() {
        download_url
    } else {
        return Err("No executable download URL available in this release.".to_string());
    };

    logger::log_event("UPDATER", &format!("Downloading update from {target_url}"));

    let mut req = agent
        .get(target_url)
        .set("Accept", "application/octet-stream");
    if let Some(ref tok) = token {
        req = req.set("Authorization", &format!("Bearer {tok}"));
    }

    let resp = req
        .call()
        .map_err(|e| format!("Failed to download update binary: {e}"))?;

    let mut out_file = File::create(&staged_exe)
        .map_err(|e| format!("Failed to create staged update file: {e}"))?;
    let mut reader = resp.into_reader();
    io::copy(&mut reader, &mut out_file)
        .map_err(|e| format!("Failed while writing update binary: {e}"))?;
    drop(out_file);

    let meta = fs::metadata(&staged_exe).map_err(|e| e.to_string())?;
    if meta.len() < 100_000 {
        let _ = fs::remove_file(&staged_exe);
        return Err("Downloaded update binary appears invalid or incomplete.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let script_path = std::env::temp_dir().join("freq_self_update.cmd");
        let cur_str = current_exe.to_string_lossy();
        let staged_str = staged_exe.to_string_lossy();
        let script = format!(
            "@echo off\r\n\
             timeout /t 2 /nobreak >nul\r\n\
             taskkill /F /IM freq.exe /T >nul 2>&1\r\n\
             timeout /t 1 /nobreak >nul\r\n\
             move /Y \"{staged_str}\" \"{cur_str}\" >nul\r\n\
             start \"\" \"{cur_str}\"\r\n\
             del \"%~f0\" >nul 2>&1\r\n"
        );
        fs::write(&script_path, script)
            .map_err(|e| format!("Failed to write updater helper script: {e}"))?;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("cmd")
            .args(["/C", &script_path.to_string_lossy()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to spawn updater script: {e}"))?;
    }

    logger::log_event("UPDATER", "Update staged; exiting current instance to relaunch.");
    Ok(())
}
