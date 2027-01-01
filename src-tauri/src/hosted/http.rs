//! HTTPS transport shared by all providers. Keep redirects off, including for
//! writes, and reduce transport failures to a fixed set of non-secret codes.
use super::{PublicRead, Session};
use reqwest::{header, Client, Method, Response, Url};
use serde_json::Value;
use std::{sync::LazyLock, time::Duration};

const JSON_LIMIT: usize = 4 * 1024 * 1024;
static CLIENT: LazyLock<Result<Client, reqwest::Error>> = LazyLock::new(|| {
    Client::builder()
        .https_only(true)
        .user_agent("GitGT")
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(8))
        .read_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(30))
        .pool_idle_timeout(Duration::from_secs(20))
        .pool_max_idle_per_host(3)
        .build()
});

pub(super) fn client() -> Result<&'static Client, String> {
    CLIENT.as_ref().map_err(|_| "network".into())
}

fn endpoint(base: &Url, path: &[&str], query: &[(&str, &str)]) -> Result<Url, String> {
    if path.is_empty()
        || path.iter().any(|part| {
            part.is_empty()
                || part.len() > 2048
                || part.chars().any(char::is_control)
                || part.split('/').any(|s| matches!(s, "" | "." | ".."))
        })
    {
        return Err("invalid".into());
    }
    let mut url = base.clone();
    url.path_segments_mut()
        .map_err(|_| "invalid")?
        .pop_if_empty()
        .extend(path);
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query);
    }
    if url.as_str().len() > 16384 {
        return Err("invalid".into());
    }
    Ok(url)
}

pub(super) fn check_status(response: &Response, write: bool) -> Result<(), String> {
    let headers = response.headers();
    let code = match response.status().as_u16() {
        200..=299 => return Ok(()),
        401 => "auth",
        403 if headers
            .get("x-ratelimit-remaining")
            .is_some_and(|v| v == "0")
            || headers.contains_key(header::RETRY_AFTER) =>
        {
            "limited"
        }
        403 => "denied",
        404 => "missing",
        410 => "gone",
        405 | 409 | 412 | 422 => "stale",
        413 => "large",
        429 => "limited",
        408 | 500..=599 if write => "unknown",
        408 | 500..=599 => "network",
        300..=399 => "stale",
        _ => "failed",
    };
    Err(code.into())
}

enum Access<'a> {
    Account(&'a header::HeaderValue),
    Public(PublicRead),
}

// Only GitHub's public REST resources. An issue retry cannot expand into a
// repository read. No upstream account, GraphQL, webhook or mutation routes.
fn public_route(scope: PublicRead, path: &[&str], query: &[(&str, &str)]) -> bool {
    use super::provider::numeric_id;
    match (scope, path) {
        (PublicRead::Catalog, ["orgs", _, "repos"]) => query.contains(&("type", "public")),
        (PublicRead::Catalog | PublicRead::Repository, ["repos", _, _]) => true,
        (PublicRead::Repository, ["repositories", id]) => numeric_id(id),
        (PublicRead::Repository, ["repos", _, _, "branches" | "tags" | "commits" | "pulls"]) => {
            true
        }
        (PublicRead::Repository, ["repos", _, _, "commits" | "compare" | "zipball", _]) => true,
        (
            PublicRead::Repository,
            ["repos", _, _, "pulls", id] | ["repos", _, _, "pulls", id, "files" | "commits"],
        ) => numeric_id(id),
        (PublicRead::Issues | PublicRead::Repository, ["repos", _, _, "issues"]) => true,
        (
            PublicRead::Issues | PublicRead::Repository,
            ["repos", _, _, "issues", id] | ["repos", _, _, "issues", id, "comments"],
        ) => numeric_id(id),
        _ => false,
    }
}
fn request_builder(
    base: &Url,
    provider: &str,
    access: Access<'_>,
    method: Method,
    path: &[&str],
    query: &[(&str, &str)],
) -> Result<reqwest::RequestBuilder, String> {
    let url = endpoint(base, path, query)?;
    match access {
        Access::Account(value) => Ok(client()?
            .request(method, url)
            .header(header::AUTHORIZATION, value.clone())),
        Access::Public(scope)
            if method == Method::GET
                && provider == "github"
                && base.as_str() == "https://api.github.com/"
                && public_route(scope, path, query) =>
        {
            Ok(client()?.get(url))
        }
        Access::Public(_) => Err("invalid".into()),
    }
}

impl Session {
    pub(super) fn request(
        &self,
        method: Method,
        path: &[&str],
        query: &[(&str, &str)],
    ) -> Result<reqwest::RequestBuilder, String> {
        request_builder(
            &self.base,
            &self.account.provider,
            match self.public_read {
                Some(PublicRead::Catalog)
                    if matches!(path, ["users", _, "repos"])
                        && method == Method::GET
                        && query.contains(&("type", "owner")) =>
                {
                    Access::Account(&self.authorization)
                }
                Some(scope) => Access::Public(scope),
                None => Access::Account(&self.authorization),
            },
            method,
            path,
            query,
        )
    }

    pub(super) async fn send(
        &self,
        method: &str,
        path: &[&str],
        query: &[(&str, &str)],
        body: Value,
    ) -> Result<(Value, header::HeaderMap), String> {
        // The only GraphQL document is the static, read-only blame query.
        let write = method != "GET"
            && !(method == "POST"
                && path == ["graphql"]
                && self.account.provider == "github"
                && self.job.is_read());
        // Gitea serves commit and PR patches as raw unified diffs. Some older
        // compare endpoints ignore output=diff and return metadata as JSON.
        let diff = self.account.provider == "gitea"
            && method == "GET"
            && (matches!(path, ["repos", _, _, "git", "commits", name] | ["repos", _, _, "pulls", name] if name.ends_with(".diff"))
                || (matches!(path, ["repos", _, _, "compare", _])
                    && query.contains(&("output", "diff"))));
        let mut request = self
            .request(
                Method::from_bytes(method.as_bytes()).map_err(|_| "invalid")?,
                path,
                query,
            )?
            .header(
                header::ACCEPT,
                if diff {
                    "text/plain, application/json"
                } else {
                    "application/json"
                },
            );
        if !body.is_null() {
            let data = serde_json::to_vec(&body).map_err(|_| "invalid")?;
            if data.len() > 256 * 1024 {
                return Err("large".into());
            }
            request = request
                .header(header::CONTENT_TYPE, "application/json")
                .body(data);
        }
        if write {
            self.job.begin_api_write()?;
        }
        let transport = if write { "unknown" } else { "network" };
        let mut response = request.send().await.map_err(|_| transport)?;
        check_status(&response, write)?;
        let large = if write { "unknown" } else { "large" };
        if response
            .content_length()
            .is_some_and(|n| n > JSON_LIMIT as u64)
        {
            return Err(large.into());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| transport)? {
            if bytes.len() + chunk.len() > JSON_LIMIT {
                return Err(large.into());
            }
            bytes.extend_from_slice(&chunk);
        }
        let value = if diff && !bytes.starts_with(b"{") {
            Value::String(String::from_utf8(bytes).map_err(|_| "unsupported")?)
        } else if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).map_err(|_| if write { "unknown" } else { "failed" })?
        };
        Ok((value, std::mem::take(response.headers_mut())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn public_issue_requests_preserve_the_exact_get_and_omit_authorization() {
        crate::initialize_tls();
        let base = Url::parse("https://api.github.com/").unwrap();
        let key = header::HeaderValue::from_static("Bearer fixture");
        let list = &["repos", "org", "repo", "issues"][..];
        let detail = &["repos", "org", "repo", "issues", "21"][..];
        let comments = &["repos", "org", "repo", "issues", "21", "comments"][..];
        let page = &[("page", "2"), ("per_page", "10")][..];
        for (path, query) in [
            (list, &[("state", "open"), ("creator", "me")][..]),
            (detail, &[][..]),
            (comments, page),
        ] {
            let build = |auth: Option<&header::HeaderValue>| {
                request_builder(
                    &base,
                    "github",
                    auth.map_or(Access::Public(PublicRead::Issues), Access::Account),
                    Method::GET,
                    path,
                    query,
                )
                .unwrap()
                .build()
                .unwrap()
            };
            let signed = build(Some(&key));
            let public = build(None);
            assert_eq!(signed.headers()[header::AUTHORIZATION], key);
            assert!(!public.headers().contains_key(header::AUTHORIZATION));
            assert_eq!(public.method(), Method::GET);
            assert_eq!(public.url(), signed.url());
            assert_eq!(public.url().path(), format!("/{}", path.join("/")));
            assert_eq!(public.url().query_pairs().count(), query.len());
            assert!(public.body().is_none());
            for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
                assert!(request_builder(
                    &base,
                    "github",
                    Access::Public(PublicRead::Issues),
                    method,
                    path,
                    query
                )
                .is_err());
            }
            for site in ["gitee", "gitlab"] {
                assert!(request_builder(
                    &base,
                    site,
                    Access::Public(PublicRead::Issues),
                    Method::GET,
                    path,
                    query
                )
                .is_err());
            }
        }
        for path in [
            &["graphql"][..],
            &["user"],
            &["repos", "org", "repo", "pulls"],
            &["repos", "org", "repo", "issues", "0"],
            &["repos", "org", "repo", "issues", "comments"],
            &["repos", "org", "repo", "issues", "21", "events"],
            &["repos", "org", "repo", "issues", "21", "comments", "1"],
        ] {
            assert!(request_builder(
                &base,
                "github",
                Access::Public(PublicRead::Issues),
                Method::GET,
                path,
                &[]
            )
            .is_err());
        }
        // Blame uses authenticated GraphQL, which never opts into this fallback.
        let graphql = request_builder(
            &base,
            "github",
            Access::Account(&key),
            Method::POST,
            &["graphql"],
            &[],
        )
        .unwrap()
        .build()
        .unwrap();
        assert_eq!(graphql.method(), Method::POST);
        assert_eq!(graphql.headers()[header::AUTHORIZATION], key);
    }

    #[test]
    fn github_public_scopes_allow_only_expected_reads_without_authorization() {
        crate::initialize_tls();
        let api = Url::parse("https://api.github.com/").unwrap();
        for (scope, path, query) in [
            (
                PublicRead::Catalog,
                &["orgs", "acme", "repos"][..],
                &[("type", "public")][..],
            ),
            (PublicRead::Catalog, &["repos", "acme", "tool"], &[]),
            (PublicRead::Repository, &["repositories", "100"], &[]),
            (
                PublicRead::Repository,
                &["repos", "acme", "tool", "tags"],
                &[],
            ),
            (
                PublicRead::Repository,
                &["repos", "acme", "tool", "commits", "abc"],
                &[],
            ),
            (
                PublicRead::Repository,
                &["repos", "acme", "tool", "pulls", "1", "commits"],
                &[],
            ),
        ] {
            let build = |base: &Url, method| {
                request_builder(base, "github", Access::Public(scope), method, path, query)
            };
            let req = build(&api, Method::GET).unwrap().build().unwrap();
            assert!(!req.headers().contains_key(header::AUTHORIZATION));
            assert!(build(&api, Method::PUT).is_err());
            assert!(build(&Url::parse("https://example.org/").unwrap(), Method::GET).is_err());
        }
        for scope in [PublicRead::Catalog, PublicRead::Repository] {
            for path in [
                &["user", "repos"][..],
                &["graphql"],
                &["orgs", "acme", "repos"],
                &["repos", "acme", "tool", "hooks"],
            ] {
                assert!(!public_route(scope, path, &[("type", "all")]));
            }
        }
    }

    #[test]
    fn github_rate_limit_responses_are_not_permission_denials() {
        for (name, value) in [("x-ratelimit-remaining", "0"), ("retry-after", "5")] {
            let response = reqwest::Response::from(
                tauri::http::Response::builder()
                    .status(403)
                    .header(name, value)
                    .body("")
                    .unwrap(),
            );
            assert_eq!(check_status(&response, false).unwrap_err(), "limited");
        }
    }

    #[test]
    fn paths_and_filters_are_data_and_never_change_the_host_or_route() {
        let base = Url::parse("https://git.example.org:8443/api/v4/").unwrap();
        let url = endpoint(
            &base,
            &[
                "projects",
                "123",
                "repository",
                "branches",
                "feature/topic#one",
            ],
            &[("ref", "a&private_token=ignored")],
        )
        .unwrap();
        assert_eq!(url.origin(), base.origin());
        assert_eq!(
            url.path(),
            "/api/v4/projects/123/repository/branches/feature%2Ftopic%23one"
        );
        assert_eq!(url.query_pairs().count(), 1);
        for bad in [".", "..", "a/../b", "//foo", "b\nfoo", ""] {
            assert!(endpoint(&base, &["items", bad], &[]).is_err(), "{bad}");
        }
        assert_eq!(
            endpoint(&base, &["a%2Fb"], &[]).unwrap().path(),
            "/api/v4/a%252Fb"
        );
    }

    #[test]
    fn transport_errors_preserve_ambiguous_write_results() {
        for (status, read, write) in [
            (403, "denied", "denied"),
            (401, "auth", "auth"),
            (404, "missing", "missing"),
            (410, "gone", "gone"),
            (412, "stale", "stale"),
            (429, "limited", "limited"),
            (503, "network", "unknown"),
            (408, "network", "unknown"),
        ] {
            let response = reqwest::Response::from(
                tauri::http::Response::builder()
                    .status(status)
                    .body("")
                    .unwrap(),
            );
            assert_eq!(check_status(&response, false).unwrap_err(), read);
            assert_eq!(check_status(&response, true).unwrap_err(), write);
        }
    }
}
