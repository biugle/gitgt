//! Host APIs are selected by operation. The webview supplies identifiers, never API
//! URLs, methods, authorization headers or arbitrary JSON bodies.
use super::{Account, Request, Session};
use reqwest::header::{HeaderMap, LINK};
use serde_json::{json, Value};

mod blame;
mod gitea;
mod history;
mod pulls;
#[cfg(test)]
mod tests;

type Output = Result<Value, String>;
type ApiResponse = Result<(Value, HeaderMap), String>;
type Query<'a> = &'a [(&'a str, &'a str)];
const PAGE_SIZE: usize = 50;

// Keep routing testable without Tauri, credentials or real repository writes.
pub(super) trait Transport {
    fn account(&self) -> &Account;
    fn github_owned(&self) -> Option<u64>;
    fn public_read(&self) -> bool {
        false
    }
    async fn send(&self, method: &str, path: &[&str], query: Query<'_>, body: Value)
        -> ApiResponse;
    async fn archive(&self, path: &[&str], query: Query<'_>, file: &str) -> Output;
    async fn get(&self, path: &[&str], query: Query<'_>) -> Output {
        self.send("GET", path, query, Value::Null)
            .await
            .map(|(value, _)| value)
    }
}

impl Transport for Session {
    fn account(&self) -> &Account {
        &self.account
    }
    fn github_owned(&self) -> Option<u64> {
        self.github_owned
    }
    fn public_read(&self) -> bool {
        self.public_read.is_some()
    }
    async fn send(
        &self,
        method: &str,
        path: &[&str],
        query: Query<'_>,
        body: Value,
    ) -> ApiResponse {
        Session::send(self, method, path, query, body).await
    }
    async fn archive(&self, path: &[&str], query: Query<'_>, file: &str) -> Output {
        Session::archive(self, path, query, file).await
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Site {
    GitHub,
    GitLab,
    Gitee,
    Gitea,
}

use Site::*;

fn text(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

fn array(value: &Value) -> &[Value] {
    value.as_array().map(Vec::as_slice).unwrap_or_default()
}

fn identifier(value: &Value) -> String {
    value
        .as_u64()
        .map(|n| n.to_string())
        .unwrap_or_else(|| text(value).into())
}

pub(super) fn numeric_id(id: &str) -> bool {
    !id.starts_with('0') && id.bytes().all(|c| c.is_ascii_digit()) && id.parse::<u64>().is_ok()
}

pub(crate) fn valid_project(id: &str, path: &str) -> bool {
    numeric_id(id) && valid_path(path)
}

fn valid_path(path: &str) -> bool {
    path.len() <= 1024
        && path.chars().count() <= 512
        && path.contains('/')
        && path.split('/').all(|part| {
            !matches!(part, "" | "." | "..")
                && part.len() <= 255
                && part
                    .chars()
                    .all(|c| c.is_alphanumeric() || ".-_".contains(c))
        })
}

fn valid_repository(site: Site, id: &str, path: &str) -> bool {
    valid_project(id, path) && (site == GitLab || path.split('/').count() == 2)
}

fn public_repository(entry: &Value) -> bool {
    entry["private"] != true
        && (entry["visibility"] == "public"
            || (entry["visibility"].is_null() && entry["private"] == false))
}

fn repo_identity(site: Site, data: &Value) -> Option<(String, &str)> {
    let path = text(
        &data[if site == GitLab {
            "path_with_namespace"
        } else {
            "full_name"
        }],
    );
    let id = identifier(&data["id"]);
    valid_repository(site, &id, path).then_some((id, path))
}

fn page(response: &Value, map: impl FnMut(&Value) -> Option<Value>) -> Output {
    bounded_page(response, PAGE_SIZE, map)
}

fn bounded_page(response: &Value, size: usize, map: impl FnMut(&Value) -> Option<Value>) -> Output {
    let list = response.as_array().ok_or("failed")?;
    // Compute continuation from the server page, before dropping inaccessible
    // projects or GitHub's pull requests from an issue page.
    let items = list.iter().take(size).filter_map(map).collect::<Vec<_>>();
    Ok(json!({"items":items, "more":list.len() >= size}))
}

fn site(session: &impl Transport) -> Result<Site, String> {
    match session.account().provider.as_str() {
        "github" => Ok(GitHub),
        "gitlab" => Ok(GitLab),
        "gitee" => Ok(Gitee),
        "gitea" => Ok(Gitea),
        _ => Err("unsupported".into()),
    }
}

impl Request {
    fn catalog_search(&self) -> Result<&str, String> {
        let Some(value) = self.params.get("search") else {
            return Ok("");
        };
        let search = value.as_str().ok_or("invalid")?;
        if search.len() > 1024
            || search.chars().any(char::is_control)
            || search.trim().chars().count() > 256
        {
            return Err("invalid".into());
        }
        Ok(search.trim())
    }

    pub(super) fn first_catalog_page(&self) -> bool {
        self.operation == "repositories"
            && !self.params.contains_key("organization")
            && self
                .params
                .get("page")
                .is_none_or(|page| page.as_u64() == Some(1))
            && self.catalog_search() == Ok("")
    }
}

// Keep the account probe and the actual picker on the same access scope.
async fn list_repositories(
    session: &impl Transport,
    site: Site,
    number: &str,
    per_page: &str,
    search: &str,
) -> ApiResponse {
    if site == Gitea {
        return session
            .send(
                "GET",
                &["user", "repos"],
                &[("page", number), ("limit", per_page)],
                Value::Null,
            )
            .await;
    }
    let mut query = vec![("page", number), ("per_page", per_page)];
    if site == GitLab {
        query.push(("order_by", "id"));
        query.push(("simple", "true"));
        if search.is_empty() {
            query.push(("min_access_level", "10"));
        } else {
            query.push(("search", search));
            query.push(("search_namespaces", "true"));
        }
        session
            .send("GET", &["projects"], &query, Value::Null)
            .await
    } else {
        let affiliation = if site == Gitee {
            "owner,collaborator,organization_member,enterprise_member,admin"
        } else {
            "owner,collaborator,organization_member"
        };
        query.extend([
            ("sort", "full_name"),
            ("visibility", "all"),
            ("affiliation", affiliation),
        ]);
        session
            .send("GET", &["user", "repos"], &query, Value::Null)
            .await
    }
}

pub(super) async fn test_catalog(session: &impl Transport) -> Result<(), String> {
    let (result, _) = list_repositories(session, site(session)?, "1", "1", "").await?;
    result
        .is_array()
        .then_some(())
        .ok_or_else(|| "denied".into())
}

async fn exact_repository(session: &impl Transport, site: Site, search: &str) -> Output {
    if !valid_path(search) || search.split('/').count() != 2 {
        return Err("invalid".into());
    }
    let (owner, name) = search.split_once('/').ok_or("invalid")?;
    match session.get(&["repos", owner, name], &[]).await {
        Ok(entry) => {
            let (_, path) = repo_identity(site, &entry).ok_or("failed")?;
            if !path.eq_ignore_ascii_case(search) {
                return Err("stale".into());
            }
            Ok(Value::Array(vec![entry]))
        }
        Err(error) if error == "missing" && !session.public_read() => Ok(json!([])),
        Err(error) => Err(error),
    }
}

// Only the relation is relevant. The next request always uses our own route
// and validated page number, never a URL or query taken from the server.
fn has_next(headers: &HeaderMap) -> bool {
    headers
        .get_all(LINK)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .flat_map(|line| line.split('<').skip(1))
        .filter_map(|link| link.split_once('>'))
        .flat_map(|(_, params)| params.split(';').skip(1))
        .filter_map(|param| param.trim().trim_end_matches(',').split_once('='))
        .any(|(name, value)| {
            name.trim().eq_ignore_ascii_case("rel")
                && value
                    .trim()
                    .trim_matches('"')
                    .split_ascii_whitespace()
                    .any(|rel| rel.eq_ignore_ascii_case("next"))
        })
}

fn valid_organization(name: &str) -> bool {
    (1..=39).contains(&name.len())
        && name
            .split('-')
            .all(|part| !part.is_empty() && part.bytes().all(|c| c.is_ascii_alphanumeric()))
}

// Membership visibility depends on token scope. Only the first page may fall
// back to public memberships. Keep the same source for all following pages.
async fn organizations(session: &impl Transport, request: &Request, number: &str) -> Output {
    let public = match request.params.get("publicOnly") {
        Some(Value::Bool(value)) => *value,
        None => false,
        _ => return Err("invalid".into()),
    };
    let size = PAGE_SIZE.to_string();
    let query = [
        ("page", number),
        ("per_page", size.as_str()),
        ("state", "active"),
    ];
    if !public {
        match session
            .send("GET", &["user", "memberships", "orgs"], &query, Value::Null)
            .await
        {
            Ok((items, headers))
                if number == "1"
                    && items.as_array().is_some_and(Vec::is_empty)
                    && !has_next(&headers) =>
            {
                ()
            }
            Err(code) if number == "1" && code == "denied" => (),
            response => return organization_page(response?, false),
        }
    }
    let response = session
        .send(
            "GET",
            &["users", &session.account().login, "orgs"],
            &query[..2],
            Value::Null,
        )
        .await?;
    organization_page(response, true)
}

fn organization_page((rows, headers): (Value, HeaderMap), public: bool) -> Output {
    let mut seen = std::collections::HashSet::new();
    let mut list = page(&rows, |entry| {
        let name = if public {
            text(&entry["login"])
        } else if entry["state"] == "active" {
            text(&entry["organization"]["login"])
        } else {
            return None;
        };
        (valid_organization(name) && seen.insert(name.to_ascii_lowercase())).then(|| name.into())
    })?;
    list["more"] = has_next(&headers).into();
    if public {
        list["publicOnly"] = true.into();
    }
    Ok(list)
}

async fn repositories(
    session: &impl Transport,
    site: Site,
    number: &str,
    search: &str,
    organization: Option<&str>,
) -> Output {
    let size = PAGE_SIZE.to_string();
    let (result, headers) = if let Some(org) = organization {
        let mut query = [
            ("page", number),
            ("per_page", &size),
            ("type", "all"),
            ("sort", "full_name"),
        ];
        if session.public_read() {
            // GitHub's profile endpoint lists only public projects. Prefer the
            // verified account quota, including when the organization API
            // disallows the token. Never retry a rate limit.
            query[2].1 = "owner";
            match session
                .send("GET", &["users", org, "repos"], &query, Value::Null)
                .await
            {
                Err(code) if code == "denied" => {
                    query[2].1 = "public";
                    session
                        .send("GET", &["orgs", org, "repos"], &query, Value::Null)
                        .await?
                }
                result => result?,
            }
        } else {
            session
                .send("GET", &["orgs", org, "repos"], &query, Value::Null)
                .await?
        }
    } else if !search.is_empty() && site != GitLab {
        if number != "1" {
            return Err("invalid".into());
        }
        (
            exact_repository(session, site, search).await?,
            HeaderMap::new(),
        )
    } else {
        list_repositories(session, site, number, &size, search).await?
    };
    let mut seen = std::collections::HashSet::new();
    let mut owned = 0;
    let github = site == GitHub && search.is_empty();
    let mut organizations = Vec::new();
    let mut catalog = page(&result, |entry| {
        if session.public_read()
            && (!public_repository(entry)
                || (organization.is_some() && entry["owner"]["type"] != "Organization"))
        {
            return None;
        }
        let (id, path) = repo_identity(site, entry)?;
        let owner = path.split_once('/')?.0;
        if organization.is_some_and(|org| !owner.eq_ignore_ascii_case(org)) {
            return None;
        }
        if !seen.insert(id.clone()) {
            return None;
        }
        if owner.eq_ignore_ascii_case(&session.account().login) {
            owned += 1;
        }
        if github && (organization.is_some() || entry["owner"]["type"] == "Organization") {
            organizations.push(id.clone());
        }
        Some(json!({"id":id,"path":path}))
    })?;
    if site == Gitea && headers.contains_key(LINK) {
        catalog["more"] = has_next(&headers).into();
    }
    if github {
        let more = has_next(&headers);
        catalog["more"] = more.into();
        let mut scope = json!({"organizations":organizations});
        if let Some(total) = session.github_owned().filter(|_| organization.is_none()) {
            scope["ownedTotal"] = total.into();
            if !more && number == "1" && total > owned {
                catalog["restricted"] = true.into();
            }
        }
        if headers
            .get_all("x-github-sso")
            .iter()
            .filter_map(|header| header.to_str().ok())
            .any(|value| {
                value
                    .split(';')
                    .next()
                    .is_some_and(|flag| flag.trim().eq_ignore_ascii_case("partial-results"))
            })
        {
            scope["sso"] = true.into();
        }
        catalog["github"] = scope;
    }
    // Return the verified identity with the first catalog lookup. The caller
    // can bind it when saving the group without a separate connection test.
    catalog["account"] = serde_json::to_value(session.account()).map_err(|_| "failed")?;
    Ok(catalog)
}

fn can_push(site: Site, data: &Value) -> bool {
    if data["archived"] == true || data["disabled"] == true {
        return false;
    }
    if site == GitLab {
        return ["project_access", "group_access"].iter().any(|&kind| {
            data["permissions"][kind]["access_level"]
                .as_u64()
                .is_some_and(|level| level >= 30)
        });
    }
    if site == Gitee && matches!(text(&data["permission"]), "admin" | "push" | "write") {
        return true;
    }
    ["permission", "permissions"]
        .iter()
        .any(|&kind| data[kind]["push"] == true || data[kind]["admin"] == true)
}

// Use the account's host and validated repository path even when the service
// advertises a different origin, credential-bearing URL or insecure clone scheme.
fn ssh_address(host: &str, path: &str, data: &Value) -> String {
    let hostname = host.split([':', '/']).next().unwrap_or_default();
    let address = data["ssh_url_to_repo"]
        .as_str()
        .unwrap_or_else(|| text(&data["ssh_url"]));
    if let Ok(url) = reqwest::Url::parse(address) {
        if url.scheme() == "ssh"
            && url.username() == "git"
            && url.host_str() == Some(hostname)
            && url.path() == format!("/{path}.git")
        {
            if let Some(port) = url.port() {
                return format!("ssh://git@{hostname}:{port}/{path}.git");
            }
        }
    }
    format!("git@{hostname}:{path}.git")
}

struct Project<'a, T> {
    session: &'a T,
    site: Site,
    id: &'a str,
    path: &'a str,
    page: String,
}

impl<T: Transport> Project<'_, T> {
    fn api<'a>(&'a self, suffix: &[&'a str]) -> Vec<&'a str> {
        let mut route = if self.site == GitLab {
            vec!["projects", self.id]
        } else {
            let mut route = vec!["repos"];
            route.extend(self.path.split('/'));
            route
        };
        route.extend_from_slice(suffix);
        route
    }

    async fn read_page(
        &self,
        path: &[&str],
        filters: Query<'_>,
        size: usize,
        map: impl FnMut(&Value) -> Option<Value>,
    ) -> Output {
        let size_param = size.to_string();
        let mut query = vec![
            ("page", self.page.as_str()),
            (
                if self.site == Gitea {
                    "limit"
                } else {
                    "per_page"
                },
                size_param.as_str(),
            ),
        ];
        query.extend_from_slice(filters);
        let (data, headers) = self
            .session
            .send("GET", &self.api(path), &query, Value::Null)
            .await?;
        let mut result = bounded_page(&data, size, map)?;
        if self.site == GitHub || (self.site == Gitea && headers.contains_key(LINK)) {
            result["more"] = has_next(&headers).into();
        } else if let Some(next) = headers.get("x-next-page") {
            result["more"] = (!next.is_empty()).into();
        }
        Ok(result)
    }

    async fn read(&self, suffix: &[&str], query: Query<'_>) -> Output {
        self.session.get(&self.api(suffix), query).await
    }

    async fn write(&self, method: &str, suffix: &[&str], body: Value) -> Output {
        self.session
            .send(method, &self.api(suffix), &[], body)
            .await
            .map(|(value, _)| value)
    }

    // Refresh follows renames by numeric ID when supported. For a mutation we
    // instead verify the exact destination, including its current namespace.
    async fn info(&self, refresh: bool) -> Output {
        let data = if refresh && matches!(self.site, GitHub | Gitea) {
            self.session.get(&["repositories", self.id], &[]).await?
        } else {
            self.read(&[], &[]).await?
        };
        if self.session.public_read() && !public_repository(&data) {
            return Err("denied".into());
        }
        let (id, path) = repo_identity(self.site, &data).ok_or("failed")?;
        if id != self.id || (!refresh && path != self.path) {
            return Err("stale".into());
        }
        let mut info = json!({
            "writable":!self.session.public_read() && can_push(self.site, &data),
            "defaultBranch":text(&data["default_branch"])
        });
        if !refresh {
            // Deletion must check the current default branch as well as access.
            return Ok(info);
        }
        let host = &self.session.account().host;
        let web = format!("https://{host}/{path}");
        let visibility = match text(&data["visibility"]) {
            value @ ("public" | "private" | "internal") => Some(value),
            _ => data["private"]
                .as_bool()
                .map(|private| if private { "private" } else { "public" }),
        };
        let mut description = text(&data["description"]).trim().chars();
        let mut summary: String = description.by_ref().take(1024).collect();
        if description.next().is_some() {
            summary.push('…');
        }
        // A fork and its upstream can have entirely different issue trackers.
        // Only use the provider's parent record, never a URL or a name guess.
        let parent = &data[if self.site == GitLab {
            "forked_from_project"
        } else {
            "parent"
        }];
        let issues_disabled = |repo: &Value| {
            repo["has_issues"] == false
                || repo["issues_enabled"] == false
                || repo["issues_access_level"] == "disabled"
        };
        if let Some((parent_id, parent_path)) = repo_identity(self.site, parent) {
            if parent_id != id && parent_path != path && !issues_disabled(parent) {
                info["parent"] = json!({"id":parent_id,"path":parent_path});
                if self.site == GitHub && public_repository(parent) {
                    info["publicParentIssues"] = true.into();
                }
                info["preferParentIssues"] =
                    (issues_disabled(&data) || data["open_issues_count"] == 0).into();
            }
        }
        info["id"] = id.into();
        info["path"] = path.into();
        info["https"] = format!("{web}.git").into();
        info["web"] = web.into();
        info["ssh"] = ssh_address(host, path, &data).into();
        info["description"] = summary.into();
        info["visibility"] = json!(visibility);
        info["archived"] = (data["archived"] == true).into();
        Ok(info)
    }

    async fn download(&self, request: &Request) -> Output {
        let sha = expected_sha(request, "sha")?;
        self.info(false).await?;
        let file = format!(
            "{}-{}.zip",
            self.path.rsplit('/').next().ok_or("invalid")?,
            &sha[..12]
        );
        let archive;
        let (path, query) = match self.site {
            Gitea => {
                archive = format!("{sha}.zip");
                (self.api(&["archive", &archive]), vec![])
            }
            GitLab => (self.api(&["repository", "archive.zip"]), vec![("sha", sha)]),
            GitHub => (self.api(&["zipball", sha]), vec![]),
            Gitee => (self.api(&["zipball"]), vec![("ref", sha)]),
        };
        self.session.archive(&path, &query, &file).await
    }
}

fn param<'a>(request: &'a Request, key: &str) -> &'a str {
    request
        .params
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
}

fn expected_sha<'a>(request: &'a Request, key: &str) -> Result<&'a str, String> {
    let sha = param(request, key);
    if matches!(sha.len(), 40 | 64) && sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(sha)
    } else {
        Err("invalid".into())
    }
}

fn valid_ref(name: &str) -> bool {
    name.len() <= 1024
        && !matches!(name, "" | "@" | "HEAD")
        && !name.starts_with('-')
        && !name.ends_with('.')
        && !name.contains("@{")
        && !name.contains("..")
        && !name
            .chars()
            .any(|c| c.is_control() || " ~^:?*[\\".contains(c))
        && name
            .split('/')
            .all(|p| !p.is_empty() && !p.starts_with('.') && !p.ends_with(".lock"))
}

fn ref_param<'a>(request: &'a Request, key: &str) -> Result<&'a str, String> {
    let name = param(request, key);
    valid_ref(name)
        .then_some(name)
        .ok_or_else(|| "invalid".into())
}

pub(super) async fn dispatch(session: &impl Transport, request: &Request) -> Output {
    let site = site(session)?;
    let page = match request.params.get("page").map(Value::as_u64) {
        Some(Some(n @ 1..=100_000)) => n.to_string(),
        None => "1".to_owned(),
        _ => return Err("invalid".into()),
    };
    if request.operation == "organizations" {
        if site != GitHub
            || request.params.contains_key("search")
            || request.params.contains_key("organization")
        {
            return Err("invalid".into());
        }
        return organizations(session, request, &page).await;
    }
    if request.operation == "repositories" {
        let organization = match request.params.get("organization") {
            None => None,
            Some(Value::String(name))
                if site == GitHub
                    && valid_organization(name)
                    && !request.params.contains_key("search") =>
            {
                Some(name.as_str())
            }
            _ => return Err("invalid".into()),
        };
        return repositories(
            session,
            site,
            &page,
            request.catalog_search()?,
            organization,
        )
        .await;
    }
    let repo = request.params.get("repo").ok_or("invalid")?;
    let (id, path) = (text(&repo["id"]), text(&repo["path"]));
    if !valid_repository(site, id, path) {
        return Err("invalid".into());
    }
    let project = Project {
        session,
        site,
        id,
        path,
        page,
    };
    match request.operation.as_str() {
        "repo" => project.info(true).await,
        "zip" => project.download(request).await,
        "history" | "branches" | "tags" => project.history(request).await,
        "commit" | "compare" => project.diff(request).await,
        "blame" => project.blame(request).await,
        "createBranch" | "createTag" | "deleteBranch" | "deleteTag" | "mergeBranch" => {
            project.mutate_refs(request).await
        }
        "pulls" | "issues" => project.tickets(request).await,
        "issueComments" => project.issue_comments(request).await,
        "issue" | "pull" | "changes" => project.ticket(request).await,
        "createPull" => project.create_pull(request).await,
        "merge" | "close" | "reopen" | "approve" | "comment" => project.update_pull(request).await,
        _ => Err("unsupported".into()),
    }
}
