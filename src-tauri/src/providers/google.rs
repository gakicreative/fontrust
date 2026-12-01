use crate::models::{
    GoogleCacheClearResult, GoogleCatalogResponse, GoogleFontFamily, GoogleVariantRequest,
};
use crate::parser::{normalize_path, now_ms, path_key};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, UNIX_EPOCH};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use ttf_parser::Face;

const FONTSOURCE_LIST_URL: &str = "https://api.fontsource.org/v1/fonts";
const CATALOG_TTL_SECS: u64 = 24 * 60 * 60;
static TMP_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawFontsourceListItem {
    id: String,
    family: String,
    #[serde(default)]
    subsets: Vec<String>,
    #[serde(default)]
    weights: Vec<u16>,
    #[serde(default)]
    styles: Vec<String>,
    #[serde(default = "default_latin")]
    def_subset: String,
    #[serde(default)]
    variable: bool,
    #[serde(default)]
    last_modified: String,
    #[serde(default = "default_category")]
    category: String,
    #[serde(default)]
    license: Option<String>,
    #[serde(rename = "type", default)]
    font_type: String,
}

fn default_latin() -> String {
    "latin".to_string()
}

fn default_category() -> String {
    "sans-serif".to_string()
}

#[derive(Debug, Deserialize)]
struct RawFontsourceDetail {
    #[serde(default)]
    variants: HashMap<String, HashMap<String, HashMap<String, RawVariantEntry>>>,
}

#[derive(Debug, Deserialize)]
struct RawVariantEntry {
    url: RawVariantUrls,
}

#[derive(Debug, Deserialize)]
struct RawVariantUrls {
    ttf: Option<String>,
}

pub fn is_safe_slug(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 80
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

pub fn is_valid_style(style: &str) -> bool {
    style == "normal" || style == "italic"
}

pub fn variant_key(weight: u16, style: &str) -> String {
    format!("{weight}:{style}")
}

pub fn preview_cache_path(cache_dir: &Path, id: &str, subset: &str, weight: u16, style: &str) -> PathBuf {
    cache_dir
        .join("previews")
        .join(format!("{id}__{subset}__{weight}__{style}.woff2"))
}

pub fn ttf_cache_path(cache_dir: &Path, id: &str, subset: &str, weight: u16, style: &str) -> PathBuf {
    cache_dir
        .join("fonts")
        .join(id)
        .join(format!("{subset}-{weight}-{style}.ttf"))
}

pub fn build_woff2_cdn_url(id: &str, subset: &str, weight: u16, style: &str) -> Result<String, String> {
    if !is_safe_slug(id) || !is_safe_slug(subset) || !is_valid_style(style) {
        return Err("Invalid Google Font identifier or style".to_string());
    }
    Ok(format!(
        "https://cdn.jsdelivr.net/fontsource/fonts/{id}@latest/{subset}-{weight}-{style}.woff2"
    ))
}

pub fn build_ttf_cdn_url(id: &str, subset: &str, weight: u16, style: &str) -> Result<String, String> {
    if !is_safe_slug(id) || !is_safe_slug(subset) || !is_valid_style(style) {
        return Err("Invalid Google Font identifier or style".to_string());
    }
    Ok(format!(
        "https://cdn.jsdelivr.net/fontsource/fonts/{id}@latest/{subset}-{weight}-{style}.ttf"
    ))
}

fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create cache dir {}: {e}", parent.display()))?;
    }
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp = target.with_extension(format!("tmp.{seq}"));
    fs::write(&tmp, bytes).map_err(|e| format!("Failed to write cache temp file: {e}"))?;
    if target.exists() {
        let _ = fs::remove_file(&tmp);
        return Ok(());
    }
    if fs::rename(&tmp, target).is_err() {
        let _ = fs::remove_file(&tmp);
    }
    Ok(())
}

pub fn compute_cache_size(cache_dir: &Path) -> u64 {
    let mut total = 0_u64;
    for sub in ["previews", "fonts"] {
        let dir = cache_dir.join(sub);
        if !dir.is_dir() {
            continue;
        }
        for entry in walkdir::WalkDir::new(dir).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                total += entry.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }
    total
}

fn scan_family_cached_and_active(
    cache_dir: &Path,
    id: &str,
    active_keys: &HashSet<String>,
) -> (Vec<String>, Vec<String>) {
    let fam_dir = cache_dir.join("fonts").join(id);
    if !fam_dir.is_dir() {
        return (Vec::new(), Vec::new());
    }
    let Ok(entries) = fs::read_dir(&fam_dir) else {
        return (Vec::new(), Vec::new());
    };
    let mut cached = Vec::new();
    let mut active = Vec::new();
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("ttf") {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        // Filename pattern: <subset>-<weight>-<style>
        let mut parts = stem.rsplitn(3, '-');
        let Some(style) = parts.next() else { continue };
        let Some(weight_str) = parts.next() else { continue };
        let Ok(weight) = weight_str.parse::<u16>() else { continue };
        let vk = variant_key(weight, style);
        if !cached.contains(&vk) {
            cached.push(vk.clone());
        }
        if active_keys.contains(&path_key(&path)) && !active.contains(&vk) {
            active.push(vk);
        }
    }
    (cached, active)
}

pub fn choose_preview_variant(weights: &[u16], styles: &[String]) -> (u16, String) {
    let weight = if weights.contains(&400) {
        400
    } else if !weights.is_empty() {
        *weights
            .iter()
            .min_by_key(|w| (**w as i32 - 400).abs())
            .unwrap_or(&400)
    } else {
        400
    };
    let style = if styles.iter().any(|s| s == "normal") || styles.is_empty() {
        "normal".to_string()
    } else {
        styles[0].clone()
    };
    (weight, style)
}

pub async fn fetch_catalog(
    client: &reqwest::Client,
    cache_dir: &Path,
    active_keys: &HashSet<String>,
    force_refresh: bool,
) -> Result<GoogleCatalogResponse, String> {
    let catalog_path = cache_dir.join("catalog.json");
    let mut from_cache = false;
    let mut fetched_at_ms = now_ms();

    let raw_items: Vec<RawFontsourceListItem> = if !force_refresh && catalog_path.is_file() {
        let is_fresh = fs::metadata(&catalog_path)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| {
                let age = std::time::SystemTime::now().duration_since(t).ok()?;
                let ts = t.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
                Some((age < Duration::from_secs(CATALOG_TTL_SECS), ts))
            });
        if let Some((true, ts)) = is_fresh {
            if let Ok(text) = fs::read_to_string(&catalog_path) {
                if let Ok(parsed) = serde_json::from_str::<Vec<RawFontsourceListItem>>(&text) {
                    from_cache = true;
                    fetched_at_ms = ts;
                    parsed
                } else {
                    download_and_save_catalog(client, &catalog_path).await?
                }
            } else {
                download_and_save_catalog(client, &catalog_path).await?
            }
        } else {
            download_and_save_catalog(client, &catalog_path).await?
        }
    } else {
        download_and_save_catalog(client, &catalog_path).await?
    };

    let families = raw_items
        .into_iter()
        .filter(|item| item.font_type.is_empty() || item.font_type == "google")
        .map(|item| {
            let mut weights = item.weights;
            if weights.is_empty() {
                weights.push(400);
            }
            weights.sort_unstable();
            weights.dedup();
            let styles = if item.styles.is_empty() {
                vec!["normal".to_string()]
            } else {
                item.styles
            };
            let (preview_weight, preview_style) = choose_preview_variant(&weights, &styles);
            let (cached_variants, active_variants) =
                scan_family_cached_and_active(cache_dir, &item.id, active_keys);

            GoogleFontFamily {
                id: item.id,
                family: item.family,
                category: item.category,
                subsets: item.subsets,
                def_subset: item.def_subset,
                weights,
                styles,
                variable: item.variable,
                last_modified: item.last_modified,
                license: item.license,
                preview_weight,
                preview_style,
                cached_variants,
                active_variants,
            }
        })
        .collect();

    Ok(GoogleCatalogResponse {
        families,
        fetched_at_ms,
        cache_size_bytes: compute_cache_size(cache_dir),
        from_cache,
    })
}

async fn download_and_save_catalog(
    client: &reqwest::Client,
    catalog_path: &Path,
) -> Result<Vec<RawFontsourceListItem>, String> {
    let resp = client
        .get(FONTSOURCE_LIST_URL)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Google Fonts catalog: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Catalog request returned HTTP {}", resp.status()));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading catalog response: {e}"))?;
    let parsed: Vec<RawFontsourceListItem> = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Invalid catalog JSON format: {e}"))?;
    let _ = atomic_write_bytes(catalog_path, &bytes);
    Ok(parsed)
}

pub async fn get_or_fetch_preview_woff2(
    client: &reqwest::Client,
    cache_dir: &Path,
    id: &str,
    subset: &str,
    weight: u16,
    style: &str,
) -> Result<Vec<u8>, String> {
    let url = build_woff2_cdn_url(id, subset, weight, style)?;
    let path = preview_cache_path(cache_dir, id, subset, weight, style);
    if path.is_file() {
        if let Ok(bytes) = fs::read(&path) {
            if !bytes.is_empty() {
                return Ok(bytes);
            }
        }
    }

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Preview download failed: {e}"))?;

    let bytes = if resp.status().is_success() {
        resp.bytes()
            .await
            .map_err(|e| format!("Failed reading preview bytes: {e}"))?
            .to_vec()
    } else if subset != "latin" {
        // Fallback to latin subset when a non-latin default subset preview isn't built.
        let fallback_url = build_woff2_cdn_url(id, "latin", weight, style)?;
        let fb = client
            .get(&fallback_url)
            .send()
            .await
            .map_err(|e| format!("Fallback preview download failed: {e}"))?;
        if !fb.status().is_success() {
            return Err(format!("Preview unavailable (HTTP {})", fb.status()));
        }
        fb.bytes()
            .await
            .map_err(|e| format!("Failed reading fallback preview bytes: {e}"))?
            .to_vec()
    } else {
        return Err(format!("Preview unavailable (HTTP {})", resp.status()));
    };

    let _ = atomic_write_bytes(&path, &bytes);
    Ok(bytes)
}

async fn resolve_detail_ttf_url(
    client: &reqwest::Client,
    id: &str,
    subset: &str,
    weight: u16,
    style: &str,
) -> Result<String, String> {
    let detail_url = format!("{FONTSOURCE_LIST_URL}/{id}");
    let resp = client
        .get(&detail_url)
        .send()
        .await
        .map_err(|e| format!("Failed fetching font detail: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Font detail HTTP {}", resp.status()));
    }
    let detail: RawFontsourceDetail = resp
        .json()
        .await
        .map_err(|e| format!("Invalid font detail JSON: {e}"))?;

    let w_key = weight.to_string();
    let style_map = detail
        .variants
        .get(&w_key)
        .and_then(|styles| styles.get(style))
        .ok_or_else(|| format!("Variant {weight} {style} not available for {id}"))?;

    let entry = style_map
        .get(subset)
        .or_else(|| style_map.get("latin"))
        .or_else(|| style_map.values().next())
        .ok_or_else(|| format!("No subset URLs found for {id} {weight} {style}"))?;

    entry
        .url
        .ttf
        .clone()
        .ok_or_else(|| format!("TTF format not offered for {id} {weight} {style}"))
}

pub async fn ensure_google_ttf(
    client: &reqwest::Client,
    cache_dir: &Path,
    id: &str,
    subset: &str,
    weight: u16,
    style: &str,
) -> Result<PathBuf, String> {
    let direct_url = build_ttf_cdn_url(id, subset, weight, style)?;
    let target = ttf_cache_path(cache_dir, id, subset, weight, style);
    if target.is_file() {
        if let Ok(meta) = fs::metadata(&target) {
            if meta.len() > 256 {
                return Ok(normalize_path(&target));
            }
        }
    }

    let resp = client
        .get(&direct_url)
        .send()
        .await
        .map_err(|e| format!("Failed downloading TTF: {e}"))?;

    let bytes = if resp.status().is_success() {
        resp.bytes()
            .await
            .map_err(|e| format!("Failed reading TTF bytes: {e}"))?
            .to_vec()
    } else {
        let resolved_url = resolve_detail_ttf_url(client, id, subset, weight, style).await?;
        let fb = client
            .get(&resolved_url)
            .send()
            .await
            .map_err(|e| format!("Failed downloading resolved TTF: {e}"))?;
        if !fb.status().is_success() {
            return Err(format!("TTF download failed (HTTP {})", fb.status()));
        }
        fb.bytes()
            .await
            .map_err(|e| format!("Failed reading resolved TTF bytes: {e}"))?
            .to_vec()
    };

    // Guard against caching error pages or corrupted downloads.
    Face::parse(&bytes, 0)
        .map_err(|_| format!("Downloaded file for {id} {weight} {style} is not a valid TTF"))?;

    atomic_write_bytes(&target, &bytes)?;
    Ok(normalize_path(&target))
}

pub async fn download_variants_concurrent(
    client: reqwest::Client,
    cache_dir: PathBuf,
    family_id: String,
    subset: String,
    variants: Vec<GoogleVariantRequest>,
) -> Vec<(GoogleVariantRequest, Result<PathBuf, String>)> {
    let semaphore = Arc::new(Semaphore::new(6));
    let mut join_set = JoinSet::new();

    for req in variants {
        let sem = Arc::clone(&semaphore);
        let cli = client.clone();
        let dir = cache_dir.clone();
        let fid = family_id.clone();
        let sub = subset.clone();
        join_set.spawn(async move {
            let _permit = sem.acquire_owned().await;
            let res = ensure_google_ttf(&cli, &dir, &fid, &sub, req.weight, &req.style).await;
            (req, res)
        });
    }

    let mut out = Vec::new();
    while let Some(joined) = join_set.join_next().await {
        if let Ok(item) = joined {
            out.push(item);
        }
    }
    out
}

pub fn list_family_variants_status(
    cache_dir: &Path,
    family_id: &str,
    active_keys: &HashSet<String>,
) -> (Vec<String>, Vec<String>) {
    scan_family_cached_and_active(cache_dir, family_id, active_keys)
}

pub fn clear_inactive_cache(
    cache_dir: &Path,
    active_keys: &HashSet<String>,
) -> GoogleCacheClearResult {
    let mut removed_files = 0_usize;
    let mut freed_bytes = 0_u64;

    let previews_dir = cache_dir.join("previews");
    if previews_dir.is_dir() {
        for entry in walkdir::WalkDir::new(&previews_dir)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if entry.file_type().is_file() {
                let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                if fs::remove_file(entry.path()).is_ok() {
                    removed_files += 1;
                    freed_bytes += len;
                }
            }
        }
    }

    let fonts_dir = cache_dir.join("fonts");
    if fonts_dir.is_dir() {
        for entry in walkdir::WalkDir::new(&fonts_dir)
            .contents_first(true)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if entry.file_type().is_file() {
                if active_keys.contains(&path_key(entry.path())) {
                    continue;
                }
                let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                if fs::remove_file(entry.path()).is_ok() {
                    removed_files += 1;
                    freed_bytes += len;
                }
            } else if entry.file_type().is_dir() && entry.path() != fonts_dir {
                let _ = fs::remove_dir(entry.path());
            }
        }
    }

    GoogleCacheClearResult {
        removed_files,
        freed_bytes,
        remaining_bytes: compute_cache_size(cache_dir),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_safe_cdn_urls_and_rejects_traversal() {
        let ok = build_woff2_cdn_url("inter", "latin", 400, "normal").unwrap();
        assert_eq!(
            ok,
            "https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-400-normal.woff2"
        );
        assert!(build_woff2_cdn_url("../etc", "latin", 400, "normal").is_err());
        assert!(build_ttf_cdn_url("inter", "latin/..", 400, "normal").is_err());
        assert!(build_ttf_cdn_url("inter", "latin", 400, "oblique").is_err());
    }
}
