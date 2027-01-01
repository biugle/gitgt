//! No authenticated API call is needed to get a new token. In particular,
//! login redirects are identical for old and new GitLab installations.
use super::{http, Request, Url};
use std::time::Duration;

const PROFILE: &str = "/-/profile/personal_access_tokens";
const SETTINGS: &str = "/-/user_settings/personal_access_tokens";

// Bundled help uses a placeholder domain and example scopes. Extract only
// the account-level path from a link or code sample. Never open the sample.
fn documented_path(help: &str) -> Option<&str> {
    let mut best = None;
    let mut has_template = false;
    for word in help.split(|c: char| c.is_whitespace() || "<>\"'`()".contains(c)) {
        let link = if let Some(url) = word.strip_prefix("https://") {
            let Some(index) = url.find('/') else { continue };
            let (host, path) = url.split_at(index);
            if host.is_empty()
                || !host
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b".:-".contains(&b))
            {
                continue;
            }
            path
        } else {
            word
        };
        let (path, query) = link.split_once('?').unwrap_or((link, ""));
        let Some(section) = path
            .strip_prefix("/-/")
            .and_then(|p| p.strip_suffix("/personal_access_tokens"))
        else {
            continue;
        };
        // Stay in personal settings even if help also describes admin or project APIs.
        if !matches!(
            section.split(['-', '_']).next(),
            Some("profile" | "user" | "account")
        ) || section.len() > 64
            || !section
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"_-".contains(&b))
        {
            continue;
        }
        // Prefer the form example over incidental references to earlier routes.
        // Ambiguous examples fall back to the platform's standard entry.
        let template = query.starts_with("name=") || query.starts_with("scopes=");
        if template && !has_template {
            has_template = true;
            best = None;
        }
        if template == has_template {
            best = Some(match best {
                Some(previous) if previous != path => SETTINGS,
                _ => path,
            });
        }
    }
    best
}

async fn instance_token_path(origin: &Url) -> Option<String> {
    let url = origin
        .join("/help/user/profile/personal_access_tokens.md")
        .ok()?;
    let mut response = http::client()
        .ok()?
        .get(url)
        .timeout(Duration::from_millis(1800))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if body.len() + chunk.len() > 128 * 1024 {
            return None;
        }
        body.extend_from_slice(&chunk);
    }
    documented_path(std::str::from_utf8(&body).ok()?).map(str::to_owned)
}

pub(super) async fn resolve(request: &Request, mut target: Url) -> (Url, Option<&'static str>) {
    match request.account.provider.as_str() {
        "github" => (target, Some("classic")),
        "gitee" => (target, Some("manage")),
        "gitlab" if request.account.host != "gitlab.com" => {
            if !request.params.contains_key("tokenEntry") {
                if let Some(path) = instance_token_path(&target).await {
                    target.set_path(&path);
                }
            }
            let alternate = if target.path() == SETTINGS {
                "legacy"
            } else {
                "modern"
            };
            (target, Some(alternate))
        }
        _ => (target, None),
    }
}

pub(super) fn target(request: &Request, origin: &Url) -> Result<Url, String> {
    let alternate = match (request.params.len(), request.params.get("tokenEntry")) {
        (0, None) => None,
        (1, Some(serde_json::Value::String(entry))) => Some(entry.as_str()),
        _ => return Err("invalid".into()),
    };
    let custom = request.account.host != "gitlab.com";
    const GITHUB: &str = "/settings/personal-access-tokens/new?name=GitGT&contents=read&issues=read&pull_requests=read";
    let path = match (request.account.provider.as_str(), alternate) {
        ("github", None) => GITHUB,
        ("github", Some("classic")) => "/settings/tokens/new",
        ("gitea", None) => "user/settings/applications",
        ("gitee", None) => "/profile/personal_access_tokens/new",
        ("gitee", Some("manage")) => "/profile/personal_access_tokens",
        ("gitlab", None) => SETTINGS,
        ("gitlab", Some("modern")) if custom => SETTINGS,
        ("gitlab", Some("legacy")) if custom => PROFILE,
        _ => return Err("invalid".into()),
    };
    let mut page = origin.join(path).map_err(|_| "invalid")?;
    if request.account.provider == "gitlab" {
        page.set_query(Some("name=GitGT&scopes=read_api"));
    }
    Ok(page)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hosted::{browser_target, tests::account};
    #[test]
    fn account_routes_follow_the_local_example_without_version_or_host_rules() {
        let both = format!("{PROFILE} now redirects to {SETTINGS}");
        assert_eq!(documented_path(&both), Some(SETTINGS));
        for section in ["profile", "user_settings", "user", "account-v2"] {
            let path = format!("/-/{section}/personal_access_tokens");
            let sample = format!(
                "<span>https://gitlab.example.com{path}?name=Example&amp;scopes=api</span>"
            );
            for text in [
                format!("{both} {sample}"),
                format!("{sample} {both}"),
                format!("<a href=\"{path}\">"),
            ] {
                assert_eq!(documented_path(&text), Some(path.as_str()));
            }
        }
    }
    #[test]
    fn unrelated_links_and_unsafe_path_segments_never_select_a_token_route() {
        for text in [
            "/users/sign_in",
            "/-/../personal_access_tokens",
            "/-/%2f/personal_access_tokens",
            "/-/profile/personal_access_tokens/revoke",
            "/-/profile/personal_access_tokens.json",
            "https://example.org/team/project/-/profile/personal_access_tokens",
            "https://example.org/?redirect=/-/profile/personal_access_tokens",
            "//example.org/-/profile/personal_access_tokens",
            "/-/admin/users/personal_access_tokens",
            "/-/admin/personal_access_tokens?name=Example",
            "/-/project/personal_access_tokens",
        ] {
            assert_eq!(documented_path(text), None, "{text}");
        }
    }
    #[test]
    fn alternate_entry_is_fixed_scoped_and_never_requests_more_permissions() {
        for (provider, host, entry, path) in [
            ("github", "github.com", "classic", "/settings/tokens/new"),
            (
                "gitee",
                "gitee.com",
                "manage",
                "/profile/personal_access_tokens",
            ),
            ("gitlab", "git.example.org:9443", "legacy", PROFILE),
            ("gitlab", "git.example.org:9443", "modern", SETTINGS),
        ] {
            let mut request = Request {
                account: account(provider, host),
                operation: "tokenPage".into(),
                request_id: "test".into(),
                params: Default::default(),
            };
            let origin = request.account.origin().unwrap();
            request.params.insert("tokenEntry".into(), entry.into());
            let url = browser_target(&request, &origin, None).unwrap();
            assert_eq!(url.origin(), origin.origin());
            assert_eq!(url.path(), path);
            let (opened, next) = tauri::async_runtime::block_on(resolve(&request, url.clone()));
            assert_eq!(url, opened);
            assert_eq!(
                next,
                Some(match entry {
                    "modern" => "legacy",
                    "legacy" => "modern",
                    _ => entry,
                })
            );
            assert_eq!(
                url.query(),
                (provider == "gitlab").then_some("name=GitGT&scopes=read_api")
            );
            assert!(browser_target(&request, &origin, Some("draft")).is_err());
            for bad in [
                "https://example.com",
                "",
                if provider == "github" {
                    "manage"
                } else {
                    "classic"
                },
            ] {
                request.params.insert("tokenEntry".into(), bad.into());
                assert!(browser_target(&request, &origin, None).is_err());
            }
        }
    }
}
