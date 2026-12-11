use crate::activator::FontActivator;
use crate::models::{
    ActivationResult, AiBridgeStatus, AppSettings, FontCollection, FontFaceRecord, FontRef,
    LibrarySnapshot, PersistedConfig, WatchDeltaPayload, WatchedFolder,
};
use crate::parser::{
    is_supported_font_path, normalize_path, now_ms, parse_font_file_with_retry, path_key,
    scan_folder,
};
use crate::watcher::FolderWatcher;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;
use walkdir::WalkDir;

pub struct LibraryState {
    pub watched_folders: Vec<PathBuf>,
    pub fonts: HashMap<String, FontFaceRecord>,
    /// Maps normalized lowercase file path -> list of face IDs in `fonts`.
    pub file_to_ids: HashMap<String, Vec<String>>,
    pub activator: FontActivator,
    pub settings: AppSettings,
    pub favorites: Vec<FontRef>,
    pub collections: Vec<FontCollection>,
}

impl Default for LibraryState {
    fn default() -> Self {
        Self {
            watched_folders: Vec::new(),
            fonts: HashMap::new(),
            file_to_ids: HashMap::new(),
            activator: FontActivator::default(),
            settings: AppSettings::default(),
            favorites: Vec::new(),
            collections: Vec::new(),
        }
    }
}

impl LibraryState {
    pub fn folder_summaries(&self) -> Vec<WatchedFolder> {
        let mut counts: HashMap<String, (usize, usize)> = HashMap::new();
        for font in self.fonts.values() {
            let entry = counts
                .entry(path_key(Path::new(&font.folder_id)))
                .or_insert((0, 0));
            entry.0 += 1;
            if font.active {
                entry.1 += 1;
            }
        }

        self.watched_folders
            .iter()
            .map(|folder_path| {
                let id = folder_path.to_string_lossy().into_owned();
                let key = path_key(folder_path);
                let (font_count, active_count) = counts.get(&key).copied().unwrap_or((0, 0));
                let name = folder_path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| id.clone());
                WatchedFolder {
                    id: id.clone(),
                    path: id,
                    name,
                    exists: folder_path.is_dir(),
                    font_count,
                    active_count,
                }
            })
            .collect()
    }

    pub fn snapshot(&self) -> LibrarySnapshot {
        let mut fonts: Vec<FontFaceRecord> = self.fonts.values().cloned().collect();
        fonts.sort_by(|a, b| {
            a.family
                .to_lowercase()
                .cmp(&b.family.to_lowercase())
                .then(a.weight.cmp(&b.weight))
                .then(a.is_italic.cmp(&b.is_italic))
                .then(a.face_index.cmp(&b.face_index))
        });

        LibrarySnapshot {
            folders: self.folder_summaries(),
            fonts,
            settings: self.settings.clone(),
            favorites: self.favorites.clone(),
            collections: self.collections.clone(),
        }
    }

    pub fn to_persisted_config(&self, google_cache_dir: Option<&Path>) -> PersistedConfig {
        let mut active_file_paths = Vec::new();
        let mut active_google_files = Vec::new();

        for path_str in self.activator.active_file_paths() {
            if let Some(g_dir) = google_cache_dir {
                if Self::is_under_folder(Path::new(&path_str), g_dir) {
                    active_google_files.push(path_str);
                    continue;
                }
            }
            active_file_paths.push(path_str);
        }

        PersistedConfig {
            watched_folders: self
                .watched_folders
                .iter()
                .map(|p| p.to_string_lossy().into_owned())
                .collect(),
            active_file_paths,
            active_google_files,
            settings: self.settings.clone(),
            favorites: self.favorites.clone(),
            collections: self.collections.clone(),
        }
    }

    pub fn active_family_names_lower(&self) -> HashSet<String> {
        let mut names: HashSet<String> = self
            .fonts
            .values()
            .filter(|f| f.active)
            .map(|f| f.family.to_lowercase())
            .collect();

        for reg in self.activator.registrations().values() {
            let p = Path::new(&reg.source_path);
            let key = path_key(p);
            if !self.file_to_ids.contains_key(&key) {
                if let Ok(faces) = crate::parser::parse_font_file(p, "") {
                    for face in faces {
                        names.insert(face.family.to_lowercase());
                    }
                }
            }
        }

        names
    }

    pub fn toggle_favorite(&mut self, item: FontRef) -> Vec<FontRef> {
        if let Some(pos) = self.favorites.iter().position(|f| f.matches(&item)) {
            self.favorites.remove(pos);
        } else {
            self.favorites.push(item);
        }
        self.favorites.clone()
    }

    pub fn create_collection(&mut self, name: String, color: String) -> Result<Vec<FontCollection>, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("Collection name cannot be empty.".to_string());
        }
        let id = format!("col-{:x}-{}", now_ms(), self.collections.len() + 1);
        self.collections.push(FontCollection {
            id,
            name: trimmed.to_string(),
            color: if color.trim().is_empty() {
                "#10b981".to_string()
            } else {
                color
            },
            items: Vec::new(),
            created_at_ms: now_ms(),
        });
        Ok(self.collections.clone())
    }

    pub fn rename_collection(
        &mut self,
        id: &str,
        name: String,
        color: String,
    ) -> Result<Vec<FontCollection>, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("Collection name cannot be empty.".to_string());
        }
        let Some(col) = self.collections.iter_mut().find(|c| c.id == id) else {
            return Err("Collection not found.".to_string());
        };
        col.name = trimmed.to_string();
        if !color.trim().is_empty() {
            col.color = color;
        }
        Ok(self.collections.clone())
    }

    pub fn delete_collection(&mut self, id: &str) -> Vec<FontCollection> {
        self.collections.retain(|c| c.id != id);
        self.collections.clone()
    }

    pub fn update_collection_item(
        &mut self,
        collection_id: &str,
        item: FontRef,
        add: bool,
    ) -> Result<Vec<FontCollection>, String> {
        let Some(col) = self.collections.iter_mut().find(|c| c.id == collection_id) else {
            return Err("Collection not found.".to_string());
        };
        if add {
            if !col.items.iter().any(|existing| existing.matches(&item)) {
                col.items.push(item);
            }
        } else {
            col.items.retain(|existing| !existing.matches(&item));
        }
        Ok(self.collections.clone())
    }

    pub fn insert_faces(&mut self, mut faces: Vec<FontFaceRecord>) {
        if faces.is_empty() {
            return;
        }
        let file_path = PathBuf::from(&faces[0].file_path);
        let key = path_key(&file_path);
        let is_active = self.activator.is_active(&file_path);
        let mut ids = Vec::with_capacity(faces.len());

        for face in &mut faces {
            face.active = is_active;
            ids.push(face.id.clone());
            self.fonts.insert(face.id.clone(), face.clone());
        }
        self.file_to_ids.insert(key, ids);
    }

    pub fn remove_file_entries(&mut self, file_key: &str) -> Vec<String> {
        let Some(ids) = self.file_to_ids.remove(file_key) else {
            return Vec::new();
        };
        for id in &ids {
            self.fonts.remove(id);
        }
        ids
    }

    pub fn find_owner_folder(&self, target: &Path) -> Option<PathBuf> {
        let target_norm = dunce::simplified(target);
        let target_key = path_key(target_norm);

        self.watched_folders
            .iter()
            .filter(|folder| {
                let folder_key = path_key(folder);
                if target_key == folder_key {
                    return true;
                }
                let prefix = if cfg!(windows) {
                    if folder_key.ends_with('\\') {
                        folder_key
                    } else {
                        format!("{folder_key}\\")
                    }
                } else if folder_key.ends_with('/') {
                    folder_key
                } else {
                    format!("{folder_key}/")
                };
                target_key.starts_with(&prefix)
            })
            .max_by_key(|folder| folder.as_os_str().len())
            .cloned()
    }

    pub fn is_under_folder(file_path: &Path, folder_path: &Path) -> bool {
        let file_key = path_key(file_path);
        let folder_key = path_key(folder_path);
        if file_key == folder_key {
            return true;
        }
        let prefix = if cfg!(windows) {
            if folder_key.ends_with('\\') {
                folder_key
            } else {
                format!("{folder_key}\\")
            }
        } else if folder_key.ends_with('/') {
            folder_key
        } else {
            format!("{folder_key}/")
        };
        file_key.starts_with(&prefix)
    }

    pub fn set_fonts_active(&mut self, font_ids: &[String], active: bool) -> ActivationResult {
        let mut unique_paths: Vec<PathBuf> = Vec::new();
        let mut seen_keys = HashSet::new();
        let mut failed = Vec::new();

        for id in font_ids {
            if let Some(font) = self.fonts.get(id) {
                if active && !font.activatable {
                    failed.push(format!(
                        "{} ({:?}): Web fonts (WOFF/WOFF2) can be previewed in-app but cannot be activated system-wide on Windows",
                        font.file_name, font.format
                    ));
                    continue;
                }
                let p = PathBuf::from(&font.file_path);
                let key = path_key(&p);
                if seen_keys.insert(key) {
                    unique_paths.push(p);
                }
            }
        }

        let path_refs: Vec<&Path> = unique_paths.iter().map(PathBuf::as_path).collect();
        let (succeeded_keys, op_failed) = if active {
            self.activator.activate_batch(&path_refs)
        } else {
            self.activator.deactivate_batch(&path_refs)
        };
        failed.extend(op_failed);

        let mut changed_ids = Vec::new();
        for key in succeeded_keys {
            if let Some(ids) = self.file_to_ids.get(&key) {
                for id in ids {
                    if let Some(font) = self.fonts.get_mut(id) {
                        if font.active != active {
                            font.active = active;
                            changed_ids.push(id.clone());
                        }
                    }
                }
            }
        }

        ActivationResult {
            changed_ids,
            active,
            failed,
            folders: self.folder_summaries(),
        }
    }

    /// Reconciles raw filesystem change events from the debouncer into incremental library deltas.
    pub fn reconcile_paths(&mut self, raw_paths: &[PathBuf]) -> Option<(WatchDeltaPayload, bool)> {
        let mut added = Vec::new();
        let mut updated = Vec::new();
        let mut removed_ids = Vec::new();
        let mut active_set_changed = false;

        let mut files_to_sync: HashMap<String, (PathBuf, String)> = HashMap::new();
        let mut dirs_to_check: Vec<(PathBuf, String)> = Vec::new();

        for raw in raw_paths {
            let simplified = dunce::simplified(raw).to_path_buf();
            let Some(owner) = self.find_owner_folder(&simplified) else {
                continue;
            };
            let folder_id = owner.to_string_lossy().into_owned();

            if simplified.is_dir() {
                dirs_to_check.push((simplified, folder_id));
                continue;
            }

            if is_supported_font_path(&simplified) {
                let norm = if simplified.exists() {
                    normalize_path(&simplified)
                } else {
                    simplified
                };
                files_to_sync.insert(path_key(&norm), (norm, folder_id));
            } else if !simplified.exists() {
                // Might be a deleted/renamed subdirectory! Find tracked files under that prefix.
                let prefix_keys: Vec<(String, PathBuf)> = self
                    .file_to_ids
                    .keys()
                    .filter_map(|k| {
                        let candidate = Path::new(k);
                        if Self::is_under_folder(candidate, &simplified) {
                            Some((k.clone(), candidate.to_path_buf()))
                        } else {
                            None
                        }
                    })
                    .collect();

                for (fkey, fpath) in prefix_keys {
                    if !fpath.exists() {
                        if self.activator.is_active(&fpath) {
                            let _ = self.activator.deactivate_file_no_broadcast(&fpath);
                            active_set_changed = true;
                        }
                        removed_ids.extend(self.remove_file_entries(&fkey));
                    }
                }
            }
        }

        // If a directory was created/moved/copied into a watched folder, discover all font files inside it.
        for (dir_path, folder_id) in dirs_to_check {
            for entry in WalkDir::new(&dir_path)
                .follow_links(false)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() && is_supported_font_path(entry.path()) {
                    let norm = normalize_path(entry.path());
                    files_to_sync.insert(path_key(&norm), (norm, folder_id.clone()));
                }
            }

            // Also prune any tracked files inside this dir that no longer exist.
            let missing_keys: Vec<String> = self
                .file_to_ids
                .keys()
                .filter(|k| {
                    Self::is_under_folder(Path::new(k), &dir_path) && !Path::new(k).exists()
                })
                .cloned()
                .collect();
            for key in missing_keys {
                let p = PathBuf::from(&key);
                if self.activator.is_active(&p) {
                    let _ = self.activator.deactivate_file_no_broadcast(&p);
                    active_set_changed = true;
                }
                removed_ids.extend(self.remove_file_entries(&key));
            }
        }

        // Process individual font files (created, modified, or deleted).
        for (key, (file_path, folder_id)) in files_to_sync {
            if !file_path.exists() {
                if self.activator.is_active(&file_path) {
                    let _ = self.activator.deactivate_file_no_broadcast(&file_path);
                    active_set_changed = true;
                }
                removed_ids.extend(self.remove_file_entries(&key));
                continue;
            }

            let was_tracked = self.file_to_ids.contains_key(&key);
            let was_active = self.activator.is_active(&file_path);

            match parse_font_file_with_retry(&file_path, &folder_id) {
                Ok(mut parsed_faces) => {
                    if was_active {
                        // Refresh Windows GDI handle when an active font file is overwritten on disk.
                        let _ = self.activator.deactivate_file_no_broadcast(&file_path);
                        let _ = self.activator.activate_file_no_broadcast(&file_path);
                        active_set_changed = true;
                    }
                    let is_now_active = self.activator.is_active(&file_path);

                    let old_ids = self.remove_file_entries(&key);
                    let old_set: HashSet<String> = old_ids.iter().cloned().collect();
                    let new_set: HashSet<String> =
                        parsed_faces.iter().map(|f| f.id.clone()).collect();

                    for old_id in old_ids {
                        if !new_set.contains(&old_id) {
                            removed_ids.push(old_id);
                        }
                    }

                    for face in &mut parsed_faces {
                        face.active = is_now_active;
                        if was_tracked && old_set.contains(&face.id) {
                            updated.push(face.clone());
                        } else {
                            added.push(face.clone());
                        }
                    }

                    self.insert_faces(parsed_faces);
                }
                Err(_) => {
                    if was_tracked {
                        if was_active {
                            let _ = self.activator.deactivate_file_no_broadcast(&file_path);
                            active_set_changed = true;
                        }
                        removed_ids.extend(self.remove_file_entries(&key));
                    }
                }
            }
        }

        if active_set_changed {
            FontActivator::broadcast_font_change();
        }

        if added.is_empty() && updated.is_empty() && removed_ids.is_empty() {
            return None;
        }

        Some((
            WatchDeltaPayload {
                added,
                updated,
                removed_ids,
                folders: self.folder_summaries(),
                timestamp_ms: now_ms(),
            },
            active_set_changed,
        ))
    }

    pub fn rescan_single_folder(&mut self, folder_path: &Path) -> bool {
        let folder_norm = normalize_path(folder_path);
        let existing_keys: Vec<String> = self
            .fonts
            .values()
            .filter(|f| path_key(Path::new(&f.folder_id)) == path_key(&folder_norm))
            .map(|f| path_key(Path::new(&f.file_path)))
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();

        for key in existing_keys {
            self.remove_file_entries(&key);
        }

        let scanned = scan_folder(&folder_norm);
        let mut grouped: HashMap<String, Vec<FontFaceRecord>> = HashMap::new();
        for face in scanned {
            grouped
                .entry(path_key(Path::new(&face.file_path)))
                .or_default()
                .push(face);
        }

        for (_, faces) in grouped {
            self.insert_faces(faces);
        }

        // Deactivate any previously active fonts belonging to this folder that vanished on disk.
        let mut changed_active = false;
        let active_paths = self.activator.active_file_paths();
        for active_str in active_paths {
            let p = PathBuf::from(&active_str);
            if Self::is_under_folder(&p, &folder_norm) && !p.exists() {
                let _ = self.activator.deactivate_file_no_broadcast(&p);
                changed_active = true;
            }
        }
        if changed_active {
            FontActivator::broadcast_font_change();
        }
        changed_active
    }
}

pub struct AppState {
    pub inner: Arc<RwLock<LibraryState>>,
    pub watcher: Mutex<Option<FolderWatcher>>,
    pub config_path: PathBuf,
    pub google_cache_dir: PathBuf,
    pub bridge_dir: PathBuf,
    pub http_client: reqwest::Client,
}

impl AppState {
    pub fn new(config_dir: PathBuf, google_cache_dir: PathBuf) -> Self {
        let config_path = config_dir.join("fontrust-config.json");
        let bridge_dir = if cfg!(test) {
            config_dir.join("bridge")
        } else {
            crate::bridge::default_bridge_dir(&config_dir)
        };
        let http_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent("FontRust/0.2")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            inner: Arc::new(RwLock::new(LibraryState::default())),
            watcher: Mutex::new(None),
            config_path,
            google_cache_dir,
            bridge_dir,
            http_client,
        }
    }

    pub fn sync_ai_bridge(&self) -> Result<AiBridgeStatus, String> {
        let guard = self.inner.read().map_err(|_| "Library lock poisoned")?;
        crate::bridge::sync_bridge(&self.bridge_dir, &guard, &self.google_cache_dir)
    }

    pub fn load_from_disk(&self) -> Vec<PathBuf> {
        let mut folders_to_watch = Vec::new();
        let raw_opt = fs::read_to_string(&self.config_path).ok();
        let config_opt = raw_opt
            .as_deref()
            .and_then(|raw| serde_json::from_str::<PersistedConfig>(raw).ok());

        {
            let mut guard = self.inner.write().unwrap();

            if let Some(config) = config_opt {
                guard.settings = config.settings;
                guard.favorites = config.favorites;
                guard.collections = config.collections;
                let register_user_fonts = guard.settings.register_user_fonts;
                guard
                    .activator
                    .set_register_user_fonts(register_user_fonts);
                #[cfg(not(test))]
                guard.activator.cleanup_orphaned_user_fonts();

                let mut seen = HashSet::new();
                for folder_str in config.watched_folders {
                    let p = normalize_path(Path::new(&folder_str));
                    let key = path_key(&p);
                    if seen.insert(key) {
                        guard.watched_folders.push(p.clone());
                        if p.is_dir() {
                            folders_to_watch.push(p);
                        }
                    }
                }

                // Scan all persisted folders.
                let mut grouped: HashMap<String, Vec<FontFaceRecord>> = HashMap::new();
                for folder in &folders_to_watch {
                    for face in scan_folder(folder) {
                        grouped
                            .entry(path_key(Path::new(&face.file_path)))
                            .or_default()
                            .push(face);
                    }
                }
                for (_, faces) in grouped {
                    guard.insert_faces(faces);
                }

                // Restore previously active local + cached Google fonts if still on disk.
                let active_paths: Vec<PathBuf> = config
                    .active_file_paths
                    .into_iter()
                    .chain(config.active_google_files)
                    .map(PathBuf::from)
                    .filter(|p| p.is_file())
                    .collect();

                if !active_paths.is_empty() {
                    let refs: Vec<&Path> = active_paths.iter().map(PathBuf::as_path).collect();
                    let (activated_keys, _) = guard.activator.activate_batch(&refs);
                    for key in activated_keys {
                        if let Some(ids) = guard.file_to_ids.get(&key).cloned() {
                            for id in ids {
                                if let Some(font) = guard.fonts.get_mut(&id) {
                                    font.active = true;
                                }
                            }
                        }
                    }
                }
            } else {
                let register_user_fonts = guard.settings.register_user_fonts;
                guard
                    .activator
                    .set_register_user_fonts(register_user_fonts);
                #[cfg(not(test))]
                guard.activator.cleanup_orphaned_user_fonts();
            }
        }

        let _ = self.sync_ai_bridge();
        folders_to_watch
    }

    pub fn save_config(&self) -> Result<(), String> {
        let config = {
            let guard = self.inner.read().unwrap();
            guard.to_persisted_config(Some(&self.google_cache_dir))
        };
        if let Some(parent) = self.config_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create config directory: {e}"))?;
        }
        let json = serde_json::to_string_pretty(&config)
            .map_err(|e| format!("Failed to serialize config: {e}"))?;
        let tmp_path = self.config_path.with_extension("json.tmp");
        fs::write(&tmp_path, json).map_err(|e| format!("Failed to write temp config: {e}"))?;
        if self.config_path.exists() {
            let _ = fs::remove_file(&self.config_path);
        }
        fs::rename(&tmp_path, &self.config_path)
            .map_err(|e| format!("Failed to save config file: {e}"))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconciles_added_and_deleted_font_files() {
        let candidates = [
            Path::new("C:\\Windows\\Fonts\\arial.ttf"),
            Path::new("C:\\Windows\\Fonts\\segoeui.ttf"),
        ];
        let Some(src) = candidates.into_iter().find(|p| p.exists()) else {
            return;
        };

        let dir = tempfile::tempdir().unwrap();
        let norm_dir = normalize_path(dir.path());
        let mut state = LibraryState::default();
        state.watched_folders.push(norm_dir.clone());

        let dest = norm_dir.join("reconcile_test.ttf");
        fs::copy(src, &dest).unwrap();

        let (delta, _) = state
            .reconcile_paths(&[dest.clone()])
            .expect("should emit add delta");
        assert_eq!(delta.added.len(), 1);
        assert!(delta.removed_ids.is_empty());
        assert_eq!(state.fonts.len(), 1);

        let added_id = delta.added[0].id.clone();
        fs::remove_file(&dest).unwrap();

        let (del_delta, _) = state
            .reconcile_paths(&[dest])
            .expect("should emit remove delta");
        assert_eq!(del_delta.removed_ids, vec![added_id]);
        assert!(state.fonts.is_empty());
    }

    #[test]
    fn manages_favorites_and_collections_persistence() {
        let dir = tempfile::tempdir().unwrap();
        let app = AppState::new(dir.path().to_path_buf(), dir.path().join("google"));

        let item = FontRef {
            source: crate::models::FontSource::Google,
            key: "inter".to_string(),
            family: "Inter".to_string(),
            provider_meta: Some("sans-serif".to_string()),
        };

        {
            let mut guard = app.inner.write().unwrap();
            let favs = guard.toggle_favorite(item.clone());
            assert_eq!(favs.len(), 1);

            let cols = guard
                .create_collection("Brand Kit".to_string(), "#10b981".to_string())
                .unwrap();
            assert_eq!(cols.len(), 1);
            let col_id = cols[0].id.clone();

            let cols = guard
                .update_collection_item(&col_id, item.clone(), true)
                .unwrap();
            assert_eq!(cols[0].items.len(), 1);

            // Duplicate insert should be ignored.
            let cols = guard.update_collection_item(&col_id, item.clone(), true).unwrap();
            assert_eq!(cols[0].items.len(), 1);
        }

        app.save_config().unwrap();

        let reloaded = AppState::new(dir.path().to_path_buf(), dir.path().join("google"));
        reloaded.load_from_disk();
        let guard = reloaded.inner.read().unwrap();
        assert_eq!(guard.favorites.len(), 1);
        assert_eq!(guard.favorites[0].family, "Inter");
        assert_eq!(guard.collections.len(), 1);
        assert_eq!(guard.collections[0].name, "Brand Kit");
        assert_eq!(guard.collections[0].items.len(), 1);
    }

    #[test]
    fn deserializes_legacy_settings_with_tray_defaults() {
        let legacy = r#"{"deactivateOnExit": false}"#;
        let parsed: AppSettings = serde_json::from_str(legacy).unwrap();
        assert!(!parsed.deactivate_on_exit);
        assert!(parsed.minimize_to_tray);
        assert!(!parsed.minimize_on_minimize);
        assert!(parsed.register_user_fonts);
    }
}
