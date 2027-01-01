// Remote workspaces contain only account references and explicitly chosen project metadata.
// Keep them outside transferable preferences and the local Git authorization model.
use super::{load, save};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
};
use tauri::Manager;

#[derive(Default, Serialize, Deserialize, Clone)]
#[serde(default, deny_unknown_fields)]
pub struct Groups {
    revision: u64,
    accounts: Vec<Account>,
    groups: Vec<Group>,
}

impl Groups {
    pub(crate) fn has_saved_token(
        &self,
        id: &str,
        provider: &str,
        host: &str,
        login: &str,
    ) -> bool {
        self.accounts.iter().any(|a| {
            a.source == crate::hosted::Source::Keychain
                && a.id == id
                && a.provider == provider
                && a.host == host
                && a.login == login
        })
    }

    pub(crate) fn remove_token(
        &mut self,
        id: &str,
        provider: &str,
        host: &str,
        login: &str,
        delete: impl FnOnce() -> Result<(), String>,
    ) -> Result<(), String> {
        // Keychain entries are keyed by login, but a re-added account gets
        // a new ID. Never let an old confirmation delete its replacement.
        if !self.has_saved_token(id, provider, host, login)
            || self.accounts.iter().any(|a| {
                a.id != id
                    && a.source == crate::hosted::Source::Keychain
                    && a.provider == provider
                    && a.host == host
                    && a.login.eq_ignore_ascii_case(login)
            })
        {
            return Err("stale".into());
        }
        if self.groups.iter().any(|g| g.account == id) {
            return Err("inUse".into());
        }
        delete()?;
        self.accounts.retain(|a| a.id != id);
        Ok(())
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Account {
    id: String,
    provider: String,
    host: String,
    login: String,
    source: crate::hosted::Source,
    #[serde(skip_serializing_if = "Option::is_none")]
    git_username: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    git_http: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    path: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Group {
    id: String,
    name: String,
    account: String,
    #[serde(default)]
    pinned: bool,
    projects: Vec<Project>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Project {
    id: String,
    path: String,
    #[serde(default)]
    pinned: bool,
    #[serde(default)]
    hidden: bool,
}

fn text(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max && !value.chars().any(char::is_control)
}
fn project_valid(repo: &Project) -> bool {
    crate::hosted::valid_project(&repo.id, &repo.path)
}
fn valid(state: &Groups) -> bool {
    let mut accounts = HashSet::new();
    let mut ids = HashSet::new();
    let mut visible = 0;
    let mut total = 0;
    state.accounts.len() <= 32
        && state.groups.len() <= 32
        && state.accounts.iter().all(|a| {
            text(&a.id, 64)
                && accounts.insert(&a.id)
                && text(&a.login, 128)
                && crate::hosted::account_origin(
                    &a.provider,
                    &a.host,
                    &a.login,
                    a.source,
                    a.git_username.as_deref(),
                    a.git_http,
                    a.path.as_deref(),
                )
                .is_ok()
        })
        && state.groups.iter().all(|group| {
            let mut projects = HashSet::new();
            total += group.projects.len();
            visible += group.projects.iter().filter(|p| !p.hidden).count();
            text(&group.id, 64)
                && ids.insert(&group.id)
                && accounts.contains(&group.account)
                && text(&group.name, 100)
                && total <= 256
                && visible <= 64
                && group
                    .projects
                    .iter()
                    .all(|project| project_valid(project) && projects.insert(&project.id))
        })
}
pub(super) fn path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|_| "failed")?
        .join("hosted.json"))
}
pub(super) fn read(path: &Path) -> Result<Groups, String> {
    let state = serde_json::from_value(load(path).map_err(|_| "failed")?).map_err(|_| "invalid")?;
    valid(&state).then_some(state).ok_or("invalid".into())
}
pub(super) fn update(path: &Path, mut state: Groups) -> Result<Groups, String> {
    if !valid(&state) {
        return Err("invalid".into());
    }
    if read(path)?.revision != state.revision {
        return Err("stale".into());
    }
    state.revision = state.revision.checked_add(1).ok_or("invalid")?;
    save(path, &serde_json::to_value(&state).map_err(|_| "invalid")?).map_err(|_| "failed")?;
    Ok(state)
}

// Best-effort association only. Never scan directories, execute Git, expand includes or
// pass configured URLs back to the WebView. Ignore ambiguous host aliases and custom SSH ports.
fn remotes(config: &str) -> impl Iterator<Item = &str> {
    let mut remote = false;
    let mut continuation = false;
    config
        .trim_start_matches('\u{feff}')
        .lines()
        .filter_map(move |line| {
            let mut quoted = false;
            let line = line
                .split(|c| {
                    if c == '"' {
                        quoted = !quoted;
                    }
                    !quoted && matches!(c, '#' | ';')
                })
                .next()?
                .trim();
            // A continued fetch, command or other value cannot introduce another key.
            let continued = continuation;
            continuation = line.ends_with('\\');
            if continued || continuation {
                return None;
            }
            if line.starts_with('[') {
                remote = line
                    .get(..7)
                    .is_some_and(|s| s.eq_ignore_ascii_case("[remote"))
                    && !quoted
                    && line[7..].strip_suffix(']').is_some_and(|s| {
                        // Git accepts both [remote "name"] and the older [remote.name].
                        if let Some(name) = s.strip_prefix('.') {
                            return !name.is_empty()
                                && name
                                    .bytes()
                                    .all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b));
                        }
                        let name = s.trim();
                        s.starts_with(char::is_whitespace)
                            && name.len() > 2
                            && name.starts_with('"')
                            && name.ends_with('"')
                    });
                return None;
            }
            if !remote || quoted {
                return None;
            }
            let (key, raw) = line.split_once('=')?;
            let key = key.trim();
            if !key.eq_ignore_ascii_case("url") && !key.eq_ignore_ascii_case("pushurl") {
                return None;
            }
            Some(raw.trim().trim_matches('"'))
        })
}

// Compare the original path, not a browser-normalized path: a browser folds
// "../" segments and the web link helper can strip more than one ".git".
fn remote_path(value: &str, origin: &Url) -> Option<String> {
    if value.contains(['\\', '"']) || value.chars().any(char::is_whitespace) {
        return None;
    }
    let url = crate::commands::project_tools::remote_web_url(value).ok()?;
    if url.host_str() != origin.host_str() || url.port() != origin.port() {
        return None;
    }
    let mut path = if let Some((scheme, rest)) = value.split_once("://") {
        let (authority, path) = rest.split_once('/')?;
        if authority.is_empty() || authority.contains(['?', '#']) {
            return None;
        }
        if scheme.eq_ignore_ascii_case("ssh")
            && Url::parse(value).ok()?.port().is_some_and(|p| p != 22)
        {
            return None;
        }
        // Decode UTF-8 URL components once. An escaped slash must never invent
        // a namespace boundary. SCP-style paths below are literal, not URLs.
        let mut bytes = path.split(['?', '#']).next()?.bytes();
        let mut decoded = Vec::new();
        while let Some(byte) = bytes.next() {
            let byte = if byte == b'%' {
                let hi = (bytes.next()? as char).to_digit(16)?;
                let lo = (bytes.next()? as char).to_digit(16)?;
                let byte = (hi * 16 + lo) as u8;
                if byte == b'/' {
                    return None;
                }
                byte
            } else {
                byte
            };
            decoded.push(byte);
        }
        String::from_utf8(decoded).ok()?
    } else {
        let (host, path) = value.split_once(':')?;
        if host.contains(['?', '#']) {
            return None;
        }
        path.strip_prefix('/').unwrap_or(path).to_owned()
    };
    path.truncate(path.trim_end_matches('/').len());
    if path.ends_with(".git") {
        path.truncate(path.len() - 4);
    }
    Some(path)
}

fn read_regular(path: &Path, limit: u64) -> Option<String> {
    if !path.symlink_metadata().ok()?.is_file() {
        return None;
    }
    let mut options = fs::File::options();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file = options.open(path).ok()?;
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    let mut data = String::new();
    file.take(limit + 1).read_to_string(&mut data).ok()?;
    (data.len() as u64 <= limit).then_some(data)
}

// Git may write both pointers relative to the directory containing each file.
// Resolve leading ".." lexically. Never canonicalize or probe an untrusted path.
fn pointer_path(mut base: &Path, value: &str) -> Option<PathBuf> {
    let mut path = Path::new(value.trim_end_matches(['\n', '\r']));
    if path.is_absolute() {
        return Some(path.to_owned());
    }
    while let Ok(rest) = path.strip_prefix("..") {
        base = base.parent()?;
        path = rest;
    }
    path.components()
        .all(|c| {
            matches!(
                c,
                std::path::Component::Normal(_) | std::path::Component::CurDir
            )
        })
        .then(|| base.join(path))
}

// Only inherit a match from a separately imported main worktree. Validate
// the reciprocal pointers and common directory before trusting the association.
fn linked_worktree(root: &str, parent: &str) -> Option<()> {
    let pointer = Path::new(root).join(".git");
    let data = read_regular(&pointer, 8192)?;
    let target = pointer_path(Path::new(root), data.strip_prefix("gitdir: ")?)?;
    let common = Path::new(parent).join(".git");
    let entries = common.join("worktrees");
    if target.file_name().is_none()
        || target.parent()? != entries
        || !entries.symlink_metadata().ok()?.is_dir()
        || !target.symlink_metadata().ok()?.is_dir()
    {
        return None;
    }
    let back = read_regular(&target.join("gitdir"), 8192)?;
    let shared = read_regular(&target.join("commondir"), 8192)?;
    (pointer_path(&target, &back)? == pointer && pointer_path(&target, &shared)? == common)
        .then_some(())
}
pub(super) fn local_links(
    workspace: &Value,
    host: &str,
    repos: &[Project],
) -> Result<HashMap<String, Vec<String>>, String> {
    if !text(host, 260)
        || !host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".:-".contains(&b))
    {
        return Err("invalid".into());
    }
    let origin = Url::parse(&format!("https://{host}/")).map_err(|_| "invalid")?;
    if origin.host_str().is_none() || origin.port() == Some(0) {
        return Err("invalid".into());
    }
    instance_links(workspace, &origin, repos)
}

pub(super) fn instance_links(
    workspace: &Value,
    origin: &Url,
    repos: &[Project],
) -> Result<HashMap<String, Vec<String>>, String> {
    if repos.len() > 256 || !repos.iter().all(project_valid) {
        return Err("invalid".into());
    }
    let normalize = |mut path: String| {
        if origin.host_str() == Some("github.com") && origin.port().is_none() {
            path.make_ascii_lowercase();
        }
        path
    };
    let mut keys = HashMap::new();
    for repo in repos {
        keys.entry(normalize(format!(
            "{}{}",
            origin.path().trim_start_matches('/'),
            repo.path
        )))
        .and_modify(|id| {
            if *id != Some(&repo.id) {
                *id = None;
            }
        })
        .or_insert(Some(&repo.id));
    }
    if keys.is_empty() {
        return Ok(HashMap::new());
    }
    let mut seen = HashSet::new();
    let mut worktrees = Vec::new();
    let mut result: HashMap<String, Vec<String>> = HashMap::new();
    for item in [("recent", 100), ("tabs", 64)]
        .into_iter()
        .flat_map(|(key, limit)| workspace[key].as_array().into_iter().flatten().take(limit))
    {
        let Some(root) = item["root"].as_str() else {
            continue;
        };
        if root.len() > 4096 || !Path::new(root).is_absolute() || seen.contains(root) {
            continue;
        }
        let dir = Path::new(root).join(".git");
        let Ok(meta) = dir.symlink_metadata() else {
            continue;
        };
        if !meta.is_dir() {
            if meta.is_file() && item["isWorktree"] == true {
                if let Some(parent) = item["parentRoot"].as_str() {
                    seen.insert(root);
                    worktrees.push((root, parent));
                }
            }
            continue;
        }
        seen.insert(root);
        let Some(data) = read_regular(&dir.join("config"), 65536) else {
            continue;
        };
        for remote in remotes(&data)
            .filter_map(|raw| remote_path(raw, origin))
            .take(64)
        {
            if let Some(Some(id)) = keys.get(&normalize(remote)) {
                let roots = result.entry((*id).clone()).or_default();
                if !roots.iter().any(|r| r == root) {
                    roots.push(root.to_owned())
                }
            }
        }
    }
    for (root, parent) in worktrees {
        let mut verified = None;
        for roots in result.values_mut() {
            if roots.iter().any(|p| p == parent)
                && *verified.get_or_insert_with(|| linked_worktree(root, parent).is_some())
            {
                roots.push(root.to_owned());
            }
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn saved_token_requires_an_exact_current_keychain_identity() {
        let state: Groups = serde_json::from_value(json!({"accounts":[
            {"id":"git","provider":"github","host":"github.com","login":"alice","source":"git"},
            {"id":"api","provider":"github","host":"github.com","login":"alice","source":"keychain"},
            {"id":"other","provider":"github","host":"github.com","login":"bob","source":"keychain"}
        ]})).unwrap();
        assert!(valid(&state));
        assert!(state.has_saved_token("api", "github", "github.com", "alice"));
        for (id, provider, host, login) in [
            ("git", "github", "github.com", "alice"),
            ("other", "github", "github.com", "alice"),
            ("removed", "github", "github.com", "alice"),
            ("api", "gitee", "github.com", "alice"),
            ("api", "github", "github.com.evil", "alice"),
            ("api", "github", "github.com", "Alice"),
            ("api", "github", "github.com", "bob"),
        ] {
            assert!(!state.has_saved_token(id, provider, host, login));
        }
    }

    #[test]
    fn failed_token_removal_keeps_the_binding_for_a_retry() {
        let value = json!({"revision":4,"accounts":[
            {"id":"api","provider":"github","host":"github.com","login":"alice","source":"keychain"},
            {"id":"git","provider":"github","host":"github.com","login":"alice","source":"git"}
        ]});
        let mut state: Groups = serde_json::from_value(value).unwrap();
        let before = serde_json::to_value(&state).unwrap();
        for error in ["auth", "cancelled", "busy"] {
            let result =
                state.remove_token("api", "github", "github.com", "alice", || Err(error.into()));
            assert_eq!(result.unwrap_err(), error);
            assert_eq!(serde_json::to_value(&state).unwrap(), before);
        }
        state
            .remove_token("api", "github", "github.com", "alice", || Ok(()))
            .unwrap();
        assert_eq!(state.accounts.len(), 1);
        assert_eq!(state.accounts[0].id, "git");
    }

    #[test]
    fn stale_removal_never_reaches_the_keychain_after_replacement_or_group_edits() {
        let account = json!({
            "id":"api","provider":"github","host":"github.com","login":"alice","source":"keychain"
        });
        let mut replacement = account.clone();
        replacement["id"] = "reconnected".into();
        let mut alias = replacement.clone();
        alias["login"] = "ALICE".into();
        let group = json!({"id":"group","name":"Cloud","account":"api","projects":[]});
        for (value, expected) in [
            (json!({"accounts":[replacement]}), "stale"),
            (json!({"accounts":[account,alias]}), "stale"),
            (json!({"accounts":[account],"groups":[group]}), "inUse"),
        ] {
            let mut state: Groups = serde_json::from_value(value).unwrap();
            let before = serde_json::to_value(&state).unwrap();
            let result = state.remove_token("api", "github", "github.com", "alice", || {
                panic!("must not remove another window's token")
            });
            assert_eq!(result.unwrap_err(), expected);
            assert_eq!(serde_json::to_value(&state).unwrap(), before);
        }
    }

    #[test]
    fn only_resolved_accounts_can_be_saved_and_helper_names_are_git_only() {
        let mut state = json!({"accounts":[{
            "id":"g","provider":"gitlab","host":"lab.local:8443","source":"git",
            "gitUsername":"alice@example.org","login":"alice","path":"/org/repo.git"
        }]});
        let groups: Groups = serde_json::from_value(state.clone()).unwrap();
        assert!(valid(&groups));
        assert_eq!(
            serde_json::to_value(groups).unwrap()["accounts"],
            state["accounts"]
        );
        let mut legacy = state.clone();
        legacy["accounts"][0]["gitHttp"] = json!(true);
        let legacy_groups: Groups = serde_json::from_value(legacy.clone()).unwrap();
        assert!(valid(&legacy_groups));
        assert_eq!(
            serde_json::to_value(legacy_groups).unwrap()["accounts"],
            legacy["accounts"]
        );
        legacy["accounts"][0]["host"] = json!("gitlab.com");
        assert!(!valid(&serde_json::from_value(legacy).unwrap()));
        for field in ["login", "gitUsername"] {
            for bad in ["", " ", "alice\npassword=other", &"x".repeat(1025)] {
                let mut invalid = state.clone();
                invalid["accounts"][0][field] = json!(bad);
                assert!(!valid(&serde_json::from_value(invalid).unwrap()));
            }
        }
        state["accounts"][0]["source"] = json!("keychain");
        state["accounts"][0].as_object_mut().unwrap().remove("path");
        assert!(!valid(&serde_json::from_value(state.clone()).unwrap()));
        state["accounts"][0]
            .as_object_mut()
            .unwrap()
            .remove("gitUsername");
        assert!(valid(&serde_json::from_value(state).unwrap()));
    }

    #[test]
    fn stale_windows_and_unexpected_repository_data_cannot_replace_remote_selection() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let path = dir.join("hosted.json");
        let value = json!({"groups":[{"id":"1","name":"Cloud","account":"a","projects":[{"id":"234","path":"foo/bar","hidden":true}]}],"accounts":[{"id":"a","provider":"github","host":"github.com","login":"foo","source":"git"}]});
        let state: Groups = serde_json::from_value(value.clone()).unwrap();
        update(&path, state.clone()).unwrap();
        assert!(matches!(update(&path,state),Err(e) if e=="stale"));
        for field in ["token", "patch", "history", "secret", "body"] {
            let mut invalid = value.clone();
            invalid["groups"][0]["projects"][0][field] = json!("x");
            assert!(serde_json::from_value::<Groups>(invalid).is_err())
        }
        assert!(read(&path).unwrap().groups[0].projects[0].hidden);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn local_matches_require_known_projects_and_exact_namespaces() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(dir.join(".git")).unwrap();
        let repos: Vec<Project> =
            serde_json::from_value(json!([{"id":"8","path":"group/team/project"}])).unwrap();
        let workspace = json!({"recent":[{"root":dir}],"tabs":[{"root":dir}]});
        for (value, matched) in [
            ("git@gitlab.com:group/team/project.git", true),
            ("ssh://git@gitlab.com/group/team/project", true),
            ("https://x:y@gitlab.com/group/team/project.git", true),
            ("https://gitlab.com/other/project", false),
            ("https://example.org/group/team/project", false),
            ("https://gitlab.com:8443/group/team/project", false),
            ("https://GitLab.COM:443/group/team/project.git/", true),
            ("https://gitlab.com/group/%74eam/project.git", true),
            ("https://gitlab.com/group%2Fteam/project.git", false),
            ("https://gitlab.com/wrong/../group/team/project.git", false),
            (
                "https://gitlab.com/wrong/%2e%2e/group/team/project.git",
                false,
            ),
            ("https://gitlab.com/group/team/project.git.git", false),
            ("https://gitlab.com?q=/group/team/project", false),
            ("git@gitlab.com:group/%74eam/project.git", false),
            ("ssh://git@gitlab.com:2020/group/team/project", false),
            ("SSH://git@gitlab.com:2020/group/team/project", false),
            ("git@alias:group/team/project.git", false),
            ("git@gitlab.com:group/team/project.git # notes", true),
            (
                "\"https://gitlab.com/group/team/project.git\" ; notes",
                true,
            ),
            ("https://gitlab.com/group/team/Project", false),
        ] {
            fs::write(
                dir.join(".git/config"),
                format!("[remote \"origin\"]\n url = {value}\n"),
            )
            .unwrap();
            let result = local_links(&workspace, "gitlab.com", &repos).unwrap();
            assert_eq!(result.contains_key("8"), matched);
            if matched {
                assert_eq!(result["8"].len(), 1);
            }
            assert!(local_links(&json!({}), "gitlab.com", &repos)
                .unwrap()
                .is_empty());
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn local_matches_preserve_unicode_custom_ports_and_distinct_imported_copies() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let first = dir.join("a");
        let second = dir.join("b");
        let ignored = dir.join("c");
        let repos: Vec<Project> =
            serde_json::from_value(json!([{"id":"5","path":"team/项目/repo"}])).unwrap();
        let workspace = json!({"recent":[{"root":first}], "tabs":[{"root":first},{"root":second}]});
        for (root, path) in [
            (&first, "项目"),
            (&second, "%e9%a1%b9%E7%9B%AE"),
            (&ignored, "项目"),
        ] {
            fs::create_dir_all(root.join(".git")).unwrap();
            fs::write(
                root.join(".git/config"),
                format!("[Remote.mirror]\nurl=https://EXAMPLE.org:8443/team/{path}/repo.git\n"),
            )
            .unwrap();
        }
        let result = local_links(&workspace, "Example.Org:8443", &repos).unwrap();
        assert_eq!(
            result["5"],
            [first.to_string_lossy(), second.to_string_lossy()]
        );
        let nested: Vec<Project> =
            serde_json::from_value(json!([{"id":"6","path":"项目/repo"}])).unwrap();
        for (prefix, count) in [("team", 2), ("Team", 0), ("other", 0)] {
            let instance = Url::parse(&format!("https://example.org:8443/{prefix}/")).unwrap();
            let matches = instance_links(&workspace, &instance, &nested).unwrap();
            assert_eq!(matches.get("6").map_or(0, Vec::len), count);
        }
        for host in ["example.org", "example.org:9443", "other.org:8443"] {
            assert!(local_links(&workspace, host, &repos).unwrap().is_empty());
        }
        for host in [
            "user@example.org:8443",
            "example.org:8443/team",
            "example.org:0",
        ] {
            assert!(local_links(&workspace, host, &repos).is_err());
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn local_matches_skip_ambiguous_projects_continuations_and_oversized_configs() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(dir.join(".git")).unwrap();
        let config = dir.join(".git/config");
        let repos: Vec<Project> = serde_json::from_value(json!([
            {"id":"1","path":"org/web"}, {"id":"2","path":"ORG/Web"}, {"id":"3","path":"org/app"}
        ]))
        .unwrap();
        let workspace = json!({"tabs":[{"root":dir}]});
        let links = || local_links(&workspace, "github.com", &repos).unwrap();
        fs::write(&config, "[remote \"mirror\"]\nurl=git@github.com:org/web\nfetch=x\\\nurl=git@github.com:org/app\n").unwrap();
        assert!(links().is_empty());
        fs::write(
            &config,
            format!(
                "[remote \"mirror\"]\nurl=git@github.com:org/app\n#{}",
                "x".repeat(65536)
            ),
        )
        .unwrap();
        assert!(links().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn local_matches_include_explicit_push_targets_without_assuming_forks_or_directory_names() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(dir.join(".git")).unwrap();
        let repos: Vec<Project> = serde_json::from_value(json!([
            {"id":"1","path":"me/web"}, {"id":"2","path":"org/web"}, {"id":"3","path":"other/web"}
        ]))
        .unwrap();
        let workspace = json!({"tabs":[{"root":dir,"name":"Other","groupId":"secondary"}]});
        fs::write(
            dir.join(".git/config"),
            r#"[remote "source" ] ; mirror
                url = git@github.com:Org/Web.git
                pushurl = "https://github.com/ME/web.git"
                pushURL = ssh://git@github.com:22/me/web.git
                # url = git@github.com:other/web.git
            [submodule "unrelated"]
                url = git@github.com:other/web.git"#,
        )
        .unwrap();
        let result = local_links(&workspace, "github.com", &repos).unwrap();
        assert_eq!(result.len(), 2);
        for id in ["1", "2"] {
            assert_eq!(result[id], [dir.to_string_lossy().into_owned()]);
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn linked_worktrees_require_an_imported_main_copy_and_matching_git_pointers() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let main = dir.join("main");
        let branch = dir.join("worktree");
        let entry = main.join(".git/worktrees/linked");
        fs::create_dir_all(&entry).unwrap();
        fs::create_dir_all(&branch).unwrap();
        fs::write(
            main.join(".git/config"),
            "[remote \"origin\"]\nurl=git@github.com:me/web.git",
        )
        .unwrap();
        let pointer = branch.join(".git");
        fs::write(&pointer, format!("gitdir: {}\n", entry.display())).unwrap();
        let repos: Vec<Project> =
            serde_json::from_value(json!([{"id":"1","path":"me/web"}])).unwrap();
        let mut workspace = json!({"recent":[{"root":branch,"isWorktree":true,"parentRoot":main}]});
        let links = |state: &Value| local_links(state, "github.com", &repos).unwrap();
        fs::write(entry.join("gitdir"), pointer.to_string_lossy().as_bytes()).unwrap();
        fs::write(entry.join("commondir"), "../..\n").unwrap();
        assert!(links(&workspace).is_empty());
        workspace["tabs"] = json!([{"root":main}]);
        assert_eq!(links(&workspace)["1"].len(), 2);
        fs::write(&pointer, "gitdir: ../main/.git/worktrees/linked\n").unwrap();
        fs::write(entry.join("gitdir"), "../../../../worktree/.git\n").unwrap();
        assert_eq!(links(&workspace)["1"].len(), 2);
        fs::write(entry.join("commondir"), "../other").unwrap();
        assert_eq!(links(&workspace)["1"].len(), 1);
        fs::write(entry.join("commondir"), "../..").unwrap();
        fs::write(entry.join("gitdir"), "different").unwrap();
        assert_eq!(links(&workspace)["1"].len(), 1);
        fs::write(&pointer, format!("gitdir: {}\n", dir.display())).unwrap();
        assert_eq!(links(&workspace)["1"].len(), 1);
        fs::remove_dir_all(dir).unwrap();
    }
}
