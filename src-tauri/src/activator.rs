use crate::parser::{now_ms, path_key};
use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

static LAST_SELF_BROADCAST_MS: AtomicU64 = AtomicU64::new(0);

#[derive(Default)]
pub struct FontActivator {
    /// Tracks normalized path keys for currently activated font files.
    /// Multi-face collections (.ttc) are registered once per file path.
    active_paths: HashSet<String>,
    /// Stores original paths by normalized key so deactivate_all can clean up accurately.
    key_to_path: std::collections::HashMap<String, String>,
}

impl FontActivator {
    pub fn is_active(&self, path: &Path) -> bool {
        self.active_paths.contains(&path_key(path))
    }

    pub fn active_keys(&self) -> &HashSet<String> {
        &self.active_paths
    }

    pub fn active_file_paths(&self) -> Vec<String> {
        let mut paths: Vec<String> = self.key_to_path.values().cloned().collect();
        paths.sort();
        paths
    }

    pub fn ms_since_last_self_broadcast() -> u64 {
        let last = LAST_SELF_BROADCAST_MS.load(Ordering::Relaxed);
        if last == 0 {
            return u64::MAX;
        }
        now_ms().saturating_sub(last)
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
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Graphics::Gdi::AddFontResourceW;

        let key = path_key(path);
        if self.active_paths.contains(&key) {
            return Ok(false);
        }
        if !path.exists() {
            return Err("File no longer exists on disk".to_string());
        }

        let wide: Vec<u16> = OsStr::new(path)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let added = unsafe { AddFontResourceW(wide.as_ptr()) };
        if added > 0 {
            self.active_paths.insert(key.clone());
            self.key_to_path
                .insert(key, dunce::simplified(path).to_string_lossy().into_owned());
            Ok(true)
        } else {
            Err("Windows AddFontResourceW returned 0 (unsupported or invalid font)".to_string())
        }
    }

    #[cfg(windows)]
    pub fn deactivate_file_no_broadcast(&mut self, path: &Path) -> Result<bool, String> {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Graphics::Gdi::RemoveFontResourceW;

        let key = path_key(path);
        if !self.active_paths.contains(&key) {
            return Ok(false);
        }

        let stored_path = self
            .key_to_path
            .get(&key)
            .map(String::as_str)
            .unwrap_or_default();
        let target = if stored_path.is_empty() {
            path.as_os_str()
        } else {
            OsStr::new(stored_path)
        };
        let wide: Vec<u16> = target.encode_wide().chain(std::iter::once(0)).collect();
        let removed = unsafe { RemoveFontResourceW(wide.as_ptr()) };

        // Remove from local tracking even if the file vanished from disk.
        self.active_paths.remove(&key);
        self.key_to_path.remove(&key);

        if removed != 0 || !path.exists() {
            Ok(true)
        } else {
            Err("Windows RemoveFontResourceW failed".to_string())
        }
    }

    #[cfg(windows)]
    pub fn deactivate_all(&mut self) {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Graphics::Gdi::RemoveFontResourceW;

        if self.key_to_path.is_empty() {
            return;
        }
        let paths: Vec<String> = self.key_to_path.values().cloned().collect();
        for p in paths {
            let wide: Vec<u16> = OsStr::new(&p)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            unsafe {
                RemoveFontResourceW(wide.as_ptr());
            }
        }
        self.active_paths.clear();
        self.key_to_path.clear();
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
        self.key_to_path.clear();
    }

    #[cfg(not(windows))]
    pub fn broadcast_font_change() {}
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::fs;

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

        let mut activator = FontActivator::default();
        assert_eq!(activator.activate_file_no_broadcast(&copy_path), Ok(true));
        // Second activation should be idempotent.
        assert_eq!(activator.activate_file_no_broadcast(&copy_path), Ok(false));
        assert!(activator.is_active(&copy_path));

        assert_eq!(activator.deactivate_file_no_broadcast(&copy_path), Ok(true));
        assert!(!activator.is_active(&copy_path));
    }
}
