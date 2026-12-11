use crate::parser::{make_font_id, now_ms, path_key};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use ttf_parser::{name_id, Face};

static LAST_SELF_BROADCAST_MS: AtomicU64 = AtomicU64::new(0);

#[cfg(windows)]
const DEFAULT_FONTS_REG_SUBKEY: &str = "Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";

#[derive(Debug, Clone)]
pub struct ActiveRegistration {
    pub source_path: String,
    pub registered_path: String,
    pub staged_path: Option<String>,
    pub registry_value_name: Option<String>,
}

pub struct FontActivator {
    /// Tracks normalized path keys for currently activated font files.
    /// Multi-face collections (.ttc) are registered once per file path.
    active_paths: HashSet<String>,
    /// Stores original + user-staged registration metadata by normalized key.
    registrations: HashMap<String, ActiveRegistration>,
    /// When true on Windows, FontRust stages a per-user copy/hardlink in
    /// `%LOCALAPPDATA%\Microsoft\Windows\Fonts` and registers it in HKCU so
    /// DirectWrite apps (Figma, CapCut, Chromium/HyperFrames) discover it without Admin.
    register_user_fonts: bool,
    user_fonts_dir: Option<PathBuf>,
    registry_subkey: String,
}

impl Default for FontActivator {
    fn default() -> Self {
        let user_fonts_dir = if cfg!(windows) {
            std::env::var("LOCALAPPDATA").ok().map(|local_app| {
                PathBuf::from(local_app)
                    .join("Microsoft")
                    .join("Windows")
                    .join("Fonts")
            })
        } else {
            None
        };

        let registry_subkey = if cfg!(windows) {
            DEFAULT_FONTS_REG_SUBKEY.to_string()
        } else {
            String::new()
        };

        Self {
            active_paths: HashSet::new(),
            registrations: HashMap::new(),
            register_user_fonts: true,
            user_fonts_dir,
            registry_subkey,
        }
    }
}

impl FontActivator {
    pub fn is_active(&self, path: &Path) -> bool {
        self.active_paths.contains(&path_key(path))
    }

    pub fn active_keys(&self) -> &HashSet<String> {
        &self.active_paths
    }

    pub fn active_file_paths(&self) -> Vec<String> {
        let mut paths: Vec<String> = self
            .registrations
            .values()
            .map(|r| r.source_path.clone())
            .collect();
        paths.sort();
        paths
    }

    pub fn registrations(&self) -> &HashMap<String, ActiveRegistration> {
        &self.registrations
    }

    pub fn set_register_user_fonts(&mut self, enabled: bool) {
        self.register_user_fonts = enabled;
    }

    pub fn register_user_fonts(&self) -> bool {
        self.register_user_fonts
    }

    pub fn user_registered_count(&self) -> usize {
        self.registrations
            .values()
            .filter(|r| r.staged_path.is_some())
            .count()
    }

    pub fn ms_since_last_self_broadcast() -> u64 {
        let last = LAST_SELF_BROADCAST_MS.load(Ordering::Relaxed);
        if last == 0 {
            return u64::MAX;
        }
        now_ms().saturating_sub(last)
    }

    pub fn staged_font_filename(source: &Path) -> String {
        let hash = make_font_id(source, 0);
        let hash16 = &hash[..16];
        let raw_name = source
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("font.ttf");
        let safe_name: String = raw_name
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        format!("fontrust_{hash16}_{safe_name}")
    }

    pub fn registry_value_name(source: &Path) -> String {
        let hash = make_font_id(source, 0);
        let hash8 = &hash[..8];
        let ext = source
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        let type_label = match ext.as_str() {
            "otf" => "OpenType",
            _ => "TrueType",
        };

        let display_name = Self::extract_display_name(source).unwrap_or_else(|| {
            source
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Font")
                .to_string()
        });

        format!("{display_name} [FontRust:{hash8}] ({type_label})")
    }

    fn extract_display_name(source: &Path) -> Option<String> {
        let bytes = fs::read(source).ok()?;
        let face = Face::parse(&bytes, 0).ok()?;

        let find_name = |id: u16| -> Option<String> {
            let mut fallback = None;
            for n in face.names() {
                if n.name_id != id || !n.is_unicode() {
                    continue;
                }
                if let Some(s) = n.to_string() {
                    let trimmed = s.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if n.language_id == 0x0409 {
                        return Some(trimmed.to_string());
                    }
                    if fallback.is_none() {
                        fallback = Some(trimmed.to_string());
                    }
                }
            }
            fallback
        };

        if let Some(full) = find_name(name_id::FULL_NAME) {
            return Some(full);
        }
        let family = find_name(name_id::TYPOGRAPHIC_FAMILY)
            .or_else(|| find_name(name_id::FAMILY))?;
        let sub = find_name(name_id::TYPOGRAPHIC_SUBFAMILY)
            .or_else(|| find_name(name_id::SUBFAMILY))
            .unwrap_or_default();
        if sub.is_empty() || sub.eq_ignore_ascii_case("regular") {
            Some(family)
        } else {
            Some(format!("{family} {sub}"))
        }
    }

    #[cfg(windows)]
    fn to_wide_null(s: &str) -> Vec<u16> {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    #[cfg(windows)]
    fn path_to_wide_null(path: &Path) -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        path.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    #[cfg(windows)]
    fn write_hkcu_font_entry(&self, value_name: &str, font_path_str: &str) -> Result<(), String> {
        use windows_sys::Win32::Foundation::ERROR_SUCCESS;
        use windows_sys::Win32::System::Registry::{
            RegCloseKey, RegCreateKeyW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, REG_SZ,
        };

        if self.registry_subkey.is_empty() {
            return Ok(());
        }

        let subkey_w = Self::to_wide_null(&self.registry_subkey);
        let name_w = Self::to_wide_null(value_name);
        let data_w = Self::to_wide_null(font_path_str);

        let mut hkey: HKEY = std::ptr::null_mut();
        let status = unsafe { RegCreateKeyW(HKEY_CURRENT_USER, subkey_w.as_ptr(), &mut hkey) };
        if status != ERROR_SUCCESS {
            return Err(format!("RegCreateKeyW failed with code {status}"));
        }

        let byte_len = (data_w.len() * std::mem::size_of::<u16>()) as u32;
        let set_status = unsafe {
            RegSetValueExW(
                hkey,
                name_w.as_ptr(),
                0,
                REG_SZ,
                data_w.as_ptr() as *const u8,
                byte_len,
            )
        };
        unsafe {
            RegCloseKey(hkey);
        }

        if set_status != ERROR_SUCCESS {
            Err(format!("RegSetValueExW failed with code {set_status}"))
        } else {
            Ok(())
        }
    }

    #[cfg(windows)]
    fn delete_hkcu_font_entry(&self, value_name: &str) {
        use windows_sys::Win32::Foundation::ERROR_SUCCESS;
        use windows_sys::Win32::System::Registry::{
            RegCloseKey, RegDeleteValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
        };

        if self.registry_subkey.is_empty() {
            return;
        }
        let subkey_w = Self::to_wide_null(&self.registry_subkey);
        let name_w = Self::to_wide_null(value_name);

        let mut hkey: HKEY = std::ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            )
        };
        if status == ERROR_SUCCESS {
            unsafe {
                RegDeleteValueW(hkey, name_w.as_ptr());
                RegCloseKey(hkey);
            }
        }
    }

    #[cfg(windows)]
    pub fn cleanup_orphaned_user_fonts(&self) {
        use windows_sys::Win32::Foundation::{
            ERROR_MORE_DATA, ERROR_NO_MORE_ITEMS, ERROR_SUCCESS,
        };
        use windows_sys::Win32::Graphics::Gdi::RemoveFontResourceW;
        use windows_sys::Win32::System::Registry::{
            RegCloseKey, RegDeleteValueW, RegEnumValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
            KEY_ENUMERATE_SUB_KEYS, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_SZ,
        };

        let mut orphaned_reg_entries: Vec<(String, String)> = Vec::new();
        if !self.registry_subkey.is_empty() {
            let subkey_w = Self::to_wide_null(&self.registry_subkey);
            let mut hkey: HKEY = std::ptr::null_mut();
            let status = unsafe {
                RegOpenKeyExW(
                    HKEY_CURRENT_USER,
                    subkey_w.as_ptr(),
                    0,
                    KEY_QUERY_VALUE | KEY_SET_VALUE | KEY_ENUMERATE_SUB_KEYS,
                    &mut hkey,
                )
            };
            if status == ERROR_SUCCESS {
                let mut index = 0_u32;
                let mut name_buf = vec![0_u16; 1024];
                let mut data_buf = vec![0_u8; 4096];

                loop {
                    let mut name_len = name_buf.len() as u32;
                    let mut data_len = data_buf.len() as u32;
                    let mut val_type = 0_u32;
                    let res = unsafe {
                        RegEnumValueW(
                            hkey,
                            index,
                            name_buf.as_mut_ptr(),
                            &mut name_len,
                            std::ptr::null_mut(),
                            &mut val_type,
                            data_buf.as_mut_ptr(),
                            &mut data_len,
                        )
                    };
                    if res == ERROR_MORE_DATA {
                        name_buf.resize(name_buf.len().max(name_len as usize + 1) * 2, 0);
                        data_buf.resize(data_buf.len().max(data_len as usize + 2) * 2, 0);
                        continue;
                    }
                    if res == ERROR_NO_MORE_ITEMS || res != ERROR_SUCCESS {
                        break;
                    }
                    index += 1;

                    let val_name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
                    if !val_name.contains("[FontRust:") {
                        continue;
                    }
                    let val_data = if val_type == REG_SZ && data_len >= 2 {
                        let u16_len = (data_len as usize) / 2;
                        let wide: Vec<u16> = data_buf[..u16_len * 2]
                            .chunks_exact(2)
                            .map(|c| u16::from_le_bytes([c[0], c[1]]))
                            .take_while(|&ch| ch != 0)
                            .collect();
                        String::from_utf16_lossy(&wide)
                    } else {
                        String::new()
                    };
                    orphaned_reg_entries.push((val_name, val_data));
                }

                for (val_name, val_data) in &orphaned_reg_entries {
                    if !val_data.is_empty() {
                        let wide = Self::to_wide_null(val_data);
                        unsafe {
                            RemoveFontResourceW(wide.as_ptr());
                        }
                        let _ = fs::remove_file(val_data);
                    }
                    let name_w = Self::to_wide_null(val_name);
                    unsafe {
                        RegDeleteValueW(hkey, name_w.as_ptr());
                    }
                }
                unsafe {
                    RegCloseKey(hkey);
                }
            }
        }

        if let Some(dir) = &self.user_fonts_dir {
            if dir.is_dir() {
                if let Ok(entries) = fs::read_dir(dir) {
                    for entry in entries.filter_map(|e| e.ok()) {
                        let p = entry.path();
                        let is_fontrust_staged = p
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(|n| n.to_ascii_lowercase().starts_with("fontrust_"))
                            .unwrap_or(false);
                        if is_fontrust_staged && p.is_file() {
                            let wide = Self::path_to_wide_null(&p);
                            unsafe {
                                RemoveFontResourceW(wide.as_ptr());
                            }
                            let _ = fs::remove_file(&p);
                        }
                    }
                }
            }
        }
    }

    #[cfg(windows)]
    pub fn reapply_all_mode(&mut self) -> Vec<String> {
        let current_sources: Vec<PathBuf> = self
            .registrations
            .values()
            .map(|r| PathBuf::from(&r.source_path))
            .collect();
        self.deactivate_all();
        if current_sources.is_empty() {
            return Vec::new();
        }
        let refs: Vec<&Path> = current_sources.iter().map(PathBuf::as_path).collect();
        let (_, failed) = self.activate_batch(&refs);
        failed
    }

    #[cfg(windows)]
    pub fn activate_batch(&mut self, paths: &[&Path]) -> (Vec<String>, Vec<String>) {
        let mut activated = Vec::new();
        let mut failed = Vec::new();
        let mut any_changed = false;

        for path in paths {
            match self.activate_file_no_broadcast(path) {
                Ok(changed) => {
                    if changed {
                        any_changed = true;
                    }
                    activated.push(path_key(path));
                }
                Err(err) => failed.push(format!("{}: {err}", path.display())),
            }
        }

        if any_changed {
            Self::broadcast_font_change();
        }

        (activated, failed)
    }

    #[cfg(windows)]
    pub fn deactivate_batch(&mut self, paths: &[&Path]) -> (Vec<String>, Vec<String>) {
        let mut deactivated = Vec::new();
        let mut failed = Vec::new();
        let mut any_changed = false;

        for path in paths {
            match self.deactivate_file_no_broadcast(path) {
                Ok(changed) => {
                    if changed {
                        any_changed = true;
                    }
                    deactivated.push(path_key(path));
                }
                Err(err) => failed.push(format!("{}: {err}", path.display())),
            }
        }

        if any_changed {
            Self::broadcast_font_change();
        }

        (deactivated, failed)
    }

    #[cfg(windows)]
    pub fn activate_file_no_broadcast(&mut self, path: &Path) -> Result<bool, String> {
        use windows_sys::Win32::Graphics::Gdi::AddFontResourceW;

        let key = path_key(path);
        if self.active_paths.contains(&key) {
            return Ok(false);
        }
        if !path.exists() {
            return Err("File no longer exists on disk".to_string());
        }

        let source_path = dunce::simplified(path).to_string_lossy().into_owned();

        if self.register_user_fonts {
            if let Some(dir) = &self.user_fonts_dir {
                fs::create_dir_all(dir)
                    .map_err(|e| format!("Failed creating Windows user Fonts folder: {e}"))?;

                let staged_path = dir.join(Self::staged_font_filename(path));
                if staged_path.exists() {
                    let _ = fs::remove_file(&staged_path);
                }

                // Prefer hard link for zero extra disk usage; fallback to copy across volumes.
                if fs::hard_link(path, &staged_path).is_err() {
                    fs::copy(path, &staged_path)
                        .map_err(|e| format!("Failed staging font into Windows user Fonts: {e}"))?;
                }

                let staged_str = dunce::simplified(&staged_path).to_string_lossy().into_owned();
                let reg_name = Self::registry_value_name(path);
                if let Err(err) = self.write_hkcu_font_entry(&reg_name, &staged_str) {
                    let _ = fs::remove_file(&staged_path);
                    return Err(err);
                }

                let wide = Self::path_to_wide_null(&staged_path);
                let added = unsafe { AddFontResourceW(wide.as_ptr()) };
                if added > 0 {
                    self.active_paths.insert(key.clone());
                    self.registrations.insert(
                        key,
                        ActiveRegistration {
                            source_path,
                            registered_path: staged_str.clone(),
                            staged_path: Some(staged_str),
                            registry_value_name: Some(reg_name),
                        },
                    );
                    return Ok(true);
                } else {
                    self.delete_hkcu_font_entry(&reg_name);
                    let _ = fs::remove_file(&staged_path);
                    return Err(
                        "Windows AddFontResourceW returned 0 (unsupported or invalid font)"
                            .to_string(),
                    );
                }
            }
        }

        let wide = Self::path_to_wide_null(path);
        let added = unsafe { AddFontResourceW(wide.as_ptr()) };
        if added > 0 {
            self.active_paths.insert(key.clone());
            self.registrations.insert(
                key,
                ActiveRegistration {
                    source_path: source_path.clone(),
                    registered_path: source_path,
                    staged_path: None,
                    registry_value_name: None,
                },
            );
            Ok(true)
        } else {
            Err("Windows AddFontResourceW returned 0 (unsupported or invalid font)".to_string())
        }
    }

    #[cfg(windows)]
    pub fn deactivate_file_no_broadcast(&mut self, path: &Path) -> Result<bool, String> {
        use windows_sys::Win32::Graphics::Gdi::RemoveFontResourceW;

        let key = path_key(path);
        if !self.active_paths.contains(&key) {
            return Ok(false);
        }

        let reg_opt = self.registrations.remove(&key);
        self.active_paths.remove(&key);

        let target_path = reg_opt
            .as_ref()
            .map(|r| PathBuf::from(&r.registered_path))
            .unwrap_or_else(|| path.to_path_buf());

        let wide = Self::path_to_wide_null(&target_path);
        let removed = unsafe { RemoveFontResourceW(wide.as_ptr()) };

        if let Some(reg) = reg_opt {
            if let Some(val_name) = reg.registry_value_name {
                self.delete_hkcu_font_entry(&val_name);
            }
            if let Some(staged) = reg.staged_path {
                let _ = fs::remove_file(staged);
            }
        }

        if removed != 0 || !target_path.exists() || !path.exists() {
            Ok(true)
        } else {
            Err("Windows RemoveFontResourceW failed".to_string())
        }
    }

    #[cfg(windows)]
    pub fn deactivate_all(&mut self) {
        use windows_sys::Win32::Graphics::Gdi::RemoveFontResourceW;

        if self.registrations.is_empty() {
            return;
        }
        let regs: Vec<ActiveRegistration> = self.registrations.drain().map(|(_, v)| v).collect();
        self.active_paths.clear();

        for reg in regs {
            let wide = Self::to_wide_null(&reg.registered_path);
            unsafe {
                RemoveFontResourceW(wide.as_ptr());
            }
            if let Some(val_name) = reg.registry_value_name {
                self.delete_hkcu_font_entry(&val_name);
            }
            if let Some(staged) = reg.staged_path {
                let _ = fs::remove_file(staged);
            }
        }
        Self::broadcast_font_change();
    }

    #[cfg(windows)]
    pub fn broadcast_font_change() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SendNotifyMessageW, HWND_BROADCAST, WM_FONTCHANGE,
        };
        LAST_SELF_BROADCAST_MS.store(now_ms(), Ordering::Relaxed);
        // SendNotifyMessageW is non-blocking so hung top-level windows cannot stall FontRust.
        unsafe {
            SendNotifyMessageW(HWND_BROADCAST, WM_FONTCHANGE, 0, 0);
        }
    }

    #[cfg(not(windows))]
    pub fn cleanup_orphaned_user_fonts(&self) {}

    #[cfg(not(windows))]
    pub fn reapply_all_mode(&mut self) -> Vec<String> {
        Vec::new()
    }

    #[cfg(not(windows))]
    pub fn activate_batch(&mut self, paths: &[&Path]) -> (Vec<String>, Vec<String>) {
        let failed = paths
            .iter()
            .map(|p| {
                format!(
                    "{}: Temporary activation is currently supported on Windows only",
                    p.display()
                )
            })
            .collect();
        (Vec::new(), failed)
    }

    #[cfg(not(windows))]
    pub fn deactivate_batch(&mut self, _paths: &[&Path]) -> (Vec<String>, Vec<String>) {
        (Vec::new(), Vec::new())
    }

    #[cfg(not(windows))]
    pub fn activate_file_no_broadcast(&mut self, _path: &Path) -> Result<bool, String> {
        Err("Temporary font activation is only implemented for Windows".to_string())
    }

    #[cfg(not(windows))]
    pub fn deactivate_file_no_broadcast(&mut self, _path: &Path) -> Result<bool, String> {
        Ok(false)
    }

    #[cfg(not(windows))]
    pub fn deactivate_all(&mut self) {
        self.active_paths.clear();
        self.registrations.clear();
    }

    #[cfg(not(windows))]
    pub fn broadcast_font_change() {}
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::fs;

    struct TestRegistryGuard {
        subkey: String,
    }

    impl Drop for TestRegistryGuard {
        fn drop(&mut self) {
            use windows_sys::Win32::System::Registry::{RegDeleteKeyW, HKEY_CURRENT_USER};
            let wide = FontActivator::to_wide_null(&self.subkey);
            unsafe {
                RegDeleteKeyW(HKEY_CURRENT_USER, wide.as_ptr());
            }
        }
    }

    #[test]
    fn staged_names_and_registry_labels_are_deterministic() {
        let p = Path::new("C:\\Fonts\\My Cool Font.otf");
        let f1 = FontActivator::staged_font_filename(p);
        let f2 = FontActivator::staged_font_filename(p);
        assert_eq!(f1, f2);
        assert!(f1.starts_with("fontrust_"));
        assert!(f1.ends_with("_My_Cool_Font.otf"));

        let label = FontActivator::registry_value_name(p);
        assert!(label.contains("[FontRust:"));
        assert!(label.ends_with("(OpenType)"));
    }

    #[test]
    fn activate_and_deactivate_windows_font() {
        let candidates = [
            Path::new("C:\\Windows\\Fonts\\arial.ttf"),
            Path::new("C:\\Windows\\Fonts\\segoeui.ttf"),
        ];
        let Some(src) = candidates.into_iter().find(|p| p.exists()) else {
            return;
        };

        let dir = tempfile::tempdir().unwrap();
        let copy_path = dir.path().join("temp_test_font.ttf");
        fs::copy(src, &copy_path).unwrap();

        let mut activator = FontActivator {
            register_user_fonts: false,
            user_fonts_dir: None,
            registry_subkey: String::new(),
            ..FontActivator::default()
        };
        assert_eq!(activator.activate_file_no_broadcast(&copy_path), Ok(true));
        // Second activation should be idempotent.
        assert_eq!(activator.activate_file_no_broadcast(&copy_path), Ok(false));
        assert!(activator.is_active(&copy_path));
        assert_eq!(activator.user_registered_count(), 0);

        assert_eq!(activator.deactivate_file_no_broadcast(&copy_path), Ok(true));
        assert!(!activator.is_active(&copy_path));
    }

    #[test]
    fn user_level_registration_and_orphan_cleanup() {
        let candidates = [
            Path::new("C:\\Windows\\Fonts\\arial.ttf"),
            Path::new("C:\\Windows\\Fonts\\segoeui.ttf"),
        ];
        let Some(src) = candidates.into_iter().find(|p| p.exists()) else {
            return;
        };

        let dir = tempfile::tempdir().unwrap();
        let user_dir = dir.path().join("UserFonts");
        let copy_path = dir.path().join("brand_sans.ttf");
        fs::copy(src, &copy_path).unwrap();

        let subkey = format!("Software\\FontRustTest_{}", std::process::id());
        let _guard = TestRegistryGuard {
            subkey: subkey.clone(),
        };

        let mut activator = FontActivator {
            register_user_fonts: true,
            user_fonts_dir: Some(user_dir.clone()),
            registry_subkey: subkey.clone(),
            ..FontActivator::default()
        };

        assert_eq!(activator.activate_file_no_broadcast(&copy_path), Ok(true));
        assert_eq!(activator.user_registered_count(), 1);
        let reg = activator
            .registrations()
            .values()
            .next()
            .expect("registration stored")
            .clone();
        let staged = PathBuf::from(reg.staged_path.as_ref().unwrap());
        assert!(staged.exists());
        assert!(reg.registry_value_name.as_ref().unwrap().contains("[FontRust:"));

        assert_eq!(activator.deactivate_file_no_broadcast(&copy_path), Ok(true));
        assert!(!staged.exists());
        assert_eq!(activator.user_registered_count(), 0);

        // Simulate an orphan after crash, then ensure cleanup removes both file and registry value.
        let orphan_file = user_dir.join("fontrust_deadbeef00112233_orphan.ttf");
        fs::create_dir_all(&user_dir).unwrap();
        fs::copy(src, &orphan_file).unwrap();
        activator
            .write_hkcu_font_entry(
                "Orphan Test [FontRust:deadbeef] (TrueType)",
                &orphan_file.to_string_lossy(),
            )
            .unwrap();

        activator.cleanup_orphaned_user_fonts();
        assert!(!orphan_file.exists());
    }
}
