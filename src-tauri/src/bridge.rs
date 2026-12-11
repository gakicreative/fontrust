use crate::models::{AiBridgeStatus, FontFormat};
use crate::parser::{now_ms, parse_font_file, path_key};
use crate::store::LibraryState;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiBridgeFontEntry {
    family: String,
    subfamily: String,
    full_name: String,
    postscript_name: Option<String>,
    weight: u16,
    is_italic: bool,
    is_variable: bool,
    format: FontFormat,
    source: String,
    file_path: String,
    system_font_path: String,
    file_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiBridgeFamilySummary {
    family: String,
    source: String,
    weights: Vec<u16>,
    has_italic: bool,
    font_count: usize,
    file_paths: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiBridgeManifest {
    schema_version: u32,
    app_version: &'static str,
    updated_at_ms: u64,
    activation_mode: &'static str,
    register_user_fonts: bool,
    active_count: usize,
    family_count: usize,
    user_registered_count: usize,
    fonts: Vec<AiBridgeFontEntry>,
    families: Vec<AiBridgeFamilySummary>,
}

pub fn default_bridge_dir(config_dir: &Path) -> PathBuf {
    if cfg!(windows) {
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local_app).join("FontRust").join("bridge");
        }
    }
    config_dir.join("bridge")
}

fn path_to_file_url(path: &Path) -> String {
    let raw = dunce::simplified(path)
        .to_string_lossy()
        .replace('\\', "/");
    let mut encoded = String::with_capacity(raw.len() + 16);
    for ch in raw.chars() {
        match ch {
            ' ' => encoded.push_str("%20"),
            '%' => encoded.push_str("%25"),
            '#' => encoded.push_str("%23"),
            '?' => encoded.push_str("%3F"),
            _ => encoded.push(ch),
        }
    }
    if encoded.starts_with('/') {
        format!("file://{encoded}")
    } else {
        format!("file:///{encoded}")
    }
}

fn css_format_hint(format: FontFormat) -> &'static str {
    match format {
        FontFormat::Ttf | FontFormat::Ttc => "truetype",
        FontFormat::Otf => "opentype",
        FontFormat::Woff => "woff",
        FontFormat::Woff2 => "woff2",
    }
}

fn atomic_write_file(target: &Path, content: &str) -> Result<(), String> {
    let tmp = target.with_extension("tmp");
    fs::write(&tmp, content)
        .map_err(|e| format!("Failed writing temp bridge file {}: {e}", tmp.display()))?;
    if target.exists() {
        let _ = fs::remove_file(target);
    }
    fs::rename(&tmp, target)
        .map_err(|e| format!("Failed moving bridge file {}: {e}", target.display()))?;
    Ok(())
}

pub fn sync_bridge(
    bridge_dir: &Path,
    state: &LibraryState,
    google_cache_dir: &Path,
) -> Result<AiBridgeStatus, String> {
    fs::create_dir_all(bridge_dir)
        .map_err(|e| format!("Failed creating AI bridge dir: {e}"))?;

    let mut entries: Vec<AiBridgeFontEntry> = Vec::new();
    for reg in state.activator.registrations().values() {
        let src_path = PathBuf::from(&reg.source_path);
        let key = path_key(&src_path);
        let is_google = LibraryState::is_under_folder(&src_path, google_cache_dir);
        let source = if is_google {
            "google".to_string()
        } else {
            "local".to_string()
        };

        let faces = if let Some(ids) = state.file_to_ids.get(&key) {
            ids.iter()
                .filter_map(|id| state.fonts.get(id).cloned())
                .collect::<Vec<_>>()
        } else {
            parse_font_file(&src_path, "").unwrap_or_default()
        };

        let system_font_path = reg
            .staged_path
            .clone()
            .unwrap_or_else(|| reg.registered_path.clone());
        let file_url = path_to_file_url(&src_path);

        for face in faces {
            entries.push(AiBridgeFontEntry {
                family: face.family,
                subfamily: face.subfamily,
                full_name: face.full_name,
                postscript_name: face.postscript_name,
                weight: face.weight,
                is_italic: face.is_italic,
                is_variable: face.is_variable,
                format: face.format,
                source: source.clone(),
                file_path: reg.source_path.clone(),
                system_font_path: system_font_path.clone(),
                file_url: file_url.clone(),
            });
        }
    }

    entries.sort_by(|a, b| {
        a.family
            .to_lowercase()
            .cmp(&b.family.to_lowercase())
            .then(a.weight.cmp(&b.weight))
            .then(a.is_italic.cmp(&b.is_italic))
            .then(a.file_path.cmp(&b.file_path))
    });

    // Aggregate family summaries.
    struct FamilyAcc {
        family: String,
        source: String,
        weights: BTreeSet<u16>,
        has_italic: bool,
        font_count: usize,
        file_paths: BTreeSet<String>,
    }
    let mut fam_map: BTreeMap<String, FamilyAcc> = BTreeMap::new();
    for entry in &entries {
        let k = entry.family.to_lowercase();
        let acc = fam_map.entry(k).or_insert_with(|| FamilyAcc {
            family: entry.family.clone(),
            source: entry.source.clone(),
            weights: BTreeSet::new(),
            has_italic: false,
            font_count: 0,
            file_paths: BTreeSet::new(),
        });
        acc.weights.insert(entry.weight);
        if entry.is_italic {
            acc.has_italic = true;
        }
        acc.font_count += 1;
        acc.file_paths.insert(entry.file_path.clone());
    }

    let families: Vec<AiBridgeFamilySummary> = fam_map
        .into_values()
        .map(|acc| AiBridgeFamilySummary {
            family: acc.family,
            source: acc.source,
            weights: acc.weights.into_iter().collect(),
            has_italic: acc.has_italic,
            font_count: acc.font_count,
            file_paths: acc.file_paths.into_iter().collect(),
        })
        .collect();

    let updated_at_ms = now_ms();
    let user_registered_count = state.activator.user_registered_count();
    let register_user_fonts = state.settings.register_user_fonts;
    let activation_mode = if register_user_fonts {
        "directwrite+gdi"
    } else {
        "gdi-session"
    };

    let manifest_path = bridge_dir.join("active-fonts.json");
    let css_path = bridge_dir.join("active-fonts.css");
    let markdown_path = bridge_dir.join("active-fonts.md");

    let manifest = AiBridgeManifest {
        schema_version: 1,
        app_version: env!("CARGO_PKG_VERSION"),
        updated_at_ms,
        activation_mode,
        register_user_fonts,
        active_count: entries.len(),
        family_count: families.len(),
        user_registered_count,
        fonts: entries.clone(),
        families: families.clone(),
    };

    let json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Failed serializing AI bridge JSON: {e}"))?;
    atomic_write_file(&manifest_path, &json)?;

    // Build @font-face CSS stylesheet for Chromium/HyperFrames/Playwright/Remotion.
    let mut css = String::from("/* Generated automatically by FontRust. Do not edit manually. */\n\n");
    for entry in &entries {
        let escaped_family = entry.family.replace('\'', "\\'");
        let style = if entry.is_italic { "italic" } else { "normal" };
        let weight_decl = if entry.is_variable {
            "100 900".to_string()
        } else {
            entry.weight.to_string()
        };
        css.push_str(&format!(
            "@font-face {{\n  font-family: '{escaped_family}';\n  src: url('{}') format('{}');\n  font-weight: {weight_decl};\n  font-style: {style};\n  font-display: swap;\n}}\n\n",
            entry.file_url,
            css_format_hint(entry.format)
        ));
    }
    atomic_write_file(&css_path, &css)?;

    // Build concise Markdown summary for AI coding/video agents.
    let mut md = format!(
        "# FontRust Active Fonts Bridge\n\n\
         - **Updated (ms)**: `{updated_at_ms}`\n\
         - **Activation mode**: `{activation_mode}` (Windows DirectWrite HKCU + GDI)\n\
         - **Active families**: `{}` ({} faces)\n\
         - **JSON manifest**: `{}`\n\
         - **@font-face CSS**: `{}`\n\n",
        families.len(),
        entries.len(),
        manifest_path.display(),
        css_path.display(),
    );
    if families.is_empty() {
        md.push_str("_No fonts are currently active in FontRust._\n");
    } else {
        md.push_str("## Active Families\n\n");
        for fam in &families {
            let weights_str = fam
                .weights
                .iter()
                .map(|w| w.to_string())
                .collect::<Vec<_>>()
                .join(", ");
            let first_path = fam.file_paths.first().map(String::as_str).unwrap_or("");
            md.push_str(&format!(
                "- **{}** ({}) — weights `[{}]`, italic: `{}`, files: `{}`\n",
                fam.family, fam.source, weights_str, fam.has_italic, first_path
            ));
        }
    }
    atomic_write_file(&markdown_path, &md)?;

    Ok(AiBridgeStatus {
        bridge_dir: dunce::simplified(bridge_dir).to_string_lossy().into_owned(),
        manifest_path: dunce::simplified(&manifest_path).to_string_lossy().into_owned(),
        css_path: dunce::simplified(&css_path).to_string_lossy().into_owned(),
        markdown_path: dunce::simplified(&markdown_path).to_string_lossy().into_owned(),
        active_font_count: entries.len(),
        active_family_count: families.len(),
        user_registered_count,
        register_user_fonts,
        updated_at_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_font_file;

    #[test]
    fn generates_empty_and_populated_bridge_files() {
        let dir = tempfile::tempdir().unwrap();
        let bridge_dir = dir.path().join("bridge");
        let google_dir = dir.path().join("google");

        let mut state = LibraryState::default();
        let empty_status = sync_bridge(&bridge_dir, &state, &google_dir).unwrap();
        assert_eq!(empty_status.active_font_count, 0);
        assert_eq!(empty_status.active_family_count, 0);
        assert!(Path::new(&empty_status.manifest_path).is_file());
        assert!(Path::new(&empty_status.css_path).is_file());
        assert!(Path::new(&empty_status.markdown_path).is_file());

        #[cfg(windows)]
        {
            let candidate = [
                Path::new("C:\\Windows\\Fonts\\arial.ttf"),
                Path::new("C:\\Windows\\Fonts\\segoeui.ttf"),
            ]
            .into_iter()
            .find(|p| p.exists());
            if let Some(src) = candidate {
                let font_copy = dir.path().join("Test Font.ttf");
                fs::copy(src, &font_copy).unwrap();
                let faces = parse_font_file(&font_copy, dir.path().to_str().unwrap()).unwrap();
                state.insert_faces(faces.clone());
                let ids: Vec<String> = faces.into_iter().map(|f| f.id).collect();
                state.activator.set_register_user_fonts(false);
                state.set_fonts_active(&ids, true);

                let status = sync_bridge(&bridge_dir, &state, &google_dir).unwrap();
                assert!(status.active_font_count >= 1);
                assert!(status.active_family_count >= 1);

                let json_raw = fs::read_to_string(&status.manifest_path).unwrap();
                assert!(json_raw.contains("\"schemaVersion\": 1"));
                assert!(json_raw.contains("Test%20Font.ttf"));

                let css_raw = fs::read_to_string(&status.css_path).unwrap();
                assert!(css_raw.contains("@font-face"));
                assert!(css_raw.contains("format('truetype')"));

                let md_raw = fs::read_to_string(&status.markdown_path).unwrap();
                assert!(md_raw.contains("Active Families"));

                state.activator.deactivate_all();
            }
        }
    }
}
