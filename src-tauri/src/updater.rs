use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/ChristianReis07/velodl/releases/latest";
const GITHUB_RELEASES_PAGE_URL: &str =
    "https://github.com/ChristianReis07/velodl/releases/latest";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitHubReleaseUpdate {
    pub version: String,
    pub current_version: String,
    pub date: Option<String>,
    pub body: Option<String>,
    pub release_url: String,
}

fn parse_semver(raw: &str) -> Option<((u64, u64, u64), Option<String>)> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let without_build = stripped.split('+').next()?.trim();
    if without_build.is_empty() {
        return None;
    }

    let (core, pre) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p.to_string())),
        None => (without_build, None),
    };

    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = match parts.next() {
        Some(p) => p.parse::<u64>().ok()?,
        None => 0,
    };
    let patch = match parts.next() {
        Some(p) => p.parse::<u64>().ok()?,
        None => 0,
    };
    if parts.next().is_some() {
        return None;
    }

    Some(((major, minor, patch), pre))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    let (Some((cur_core, cur_pre)), Some((cand_core, cand_pre))) =
        (parse_semver(current), parse_semver(candidate))
    else {
        return false;
    };

    if cand_core != cur_core {
        return cand_core > cur_core;
    }

    cur_pre.is_some() && cand_pre.is_none()
}

pub fn parse_github_release_payload(
    current_version: &str,
    payload: &[u8],
) -> Result<Option<GitHubReleaseUpdate>, String> {
    let json: serde_json::Value = serde_json::from_slice(payload)
        .map_err(|e| format!("Resposta inválida da API do GitHub: {}", e))?;

    if json.get("draft").and_then(|v| v.as_bool()).unwrap_or(false)
        || json
            .get("prerelease")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    {
        return Ok(None);
    }

    let Some(tag_name) = json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Ok(None);
    };

    let version = tag_name
        .strip_prefix('v')
        .or_else(|| tag_name.strip_prefix('V'))
        .unwrap_or(tag_name)
        .trim()
        .to_string();

    if !is_newer_version(current_version, &version) {
        return Ok(None);
    }

    let date = json
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let body = json
        .get("body")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let release_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(GITHUB_RELEASES_PAGE_URL)
        .to_string();

    Ok(Some(GitHubReleaseUpdate {
        version,
        current_version: current_version.to_string(),
        date,
        body,
        release_url,
    }))
}

pub async fn check_github_release(app: &AppHandle) -> Result<Option<GitHubReleaseUpdate>, String> {
    let current_version = app.package_info().version.to_string();

    let client = reqwest::Client::builder()
        .user_agent(format!("VeloDL/{}", current_version))
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| format!("Falha ao inicializar cliente HTTP: {}", e))?;

    let response = client
        .get(GITHUB_LATEST_RELEASE_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Falha ao consultar GitHub Releases: {}", e))?;

    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }

    if !response.status().is_success() {
        return Err(format!(
            "GitHub Releases retornou HTTP {}",
            response.status().as_u16()
        ));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Falha ao ler resposta do GitHub Releases: {}", e))?;

    parse_github_release_payload(&current_version, &bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_newer_version() {
        assert!(is_newer_version("0.2.0", "0.2.1"));
        assert!(is_newer_version("0.2.0", "v0.3.0"));
        assert!(is_newer_version("0.2.0", "V1.0.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "v0.2.0"));
        assert!(!is_newer_version("0.2.0", "0.1.9"));
        assert!(is_newer_version("0.2.0-beta.1", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0-beta.1"));
        assert!(!is_newer_version("0.2.0", "invalid"));
        assert!(!is_newer_version("invalid", "0.3.0"));
        assert!(!is_newer_version("0.2.0", "0.2.1.3"));
    }

    #[test]
    fn test_parse_github_release_payload() {
        let newer = r#"{
            "tag_name": "v0.3.0",
            "draft": false,
            "prerelease": false,
            "published_at": "2026-12-20T12:00:00Z",
            "body": "Melhorias no downloader",
            "html_url": "https://github.com/ChristianReis07/velodl/releases/tag/v0.3.0"
        }"#;
        let parsed = parse_github_release_payload("0.2.0", newer.as_bytes())
            .expect("should parse valid payload")
            .expect("should detect newer release");
        assert_eq!(parsed.version, "0.3.0");
        assert_eq!(parsed.current_version, "0.2.0");
        assert_eq!(parsed.date.as_deref(), Some("2026-12-20T12:00:00Z"));
        assert_eq!(parsed.body.as_deref(), Some("Melhorias no downloader"));
        assert_eq!(
            parsed.release_url,
            "https://github.com/ChristianReis07/velodl/releases/tag/v0.3.0"
        );

        let same = r#"{
            "tag_name": "v0.2.0",
            "draft": false,
            "prerelease": false
        }"#;
        assert_eq!(
            parse_github_release_payload("0.2.0", same.as_bytes()).unwrap(),
            None
        );

        let older = r#"{
            "tag_name": "v0.1.9",
            "draft": false,
            "prerelease": false
        }"#;
        assert_eq!(
            parse_github_release_payload("0.2.0", older.as_bytes()).unwrap(),
            None
        );

        let draft = r#"{
            "tag_name": "v0.4.0",
            "draft": true,
            "prerelease": false
        }"#;
        assert_eq!(
            parse_github_release_payload("0.2.0", draft.as_bytes()).unwrap(),
            None
        );

        let prerelease = r#"{
            "tag_name": "v0.4.0",
            "draft": false,
            "prerelease": true
        }"#;
        assert_eq!(
            parse_github_release_payload("0.2.0", prerelease.as_bytes()).unwrap(),
            None
        );
    }
}
