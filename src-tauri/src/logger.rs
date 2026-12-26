use directories::ProjectDirs;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

static LOG_FILE: OnceLock<Mutex<Option<File>>> = OnceLock::new();
static LOG_PATH: OnceLock<PathBuf> = OnceLock::new();
static DEBUG_ENABLED: AtomicBool = AtomicBool::new(false);

fn timestamp_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn resolve_log_path() -> PathBuf {
    if let Ok(cwd) = std::env::current_dir() {
        let logs_dir = cwd.join("logs");
        if fs::create_dir_all(&logs_dir).is_ok() {
            return logs_dir.join("freq.log");
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let logs_dir = dir.join("logs");
            if fs::create_dir_all(&logs_dir).is_ok() {
                return logs_dir.join("freq.log");
            }
        }
    }
    if let Some(proj) = ProjectDirs::from("io", "FREQ", "FREQ") {
        let logs_dir = proj.data_dir().join("logs");
        let _ = fs::create_dir_all(&logs_dir);
        return logs_dir.join("freq.log");
    }
    PathBuf::from("freq.log")
}

fn ensure_file_open(truncate: bool) -> Option<PathBuf> {
    let path = LOG_PATH.get_or_init(resolve_log_path).clone();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let lock = LOG_FILE.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = lock.lock() {
        if guard.is_none() || truncate {
            let mut opts = OpenOptions::new();
            opts.create(true).write(true);
            if truncate {
                opts.truncate(true);
            } else {
                opts.append(true);
            }
            *guard = opts.open(&path).ok();
        }
    }
    Some(path)
}

pub fn init_launch_log() {
    let _ = LOG_PATH.get_or_init(resolve_log_path);
    let _ = LOG_FILE.get_or_init(|| Mutex::new(None));

    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread_name = std::thread::current()
            .name()
            .unwrap_or("unnamed")
            .to_string();
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown location".to_string());
        let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "non-string panic payload".to_string()
        };

        log_error_always(&format!(
            "PANIC on thread '{thread_name}' at {location}: {payload}"
        ));
        prev_hook(info);
    }));
}

pub fn set_enabled(enabled: bool) -> String {
    let was_enabled = DEBUG_ENABLED.swap(enabled, Ordering::SeqCst);
    let path = LOG_PATH.get_or_init(resolve_log_path).clone();

    if enabled {
        let _ = ensure_file_open(!was_enabled);
        write_raw(&format!(
            "[INFO] Debug logging ENABLED (FREQ v{}, log={})",
            env!("CARGO_PKG_VERSION"),
            path.display()
        ));
    } else if was_enabled {
        write_raw("[INFO] Debug logging DISABLED by user.");
        if let Some(lock) = LOG_FILE.get() {
            if let Ok(mut guard) = lock.lock() {
                *guard = None;
            }
        }
    }
    path.display().to_string()
}

pub fn is_enabled() -> bool {
    DEBUG_ENABLED.load(Ordering::Relaxed)
}

fn redact_sensitive(input: &str) -> String {
    let mut out = input.to_string();
    for marker in [
        "access_token=",
        "refresh_token=",
        "client_secret=",
        "code=",
        "Bearer ",
        "GOCSPX-",
    ] {
        while let Some(pos) = out.find(marker) {
            let start = pos + marker.len();
            let end = out[start..]
                .find(|c: char| c.is_whitespace() || c == '&' || c == '"' || c == '\'' || c == ',')
                .map(|off| start + off)
                .unwrap_or(out.len());
            if out[start..end] == *"[REDACTED]" {
                break;
            }
            out.replace_range(start..end, "[REDACTED]");
        }
    }
    out
}

fn write_raw(line: &str) {
    let safe_line = redact_sensitive(line);
    if let Some(lock) = LOG_FILE.get() {
        if let Ok(mut guard) = lock.lock() {
            if let Some(file) = guard.as_mut() {
                let _ = writeln!(file, "[{}] {safe_line}", timestamp_secs());
                let _ = file.flush();
            }
        }
    }
}

pub fn log_step(msg: &str) {
    if !is_enabled() {
        return;
    }
    let _ = ensure_file_open(false);
    write_raw(&format!("[INFO] {msg}"));
}

pub fn log_event(category: &str, msg: &str) {
    if !is_enabled() {
        return;
    }
    let _ = ensure_file_open(false);
    write_raw(&format!("[{category}] {msg}"));
}

pub fn log_error_always(msg: &str) {
    let _ = ensure_file_open(false);
    write_raw(&format!("[ERROR] {msg}"));
}

pub fn log_dir_path() -> PathBuf {
    let file_path = LOG_PATH.get_or_init(resolve_log_path).clone();
    let dir = file_path
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("logs"));
    let _ = fs::create_dir_all(&dir);
    dir
}
