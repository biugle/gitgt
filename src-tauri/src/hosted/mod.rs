//! The renderer selects an operation and account, never an HTTP verb, token
//! destination, archive path or response parser. No local Git root is involved.
mod archive;
mod auth;
mod http;
mod jobs;
mod provider;
mod token_page;

pub(crate) use jobs::cancel_owner;
pub(crate) use provider::valid_project;
use reqwest::{header::HeaderValue, Url};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::sync::Arc;
use tauri::{async_runtime::spawn_blocking, Window};

#[derive(Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Source {
    #[default]
    Git,
    Keychain,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Account {
    provider: String,
    host: String,
    login: String,
    // Git may select the credential by email or a transport alias such as oauth2.
    // Only the profile returned by the provider identifies the platform account.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    git_username: Option<String>,
    // The Git helper's lookup scope only. The platform origin always uses HTTPS.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    git_http: bool,
    #[serde(default)]
    source: Source,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    path: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    request_id: String,
    operation: String,
    account: Account,
    #[serde(flatten)]
    params: Map<String, Value>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum PublicRead {
    Issues,
    Catalog,
    Repository,
}

struct Session {
    account: Account,
    github_owned: Option<u64>,
    public_read: Option<PublicRead>,
    base: Url,
    authorization: HeaderValue,
    window: Window,
    job: Arc<jobs::Job>,
}

impl Account {
    fn helper_username(&self) -> &str {
        self.git_username.as_deref().unwrap_or(&self.login)
    }

    fn helper_url(&self) -> Result<Url, String> {
        let mut url = self.origin()?;
        if self.git_http {
            url.set_scheme("http").map_err(|_| "invalid")?;
        }
        if let Some(path) = &self.path {
            url.set_path(path);
        }
        Ok(url)
    }

    fn use_keychain(&mut self) {
        self.source = Source::Keychain;
        self.path = None;
        self.git_username = None;
        self.git_http = false;
    }

    fn origin(&self) -> Result<Url, String> {
        account_origin(
            &self.provider,
            &self.host,
            &self.login,
            self.source,
            self.git_username.as_deref(),
            self.git_http,
            self.path.as_deref(),
        )
    }
}

pub(crate) fn account_origin(
    provider: &str,
    host: &str,
    login: &str,
    source: Source,
    git_username: Option<&str>,
    git_http: bool,
    path: Option<&str>,
) -> Result<Url, String> {
    if host.is_empty()
        || host.len() > 260
        || login.len() > 128
        || login
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || "/\\?#:".contains(c))
        || (source == Source::Keychain && (git_username.is_some() || path.is_some()))
        || git_username.is_some_and(|name| {
            name.trim().is_empty() || name.len() > 1024 || name.chars().any(char::is_control)
        })
        || path.is_some_and(|path| {
            path.trim().is_empty()
                || path.len() > 512
                || path.chars().any(char::is_control)
                || path.contains(['?', '#', '@', '\\'])
        })
    {
        return Err("invalid".into());
    }
    // A Gitea installation may live under a reverse-proxy prefix. Keep it in the
    // account identity and require an exact, canonical path before loading secrets.
    let authority = if provider == "gitea" {
        let mut segments = host.split('/');
        let authority = segments.next().ok_or("invalid")?;
        if authority.is_empty()
            || segments.any(|part| {
                matches!(part, "" | "." | "..")
                    || !part
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b"._~-".contains(&c))
            })
        {
            return Err("invalid".into());
        }
        authority
    } else {
        host
    };
    let expected = format!("https://{host}/");
    let url = Url::parse(&expected).map_err(|_| "invalid")?;
    if expected != url.as_str()
        || !authority
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".:-".contains(&c))
        || url.host_str().is_none()
        || url.port() == Some(0)
    {
        return Err("invalid".into());
    }
    let domain = format!(
        ".{}.",
        url.host_str().ok_or("invalid")?.trim_end_matches('.')
    );
    let official = [".github.com.", ".gitlab.com.", ".gitee.com."]
        .iter()
        .any(|reserved| domain.contains(*reserved));
    if git_http && (source != Source::Git || !matches!(provider, "gitlab" | "gitea") || official) {
        return Err("invalid".into());
    }
    match provider {
        "github" if host == "github.com" => (),
        "gitee" if host == "gitee.com" => (),
        "gitea" if !official => {
            if let Some(scope) = path {
                let mut helper = url.clone();
                helper.set_path(scope);
                if !helper.path().starts_with(url.path())
                    && helper.path() != url.path().trim_end_matches('/')
                {
                    return Err("invalid".into());
                }
            }
        }
        "gitlab"
            if !matches!(
                url.host_str(),
                Some("github.com" | "api.github.com" | "gitee.com")
            ) =>
        {
            ()
        }
        _ => return Err("invalid".into()),
    }
    Ok(url)
}

fn web_link(origin: &Url, web: &str) -> Result<Url, String> {
    let url = Url::parse(web).map_err(|_| "invalid")?;
    if web.len() > 4096
        || web.chars().any(char::is_control)
        || url.scheme() != "https"
        || url.origin() != origin.origin()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.path().starts_with(origin.path())
        || url.path() == origin.path()
    {
        return Err("invalid".into());
    }
    Ok(url)
}

// Do not accept a redirect, URL or scopes from the webview. Only the provider
// can issue a token. Prefill read permissions where the provider supports it.
fn browser_target(request: &Request, origin: &Url, secret: Option<&str>) -> Result<Url, String> {
    if secret.is_some() {
        return Err("invalid".into());
    }
    match request.operation.as_str() {
        "tokenPage" => token_page::target(request, origin),
        "open" if !request.account.login.is_empty() => web_link(
            origin,
            request
                .params
                .get("web")
                .and_then(Value::as_str)
                .ok_or("invalid")?,
        ),
        _ => Err("invalid".into()),
    }
}

async fn execute(
    window: Window,
    request: Request,
    secret: Option<String>,
    job: Arc<jobs::Job>,
) -> Result<Value, String> {
    let origin = request.account.origin()?;
    if request.operation == "revealToken" {
        return auth::reveal(window, request, secret, job).await;
    }
    if matches!(request.operation.as_str(), "open" | "tokenPage") {
        let url = browser_target(&request, &origin, secret.as_deref())?;
        let (url, alternate) = if request.operation == "tokenPage" {
            token_page::resolve(&request, url).await
        } else {
            (url, None)
        };
        return spawn_blocking(move || {
            job.begin_effect()?;
            crate::commands::project_tools::open_web_url(&url).map_err(|_| "failed")?;
            Ok(serde_json::json!(alternate))
        })
        .await
        .map_err(|_| "failed")?;
    }
    if request.operation == "disconnect" {
        return auth::disconnect(window, request, secret, job).await;
    }
    let mut session = auth::session(window, &request, origin, secret, job).await?;
    match request.operation.as_str() {
        "connect" | "test" => serde_json::to_value(session.account).map_err(|_| "failed".into()),
        _ => {
            // Verify the account first, even for a continuation of a public view.
            session.public_read = request.public_continuation()?;
            if session.public_read.is_none() {
                let result = provider::dispatch(&session, &request).await;
                let Some(scope) = request.public_retry(result.as_ref().err().map(String::as_str))
                else {
                    return result;
                };
                session.public_read = Some(scope);
            }
            let mut data = provider::dispatch(&session, &request)
                .await
                .map_err(|error| {
                    if error == "missing" {
                        "denied".to_owned()
                    } else {
                        error
                    }
                })?;
            if matches!(
                request.operation.as_str(),
                "repositories" | "repo" | "issues" | "issue" | "issueComments"
            ) {
                data["publicRead"] = true.into();
            }
            Ok(data)
        }
    }
}

impl Request {
    fn public_continuation(&self) -> Result<Option<PublicRead>, String> {
        let github = self.account.provider == "github";
        if self
            .params
            .get("repo")
            .is_some_and(|repo| repo["publicRead"] == true)
        {
            return match self.operation.as_str() {
                "history" | "branches" | "tags" | "commit" | "compare" | "pulls" | "pull"
                | "changes" | "issues" | "issue" | "issueComments" | "zip"
                    if github =>
                {
                    Ok(Some(PublicRead::Repository))
                }
                _ => Err("denied".into()),
            };
        }
        if self.operation == "repositories"
            && self.params.get("publicOnly") == Some(&Value::Bool(true))
        {
            if !github || !self.params.contains_key("organization") {
                return Err("invalid".into());
            }
            return Ok(Some(PublicRead::Catalog));
        }
        Ok(None)
    }

    // Directory sources cannot change between pages. A later denial invalidates
    // the current window instead of combining private and public results.
    fn public_retry(&self, error: Option<&str>) -> Option<PublicRead> {
        if error != Some("denied") || self.account.provider != "github" {
            return None;
        }
        match self.operation.as_str() {
            "repositories"
                if self.params.get("page").is_none_or(|p| p == 1)
                    && (self.params.contains_key("organization")
                        || self
                            .params
                            .get("search")
                            .and_then(Value::as_str)
                            .is_some_and(|s| !s.trim().is_empty())) =>
            {
                Some(PublicRead::Catalog)
            }
            "repo" if self.params.contains_key("repo") => Some(PublicRead::Repository),
            _ if self.public_issue_retry(error) => Some(PublicRead::Issues),
            _ => None,
        }
    }

    fn public_issue_retry(&self, error: Option<&str>) -> bool {
        error == Some("denied")
            && self.account.provider == "github"
            && matches!(
                self.operation.as_str(),
                "issues" | "issue" | "issueComments"
            )
            && self.params.get("publicIssues").and_then(Value::as_bool) == Some(true)
    }
}

#[tauri::command]
pub async fn hosted_request(
    window: Window,
    request: Request,
    secret: Option<String>,
) -> Result<Value, String> {
    let guard = jobs::register(window.label(), &request)?;
    guard
        .job
        .run(execute(window, request, secret, guard.job.clone()))
        .await
        // An exact repository lookup may translate only 404 into an empty result.
        // Preserve the existing missing-resource code for a removed resource.
        .map_err(|code| {
            if code == "gone" {
                "missing".into()
            } else {
                code
            }
        })
}

#[tauri::command]
pub fn hosted_cancel(window: Window, request_id: String) {
    jobs::cancel(window.label(), request_id);
}

#[cfg(test)]
mod tests {
    use super::*;

    pub(super) fn account(provider: &str, host: &str) -> Account {
        Account {
            provider: provider.into(),
            host: host.into(),
            login: "example".into(),
            git_username: None,
            git_http: false,
            source: Source::Git,
            path: None,
        }
    }

    #[test]
    fn only_marked_github_issue_reads_retry_a_permission_denial() {
        let mut request = Request {
            request_id: "test".into(),
            operation: String::new(),
            account: account("github", "github.com"),
            params: Map::new(),
        };
        for operation in ["issues", "issue", "issueComments"] {
            request.operation = operation.into();
            request.params.clear();
            assert!(!request.public_issue_retry(Some("denied")));
            for flag in [Value::Null, false.into(), "true".into(), 1.into()] {
                request.params.insert("publicIssues".into(), flag);
                assert!(!request.public_issue_retry(Some("denied")));
            }
            request.params.insert("publicIssues".into(), true.into());
            assert!(request.public_issue_retry(Some("denied")));
            assert!(!request.public_issue_retry(None));
            for error in [
                "auth",
                "credential",
                "missing",
                "gone",
                "limited",
                "network",
                "stale",
                "cancelled",
            ] {
                assert!(!request.public_issue_retry(Some(error)), "{error}");
            }
            for (provider, host) in [("gitlab", "gitlab.com"), ("gitee", "gitee.com")] {
                request.account = account(provider, host);
                assert!(!request.public_issue_retry(Some("denied")));
            }
            request.account = account("github", "github.com");
        }
        for operation in [
            "connect",
            "test",
            "repo",
            "repositories",
            "pull",
            "pulls",
            "changes",
            "commit",
            "blame",
            "history",
            "zip",
            "approve",
            "merge",
            "comment",
            "createBranch",
        ] {
            request.operation = operation.into();
            assert!(!request.public_issue_retry(Some("denied")), "{operation}");
        }
    }

    #[test]
    fn public_catalog_only_retries_denied_first_page_or_metadata_and_never_writes() {
        let mut req = Request {
            request_id: "test".into(),
            operation: "repositories".into(),
            account: account("github", "github.com"),
            params: Map::new(),
        };
        assert_eq!(req.public_retry(Some("denied")), None);
        for (key, value) in [("organization", "org"), ("search", "org/project")] {
            req.params.clear();
            req.params.insert(key.into(), value.into());
            assert_eq!(req.public_retry(Some("denied")), Some(PublicRead::Catalog));
            for error in [
                "auth",
                "credential",
                "missing",
                "limited",
                "network",
                "cancelled",
            ] {
                assert_eq!(req.public_retry(Some(error)), None);
            }
            req.params.insert("page".into(), 2.into());
            assert_eq!(req.public_retry(Some("denied")), None);
            req.params.insert("publicOnly".into(), true.into());
            assert_eq!(req.public_continuation().is_ok(), key == "organization");
        }
        req.params.clear();
        req.operation = "repo".into();
        req.params.insert(
            "repo".into(),
            serde_json::json!({"id":"12","path":"org/project"}),
        );
        assert_eq!(
            req.public_retry(Some("denied")),
            Some(PublicRead::Repository)
        );
        req.params.get_mut("repo").unwrap()["publicRead"] = true.into();
        for op in [
            "history",
            "commit",
            "branches",
            "tags",
            "zip",
            "issueComments",
            "changes",
        ] {
            req.operation = op.into();
            assert_eq!(req.public_continuation(), Ok(Some(PublicRead::Repository)));
            assert_eq!(req.public_retry(Some("denied")), None);
        }
        for op in [
            "blame",
            "repo",
            "createBranch",
            "deleteTag",
            "approve",
            "comment",
            "merge",
        ] {
            req.operation = op.into();
            assert!(req.public_continuation().is_err());
        }
        req.account = account("gitee", "gitee.com");
        req.operation = "repo".into();
        assert_eq!(req.public_retry(Some("denied")), None);
        req.operation = "history".into();
        assert!(req.public_continuation().is_err());
    }

    #[test]
    fn http_is_only_a_local_lookup_scope_for_self_hosted_gitlab() {
        for host in [
            "git.company.com",
            "gitlab.company.com:8443",
            "git.internal:8080",
        ] {
            let mut identity = account("gitlab", host);
            identity.git_username = Some("oauth2".into());
            identity.path = Some("/org/project.git".into());
            assert!(serde_json::to_value(&identity)
                .unwrap()
                .get("gitHttp")
                .is_none());
            assert_eq!(
                identity.helper_url().unwrap().as_str(),
                format!("https://{host}/org/project.git")
            );
            identity.git_http = true;
            assert_eq!(
                identity.helper_url().unwrap().as_str(),
                format!("http://{host}/org/project.git")
            );
            let api = identity.origin().unwrap().join("/api/v4/user").unwrap();
            assert_eq!(api.as_str(), format!("https://{host}/api/v4/user"));
            assert_eq!(serde_json::to_value(&identity).unwrap()["gitHttp"], true);
            identity.use_keychain();
            assert_eq!(
                serde_json::to_value(identity).unwrap(),
                serde_json::json!({
                    "provider":"gitlab","host":host,"source":"keychain","login":"example"
                })
            );
        }
        for (provider, host) in [
            ("github", "github.com"),
            ("gitee", "gitee.com"),
            ("gitlab", "gitlab.com"),
            ("gitlab", "gitlab.com:8443"),
            ("gitlab", "git.github.com"),
            ("gitlab", "gitlab.com.example"),
            ("gitlab", "git.gitee.com:8443"),
        ] {
            let mut identity = account(provider, host);
            identity.git_http = true;
            assert!(identity.origin().is_err());
            assert!(identity.helper_url().is_err());
        }
        let mut keychain = account("gitlab", "git.example.com");
        keychain.source = Source::Keychain;
        keychain.git_http = true;
        assert!(keychain.origin().is_err());
    }

    #[test]
    fn authorization_opens_only_the_matching_provider_without_secrets_or_write_scopes() {
        for (provider, host, path) in [
            (
                "github",
                "github.com",
                "/settings/personal-access-tokens/new",
            ),
            ("gitee", "gitee.com", "/profile/personal_access_tokens/new"),
            (
                "gitea",
                "git.test:8443/Tea",
                "/Tea/user/settings/applications",
            ),
            (
                "gitlab",
                "gitlab.com",
                "/-/user_settings/personal_access_tokens",
            ),
            (
                "gitlab",
                "git.example.org:8443",
                "/-/user_settings/personal_access_tokens",
            ),
        ] {
            let mut request = Request {
                operation: "tokenPage".into(),
                request_id: "test".into(),
                account: account(provider, host),
                params: Map::new(),
            };
            let origin = request.account.origin().unwrap();
            let page = browser_target(&request, &origin, None).unwrap();
            assert_eq!(page.origin(), origin.origin());
            assert_eq!(page.path(), path);
            assert!(page.query_pairs().all(|(name, value)| matches!(
                (name.as_ref(), value.as_ref()),
                ("name", "GitGT")
                    | ("contents" | "issues" | "pull_requests", "read")
                    | ("scopes", "read_api")
            )));
            assert!(browser_target(&request, &origin, Some("draft")).is_err());
            request.account.login.clear();
            assert_eq!(browser_target(&request, &origin, None).unwrap(), page);
            request
                .params
                .insert("web".into(), Value::from("https://other.test/path"));
            assert!(browser_target(&request, &origin, None).is_err());
            request.operation = "open".into();
            request.params.clear();
            assert!(browser_target(&request, &origin, None).is_err());
            request.account.login = "user".into();
            assert!(browser_target(&request, &origin, None).is_err());
        }
    }

    #[test]
    fn gitea_credentials_and_links_cannot_escape_the_configured_installation() {
        for bad in [
            "github.com",
            "sub.gitlab.com",
            "gitee.com/tea",
            "git.test/",
            "git.test/../x",
            "git.test/./x",
            "git.test:0",
            "git.test/a%2fb",
            "https://git.test",
            "git.test/a?b",
            "name@git.test/a",
            "git.test/a#b",
            "git.test/a//b",
        ] {
            assert!(account("gitea", bad).origin().is_err(), "{bad}");
        }
        let mut identity = account("gitea", "git.test:8443/sub/Tea");
        identity.path = Some("/sub/Tea/owner/repo.git".into());
        identity.git_http = true;
        assert_eq!(
            identity.helper_url().unwrap().as_str(),
            "http://git.test:8443/sub/Tea/owner/repo.git"
        );
        let origin = identity.origin().unwrap();
        assert_eq!(
            origin.join("api/v1/user").unwrap().as_str(),
            "https://git.test:8443/sub/Tea/api/v1/user"
        );
        assert!(web_link(&origin, "https://git.test:8443/sub/Tea/owner/repo").is_ok());
        for scope in [
            "/sub/Tea2",
            "/sub/Tea/../ops",
            "/sub/tea/repo",
            "/user/repo",
            "/sub/Tea/%2e%2e/ops",
        ] {
            identity.path = Some(scope.into());
            assert!(identity.origin().is_err());
            assert!(web_link(&origin, &format!("https://git.test:8443{scope}")).is_err());
        }
    }

    #[test]
    fn credentials_only_travel_to_the_specific_allowed_origin() {
        for (provider, host) in [
            ("github", "github.com"),
            ("gitlab", "lab.local:8443"),
            ("gitee", "gitee.com"),
        ] {
            let origin = account(provider, host).origin().unwrap();
            let mut identity = account(provider, host);
            identity.path = Some("/org/project.git".into());
            assert!(identity.origin().is_ok());
            for path in [
                "",
                "account@host",
                "/foo?token=x",
                "/bar#bad",
                "a\nb",
                &"x".repeat(513),
            ] {
                identity.path = Some(path.into());
                assert!(identity.origin().is_err());
            }
            assert!(web_link(&origin, &format!("https://{host}/org/repo")).is_ok());
            for bad in [
                "user@host",
                "host#fragment",
                "host?secret=1",
                "host/path",
                "host:0",
                "host\\path",
                "host%0atest",
                "host\ntest",
                "host:12345/path",
                "https://host",
            ] {
                assert!(account(provider, bad).origin().is_err(), "{bad}");
            }
            for url in [
                format!("http://{host}/org/repo"),
                format!("blob:https://{host}/token"),
                format!("https://{host}@elsewhere.test/"),
                format!("https://name:pass@{host}/org/repo"),
                format!("https://{host}/org/repo?secret=1"),
                "file:///tmp/example".into(),
                "https://elsewhere.test/path".into(),
            ] {
                assert!(web_link(&origin, &url).is_err(), "{url}");
            }
        }
        assert!(account("github", "gitee.com").origin().is_err());
        assert!(account("gitee", "github.com").origin().is_err());
    }
}
