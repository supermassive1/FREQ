use tauri::AppHandle;

#[cfg(target_os = "windows")]
mod win_impl {
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};

    const WM_COMMAND: u32 = 0x0111;
    const WM_APP_SYNC: u32 = 0x8046;
    const WM_APP_INIT: u32 = 0x8047;
    const THBN_CLICKED: u32 = 0x1800;
    const THB_ICON: u32 = 0x0002;
    const THB_TOOLTIP: u32 = 0x0004;
    const THB_FLAGS: u32 = 0x0008;
    const BTN_PREV: u32 = 1001;
    const BTN_PLAY_PAUSE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;
    const GWLP_WNDPROC: i32 = -4;

    static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
    static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);
    static IS_PLAYING: AtomicBool = AtomicBool::new(false);
    static ADDED: AtomicBool = AtomicBool::new(false);
    static TB_MSG: OnceLock<u32> = OnceLock::new();
    static APP: OnceLock<AppHandle> = OnceLock::new();
    static IC_PREV: AtomicIsize = AtomicIsize::new(0);
    static IC_PLAY: AtomicIsize = AtomicIsize::new(0);
    static IC_PAUSE: AtomicIsize = AtomicIsize::new(0);
    static IC_NEXT: AtomicIsize = AtomicIsize::new(0);

    #[repr(C)]
    struct GUID { d1: u32, d2: u16, d3: u16, d4: [u8; 8] }
    const CLSID_TASKBAR: GUID = GUID { d1: 0x56FDF344, d2: 0xFD6D, d3: 0x11D0, d4: [0x95, 0x8A, 00, 0x60, 0x97, 0xC9, 0xA0, 0x90] };
    const IID_TASKBAR3: GUID = GUID { d1: 0xEA1AFB91, d2: 0x9E28, d3: 0x4B86, d4: [0x90, 0xE9, 0x9E, 0x9F, 0x8A, 0x5E, 0xEF, 0xAF] };

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct THUMBBUTTON { dw_mask: u32, i_id: u32, i_bitmap: u32, h_icon: isize, sz_tip: [u16; 260], dw_flags: u32 }
    #[repr(C)]
    struct ITaskbarList3 { vtbl: *const ITaskbarList3Vtbl }
    #[repr(C)]
    struct ITaskbarList3Vtbl {
        qi: usize, add_ref: usize,
        release: unsafe extern "system" fn(*mut ITaskbarList3) -> u32,
        hr_init: unsafe extern "system" fn(*mut ITaskbarList3) -> i32,
        p1: [usize; 11],
        add_btns: unsafe extern "system" fn(*mut ITaskbarList3, isize, u32, *const THUMBBUTTON) -> i32,
        upd_btns: unsafe extern "system" fn(*mut ITaskbarList3, isize, u32, *const THUMBBUTTON) -> i32,
    }
    #[repr(C)]
    struct BMIH { sz: u32, w: i32, h: i32, pl: u16, bc: u16, cmp: u32, img: u32, xp: i32, yp: i32, cu: u32, ci: u32 }
    #[repr(C)]
    struct BMI { h: BMIH, c: [u32; 1] }
    #[repr(C)]
    struct ICONINFO { f_icon: i32, x: u32, y: u32, hbm_mask: isize, hbm_color: isize }

    type WndProc = unsafe extern "system" fn(isize, u32, usize, isize) -> isize;

    #[link(name = "user32")]
    extern "system" {
        fn RegisterWindowMessageW(s: *const u16) -> u32;
        fn PostMessageW(h: isize, m: u32, w: usize, l: isize) -> i32;
        fn GetSystemMetrics(i: i32) -> i32;
        fn CreateIconIndirect(p: *const ICONINFO) -> isize;
        fn SetWindowLongPtrW(h: isize, idx: i32, new_long: isize) -> isize;
        fn CallWindowProcW(prev: isize, h: isize, m: u32, w: usize, l: isize) -> isize;
        fn DefWindowProcW(h: isize, m: u32, w: usize, l: isize) -> isize;
    }
    #[link(name = "gdi32")]
    extern "system" {
        fn CreateDIBSection(hdc: isize, pbmi: *const BMI, u: u32, bits: *mut *mut u8, hs: isize, off: u32) -> isize;
        fn CreateBitmap(w: i32, h: i32, p: u32, b: u32, bits: *const c_void) -> isize;
        fn DeleteObject(ho: isize) -> i32;
    }
    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(r: *mut c_void, c: u32) -> i32;
        fn CoCreateInstance(clsid: *const GUID, unk: *mut c_void, ctx: u32, iid: *const GUID, ppv: *mut *mut ITaskbarList3) -> i32;
    }

    fn tip(s: &str) -> [u16; 260] {
        let mut b = [0u16; 260];
        for (i, c) in s.encode_utf16().take(259).enumerate() { b[i] = c; }
        b
    }

    unsafe fn make_icon(kind: u8) -> isize {
        let sz = GetSystemMetrics(49).clamp(16, 32);
        let bmi = BMI { h: BMIH { sz: 40, w: sz, h: -sz, pl: 1, bc: 32, cmp: 0, img: 0, xp: 0, yp: 0, cu: 0, ci: 0 }, c: [0] };
        let mut bits: *mut u8 = std::ptr::null_mut();
        let hbm = CreateDIBSection(0, &bmi, 0, &mut bits, 0, 0);
        if hbm == 0 || bits.is_null() { return 0; }
        let px = std::slice::from_raw_parts_mut(bits, (sz * sz * 4) as usize);
        px.fill(0);
        let f = (sz - 1) as f32;
        for y in 0..sz {
            for x in 0..sz {
                let (fx, fy) = (x as f32 / f, y as f32 / f);
                let dist = ((fx - 0.5).powi(2) + (fy - 0.5).powi(2)).sqrt();
                let fg = match kind {
                    0 => (fy >= 0.23 && fy <= 0.77) && ((fx >= 0.21 && fx <= 0.31) || (fx >= 0.35 && fx <= 0.78 && (fy - 0.5).abs() <= 0.26 * (1.0 - (0.78 - fx) / 0.43) + 0.015)),
                    1 => fx >= 0.31 && fx <= 0.76 && (fy - 0.5).abs() <= 0.28 * (1.0 - (fx - 0.31) / 0.45) + 0.015,
                    2 => fy >= 0.24 && fy <= 0.76 && ((fx >= 0.27 && fx <= 0.43) || (fx >= 0.57 && fx <= 0.73)),
                    _ => (fy >= 0.23 && fy <= 0.77) && ((fx >= 0.69 && fx <= 0.79) || (fx >= 0.22 && fx <= 0.65 && (fy - 0.5).abs() <= 0.26 * (1.0 - (fx - 0.22) / 0.43) + 0.015)),
                };
                let i = ((y * sz + x) * 4) as usize;
                if fg {
                    px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 255;
                } else if dist <= 0.47 {
                    let a = (((0.47 - dist) * 14.0).clamp(0.0, 1.0) * 175.0) as u8;
                    let c = ((22u16 * a as u16) / 255) as u8;
                    px[i] = c + 4; px[i + 1] = c; px[i + 2] = c; px[i + 3] = a;
                }
            }
        }
        let mask = vec![0u8; (((sz + 15) / 16) * 2 * sz) as usize];
        let hmask = CreateBitmap(sz, sz, 1, 1, mask.as_ptr() as *const c_void);
        let ic = CreateIconIndirect(&ICONINFO { f_icon: 1, x: 0, y: 0, hbm_mask: hmask, hbm_color: hbm });
        if hmask != 0 { DeleteObject(hmask); }
        DeleteObject(hbm);
        ic
    }

    unsafe fn apply(hwnd: isize, upd: bool) {
        if hwnd == 0 { return; }
        if IC_PLAY.load(Ordering::Relaxed) == 0 {
            IC_PREV.store(make_icon(0), Ordering::Relaxed);
            IC_PLAY.store(make_icon(1), Ordering::Relaxed);
            IC_PAUSE.store(make_icon(2), Ordering::Relaxed);
            IC_NEXT.store(make_icon(3), Ordering::Relaxed);
        }
        let _ = CoInitializeEx(std::ptr::null_mut(), 0x2);
        let mut tb: *mut ITaskbarList3 = std::ptr::null_mut();
        if CoCreateInstance(&CLSID_TASKBAR, std::ptr::null_mut(), 1, &IID_TASKBAR3, &mut tb) < 0 || tb.is_null() { return; }
        let vt = &*(*tb).vtbl;
        if (vt.hr_init)(tb) >= 0 {
            let pl = IS_PLAYING.load(Ordering::Relaxed);
            let m = THB_ICON | THB_TOOLTIP | THB_FLAGS;
            let btns = [
                THUMBBUTTON { dw_mask: m, i_id: BTN_PREV, i_bitmap: 0, h_icon: IC_PREV.load(Ordering::Relaxed), sz_tip: tip("Previous"), dw_flags: 0 },
                THUMBBUTTON { dw_mask: m, i_id: BTN_PLAY_PAUSE, i_bitmap: 0, h_icon: if pl { IC_PAUSE.load(Ordering::Relaxed) } else { IC_PLAY.load(Ordering::Relaxed) }, sz_tip: if pl { tip("Pause") } else { tip("Play") }, dw_flags: 0 },
                THUMBBUTTON { dw_mask: m, i_id: BTN_NEXT, i_bitmap: 0, h_icon: IC_NEXT.load(Ordering::Relaxed), sz_tip: tip("Next"), dw_flags: 0 },
            ];
            if !upd && !ADDED.load(Ordering::Relaxed) {
                if (vt.add_btns)(tb, hwnd, 3, btns.as_ptr()) >= 0 { ADDED.store(true, Ordering::Relaxed); }
            } else if ADDED.load(Ordering::Relaxed) {
                let _ = (vt.upd_btns)(tb, hwnd, 3, btns.as_ptr());
            }
        }
        let _ = (vt.release)(tb);
    }

    unsafe extern "system" fn wnd_proc(h: isize, m: u32, w: usize, l: isize) -> isize {
        if let Some(&tbm) = TB_MSG.get() {
            if tbm != 0 && m == tbm { ADDED.store(false, Ordering::Relaxed); apply(h, false); }
        }
        if m == WM_APP_INIT { if !ADDED.load(Ordering::Relaxed) { apply(h, false); } return 0; }
        if m == WM_APP_SYNC { apply(h, ADDED.load(Ordering::Relaxed)); return 0; }
        if m == WM_COMMAND && (((w >> 16) & 0xFFFF) as u32) == THBN_CLICKED {
            if let Some(app) = APP.get() {
                let act = match (w & 0xFFFF) as u32 { BTN_PREV => "prev", BTN_PLAY_PAUSE => "toggle", BTN_NEXT => "next", _ => "" };
                if !act.is_empty() { let _ = app.emit("taskbar-media-control", act); }
            }
            return 0;
        }
        let prev = ORIG_WNDPROC.load(Ordering::Relaxed);
        if prev != 0 { CallWindowProcW(prev, h, m, w, l) } else { DefWindowProcW(h, m, w, l) }
    }

    pub fn init(app: &AppHandle) {
        let _ = APP.set(app.clone());
        let Some(win) = app.get_webview_window("main").or_else(|| app.webview_windows().values().next().cloned()) else { return };
        let Ok(raw) = win.hwnd() else { return };
        let hwnd: isize = unsafe { std::mem::transmute_copy(&raw) };
        if hwnd == 0 { return; }
        MAIN_HWND.store(hwnd, Ordering::Relaxed);
        unsafe {
            let name: Vec<u16> = "TaskbarButtonCreated\0".encode_utf16().collect();
            let _ = TB_MSG.set(RegisterWindowMessageW(name.as_ptr()));
            let prev = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, wnd_proc as WndProc as usize as isize);
            if prev != 0 { ORIG_WNDPROC.store(prev, Ordering::Relaxed); }
            apply(hwnd, false);
        }
        std::thread::spawn(move || {
            for ms in [300u64, 900, 2200] {
                std::thread::sleep(std::time::Duration::from_millis(ms));
                if ADDED.load(Ordering::Relaxed) { break; }
                unsafe { let _ = PostMessageW(hwnd, WM_APP_INIT, 0, 0); }
            }
        });
    }

    pub fn set_playing(playing: bool) {
        let prev = IS_PLAYING.swap(playing, Ordering::Relaxed);
        let hwnd = MAIN_HWND.load(Ordering::Relaxed);
        if hwnd != 0 && (prev != playing || !ADDED.load(Ordering::Relaxed)) {
            unsafe { let _ = PostMessageW(hwnd, WM_APP_SYNC, usize::from(playing), 0); }
        }
    }
}

pub fn init_taskbar_controls(app: &AppHandle) {
    #[cfg(target_os = "windows")] win_impl::init(app);
    #[cfg(not(target_os = "windows"))] let _ = app;
}
pub fn set_playing_state(playing: bool) {
    #[cfg(target_os = "windows")] win_impl::set_playing(playing);
    #[cfg(not(target_os = "windows"))] let _ = playing;
}