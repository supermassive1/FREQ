use crate::storage::ThemeMode;
use tauri::AppHandle;

#[cfg(target_os = "windows")]
mod win_impl {
    use crate::storage::ThemeMode;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU8, Ordering};
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};

    const WM_COMMAND: u32 = 0x0111;
    const WM_DWMSENDICONICTHUMBNAIL: u32 = 0x0323;
    const WM_DWMSENDICONICLIVEPREVIEWBITMAP: u32 = 0x0326;
    const WM_APP_SYNC: u32 = 0x8046;
    const WM_APP_INIT: u32 = 0x8047;
    const WM_APP_THEME: u32 = 0x8048;

    const THBN_CLICKED: u32 = 0x1800;
    const THB_ICON: u32 = 0x0002;
    const THB_TOOLTIP: u32 = 0x0004;
    const THB_FLAGS: u32 = 0x0008;
    const THBF_NOBACKGROUND: u32 = 0x0004;

    const DWMWA_FORCE_ICONIC_REPRESENTATION: u32 = 7;
    const DWMWA_HAS_ICONIC_BITMAP: u32 = 10;
    const DWMWA_DISALLOW_PEEK: u32 = 11;

    const BTN_PREV: u32 = 1001;
    const BTN_PLAY_PAUSE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;
    const GWLP_WNDPROC: i32 = -4;

    static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
    static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);
    static IS_PLAYING: AtomicBool = AtomicBool::new(false);
    static ADDED: AtomicBool = AtomicBool::new(false);
    static THEME_ID: AtomicU8 = AtomicU8::new(0);
    static ICONS_THEME_ID: AtomicU8 = AtomicU8::new(255);
    static TB_MSG: OnceLock<u32> = OnceLock::new();
    static APP: OnceLock<AppHandle> = OnceLock::new();
    static IC_PREV: AtomicIsize = AtomicIsize::new(0);
    static IC_PLAY: AtomicIsize = AtomicIsize::new(0);
    static IC_PAUSE: AtomicIsize = AtomicIsize::new(0);
    static IC_NEXT: AtomicIsize = AtomicIsize::new(0);

    #[derive(Clone, Copy)]
    struct ThemePalette {
        bg: [f32; 3],
        surface: [f32; 3],
        accent: [f32; 3],
        accent_hi: [f32; 3],
        dark_glyph_on_accent: bool,
        is_light: bool,
    }

    fn theme_to_id(t: ThemeMode) -> u8 {
        match t {
            ThemeMode::Ambient => 0,
            ThemeMode::FreqStudio => 1,
            ThemeMode::WinterSnow => 2,
            ThemeMode::IslandLife => 3,
            ThemeMode::Oled => 4,
            ThemeMode::Light => 5,
            ThemeMode::Spotify => 6,
            ThemeMode::AppleMusic => 7,
            ThemeMode::Kazaa => 8,
            ThemeMode::LimeWire => 9,
            ThemeMode::Napster => 10,
            ThemeMode::Crimson => 11,
            ThemeMode::Forest => 12,
            ThemeMode::Nordic => 13,
            ThemeMode::Sakura => 14,
            ThemeMode::Sunset => 15,
            ThemeMode::Synthwave => 16,
        }
    }

    fn palette_for(id: u8) -> ThemePalette {
        match id {
            1 => ThemePalette {
                // FreqStudio (Amber Gold)
                bg: [17.0, 15.0, 13.0],
                surface: [31.0, 26.0, 22.0],
                accent: [245.0, 158.0, 11.0],
                accent_hi: [252.0, 200.0, 72.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            2 => ThemePalette {
                // WinterSnow (Ice Blue)
                bg: [11.0, 14.0, 20.0],
                surface: [22.0, 30.0, 44.0],
                accent: [125.0, 211.0, 252.0],
                accent_hi: [186.0, 234.0, 255.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            3 => ThemePalette {
                // IslandLife (Ocean Sky)
                bg: [16.0, 38.0, 60.0],
                surface: [24.0, 56.0, 86.0],
                accent: [56.0, 189.0, 248.0],
                accent_hi: [125.0, 218.0, 252.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            4 => ThemePalette {
                // Oled (Emerald)
                bg: [6.0, 8.0, 10.0],
                surface: [16.0, 24.0, 22.0],
                accent: [16.0, 185.0, 129.0],
                accent_hi: [52.0, 218.0, 160.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            5 => ThemePalette {
                // Light (Warm Terracotta)
                bg: [243.0, 239.0, 230.0],
                surface: [232.0, 224.0, 211.0],
                accent: [194.0, 65.0, 12.0],
                accent_hi: [224.0, 96.0, 38.0],
                dark_glyph_on_accent: false,
                is_light: true,
            },
            6 => ThemePalette {
                // Spotify / Freqify (Green)
                bg: [10.0, 12.0, 11.0],
                surface: [20.0, 28.0, 24.0],
                accent: [29.0, 185.0, 84.0],
                accent_hi: [62.0, 222.0, 118.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            7 => ThemePalette {
                // AppleMusic / Freqle (Crimson Rose)
                bg: [248.0, 248.0, 250.0],
                surface: [234.0, 234.0, 240.0],
                accent: [250.0, 36.0, 60.0],
                accent_hi: [255.0, 88.0, 108.0],
                dark_glyph_on_accent: false,
                is_light: true,
            },
            8 => ThemePalette {
                // Kazaa / Freqzaa (Vibrant Orange)
                bg: [20.0, 16.0, 38.0],
                surface: [34.0, 27.0, 62.0],
                accent: [249.0, 115.0, 22.0],
                accent_hi: [253.0, 164.0, 74.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            9 => ThemePalette {
                // LimeWire / FreqWire (Electric Lime)
                bg: [11.0, 22.0, 16.0],
                surface: [20.0, 38.0, 26.0],
                accent: [132.0, 204.0, 22.0],
                accent_hi: [176.0, 236.0, 68.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            10 => ThemePalette {
                // Napster / Freqster (Cobalt Blue)
                bg: [10.0, 21.0, 38.0],
                surface: [20.0, 36.0, 64.0],
                accent: [59.0, 130.0, 246.0],
                accent_hi: [114.0, 168.0, 255.0],
                dark_glyph_on_accent: false,
                is_light: false,
            },
            11 => ThemePalette {
                // Crimson
                bg: [16.0, 8.0, 11.0],
                surface: [34.0, 16.0, 24.0],
                accent: [225.0, 29.0, 72.0],
                accent_hi: [251.0, 84.0, 118.0],
                dark_glyph_on_accent: false,
                is_light: false,
            },
            12 => ThemePalette {
                // Forest
                bg: [7.0, 17.0, 13.0],
                surface: [16.0, 36.0, 28.0],
                accent: [52.0, 211.0, 153.0],
                accent_hi: [110.0, 236.0, 188.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            13 => ThemePalette {
                // Nordic
                bg: [15.0, 23.0, 42.0],
                surface: [26.0, 39.0, 68.0],
                accent: [45.0, 212.0, 191.0],
                accent_hi: [104.0, 236.0, 218.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            14 => ThemePalette {
                // Sakura
                bg: [253.0, 242.0, 248.0],
                surface: [246.0, 224.0, 236.0],
                accent: [219.0, 39.0, 119.0],
                accent_hi: [244.0, 96.0, 158.0],
                dark_glyph_on_accent: false,
                is_light: true,
            },
            15 => ThemePalette {
                // Sunset
                bg: [22.0, 13.0, 11.0],
                surface: [42.0, 24.0, 22.0],
                accent: [251.0, 113.0, 133.0],
                accent_hi: [255.0, 160.0, 172.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            16 => ThemePalette {
                // Synthwave
                bg: [17.0, 7.0, 30.0],
                surface: [34.0, 15.0, 58.0],
                accent: [217.0, 70.0, 239.0],
                accent_hi: [240.0, 132.0, 255.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
            _ => ThemePalette {
                // Ambient (FREQ Cyan)
                bg: [7.0, 11.0, 20.0],
                surface: [16.0, 25.0, 42.0],
                accent: [56.0, 189.0, 248.0],
                accent_hi: [125.0, 211.0, 252.0],
                dark_glyph_on_accent: true,
                is_light: false,
            },
        }
    }

    #[inline]
    fn lerp3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
        let k = t.clamp(0.0, 1.0);
        [
            a[0] + (b[0] - a[0]) * k,
            a[1] + (b[1] - a[1]) * k,
            a[2] + (b[2] - a[2]) * k,
        ]
    }

    #[repr(C)]
    struct GUID { d1: u32, d2: u16, d3: u16, d4: [u8; 8] }
    const CLSID_TASKBAR: GUID = GUID { d1: 0x56FDF344, d2: 0xFD6D, d3: 0x11D0, d4: [0x95, 0x8A, 0x00, 0x60, 0x97, 0xC9, 0xA0, 0x90] };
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
        fn DestroyIcon(hicon: isize) -> i32;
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
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, pv_attr: *const c_void, cb_attr: u32) -> i32;
        fn DwmSetIconicThumbnail(hwnd: isize, hbmp: isize, dw_sit_flags: u32) -> i32;
        fn DwmInvalidateIconicBitmaps(hwnd: isize) -> i32;
    }

    fn tip(s: &str) -> [u16; 260] {
        let mut b = [0u16; 260];
        for (i, c) in s.encode_utf16().take(259).enumerate() { b[i] = c; }
        b
    }

    unsafe fn enable_iconic_thumbnail(hwnd: isize) {
        let yes: i32 = 1;
        let ptr = (&yes as *const i32) as *const c_void;
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_FORCE_ICONIC_REPRESENTATION, ptr, 4);
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_HAS_ICONIC_BITMAP, ptr, 4);
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_DISALLOW_PEEK, ptr, 4);
        let _ = DwmInvalidateIconicBitmaps(hwnd);
    }

    /// Replaces the cluttered shrunk app-window preview with an ultra-slim,
    /// theme-matched FREQ frequency-carrier strip directly above the playback buttons.
    unsafe fn send_iconic_thumbnail(hwnd: isize, max_w: i32, max_h: i32) {
        if hwnd == 0 || max_w <= 0 || max_h <= 0 {
            return;
        }
        let w = max_w.min(360).max(1);
        let target_h = (w / 8).clamp(20, 28);
        let h = max_h.min(target_h).max(1);

        let bmi = BMI {
            h: BMIH {
                sz: 40,
                w,
                h: -h,
                pl: 1,
                bc: 32,
                cmp: 0,
                img: 0,
                xp: 0,
                yp: 0,
                cu: 0,
                ci: 0,
            },
            c: [0],
        };
        let mut bits: *mut u8 = std::ptr::null_mut();
        let hbm = CreateDIBSection(0, &bmi, 0, &mut bits, 0, 0);
        if hbm == 0 || bits.is_null() {
            return;
        }

        let pal = palette_for(THEME_ID.load(Ordering::Relaxed));
        let playing = IS_PLAYING.load(Ordering::Relaxed);
        let px = std::slice::from_raw_parts_mut(bits, (w * h * 4) as usize);
        let fw = (w - 1).max(1) as f32;
        let fh = (h - 1).max(1) as f32;

        for y in 0..h {
            let fy = y as f32 / fh;
            for x in 0..w {
                let fx = x as f32 / fw;
                // Soft vignette from bg edges to theme-tinted surface center
                let cx = (fx - 0.5) * 2.0;
                let cy = (fy - 0.5) * 2.0;
                let center_glow = (1.0 - (cx * cx * 0.55 + cy * cy * 0.45)).clamp(0.0, 1.0);
                let mut col = lerp3(pal.bg, pal.surface, center_glow * 0.85);
                col = lerp3(col, pal.accent, center_glow * if pal.is_light { 0.08 } else { 0.14 });

                // Envelope tapers wave cleanly into left/right edges
                let env = (fx * std::f32::consts::PI).sin().powf(1.35);
                let amp1 = if playing { 0.30 } else { 0.09 } * env;
                let amp2 = if playing { 0.17 } else { 0.04 } * env;

                let y_wave1 = 0.5 + (fx * std::f32::consts::TAU * 3.0).sin() * amp1;
                let y_wave2 = 0.5 + (fx * std::f32::consts::TAU * 5.0 + 1.15).sin() * amp2;

                let d1 = (fy - y_wave1).abs() * h as f32;
                let d2 = (fy - y_wave2).abs() * h as f32;

                // Secondary soft harmonic glow
                let h2 = (-d2 * d2 / 3.4).exp() * if playing { 0.42 } else { 0.22 };
                col = lerp3(col, pal.accent, h2);

                // Primary glowing RF carrier wave
                let glow1 = (-d1 * d1 / 7.5).exp() * if playing { 0.48 } else { 0.24 };
                let core1 = (1.28 - d1).clamp(0.0, 1.0) * if playing { 0.96 } else { 0.62 };
                col = lerp3(col, pal.accent, glow1);
                col = lerp3(col, pal.accent_hi, core1);

                // Subtle 1px accent rim top & bottom so the strip looks crisp & intentional
                if y == 0 || y == h - 1 {
                    let edge_fade = (1.0 - cx.abs() * 0.65).clamp(0.0, 1.0);
                    col = lerp3(col, pal.accent, 0.32 * edge_fade);
                }

                let idx = ((y * w + x) * 4) as usize;
                px[idx] = col[2].clamp(0.0, 255.0) as u8;
                px[idx + 1] = col[1].clamp(0.0, 255.0) as u8;
                px[idx + 2] = col[0].clamp(0.0, 255.0) as u8;
                px[idx + 3] = 255;
            }
        }

        let _ = DwmSetIconicThumbnail(hwnd, hbm, 0);
        DeleteObject(hbm);
    }

    #[inline]
    fn sample_icon_pixel(kind: u8, pal: &ThemePalette, fx: f32, fy: f32) -> [f32; 4] {
        let dx = fx - 0.5;
        let dy = fy - 0.5;
        let dist = (dx * dx + dy * dy).sqrt();
        let is_primary = kind == 1 || kind == 2;

        let outer_r = if is_primary { 0.475 } else { 0.455 };
        if dist > outer_r {
            return [0.0, 0.0, 0.0, 0.0];
        }

        let glyph = match kind {
            // Previous: crisp vertical bar + left-pointing triangle
            0 => {
                (fy >= 0.285 && fy <= 0.715 && fx >= 0.245 && fx <= 0.335)
                    || (fx >= 0.375
                        && fx <= 0.735
                        && (fy - 0.5).abs() <= 0.22 * ((fx - 0.375) / 0.36))
            }
            // Play: optically centered right-pointing triangle
            1 => {
                fx >= 0.365
                    && fx <= 0.735
                    && (fy - 0.5).abs() <= 0.245 * (1.0 - (fx - 0.365) / 0.37)
            }
            // Pause: two balanced studio bars
            2 => {
                fy >= 0.275
                    && fy <= 0.725
                    && ((fx >= 0.32 && fx <= 0.44) || (fx >= 0.56 && fx <= 0.68))
            }
            // Next: right-pointing triangle + crisp vertical bar
            _ => {
                (fy >= 0.285 && fy <= 0.715 && fx >= 0.665 && fx <= 0.755)
                    || (fx >= 0.265
                        && fx <= 0.625
                        && (fy - 0.5).abs() <= 0.22 * (1.0 - (fx - 0.265) / 0.36))
            }
        };

        if is_primary {
            // Hero Play/Pause orb: active theme accent gradient + studio sheen
            let grad_t = (1.0 - fy).clamp(0.0, 1.0);
            let mut base = lerp3(pal.accent, pal.accent_hi, grad_t * 0.68);
            // Subtle crisp top-left studio highlight
            let spec = (1.0 - ((fx - 0.36).powi(2) + (fy - 0.28).powi(2)).sqrt() * 2.1).clamp(0.0, 1.0);
            base = lerp3(base, [255.0, 255.0, 255.0], spec * 0.16);
            // Subtle rim definition near outer edge
            if dist > 0.425 {
                let rim = ((dist - 0.425) / 0.05).clamp(0.0, 1.0);
                base = lerp3(base, pal.accent_hi, rim * 0.45);
            }
            let col = if glyph {
                if pal.dark_glyph_on_accent {
                    [10.0, 14.0, 22.0]
                } else {
                    [255.0, 255.0, 255.0]
                }
            } else {
                base
            };
            return [col[0], col[1], col[2], 1.0];
        }

        // Side Previous/Next pills: themed surface fill + luminous accent ring border
        let ring_inner = 0.395;
        if glyph {
            let col = if pal.is_light {
                lerp3([24.0, 28.0, 38.0], pal.accent, 0.25)
            } else {
                lerp3([248.0, 251.0, 255.0], pal.accent_hi, 0.24)
            };
            return [col[0], col[1], col[2], 1.0];
        }
        if dist >= ring_inner {
            let ring_col = lerp3(pal.accent, pal.accent_hi, (1.0 - fy).clamp(0.0, 1.0) * 0.55);
            return [ring_col[0], ring_col[1], ring_col[2], 0.94];
        }
        let radial = (1.0 - (dist / ring_inner)).clamp(0.0, 1.0);
        let fill = lerp3(pal.surface, pal.accent, radial * if pal.is_light { 0.10 } else { 0.20 });
        [fill[0], fill[1], fill[2], 0.94]
    }

    unsafe fn make_icon(kind: u8, pal: &ThemePalette) -> isize {
        let sm = GetSystemMetrics(49);
        let sz = ((sm * 3) / 2).clamp(24, 48);
        let bmi = BMI {
            h: BMIH {
                sz: 40,
                w: sz,
                h: -sz,
                pl: 1,
                bc: 32,
                cmp: 0,
                img: 0,
                xp: 0,
                yp: 0,
                cu: 0,
                ci: 0,
            },
            c: [0],
        };
        let mut bits: *mut u8 = std::ptr::null_mut();
        let hbm = CreateDIBSection(0, &bmi, 0, &mut bits, 0, 0);
        if hbm == 0 || bits.is_null() {
            return 0;
        }
        let px = std::slice::from_raw_parts_mut(bits, (sz * sz * 4) as usize);
        px.fill(0);

        let inv_sz = 1.0 / sz as f32;
        for y in 0..sz {
            for x in 0..sz {
                let mut acc_r = 0.0f32;
                let mut acc_g = 0.0f32;
                let mut acc_b = 0.0f32;
                let mut acc_a = 0.0f32;
                // 4x4 supersampling for crisp, anti-aliased edges and glyphs
                for sy in 0..4 {
                    let fy = (y as f32 + (sy as f32 + 0.5) * 0.25) * inv_sz;
                    for sx in 0..4 {
                        let fx = (x as f32 + (sx as f32 + 0.5) * 0.25) * inv_sz;
                        let s = sample_icon_pixel(kind, pal, fx, fy);
                        acc_r += s[0] * s[3];
                        acc_g += s[1] * s[3];
                        acc_b += s[2] * s[3];
                        acc_a += s[3];
                    }
                }
                let inv = 1.0 / 16.0;
                let r = (acc_r * inv).clamp(0.0, 255.0) as u8;
                let g = (acc_g * inv).clamp(0.0, 255.0) as u8;
                let b = (acc_b * inv).clamp(0.0, 255.0) as u8;
                let a = (acc_a * inv * 255.0).clamp(0.0, 255.0) as u8;
                let i = ((y * sz + x) * 4) as usize;
                px[i] = b;
                px[i + 1] = g;
                px[i + 2] = r;
                px[i + 3] = a;
            }
        }

        let mask = vec![0u8; (((sz + 15) / 16) * 2 * sz) as usize];
        let hmask = CreateBitmap(sz, sz, 1, 1, mask.as_ptr() as *const c_void);
        let ic = CreateIconIndirect(&ICONINFO {
            f_icon: 1,
            x: 0,
            y: 0,
            hbm_mask: hmask,
            hbm_color: hbm,
        });
        if hmask != 0 {
            DeleteObject(hmask);
        }
        DeleteObject(hbm);
        ic
    }

    unsafe fn apply(hwnd: isize, upd: bool) {
        if hwnd == 0 {
            return;
        }
        let wanted_theme = THEME_ID.load(Ordering::Relaxed);
        let mut old_icons = [0isize; 4];
        if IC_PLAY.load(Ordering::Relaxed) == 0 || ICONS_THEME_ID.load(Ordering::Relaxed) != wanted_theme {
            let pal = palette_for(wanted_theme);
            old_icons[0] = IC_PREV.swap(make_icon(0, &pal), Ordering::Relaxed);
            old_icons[1] = IC_PLAY.swap(make_icon(1, &pal), Ordering::Relaxed);
            old_icons[2] = IC_PAUSE.swap(make_icon(2, &pal), Ordering::Relaxed);
            old_icons[3] = IC_NEXT.swap(make_icon(3, &pal), Ordering::Relaxed);
            ICONS_THEME_ID.store(wanted_theme, Ordering::Relaxed);
        }

        let _ = CoInitializeEx(std::ptr::null_mut(), 0x2);
        let mut tb: *mut ITaskbarList3 = std::ptr::null_mut();
        if CoCreateInstance(&CLSID_TASKBAR, std::ptr::null_mut(), 1, &IID_TASKBAR3, &mut tb) >= 0 && !tb.is_null() {
            let vt = &*(*tb).vtbl;
            if (vt.hr_init)(tb) >= 0 {
                let pl = IS_PLAYING.load(Ordering::Relaxed);
                let m = THB_ICON | THB_TOOLTIP | THB_FLAGS;
                let btns = [
                    THUMBBUTTON {
                        dw_mask: m,
                        i_id: BTN_PREV,
                        i_bitmap: 0,
                        h_icon: IC_PREV.load(Ordering::Relaxed),
                        sz_tip: tip("Previous"),
                        dw_flags: THBF_NOBACKGROUND,
                    },
                    THUMBBUTTON {
                        dw_mask: m,
                        i_id: BTN_PLAY_PAUSE,
                        i_bitmap: 0,
                        h_icon: if pl { IC_PAUSE.load(Ordering::Relaxed) } else { IC_PLAY.load(Ordering::Relaxed) },
                        sz_tip: if pl { tip("Pause") } else { tip("Play") },
                        dw_flags: THBF_NOBACKGROUND,
                    },
                    THUMBBUTTON {
                        dw_mask: m,
                        i_id: BTN_NEXT,
                        i_bitmap: 0,
                        h_icon: IC_NEXT.load(Ordering::Relaxed),
                        sz_tip: tip("Next"),
                        dw_flags: THBF_NOBACKGROUND,
                    },
                ];
                if !upd && !ADDED.load(Ordering::Relaxed) {
                    if (vt.add_btns)(tb, hwnd, 3, btns.as_ptr()) >= 0 {
                        ADDED.store(true, Ordering::Relaxed);
                    }
                } else if ADDED.load(Ordering::Relaxed) {
                    let _ = (vt.upd_btns)(tb, hwnd, 3, btns.as_ptr());
                }
            }
            let _ = (vt.release)(tb);
        }

        // Destroy replaced HICON handles only after taskbar buttons now point to the new handles
        for old in old_icons {
            if old != 0 {
                let _ = DestroyIcon(old);
            }
        }
    }

    unsafe extern "system" fn wnd_proc(h: isize, m: u32, w: usize, l: isize) -> isize {
        if let Some(&tbm) = TB_MSG.get() {
            if tbm != 0 && m == tbm {
                ADDED.store(false, Ordering::Relaxed);
                enable_iconic_thumbnail(h);
                apply(h, false);
            }
        }
        if m == WM_DWMSENDICONICTHUMBNAIL {
            let max_w = ((l >> 16) & 0xFFFF) as i32;
            let max_h = (l & 0xFFFF) as i32;
            send_iconic_thumbnail(h, max_w, max_h);
            return 0;
        }
        if m == WM_DWMSENDICONICLIVEPREVIEWBITMAP {
            return 0;
        }
        if m == WM_APP_INIT {
            enable_iconic_thumbnail(h);
            if !ADDED.load(Ordering::Relaxed) {
                apply(h, false);
            }
            return 0;
        }
        if m == WM_APP_SYNC {
            apply(h, ADDED.load(Ordering::Relaxed));
            let _ = DwmInvalidateIconicBitmaps(h);
            return 0;
        }
        if m == WM_APP_THEME {
            apply(h, ADDED.load(Ordering::Relaxed));
            let _ = DwmInvalidateIconicBitmaps(h);
            return 0;
        }
        if m == WM_COMMAND && (((w >> 16) & 0xFFFF) as u32) == THBN_CLICKED {
            if let Some(app) = APP.get() {
                let act = match (w & 0xFFFF) as u32 {
                    BTN_PREV => "prev",
                    BTN_PLAY_PAUSE => "toggle",
                    BTN_NEXT => "next",
                    _ => "",
                };
                if !act.is_empty() {
                    let _ = app.emit("taskbar-media-control", act);
                }
            }
            return 0;
        }
        let prev = ORIG_WNDPROC.load(Ordering::Relaxed);
        if prev != 0 {
            CallWindowProcW(prev, h, m, w, l)
        } else {
            DefWindowProcW(h, m, w, l)
        }
    }

    pub fn init(app: &AppHandle, initial_theme: ThemeMode) {
        let _ = APP.set(app.clone());
        THEME_ID.store(theme_to_id(initial_theme), Ordering::Relaxed);
        let Some(win) = app.get_webview_window("main").or_else(|| app.webview_windows().values().next().cloned()) else {
            return;
        };
        let Ok(raw) = win.hwnd() else { return };
        let hwnd: isize = unsafe { std::mem::transmute_copy(&raw) };
        if hwnd == 0 {
            return;
        }
        MAIN_HWND.store(hwnd, Ordering::Relaxed);
        unsafe {
            let name: Vec<u16> = "TaskbarButtonCreated\0".encode_utf16().collect();
            let _ = TB_MSG.set(RegisterWindowMessageW(name.as_ptr()));
            let prev = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, wnd_proc as WndProc as usize as isize);
            if prev != 0 {
                ORIG_WNDPROC.store(prev, Ordering::Relaxed);
            }
            enable_iconic_thumbnail(hwnd);
            apply(hwnd, false);
        }
        std::thread::spawn(move || {
            for ms in [300u64, 900, 2200] {
                std::thread::sleep(std::time::Duration::from_millis(ms));
                if ADDED.load(Ordering::Relaxed) {
                    break;
                }
                unsafe {
                    let _ = PostMessageW(hwnd, WM_APP_INIT, 0, 0);
                }
            }
        });
    }

    pub fn set_playing(playing: bool) {
        let prev = IS_PLAYING.swap(playing, Ordering::Relaxed);
        let hwnd = MAIN_HWND.load(Ordering::Relaxed);
        if hwnd != 0 && (prev != playing || !ADDED.load(Ordering::Relaxed)) {
            unsafe {
                let _ = PostMessageW(hwnd, WM_APP_SYNC, usize::from(playing), 0);
            }
        }
    }

    pub fn set_theme(theme: ThemeMode) {
        let next_id = theme_to_id(theme);
        let prev_id = THEME_ID.swap(next_id, Ordering::Relaxed);
        let hwnd = MAIN_HWND.load(Ordering::Relaxed);
        if hwnd != 0 && prev_id != next_id {
            unsafe {
                let _ = PostMessageW(hwnd, WM_APP_THEME, usize::from(next_id), 0);
            }
        }
    }
}

pub fn init_taskbar_controls(app: &AppHandle, initial_theme: ThemeMode) {
    #[cfg(target_os = "windows")]
    win_impl::init(app, initial_theme);
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, initial_theme);
    }
}

pub fn set_playing_state(playing: bool) {
    #[cfg(target_os = "windows")]
    win_impl::set_playing(playing);
    #[cfg(not(target_os = "windows"))]
    let _ = playing;
}

pub fn set_theme(theme: ThemeMode) {
    #[cfg(target_os = "windows")]
    win_impl::set_theme(theme);
    #[cfg(not(target_os = "windows"))]
    let _ = theme;
}