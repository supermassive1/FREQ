use directories::ProjectDirs;
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize)]
pub struct SystemDiagnosticsSnapshot {
    pub pid: u32,
    pub os_name: String,
    pub arch: String,
    pub logical_cores: usize,
    pub uptime_secs: u64,
    pub process_cpu_pct: f32,
    pub system_cpu_pct: f32,
    pub process_ram_bytes: u64,
    pub process_peak_ram_bytes: u64,
    pub system_ram_used_bytes: u64,
    pub system_ram_total_bytes: u64,
    pub system_ram_pct: f32,
    pub data_dir_bytes: u64,
    pub cache_dir_bytes: u64,
    pub profile_json_bytes: u64,
    pub logs_bytes: u64,
    pub stories_bytes: u64,
    pub total_local_files: u64,
    pub network_ping_ms: Option<u64>,
    pub network_target: String,
    pub network_ok: bool,
    pub scrobbles_cached: usize,
    pub tracks_in_queue: usize,
    pub playlists_count: usize,
    pub artists_indexed: usize,
}

#[derive(Clone, Copy)]
struct CpuSample {
    proc_time_100ns: u64,
    sys_idle_100ns: u64,
    sys_kernel_100ns: u64,
    sys_user_100ns: u64,
    at: Instant,
}

static APP_BOOT_INSTANT: OnceLock<Instant> = OnceLock::new();
static LAST_CPU_SAMPLE: OnceLock<Mutex<Option<CpuSample>>> = OnceLock::new();

fn boot_instant() -> Instant {
    *APP_BOOT_INSTANT.get_or_init(Instant::now)
}

fn cpu_sample_slot() -> &'static Mutex<Option<CpuSample>> {
    LAST_CPU_SAMPLE.get_or_init(|| Mutex::new(None))
}

#[cfg(target_os = "windows")]
mod win_metrics {
    use super::CpuSample;
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::time::Instant;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct FileTime {
        dw_low_date_time: u32,
        dw_high_date_time: u32,
    }

    impl FileTime {
        fn to_u64(self) -> u64 {
            ((self.dw_high_date_time as u64) << 32) | (self.dw_low_date_time as u64)
        }
    }

    #[repr(C)]
    struct MemoryStatusEx {
        dw_length: u32,
        dw_memory_load: u32,
        ull_total_phys: u64,
        ull_avail_phys: u64,
        ull_total_page_file: u64,
        ull_avail_page_file: u64,
        ull_total_virtual: u64,
        ull_avail_virtual: u64,
        ull_avail_extended_virtual: u64,
    }

    #[repr(C)]
    struct ProcessMemoryCounters {
        cb: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn GetProcessTimes(
            h_process: *mut c_void,
            lp_creation_time: *mut FileTime,
            lp_exit_time: *mut FileTime,
            lp_kernel_time: *mut FileTime,
            lp_user_time: *mut FileTime,
        ) -> i32;
        fn GetSystemTimes(
            lp_idle_time: *mut FileTime,
            lp_kernel_time: *mut FileTime,
            lp_user_time: *mut FileTime,
        ) -> i32;
        fn GlobalMemoryStatusEx(lp_buffer: *mut MemoryStatusEx) -> i32;
        fn K32GetProcessMemoryInfo(
            process: *mut c_void,
            ppsmem_counters: *mut ProcessMemoryCounters,
            cb: u32,
        ) -> i32;
    }

    pub fn read_cpu_sample() -> Option<CpuSample> {
        unsafe {
            let mut create = FileTime::default();
            let mut exit = FileTime::default();
            let mut p_kern = FileTime::default();
            let mut p_user = FileTime::default();
            let mut s_idle = FileTime::default();
            let mut s_kern = FileTime::default();
            let mut s_user = FileTime::default();

            let ok_p = GetProcessTimes(
                GetCurrentProcess(),
                &mut create,
                &mut exit,
                &mut p_kern,
                &mut p_user,
            );
            let ok_s = GetSystemTimes(&mut s_idle, &mut s_kern, &mut s_user);
            if ok_p == 0 || ok_s == 0 {
                return None;
            }
            Some(CpuSample {
                proc_time_100ns: p_kern.to_u64().saturating_add(p_user.to_u64()),
                sys_idle_100ns: s_idle.to_u64(),
                sys_kernel_100ns: s_kern.to_u64(),
                sys_user_100ns: s_user.to_u64(),
                at: Instant::now(),
            })
        }
    }

    pub fn read_memory_metrics() -> (u64, u64, u64, u64, f32) {
        unsafe {
            let mut proc_ram = 0u64;
            let mut proc_peak = 0u64;
            let mut pmc: ProcessMemoryCounters = zeroed();
            pmc.cb = size_of::<ProcessMemoryCounters>() as u32;
            if K32GetProcessMemoryInfo(GetCurrentProcess(), &mut pmc, pmc.cb) != 0 {
                proc_ram = pmc.working_set_size as u64;
                proc_peak = pmc.peak_working_set_size as u64;
            }

            let mut sys_used = 0u64;
            let mut sys_total = 0u64;
            let mut sys_pct = 0.0f32;
            let mut ms: MemoryStatusEx = zeroed();
            ms.dw_length = size_of::<MemoryStatusEx>() as u32;
            if GlobalMemoryStatusEx(&mut ms) != 0 {
                sys_total = ms.ull_total_phys;
                sys_used = ms.ull_total_phys.saturating_sub(ms.ull_avail_phys);
                sys_pct = if sys_total > 0 {
                    ((sys_used as f64 / sys_total as f64) * 100.0) as f32
                } else {
                    ms.dw_memory_load as f32
                };
            }
            (proc_ram, proc_peak, sys_used, sys_total, sys_pct)
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod unix_metrics {
    use super::CpuSample;
    use std::fs;
    use std::time::Instant;

    pub fn read_cpu_sample() -> Option<CpuSample> {
        let stat_self = fs::read_to_string("/proc/self/stat").ok()?;
        let after_comm = stat_self.rsplit(')').next()?;
        let fields: Vec<&str> = after_comm.split_whitespace().collect();
        let utime: u64 = fields.get(11)?.parse().ok()?;
        let stime: u64 = fields.get(12)?.parse().ok()?;

        let stat_sys = fs::read_to_string("/proc/stat").ok()?;
        let first_line = stat_sys.lines().next()?;
        let nums: Vec<u64> = first_line
            .split_whitespace()
            .skip(1)
            .filter_map(|s| s.parse::<u64>().ok())
            .collect();
        if nums.len() < 4 {
            return None;
        }
        let idle = nums[3].saturating_add(*nums.get(4).unwrap_or(&0));
        let total: u64 = nums.iter().copied().sum();
        Some(CpuSample {
            proc_time_100ns: utime.saturating_add(stime).saturating_mul(100_000),
            sys_idle_100ns: idle.saturating_mul(100_000),
            sys_kernel_100ns: total.saturating_sub(idle).saturating_mul(100_000),
            sys_user_100ns: 0,
            at: Instant::now(),
        })
    }

    pub fn read_memory_metrics() -> (u64, u64, u64, u64, f32) {
        let mut proc_ram = 0u64;
        let mut proc_peak = 0u64;
        if let Ok(status) = fs::read_to_string("/proc/self/status") {
            for line in status.lines() {
                if let Some(rest) = line.strip_prefix("VmRSS:") {
                    if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                        proc_ram = kb.saturating_mul(1024);
                    }
                } else if let Some(rest) = line.strip_prefix("VmHWM:") {
                    if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                        proc_peak = kb.saturating_mul(1024);
                    }
                }
            }
        }
        let mut sys_total = 0u64;
        let mut sys_avail = 0u64;
        if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
            for line in meminfo.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                        sys_total = kb.saturating_mul(1024);
                    }
                } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                    if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                        sys_avail = kb.saturating_mul(1024);
                    }
                }
            }
        }
        let sys_used = sys_total.saturating_sub(sys_avail);
        let sys_pct = if sys_total > 0 {
            ((sys_used as f64 / sys_total as f64) * 100.0) as f32
        } else {
            0.0
        };
        (proc_ram, proc_peak.max(proc_ram), sys_used, sys_total, sys_pct)
    }
}

fn measure_cpu_percentages(cores: usize) -> (f32, f32) {
    #[cfg(target_os = "windows")]
    let cur_opt = win_metrics::read_cpu_sample();
    #[cfg(not(target_os = "windows"))]
    let cur_opt = unix_metrics::read_cpu_sample();

    let Some(cur) = cur_opt else {
        return (0.0, 0.0);
    };

    let mut slot = cpu_sample_slot().lock().unwrap_or_else(|e| e.into_inner());
    let prev = slot.replace(cur);
    let Some(prev) = prev else {
        return (0.0, 0.0);
    };

    let dt_secs = cur.at.saturating_duration_since(prev.at).as_secs_f64();
    if dt_secs < 0.05 {
        return (0.0, 0.0);
    }

    let d_proc = cur.proc_time_100ns.saturating_sub(prev.proc_time_100ns) as f64;
    let d_idle = cur.sys_idle_100ns.saturating_sub(prev.sys_idle_100ns) as f64;
    let d_kern = cur.sys_kernel_100ns.saturating_sub(prev.sys_kernel_100ns) as f64;
    let d_user = cur.sys_user_100ns.saturating_sub(prev.sys_user_100ns) as f64;

    // On Windows GetSystemTimes kernel_time includes idle_time; on Unix fallback we stored total-idle in sys_kernel_100ns.
    #[cfg(target_os = "windows")]
    let d_sys_total = d_kern + d_user;
    #[cfg(not(target_os = "windows"))]
    let d_sys_total = d_idle + d_kern + d_user;

    let sys_cpu = if d_sys_total > 0.0 {
        (((d_sys_total - d_idle).max(0.0) / d_sys_total) * 100.0).clamp(0.0, 100.0) as f32
    } else {
        0.0
    };

    let wall_100ns = dt_secs * 10_000_000.0 * (cores.max(1) as f64);
    let proc_cpu = if wall_100ns > 0.0 {
        ((d_proc / wall_100ns) * 100.0).clamp(0.0, 100.0) as f32
    } else {
        0.0
    };

    ((proc_cpu * 10.0).round() / 10.0, (sys_cpu * 10.0).round() / 10.0)
}

fn dir_size_bounded(path: &Path, depth: usize, files: &mut u64) -> u64 {
    if depth > 4 || !path.exists() {
        return 0;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let p = entry.path();
        if ft.is_dir() {
            total = total.saturating_add(dir_size_bounded(&p, depth + 1, files));
        } else if ft.is_file() {
            *files = files.saturating_add(1);
            if let Ok(m) = entry.metadata() {
                total = total.saturating_add(m.len());
            }
        }
    }
    total
}

fn probe_network_latency() -> (Option<u64>, String, bool) {
    let target = "https://music.youtube.com/generate_204";
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_millis(2200))
        .timeout_read(Duration::from_millis(2200))
        .timeout(Duration::from_millis(2600))
        .build();
    let t0 = Instant::now();
    match agent.get(target).call() {
        Ok(resp) => {
            let ms = t0.elapsed().as_millis() as u64;
            (Some(ms), "music.youtube.com".to_string(), resp.status() < 400)
        }
        Err(_) => (None, "music.youtube.com".to_string(), false),
    }
}

pub fn collect_system_diagnostics(
    measure_network: bool,
    scrobbles_cached: usize,
    tracks_in_queue: usize,
    playlists_count: usize,
    artists_indexed: usize,
) -> SystemDiagnosticsSnapshot {
    let uptime_secs = boot_instant().elapsed().as_secs();
    let logical_cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1);

    let (process_cpu_pct, system_cpu_pct) = measure_cpu_percentages(logical_cores);

    #[cfg(target_os = "windows")]
    let (process_ram_bytes, process_peak_ram_bytes, system_ram_used_bytes, system_ram_total_bytes, system_ram_pct) =
        win_metrics::read_memory_metrics();
    #[cfg(not(target_os = "windows"))]
    let (process_ram_bytes, process_peak_ram_bytes, system_ram_used_bytes, system_ram_total_bytes, system_ram_pct) =
        unix_metrics::read_memory_metrics();

    let mut total_local_files = 0u64;
    let mut data_dir_bytes = 0u64;
    let mut cache_dir_bytes = 0u64;
    let mut profile_json_bytes = 0u64;
    let mut logs_bytes = 0u64;
    let mut stories_bytes = 0u64;

    if let Some(proj) = ProjectDirs::from("io", "FREQ", "FREQ") {
        let data_dir = proj.data_dir();
        let cache_dir = proj.cache_dir();
        data_dir_bytes = dir_size_bounded(data_dir, 0, &mut total_local_files);
        if cache_dir != data_dir {
            cache_dir_bytes = dir_size_bounded(cache_dir, 0, &mut total_local_files);
        }
        if let Ok(m) = fs::metadata(data_dir.join("freq-profile.json")) {
            profile_json_bytes = m.len();
        }
        let mut dummy = 0u64;
        logs_bytes = dir_size_bounded(&data_dir.join("logs"), 0, &mut dummy);
        stories_bytes = dir_size_bounded(&data_dir.join("stories"), 0, &mut dummy);
    }

    let (network_ping_ms, network_target, network_ok) = if measure_network {
        probe_network_latency()
    } else {
        (None, "music.youtube.com".to_string(), true)
    };

    SystemDiagnosticsSnapshot {
        pid: std::process::id(),
        os_name: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        logical_cores,
        uptime_secs,
        process_cpu_pct,
        system_cpu_pct,
        process_ram_bytes,
        process_peak_ram_bytes,
        system_ram_used_bytes,
        system_ram_total_bytes,
        system_ram_pct: (system_ram_pct * 10.0).round() / 10.0,
        data_dir_bytes,
        cache_dir_bytes,
        profile_json_bytes,
        logs_bytes,
        stories_bytes,
        total_local_files,
        network_ping_ms,
        network_target,
        network_ok,
        scrobbles_cached,
        tracks_in_queue,
        playlists_count,
        artists_indexed,
    }
}
