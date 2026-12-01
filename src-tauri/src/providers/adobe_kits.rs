use crate::models::{
    AdobeFamilyLookup, AdobeKit, AdobeKitFamily, AdobeStatus, AdobeVariationInfo,
};
use serde::Deserialize;

const TYPEKIT_BASE: &str = "https://typekit.com/api/v1/json";
const KEYRING_SERVICE: &str = "com.fontrust.app";
const KEYRING_USER: &str = "adobe_fonts_api_token";

#[derive(Debug, Deserialize)]
struct TypekitErrorBody {
    #[serde(default)]
    errors: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct KitsListResponse {
    #[serde(default)]
    kits: Vec<KitRef>,
}

#[derive(Debug, Deserialize)]
struct KitRef {
    id: String,
}

#[derive(Debug, Deserialize)]
struct KitDetailResponse {
    kit: RawKit,
}

#[derive(Debug, Deserialize)]
struct RawKit {
    id: String,
    name: String,
    #[serde(default)]
    domains: Vec<String>,
    #[serde(default)]
    analytics: bool,
    #[serde(default)]
    families: Vec<RawKitFamily>,
}

#[derive(Debug, Deserialize)]
struct RawKitFamily {
    id: String,
    name: String,
    slug: String,
    #[serde(default = "default_subset")]
    subset: String,
    #[serde(default)]
    css_names: Vec<String>,
    #[serde(default)]
    css_stack: String,
    #[serde(default)]
    variations: Vec<String>,
}

fn default_subset() -> String {
    "default".to_string()
}

#[derive(Debug, Deserialize)]
struct FamilyDetailResponse {
    family: RawFamilyDetail,
}

#[derive(Debug, Deserialize)]
struct RawFamilyDetail {
    id: String,
    name: String,
    slug: String,
    #[serde(default)]
    css_names: Vec<String>,
    #[serde(default)]
    variations: Vec<RawFamilyVariation>,
}

#[derive(Debug, Deserialize)]
struct RawFamilyVariation {
    id: String,
    name: String,
    fvd: String,
}

pub fn save_token(token: &str) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Adobe Fonts API token cannot be empty.".to_string());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| format!("Failed opening credential store: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed saving Adobe token to Windows Credential Manager: {e}"))
}

pub fn load_token() -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| format!("Failed opening credential store: {e}"))?;
    match entry.get_password() {
        Ok(tok) => Ok(Some(tok)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed reading Adobe token: {e}")),
    }
}

pub fn delete_token() -> Result<(), String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| format!("Failed opening credential store: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed removing Adobe token: {e}")),
    }
}

pub fn mask_token(token: &str) -> String {
    let chars: Vec<char> = token.chars().collect();
    if chars.len() <= 4 {
        return "••••".to_string();
    }
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("••••••••{tail}")
}

pub fn get_status() -> Result<AdobeStatus, String> {
    let tok = load_token()?;
    Ok(AdobeStatus {
        connected: tok.is_some(),
        masked_token: tok.as_deref().map(mask_token),
    })
}

fn is_safe_adobe_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

async fn parse_typekit_error(resp: reqwest::Response) -> String {
    let status = resp.status();
    if let Ok(body) = resp.json::<TypekitErrorBody>().await {
        if !body.errors.is_empty() {
            return format!("Adobe Fonts API ({status}): {}", body.errors.join("; "));
        }
    }
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return "Invalid or expired Adobe Fonts API token.".to_string();
    }
    format!("Adobe Fonts API returned HTTP {status}")
}

fn map_kit(raw: RawKit) -> AdobeKit {
    let css_url = format!("https://use.typekit.net/{}.css", raw.id);
    let families = raw
        .families
        .into_iter()
        .map(|f| {
            let css_stack = if f.css_stack.trim().is_empty() {
                let first = f.css_names.first().cloned().unwrap_or_else(|| f.slug.clone());
                format!("\"{first}\", sans-serif")
            } else {
                f.css_stack
            };
            AdobeKitFamily {
                id: f.id,
                name: f.name,
                slug: f.slug,
                subset: f.subset,
                css_names: f.css_names,
                css_stack,
                variations: f.variations,
            }
        })
        .collect();

    AdobeKit {
        id: raw.id,
        name: raw.name,
        domains: raw.domains,
        analytics: raw.analytics,
        families,
        css_url,
    }
}

pub async fn get_kit(
    client: &reqwest::Client,
    token: &str,
    kit_id: &str,
) -> Result<AdobeKit, String> {
    if !is_safe_adobe_id(kit_id) {
        return Err("Invalid Adobe Kit ID.".to_string());
    }
    let url = format!("{TYPEKIT_BASE}/kits/{kit_id}");
    let resp = client
        .get(&url)
        .header("X-Typekit-Token", token)
        .send()
        .await
        .map_err(|e| format!("Failed connecting to Adobe Fonts API: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    let detail: KitDetailResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing Adobe Kit JSON: {e}"))?;
    Ok(map_kit(detail.kit))
}

pub async fn list_kits(client: &reqwest::Client, token: &str) -> Result<Vec<AdobeKit>, String> {
    let url = format!("{TYPEKIT_BASE}/kits");
    let resp = client
        .get(&url)
        .header("X-Typekit-Token", token)
        .send()
        .await
        .map_err(|e| format!("Failed connecting to Adobe Fonts API: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    let list: KitsListResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing Adobe Kits list: {e}"))?;

    let mut kits = Vec::with_capacity(list.kits.len());
    for k in list.kits {
        if is_safe_adobe_id(&k.id) {
            kits.push(get_kit(client, token, &k.id).await?);
        }
    }
    Ok(kits)
}

pub async fn lookup_family(
    client: &reqwest::Client,
    token: Option<&str>,
    slug_or_id: &str,
) -> Result<AdobeFamilyLookup, String> {
    let clean = slug_or_id.trim().to_lowercase();
    if !is_safe_adobe_id(&clean) {
        return Err("Invalid Adobe font family slug or ID.".to_string());
    }
    let url = format!("{TYPEKIT_BASE}/families/{clean}");
    let mut req = client.get(&url);
    if let Some(tok) = token {
        req = req.header("X-Typekit-Token", tok);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed looking up Adobe font family: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    let detail: FamilyDetailResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing Adobe family JSON: {e}"))?;

    Ok(AdobeFamilyLookup {
        id: detail.family.id,
        name: detail.family.name,
        slug: detail.family.slug,
        css_names: detail.family.css_names,
        variations: detail
            .family
            .variations
            .into_iter()
            .map(|v| AdobeVariationInfo {
                id: v.id,
                name: v.name,
                fvd: v.fvd,
            })
            .collect(),
    })
}

pub async fn add_family_to_kit(
    client: &reqwest::Client,
    token: &str,
    kit_id: &str,
    family_slug_or_id: &str,
    variations: Option<Vec<String>>,
) -> Result<AdobeKit, String> {
    if !is_safe_adobe_id(kit_id) {
        return Err("Invalid Adobe Kit ID.".to_string());
    }
    let lookup = lookup_family(client, Some(token), family_slug_or_id).await?;
    let chosen_fvds: Vec<String> = match variations {
        Some(v) if !v.is_empty() => v,
        _ => {
            let defaults: Vec<String> = lookup
                .variations
                .iter()
                .filter(|v| v.fvd == "n4" || v.fvd == "i4" || v.fvd == "n7")
                .map(|v| v.fvd.clone())
                .collect();
            if defaults.is_empty() {
                lookup
                    .variations
                    .iter()
                    .take(3)
                    .map(|v| v.fvd.clone())
                    .collect()
            } else {
                defaults
            }
        }
    };

    let url = format!("{TYPEKIT_BASE}/kits/{kit_id}/families/{}", lookup.id);
    let mut form_params: Vec<(&str, String)> = vec![("subset", "default".to_string())];
    for fvd in chosen_fvds {
        form_params.push(("variations[]", fvd));
    }

    let resp = client
        .post(&url)
        .header("X-Typekit-Token", token)
        .form(&form_params)
        .send()
        .await
        .map_err(|e| format!("Failed adding family to Adobe Kit: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    get_kit(client, token, kit_id).await
}

pub async fn remove_family_from_kit(
    client: &reqwest::Client,
    token: &str,
    kit_id: &str,
    family_id: &str,
) -> Result<AdobeKit, String> {
    if !is_safe_adobe_id(kit_id) || !is_safe_adobe_id(family_id) {
        return Err("Invalid Adobe Kit or family ID.".to_string());
    }
    let url = format!("{TYPEKIT_BASE}/kits/{kit_id}/families/{family_id}");
    let resp = client
        .delete(&url)
        .header("X-Typekit-Token", token)
        .send()
        .await
        .map_err(|e| format!("Failed removing family from Adobe Kit: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    get_kit(client, token, kit_id).await
}

pub async fn publish_kit(
    client: &reqwest::Client,
    token: &str,
    kit_id: &str,
) -> Result<AdobeKit, String> {
    if !is_safe_adobe_id(kit_id) {
        return Err("Invalid Adobe Kit ID.".to_string());
    }
    let url = format!("{TYPEKIT_BASE}/kits/{kit_id}/publish");
    let resp = client
        .post(&url)
        .header("X-Typekit-Token", token)
        .send()
        .await
        .map_err(|e| format!("Failed publishing Adobe Kit: {e}"))?;
    if !resp.status().is_success() {
        return Err(parse_typekit_error(resp).await);
    }
    get_kit(client, token, kit_id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_typekit_kit_json_and_fvd() {
        let json = r#"{
            "kit": {
                "id": "abc1def",
                "name": "Portfolio Web",
                "domains": ["localhost", "example.com"],
                "analytics": false,
                "families": [
                    {
                        "id": "gkmg",
                        "name": "Proxima Nova",
                        "slug": "proxima-nova",
                        "subset": "default",
                        "css_names": ["proxima-nova"],
                        "css_stack": "\"proxima-nova\",sans-serif",
                        "variations": ["n4", "i4", "n7"]
                    }
                ]
            }
        }"#;
        let parsed: KitDetailResponse = serde_json::from_str(json).unwrap();
        let kit = map_kit(parsed.kit);
        assert_eq!(kit.id, "abc1def");
        assert_eq!(kit.css_url, "https://use.typekit.net/abc1def.css");
        assert_eq!(kit.families.len(), 1);
        assert_eq!(kit.families[0].variations, vec!["n4", "i4", "n7"]);
    }
}
