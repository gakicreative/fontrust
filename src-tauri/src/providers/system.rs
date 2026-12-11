use crate::models::{SystemFontFamily, SystemFontOrigin, SystemFontStyle, SystemFontsResponse};
use std::collections::{BTreeMap, HashSet};
use std::sync::OnceLock;

#[cfg(windows)]
static STATIC_OS_FAMILIES: OnceLock<(HashSet<String>, HashSet<String>)> = OnceLock::new();

#[cfg(windows)]
fn get_static_os_families() -> &'static (HashSet<String>, HashSet<String>) {
    STATIC_OS_FAMILIES.get_or_init(|| {
        use std::path::PathBuf;

        let mut win_set = HashSet::new();
        let win_fonts = PathBuf::from(
            std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string()),
        )
        .join("Fonts");
        if win_fonts.is_dir() {
            for face in crate::parser::scan_folder(&win_fonts) {
                win_set.insert(face.family.to_lowercase());
            }
        }

        let mut user_set = HashSet::new();
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let user_fonts = PathBuf::from(local_app)
                .join("Microsoft")
                .join("Windows")
                .join("Fonts");
            if user_fonts.is_dir() {
                for entry in walkdir::WalkDir::new(&user_fonts)
                    .follow_links(false)
                    .into_iter()
                    .filter_map(|e| e.ok())
                {
                    if !entry.file_type().is_file() {
                        continue;
                    }
                    let path = entry.path();
                    let is_fontrust_staged = path
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.to_ascii_lowercase().starts_with("fontrust_"))
                        .unwrap_or(false);
                    if is_fontrust_staged || !crate::parser::is_supported_font_path(path) {
                        continue;
                    }
                    if let Ok(faces) = crate::parser::parse_font_file(path, "") {
                        for face in faces {
                            user_set.insert(face.family.to_lowercase());
                        }
                    }
                }
            }
        }

        (win_set, user_set)
    })
}

#[cfg(windows)]
pub fn enumerate_system_fonts(fontrust_active_families: &HashSet<String>) -> SystemFontsResponse {
    use windows_sys::Win32::Foundation::LPARAM;
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, EnumFontFamiliesExW, DEFAULT_CHARSET, ENUMLOGFONTEXW,
        FONTENUMPROCW, LOGFONTW, TEXTMETRICW,
    };

    struct CollectedRaw {
        family: String,
        full_name: String,
        style_name: String,
        weight: u16,
        is_italic: bool,
    }

    fn utf16_cstr(slice: &[u16]) -> String {
        let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        String::from_utf16_lossy(&slice[..len]).trim().to_string()
    }

    unsafe extern "system" fn enum_proc(
        lpelfe: *const LOGFONTW,
        _lpntme: *const TEXTMETRICW,
        _font_type: u32,
        lparam: LPARAM,
    ) -> i32 {
        if lpelfe.is_null() || lparam == 0 {
            return 1;
        }
        let ex = &*(lpelfe as *const ENUMLOGFONTEXW);
        let family = utf16_cstr(&ex.elfLogFont.lfFaceName);
        if family.is_empty() || family.starts_with('@') {
            return 1;
        }
        let full_name = utf16_cstr(&ex.elfFullName);
        let style_name = utf16_cstr(&ex.elfStyle);
        let weight = (ex.elfLogFont.lfWeight.clamp(100, 950)) as u16;
        let is_italic = ex.elfLogFont.lfItalic != 0;

        let out = &mut *(lparam as *mut Vec<CollectedRaw>);
        let resolved_full = if full_name.is_empty() {
            format!("{family} {style_name}").trim().to_string()
        } else {
            full_name
        };
        let resolved_style = if style_name.is_empty() {
            "Regular".to_string()
        } else {
            style_name
        };
        out.push(CollectedRaw {
            family,
            full_name: resolved_full,
            style_name: resolved_style,
            weight,
            is_italic,
        });
        1
    }

    let mut collected: Vec<CollectedRaw> = Vec::new();
    unsafe {
        let hdc = CreateCompatibleDC(std::ptr::null_mut());
        if !hdc.is_null() {
            let mut lf: LOGFONTW = std::mem::zeroed();
            lf.lfCharSet = DEFAULT_CHARSET as u8;
            lf.lfFaceName[0] = 0;

            let callback: FONTENUMPROCW = Some(enum_proc);
            EnumFontFamiliesExW(
                hdc,
                &lf,
                callback,
                (&mut collected as *mut Vec<CollectedRaw>) as LPARAM,
                0,
            );
            DeleteDC(hdc);
        }
    }

    let (win_families, user_families) = get_static_os_families();

    // Group and deduplicate styles per family.
    let mut by_family: BTreeMap<String, (String, Vec<SystemFontStyle>)> = BTreeMap::new();
    let mut seen_styles: HashSet<(String, u16, bool, String)> = HashSet::new();

    for item in collected {
        let fam_key = item.family.to_lowercase();
        let dedup_key = (
            fam_key.clone(),
            item.weight,
            item.is_italic,
            item.style_name.to_lowercase(),
        );
        if !seen_styles.insert(dedup_key) {
            continue;
        }
        let entry = by_family
            .entry(fam_key)
            .or_insert_with(|| (item.family.clone(), Vec::new()));
        entry.1.push(SystemFontStyle {
            full_name: item.full_name,
            style_name: item.style_name,
            weight: item.weight,
            is_italic: item.is_italic,
        });
    }

    let mut total_faces = 0_usize;
    let mut creative_cloud_count = 0_usize;
    let mut families = Vec::with_capacity(by_family.len());

    for (fam_key, (family, mut styles)) in by_family {
        styles.sort_by(|a, b| {
            a.weight
                .cmp(&b.weight)
                .then(a.is_italic.cmp(&b.is_italic))
                .then(a.style_name.cmp(&b.style_name))
        });
        total_faces += styles.len();

        let managed_by_fontrust = fontrust_active_families.contains(&fam_key);
        let origin = if win_families.contains(&fam_key) {
            SystemFontOrigin::Windows
        } else if user_families.contains(&fam_key) {
            SystemFontOrigin::User
        } else {
            if !managed_by_fontrust {
                creative_cloud_count += 1;
            }
            SystemFontOrigin::CreativeCloud
        };

        families.push(SystemFontFamily {
            family,
            styles,
            origin,
            managed_by_fontrust,
        });
    }

    SystemFontsResponse {
        families,
        total_faces,
        creative_cloud_count,
    }
}

#[cfg(not(windows))]
pub fn enumerate_system_fonts(_fontrust_active_families: &HashSet<String>) -> SystemFontsResponse {
    SystemFontsResponse {
        families: Vec::new(),
        total_faces: 0,
        creative_cloud_count: 0,
    }
}

/// Spawns a lightweight hidden top-level Win32 message window to receive
/// `WM_FONTCHANGE` broadcasts when external apps (like Adobe Creative Cloud)
/// activate or deactivate fonts in the current Windows session.
#[cfg(windows)]
pub fn start_font_change_listener<F>(on_external_change: F)
where
    F: Fn() + Send + 'static,
{
    use crate::activator::FontActivator;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
        SetWindowLongPtrW, GetWindowLongPtrW, TranslateMessage, GWLP_USERDATA, MSG, WM_FONTCHANGE,
        WNDCLASSW,
    };

    struct ListenerState {
        callback: Box<dyn Fn() + Send>,
        pending_generation: u64,
        last_trigger: Instant,
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_FONTCHANGE {
            // Ignore FontRust's own broadcasts to prevent self-refresh loops.
            if FontActivator::ms_since_last_self_broadcast() > 1200 {
                let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const Mutex<ListenerState>;
                if !ptr.is_null() {
                    if let Ok(mut guard) = (*ptr).lock() {
                        guard.pending_generation += 1;
                        guard.last_trigger = Instant::now();
                        let target_gen = guard.pending_generation;
                        let shared_ptr = ptr as usize;
                        // Debounce multiple rapid WM_FONTCHANGE events from Creative Cloud.
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(500));
                            let mutex_ref = &*(shared_ptr as *const Mutex<ListenerState>);
                            if let Ok(g) = mutex_ref.lock() {
                                if g.pending_generation == target_gen {
                                    (g.callback)();
                                }
                            }
                        });
                    }
                }
            }
            return 0;
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    let _ = std::thread::Builder::new()
        .name("fontrust-wm-fontchange".to_string())
        .spawn(move || unsafe {
            let instance = GetModuleHandleW(std::ptr::null());
            let class_name: Vec<u16> = "FontRustFontChangeListener\0".encode_utf16().collect();
            let window_title: Vec<u16> = "FontRustFontChange\0".encode_utf16().collect();

            let mut wc: WNDCLASSW = std::mem::zeroed();
            wc.lpfnWndProc = Some(wnd_proc);
            wc.hInstance = instance;
            wc.lpszClassName = class_name.as_ptr();

            RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                window_title.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                instance,
                std::ptr::null(),
            );
            if hwnd.is_null() {
                return;
            }

            let state = Arc::new(Mutex::new(ListenerState {
                callback: Box::new(on_external_change),
                pending_generation: 0,
                last_trigger: Instant::now(),
            }));
            let raw_ptr = Arc::into_raw(state);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, raw_ptr as isize);

            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
}

#[cfg(not(windows))]
pub fn start_font_change_listener<F>(_on_external_change: F)
where
    F: Fn() + Send + 'static,
{
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn enumerates_windows_system_fonts() {
        let active = HashSet::new();
        let res = enumerate_system_fonts(&active);
        assert!(
            !res.families.is_empty(),
            "expected at least one Windows system font family"
        );
        assert!(res.total_faces >= res.families.len());
    }
}
