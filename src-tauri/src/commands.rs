use crate::models::{
    ActivationResult, AdobeFamilyLookup, AdobeKit, AdobeStatus, AiBridgeStatus, AppSettings,
    FontCollection, FontRef, GoogleActivationResult, GoogleCacheClearResult, GoogleCatalogResponse,
    GoogleVariantRequest, LibrarySnapshot, SystemFontsResponse,
};
use crate::parser::{normalize_path, path_key, scan_folder};
use crate::providers::{adobe_kits, google, system};
use crate::store::AppState;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tauri::State;

#[tauri::command]
pub fn get_library(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
    Ok(guard.snapshot())
}

#[tauri::command]
pub async fn add_watched_folder(
    path: String,
    state: State<'_, AppState>,
) -> Result<LibrarySnapshot, String> {
    let raw_path = PathBuf::from(&path);
    if !raw_path.is_dir() {
        return Err(format!("Folder does not exist: {path}"));
    }
    let normalized = normalize_path(&raw_path);
    let target_key = path_key(&normalized);

    {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        if guard
            .watched_folders
            .iter()
            .any(|existing| path_key(existing) == target_key)
        {
            return Err("This folder is already being watched.".to_string());
        }
    }

    // Scan folder on a blocking pool thread so UI stays responsive.
    let scan_path = normalized.clone();
    let scanned_faces = tauri::async_runtime::spawn_blocking(move || scan_folder(&scan_path))
        .await
        .map_err(|e| format!("Folder scan task failed: {e}"))?;

    // Group faces by file path so TTC collections insert cleanly.
    let mut grouped: HashMap<String, Vec<_>> = HashMap::new();
    for face in scanned_faces {
        grouped
            .entry(path_key(Path::new(&face.file_path)))
            .or_default()
            .push(face);
    }

    let snapshot = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        if !guard
            .watched_folders
            .iter()
            .any(|existing| path_key(existing) == target_key)
        {
            guard.watched_folders.push(normalized.clone());
        }
        for (_, faces) in grouped {
            guard.insert_faces(faces);
        }
        guard.snapshot()
    };

    if let Ok(mut watcher_guard) = state.watcher.lock() {
        if let Some(watcher) = watcher_guard.as_mut() {
            watcher.watch(&normalized)?;
        }
    }

    state.save_config()?;
    Ok(snapshot)
}

#[tauri::command]
pub fn remove_watched_folder(
    folder_id: String,
    state: State<'_, AppState>,
) -> Result<LibrarySnapshot, String> {
    let target_path = PathBuf::from(&folder_id);
    let target_key = path_key(&target_path);

    let (removed_path, snapshot) = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        let Some(pos) = guard
            .watched_folders
            .iter()
            .position(|p| path_key(p) == target_key)
        else {
            return Err("Watched folder not found.".to_string());
        };

        let removed_path = guard.watched_folders.remove(pos);

        // Collect all font IDs belonging to this folder.
        let folder_font_ids: Vec<String> = guard
            .fonts
            .values()
            .filter(|f| path_key(Path::new(&f.folder_id)) == target_key)
            .map(|f| f.id.clone())
            .collect();

        // Deactivate any active fonts from this folder before removing from index.
        let active_ids: Vec<String> = folder_font_ids
            .iter()
            .filter(|id| guard.fonts.get(*id).map(|f| f.active).unwrap_or(false))
            .cloned()
            .collect();
        if !active_ids.is_empty() {
            guard.set_fonts_active(&active_ids, false);
        }

        let file_keys: Vec<String> = folder_font_ids
            .iter()
            .filter_map(|id| guard.fonts.get(id))
            .map(|f| path_key(Path::new(&f.file_path)))
            .collect();
        for key in file_keys {
            guard.remove_file_entries(&key);
        }

        (removed_path, guard.snapshot())
    };

    if let Ok(mut watcher_guard) = state.watcher.lock() {
        if let Some(watcher) = watcher_guard.as_mut() {
            let _ = watcher.unwatch(&removed_path);
        }
    }

    state.save_config()?;
    let _ = state.sync_ai_bridge();
    Ok(snapshot)
}

#[tauri::command]
pub async fn rescan_folder(
    folder_id: String,
    state: State<'_, AppState>,
) -> Result<LibrarySnapshot, String> {
    let target_key = path_key(Path::new(&folder_id));
    let folder_path = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        guard
            .watched_folders
            .iter()
            .find(|p| path_key(p) == target_key)
            .cloned()
            .ok_or_else(|| "Watched folder not found.".to_string())?
    };

    let folder_for_scan = folder_path.clone();
    let scanned_faces = tauri::async_runtime::spawn_blocking(move || scan_folder(&folder_for_scan))
        .await
        .map_err(|e| format!("Rescan task failed: {e}"))?;

    let mut grouped: HashMap<String, Vec<_>> = HashMap::new();
    for face in scanned_faces {
        grouped
            .entry(path_key(Path::new(&face.file_path)))
            .or_default()
            .push(face);
    }

    let (snapshot, active_changed) = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        let existing_keys: Vec<String> = guard
            .fonts
            .values()
            .filter(|f| path_key(Path::new(&f.folder_id)) == target_key)
            .map(|f| path_key(Path::new(&f.file_path)))
            .collect();
        for key in existing_keys {
            guard.remove_file_entries(&key);
        }
        for (_, faces) in grouped {
            guard.insert_faces(faces);
        }

        // Clean up active entries for missing files inside this folder.
        let mut changed = false;
        let active_paths = guard.activator.active_file_paths();
        for p_str in active_paths {
            let p = PathBuf::from(&p_str);
            if crate::store::LibraryState::is_under_folder(&p, &folder_path) && !p.exists() {
                let _ = guard.activator.deactivate_file_no_broadcast(&p);
                changed = true;
            }
        }
        if changed {
            crate::activator::FontActivator::broadcast_font_change();
        }
        (guard.snapshot(), changed)
    };

    if active_changed {
        state.save_config()?;
        let _ = state.sync_ai_bridge();
    }
    Ok(snapshot)
}

#[tauri::command]
pub fn set_fonts_active(
    font_ids: Vec<String>,
    active: bool,
    state: State<'_, AppState>,
) -> Result<ActivationResult, String> {
    let result = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.set_fonts_active(&font_ids, active)
    };
    state.save_config()?;
    let _ = state.sync_ai_bridge();
    Ok(result)
}

#[tauri::command]
pub fn set_settings(
    settings: AppSettings,
    state: State<'_, AppState>,
) -> Result<AppSettings, String> {
    {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        let mode_changed = settings.register_user_fonts != guard.settings.register_user_fonts;
        guard.settings = settings.clone();
        if mode_changed {
            guard
                .activator
                .set_register_user_fonts(settings.register_user_fonts);
            guard.activator.reapply_all_mode();
        }
    }
    state.save_config()?;
    let _ = state.sync_ai_bridge();
    Ok(settings)
}

#[tauri::command]
pub fn reveal_in_explorer(file_path: String, state: State<'_, AppState>) -> Result<(), String> {
    let key = path_key(Path::new(&file_path));
    let resolved_path = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        let ids = guard
            .file_to_ids
            .get(&key)
            .ok_or_else(|| "Font file is not in a watched folder.".to_string())?;
        let first_id = ids
            .first()
            .ok_or_else(|| "Font entry not found.".to_string())?;
        guard
            .fonts
            .get(first_id)
            .map(|f| f.file_path.clone())
            .ok_or_else(|| "Font entry not found.".to_string())?
    };

    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{resolved_path}"))
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = resolved_path;
        Err("Reveal in Explorer is only supported on Windows".to_string())
    }
}

#[tauri::command]
pub fn hide_to_tray(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| format!("Failed hiding window: {e}"))
}

#[tauri::command]
pub fn quit_app(app_handle: tauri::AppHandle) {
    crate::perform_clean_exit(&app_handle);
}

// ============================================================================
// Phase 1: Google Fonts (Fontsource catalog + on-demand TTF activation)
// ============================================================================

#[tauri::command]
pub async fn google_get_catalog(
    force_refresh: bool,
    state: State<'_, AppState>,
) -> Result<GoogleCatalogResponse, String> {
    let client = state.http_client.clone();
    let cache_dir = state.google_cache_dir.clone();
    let active_keys = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        guard.activator.active_keys().clone()
    };
    google::fetch_catalog(&client, &cache_dir, &active_keys, force_refresh).await
}

#[tauri::command]
pub async fn google_set_variants_active(
    family_id: String,
    subset: String,
    variants: Vec<GoogleVariantRequest>,
    active: bool,
    state: State<'_, AppState>,
) -> Result<GoogleActivationResult, String> {
    if !google::is_safe_slug(&family_id) || !google::is_safe_slug(&subset) {
        return Err("Invalid Google Font family or subset identifier.".to_string());
    }
    if variants.is_empty() {
        return Err("No variants selected.".to_string());
    }

    let mut failed = Vec::new();
    let cache_dir = state.google_cache_dir.clone();

    if active {
        let client = state.http_client.clone();
        let results = google::download_variants_concurrent(
            client,
            cache_dir.clone(),
            family_id.clone(),
            subset.clone(),
            variants,
        )
        .await;

        let mut downloaded_paths = Vec::new();
        for (req, res) in results {
            match res {
                Ok(path) => downloaded_paths.push(path),
                Err(err) => failed.push(format!("{} {}: {err}", req.weight, req.style)),
            }
        }

        if !downloaded_paths.is_empty() {
            let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
            let refs: Vec<&Path> = downloaded_paths.iter().map(PathBuf::as_path).collect();
            let (_, act_failed) = guard.activator.activate_batch(&refs);
            failed.extend(act_failed);
        }
    } else {
        // Deactivate any matching cached files (both default subset and latin fallback if present).
        let fam_dir = cache_dir.join("fonts").join(&family_id);
        let mut target_paths = Vec::new();
        for req in &variants {
            let exact = google::ttf_cache_path(&cache_dir, &family_id, &subset, req.weight, &req.style);
            if exact.exists() {
                target_paths.push(exact);
            }
            if fam_dir.is_dir() {
                if let Ok(entries) = std::fs::read_dir(&fam_dir) {
                    let suffix = format!("-{}-{}.ttf", req.weight, req.style);
                    for entry in entries.filter_map(|e| e.ok()) {
                        let p = entry.path();
                        if p.file_name()
                            .and_then(|n| n.to_str())
                            .map(|n| n.ends_with(&suffix))
                            .unwrap_or(false)
                            && !target_paths.contains(&p)
                        {
                            target_paths.push(p);
                        }
                    }
                }
            }
        }

        if !target_paths.is_empty() {
            let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
            let refs: Vec<&Path> = target_paths.iter().map(PathBuf::as_path).collect();
            let (_, deact_failed) = guard.activator.deactivate_batch(&refs);
            failed.extend(deact_failed);
        }
    }

    state.save_config()?;
    let _ = state.sync_ai_bridge();

    let (cached_variants, active_variants) = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        google::list_family_variants_status(&cache_dir, &family_id, guard.activator.active_keys())
    };

    Ok(GoogleActivationResult {
        family_id,
        active_variants,
        cached_variants,
        failed,
        cache_size_bytes: google::compute_cache_size(&cache_dir),
    })
}

#[tauri::command]
pub fn google_clear_cache(state: State<'_, AppState>) -> Result<GoogleCacheClearResult, String> {
    let active_keys = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        guard.activator.active_keys().clone()
    };
    Ok(google::clear_inactive_cache(
        &state.google_cache_dir,
        &active_keys,
    ))
}

// ============================================================================
// Phase 2: System & Creative Cloud Fonts (Hybrid Real-Time Mode)
// ============================================================================

#[tauri::command]
pub async fn system_get_fonts(state: State<'_, AppState>) -> Result<SystemFontsResponse, String> {
    let active_families = {
        let guard = state.inner.read().map_err(|_| "Library lock poisoned")?;
        guard.active_family_names_lower()
    };
    tauri::async_runtime::spawn_blocking(move || system::enumerate_system_fonts(&active_families))
        .await
        .map_err(|e| format!("System font enumeration failed: {e}"))
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let allowed = url.starts_with("https://fonts.adobe.com/")
        || url.starts_with("https://fonts.google.com/")
        || url.starts_with("https://github.com/gakicreative/fontrust");
    if !allowed {
        return Err("External URL is not in the FontRust allowlist.".to_string());
    }

    #[cfg(windows)]
    {
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| format!("Failed opening browser: {e}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err("Opening external URLs is only implemented on Windows".to_string())
    }
}

// ============================================================================
// Phase 3: Adobe Fonts Web Projects (Official Typekit REST API)
// ============================================================================

#[tauri::command]
pub fn adobe_get_status() -> Result<AdobeStatus, String> {
    adobe_kits::get_status()
}

#[tauri::command]
pub async fn adobe_connect(
    token: String,
    state: State<'_, AppState>,
) -> Result<Vec<AdobeKit>, String> {
    let trimmed = token.trim().to_string();
    let kits = adobe_kits::list_kits(&state.http_client, &trimmed).await?;
    adobe_kits::save_token(&trimmed)?;
    Ok(kits)
}

#[tauri::command]
pub fn adobe_disconnect() -> Result<(), String> {
    adobe_kits::delete_token()
}

#[tauri::command]
pub async fn adobe_list_kits(state: State<'_, AppState>) -> Result<Vec<AdobeKit>, String> {
    let token = adobe_kits::load_token()?
        .ok_or_else(|| "Adobe Fonts account is not connected.".to_string())?;
    adobe_kits::list_kits(&state.http_client, &token).await
}

#[tauri::command]
pub async fn adobe_lookup_family(
    slug: String,
    state: State<'_, AppState>,
) -> Result<AdobeFamilyLookup, String> {
    let token = adobe_kits::load_token().ok().flatten();
    adobe_kits::lookup_family(&state.http_client, token.as_deref(), &slug).await
}

#[tauri::command]
pub async fn adobe_add_family_to_kit(
    kit_id: String,
    family_slug_or_id: String,
    variations: Option<Vec<String>>,
    state: State<'_, AppState>,
) -> Result<AdobeKit, String> {
    let token = adobe_kits::load_token()?
        .ok_or_else(|| "Adobe Fonts account is not connected.".to_string())?;
    adobe_kits::add_family_to_kit(
        &state.http_client,
        &token,
        &kit_id,
        &family_slug_or_id,
        variations,
    )
    .await
}

#[tauri::command]
pub async fn adobe_remove_family_from_kit(
    kit_id: String,
    family_id: String,
    state: State<'_, AppState>,
) -> Result<AdobeKit, String> {
    let token = adobe_kits::load_token()?
        .ok_or_else(|| "Adobe Fonts account is not connected.".to_string())?;
    adobe_kits::remove_family_from_kit(&state.http_client, &token, &kit_id, &family_id).await
}

#[tauri::command]
pub async fn adobe_publish_kit(
    kit_id: String,
    state: State<'_, AppState>,
) -> Result<AdobeKit, String> {
    let token = adobe_kits::load_token()?
        .ok_or_else(|| "Adobe Fonts account is not connected.".to_string())?;
    adobe_kits::publish_kit(&state.http_client, &token, &kit_id).await
}

// ============================================================================
// Phase 4: Cross-provider Favorites & Collections
// ============================================================================

#[tauri::command]
pub fn toggle_favorite(
    item: FontRef,
    state: State<'_, AppState>,
) -> Result<Vec<FontRef>, String> {
    let favs = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.toggle_favorite(item)
    };
    state.save_config()?;
    Ok(favs)
}

#[tauri::command]
pub fn create_collection(
    name: String,
    color: String,
    state: State<'_, AppState>,
) -> Result<Vec<FontCollection>, String> {
    let cols = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.create_collection(name, color)?
    };
    state.save_config()?;
    Ok(cols)
}

#[tauri::command]
pub fn rename_collection(
    id: String,
    name: String,
    color: String,
    state: State<'_, AppState>,
) -> Result<Vec<FontCollection>, String> {
    let cols = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.rename_collection(&id, name, color)?
    };
    state.save_config()?;
    Ok(cols)
}

#[tauri::command]
pub fn delete_collection(
    id: String,
    state: State<'_, AppState>,
) -> Result<Vec<FontCollection>, String> {
    let cols = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.delete_collection(&id)
    };
    state.save_config()?;
    Ok(cols)
}

#[tauri::command]
pub fn update_collection_item(
    collection_id: String,
    item: FontRef,
    add: bool,
    state: State<'_, AppState>,
) -> Result<Vec<FontCollection>, String> {
    let cols = {
        let mut guard = state.inner.write().map_err(|_| "Library lock poisoned")?;
        guard.update_collection_item(&collection_id, item, add)?
    };
    state.save_config()?;
    Ok(cols)
}

// ============================================================================
// AI Agents Bridge & Windows DirectWrite Resync
// ============================================================================

#[tauri::command]
pub fn get_ai_bridge_status(state: State<'_, AppState>) -> Result<AiBridgeStatus, String> {
    state.sync_ai_bridge()
}

#[tauri::command]
pub fn sync_ai_bridge_now(state: State<'_, AppState>) -> Result<AiBridgeStatus, String> {
    crate::activator::FontActivator::broadcast_font_change();
    state.sync_ai_bridge()
}

#[tauri::command]
pub fn open_ai_bridge_folder(state: State<'_, AppState>) -> Result<(), String> {
    std::fs::create_dir_all(&state.bridge_dir)
        .map_err(|e| format!("Failed creating AI bridge folder: {e}"))?;

    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&state.bridge_dir)
            .spawn()
            .map_err(|e| format!("Failed opening Explorer: {e}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err("Opening AI bridge folder is only supported on Windows".to_string())
    }
}
