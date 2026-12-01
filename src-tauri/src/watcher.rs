use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub struct FolderWatcher {
    debouncer: Debouncer<RecommendedWatcher>,
}

impl FolderWatcher {
    pub fn new<F>(debounce_ms: u64, mut on_paths: F) -> Result<Self, String>
    where
        F: FnMut(Vec<PathBuf>) + Send + 'static,
    {
        let debouncer = new_debouncer(
            Duration::from_millis(debounce_ms),
            move |result: DebounceEventResult| {
                if let Ok(events) = result {
                    if !events.is_empty() {
                        let paths: Vec<PathBuf> = events.into_iter().map(|e| e.path).collect();
                        on_paths(paths);
                    }
                }
            },
        )
        .map_err(|e| format!("Failed to initialize filesystem watcher: {e}"))?;

        Ok(Self { debouncer })
    }

    pub fn watch(&mut self, path: &Path) -> Result<(), String> {
        self.debouncer
            .watcher()
            .watch(path, RecursiveMode::Recursive)
            .map_err(|e| format!("Failed to watch {}: {e}", path.display()))
    }

    pub fn unwatch(&mut self, path: &Path) -> Result<(), String> {
        self.debouncer
            .watcher()
            .unwatch(path)
            .map_err(|e| format!("Failed to unwatch {}: {e}", path.display()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::mpsc;

    #[test]
    fn detects_file_create_modify_and_delete() {
        let dir = tempfile::tempdir().unwrap();
        let (tx, rx) = mpsc::channel::<Vec<PathBuf>>();

        let mut watcher = FolderWatcher::new(150, move |paths| {
            let _ = tx.send(paths);
        })
        .expect("watcher should initialize");
        watcher.watch(dir.path()).expect("watch should succeed");

        let font_file = dir.path().join("sample.ttf");
        fs::write(&font_file, b"v1").unwrap();

        let created = rx
            .recv_timeout(Duration::from_secs(3))
            .expect("should observe file creation");
        assert!(created.iter().any(|p| p.ends_with("sample.ttf")));

        fs::write(&font_file, b"v2-modified").unwrap();
        let modified = rx
            .recv_timeout(Duration::from_secs(3))
            .expect("should observe file modification");
        assert!(modified.iter().any(|p| p.ends_with("sample.ttf")));

        fs::remove_file(&font_file).unwrap();
        let removed = rx
            .recv_timeout(Duration::from_secs(3))
            .expect("should observe file deletion");
        assert!(removed.iter().any(|p| p.ends_with("sample.ttf")));
    }
}
