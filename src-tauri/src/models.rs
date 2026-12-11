use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FontFormat {
    Ttf,
    Otf,
    Ttc,
    Woff,
    Woff2,
}

impl FontFormat {
    pub fn from_path(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "ttf" => Some(Self::Ttf),
            "otf" => Some(Self::Otf),
            "ttc" => Some(Self::Ttc),
            "woff" => Some(Self::Woff),
            "woff2" => Some(Self::Woff2),
            _ => None,
        }
    }

    pub fn mime_type(self) -> &'static str {
        match self {
            Self::Ttf => "font/ttf",
            Self::Otf => "font/otf",
            Self::Ttc => "font/collection",
            Self::Woff => "font/woff",
            Self::Woff2 => "font/woff2",
        }
    }

    pub fn is_activatable_on_windows(self) -> bool {
        matches!(self, Self::Ttf | Self::Otf | Self::Ttc)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VariationAxis {
    pub tag: String,
    pub min: f32,
    pub default: f32,
    pub max: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontFaceRecord {
    pub id: String,
    pub folder_id: String,
    pub file_path: String,
    pub file_name: String,
    pub face_index: u32,
    pub family: String,
    pub subfamily: String,
    pub full_name: String,
    pub postscript_name: Option<String>,
    pub version: Option<String>,
    pub format: FontFormat,
    pub weight: u16,
    pub width: u16,
    pub is_italic: bool,
    pub is_variable: bool,
    pub axes: Vec<VariationAxis>,
    pub glyph_count: u16,
    pub file_size: u64,
    pub modified_ms: u64,
    pub activatable: bool,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchedFolder {
    pub id: String,
    pub path: String,
    pub name: String,
    pub exists: bool,
    pub font_count: usize,
    pub active_count: usize,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_true")]
    pub deactivate_on_exit: bool,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default)]
    pub minimize_on_minimize: bool,
    #[serde(default = "default_true")]
    pub register_user_fonts: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            deactivate_on_exit: true,
            minimize_to_tray: true,
            minimize_on_minimize: false,
            register_user_fonts: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FontSource {
    Local,
    Google,
    System,
    AdobeKit,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontRef {
    pub source: FontSource,
    pub key: String,
    pub family: String,
    #[serde(default)]
    pub provider_meta: Option<String>,
}

impl FontRef {
    pub fn matches(&self, other: &Self) -> bool {
        self.source == other.source && self.key.eq_ignore_ascii_case(&other.key)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontCollection {
    pub id: String,
    pub name: String,
    pub color: String,
    #[serde(default)]
    pub items: Vec<FontRef>,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleFontFamily {
    pub id: String,
    pub family: String,
    pub category: String,
    pub subsets: Vec<String>,
    pub def_subset: String,
    pub weights: Vec<u16>,
    pub styles: Vec<String>,
    pub variable: bool,
    pub last_modified: String,
    pub license: Option<String>,
    pub preview_weight: u16,
    pub preview_style: String,
    pub cached_variants: Vec<String>,
    pub active_variants: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleCatalogResponse {
    pub families: Vec<GoogleFontFamily>,
    pub fetched_at_ms: u64,
    pub cache_size_bytes: u64,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleVariantRequest {
    pub weight: u16,
    pub style: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleActivationResult {
    pub family_id: String,
    pub active_variants: Vec<String>,
    pub cached_variants: Vec<String>,
    pub failed: Vec<String>,
    pub cache_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleCacheClearResult {
    pub removed_files: usize,
    pub freed_bytes: u64,
    pub remaining_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SystemFontOrigin {
    Windows,
    User,
    CreativeCloud,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontStyle {
    pub full_name: String,
    pub style_name: String,
    pub weight: u16,
    pub is_italic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontFamily {
    pub family: String,
    pub styles: Vec<SystemFontStyle>,
    pub origin: SystemFontOrigin,
    pub managed_by_fontrust: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontsResponse {
    pub families: Vec<SystemFontFamily>,
    pub total_faces: usize,
    pub creative_cloud_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeStatus {
    pub connected: bool,
    pub masked_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeKitFamily {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub subset: String,
    pub css_names: Vec<String>,
    pub css_stack: String,
    pub variations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeKit {
    pub id: String,
    pub name: String,
    pub domains: Vec<String>,
    pub analytics: bool,
    pub families: Vec<AdobeKitFamily>,
    pub css_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeVariationInfo {
    pub id: String,
    pub name: String,
    pub fvd: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeFamilyLookup {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub css_names: Vec<String>,
    pub variations: Vec<AdobeVariationInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PersistedConfig {
    pub watched_folders: Vec<String>,
    pub active_file_paths: Vec<String>,
    #[serde(default)]
    pub active_google_files: Vec<String>,
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub favorites: Vec<FontRef>,
    #[serde(default)]
    pub collections: Vec<FontCollection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySnapshot {
    pub folders: Vec<WatchedFolder>,
    pub fonts: Vec<FontFaceRecord>,
    pub settings: AppSettings,
    pub favorites: Vec<FontRef>,
    pub collections: Vec<FontCollection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchDeltaPayload {
    pub added: Vec<FontFaceRecord>,
    pub updated: Vec<FontFaceRecord>,
    pub removed_ids: Vec<String>,
    pub folders: Vec<WatchedFolder>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivationResult {
    pub changed_ids: Vec<String>,
    pub active: bool,
    pub failed: Vec<String>,
    pub folders: Vec<WatchedFolder>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiBridgeStatus {
    pub bridge_dir: String,
    pub manifest_path: String,
    pub css_path: String,
    pub markdown_path: String,
    pub active_font_count: usize,
    pub active_family_count: usize,
    pub user_registered_count: usize,
    pub register_user_fonts: bool,
    pub updated_at_ms: u64,
}
