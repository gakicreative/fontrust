use crate::models::{FontFaceRecord, FontFormat, VariationAxis};
use rayon::prelude::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, UNIX_EPOCH};
use ttf_parser::{fonts_in_collection, name_id, Face};
use walkdir::WalkDir;

pub fn is_supported_font_path(path: &Path) -> bool {
    FontFormat::from_path(path).is_some()
}

/// Normalizes a filesystem path without Windows `\\?\` verbatim prefixes.
pub fn normalize_path(path: &Path) -> PathBuf {
    dunce::canonicalize(path).unwrap_or_else(|_| dunce::simplified(path).to_path_buf())
}

/// Produces a case-insensitive key for path maps on Windows (exact on Unix).
pub fn path_key(path: &Path) -> String {
    let s = dunce::simplified(path).to_string_lossy();
    if cfg!(windows) {
        s.replace('/', "\\").to_lowercase()
    } else {
        s.into_owned()
    }
}

/// Deterministic 128-bit FNV-1a hex ID from normalized file path and collection face index.
pub fn make_font_id(file_path: &Path, face_index: u32) -> String {
    let key = path_key(file_path);
    let mut hash: u128 = 0x6c62272e07bb0142_62b821756295c58d;
    const PRIME: u128 = 0x0000000001000000_000000000000013b;
    for b in key.as_bytes() {
        hash ^= *b as u128;
        hash = hash.wrapping_mul(PRIME);
    }
    hash ^= 0xff;
    hash = hash.wrapping_mul(PRIME);
    for b in face_index.to_le_bytes() {
        hash ^= b as u128;
        hash = hash.wrapping_mul(PRIME);
    }
    format!("{hash:032x}")
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn extract_name(face: &Face<'_>, id: u16) -> Option<String> {
    // Prefer English US (0x0409) Unicode record first, then any Unicode record.
    let mut fallback: Option<String> = None;
    for name in face.names() {
        if name.name_id != id || !name.is_unicode() {
            continue;
        }
        if let Some(text) = name.to_string() {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                continue;
            }
            if name.language_id == 0x0409 {
                return Some(trimmed.to_string());
            }
            if fallback.is_none() {
                fallback = Some(trimmed.to_string());
            }
        }
    }
    fallback
}

fn decode_sfnt_bytes(raw: Vec<u8>, format: FontFormat) -> Result<Vec<u8>, String> {
    match format {
        FontFormat::Ttf | FontFormat::Otf | FontFormat::Ttc => Ok(raw),
        FontFormat::Woff => {
            wuff::decompress_woff1(&raw).map_err(|e| format!("WOFF1 decode failed: {e:?}"))
        }
        FontFormat::Woff2 => {
            wuff::decompress_woff2(&raw).map_err(|e| format!("WOFF2 decode failed: {e:?}"))
        }
    }
}

pub fn parse_font_file(path: &Path, folder_id: &str) -> Result<Vec<FontFaceRecord>, String> {
    let format = FontFormat::from_path(path)
        .ok_or_else(|| format!("Unsupported font extension: {}", path.display()))?;

    let normalized = normalize_path(path);
    let metadata = fs::metadata(&normalized)
        .map_err(|e| format!("Failed to read metadata for {}: {e}", normalized.display()))?;
    let file_size = metadata.len();
    let modified_ms = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let raw = fs::read(&normalized)
        .map_err(|e| format!("Failed to read {}: {e}", normalized.display()))?;
    let sfnt = decode_sfnt_bytes(raw, format)?;

    let face_count = match format {
        FontFormat::Ttc => fonts_in_collection(&sfnt).unwrap_or(1),
        _ => 1,
    };

    let file_path_str = normalized.to_string_lossy().into_owned();
    let file_name = normalized
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| file_path_str.clone());
    let stem = normalized
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Unknown Font".to_string());

    let mut records = Vec::with_capacity(face_count as usize);
    for idx in 0..face_count {
        let face = match Face::parse(&sfnt, idx) {
            Ok(f) => f,
            Err(err) => {
                if face_count == 1 {
                    return Err(format!(
                        "Failed to parse font {}: {err:?}",
                        normalized.display()
                    ));
                }
                continue;
            }
        };

        let family = extract_name(&face, name_id::TYPOGRAPHIC_FAMILY)
            .or_else(|| extract_name(&face, name_id::FAMILY))
            .unwrap_or_else(|| stem.clone());

        let subfamily = extract_name(&face, name_id::TYPOGRAPHIC_SUBFAMILY)
            .or_else(|| extract_name(&face, name_id::SUBFAMILY))
            .unwrap_or_else(|| "Regular".to_string());

        let full_name = extract_name(&face, name_id::FULL_NAME)
            .unwrap_or_else(|| format!("{family} {subfamily}"));

        let postscript_name = extract_name(&face, name_id::POST_SCRIPT_NAME);
        let version = extract_name(&face, name_id::VERSION);

        let axes: Vec<VariationAxis> = face
            .variation_axes()
            .into_iter()
            .map(|axis| {
                let bytes = axis.tag.to_bytes();
                let tag = String::from_utf8_lossy(&bytes).into_owned();
                VariationAxis {
                    tag,
                    min: axis.min_value,
                    default: axis.def_value,
                    max: axis.max_value,
                }
            })
            .collect();

        records.push(FontFaceRecord {
            id: make_font_id(&normalized, idx),
            folder_id: folder_id.to_string(),
            file_path: file_path_str.clone(),
            file_name: file_name.clone(),
            face_index: idx,
            family,
            subfamily,
            full_name,
            postscript_name,
            version,
            format,
            weight: face.weight().to_number(),
            width: face.width().to_number(),
            is_italic: face.is_italic() || face.is_oblique(),
            is_variable: face.is_variable(),
            axes,
            glyph_count: face.number_of_glyphs(),
            file_size,
            modified_ms,
            activatable: format.is_activatable_on_windows(),
            active: false,
        });
    }

    if records.is_empty() {
        return Err(format!(
            "No valid font faces found in {}",
            normalized.display()
        ));
    }

    Ok(records)
}

/// Retries parsing briefly to tolerate files still being copied/written by the OS.
pub fn parse_font_file_with_retry(
    path: &Path,
    folder_id: &str,
) -> Result<Vec<FontFaceRecord>, String> {
    let backoffs = [100_u64, 250, 500];
    let mut last_err = String::new();
    for (attempt, delay) in std::iter::once(0_u64).chain(backoffs).enumerate() {
        if attempt > 0 {
            thread::sleep(Duration::from_millis(delay));
        }
        match parse_font_file(path, folder_id) {
            Ok(records) => return Ok(records),
            Err(err) => last_err = err,
        }
    }
    Err(last_err)
}

pub fn scan_folder(folder_path: &Path) -> Vec<FontFaceRecord> {
    let normalized_root = normalize_path(folder_path);
    if !normalized_root.is_dir() {
        return Vec::new();
    }
    let folder_id = normalized_root.to_string_lossy().into_owned();

    let candidate_paths: Vec<PathBuf> = WalkDir::new(&normalized_root)
        .follow_links(false)
        .into_iter()
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_file() && is_supported_font_path(entry.path()))
        .map(|entry| entry.into_path())
        .collect();

    candidate_paths
        .par_iter()
        .flat_map_iter(|path| parse_font_file(path, &folder_id).unwrap_or_default())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_font_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let bad_file = dir.path().join("broken.ttf");
        fs::write(&bad_file, b"not a valid font file").unwrap();
        let res = parse_font_file(&bad_file, "test-folder");
        assert!(res.is_err());
    }

    #[test]
    fn parses_real_windows_system_font_when_present() {
        let candidates = [
            Path::new("C:\\Windows\\Fonts\\arial.ttf"),
            Path::new("C:\\Windows\\Fonts\\segoeui.ttf"),
            Path::new("C:\\Windows\\Fonts\\calibri.ttf"),
        ];
        if let Some(font_path) = candidates.into_iter().find(|p| p.exists()) {
            let faces = parse_font_file(font_path, "sys-fonts").expect("system font should parse");
            assert!(!faces.is_empty());
            let face = &faces[0];
            assert!(!face.family.is_empty());
            assert!(face.weight >= 100 && face.weight <= 1000);
            assert!(face.glyph_count > 0);
            assert!(face.activatable);
        }
    }
}
