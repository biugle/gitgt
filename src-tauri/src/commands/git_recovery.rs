//! Confirmed recovery keeps local branches/tags and working changes unless reset is explicitly selected.
use super::{git, git_config, git_graph, git_graph_actions, git_repair};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    io::Read,
    path::Path,
    sync::atomic::AtomicBool,
};
use tauri::{State, Window};
#[derive(Clone)]
struct Tag {
    object: String,
    target: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteReport {
    name: String,
    branch_differences: usize,
    missing_tags: Vec<String>,
    local_only_tags: Vec<String>,
    conflicting_tags: Vec<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairPreview {
    locks: Vec<git_repair::GitLock>,
    head: String,
    target: String,
    target_head: String,
    operation: Option<String>,
    remotes: Vec<RemoteReport>,
    issues: Vec<AppError>,
    reset_preview: Option<git_graph_actions::ResetReturnPreview>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairRequest {
    expected_head: String,
    target: String,
    expected_target_head: String,
    locks: Vec<git_repair::GitLock>,
    sync_remotes: bool,
    reset_changes: bool,
    confirmed: bool,
    reset_preview: Option<git_graph_actions::ResetReturnPreview>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairResult {
    removed_locks: Vec<String>,
    reports: Vec<RemoteReport>,
    target: String,
}
fn probe(root: &str, args: &[&str]) -> AppResult<String> {
    let (ok, text) = git::run_text_with_timeout(root, args)?;
    if !ok {
        return Err(AppError::new(text));
    }
    Ok(text.trim().into())
}
fn local_tags(root: &str) -> AppResult<BTreeMap<String, Tag>> {
    let bytes = git_graph::bounded(
        root,
        &git_graph::strings(&[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(*objectname)",
            "refs/tags",
        ]),
        git_graph::limits().structured_bytes,
        None,
    )?;
    let mut tags = BTreeMap::new();
    for line in String::from_utf8_lossy(&bytes).lines() {
        let parts: Vec<_> = line.split('\0').collect();
        if parts.len() == 3 {
            if let Some(name) = parts[0].strip_prefix("refs/tags/") {
                tags.insert(
                    name.into(),
                    Tag {
                        object: parts[1].into(),
                        target: if parts[2].is_empty() {
                            parts[1]
                        } else {
                            parts[2]
                        }
                        .into(),
                    },
                );
            }
        }
    }
    Ok(tags)
}
// A remote named team/fork owns the fork/* subtree under team. The same exclusions
// must apply to fetched refs, pruning, the repair inventory and the remote HEAD hint.
struct RemoteScope<'a> {
    name: &'a str,
    nested: HashSet<&'a str>,
}
impl<'a> RemoteScope<'a> {
    fn new(name: &'a str, names: &HashSet<&'a str>) -> Self {
        let prefix = format!("{name}/");
        Self {
            name,
            nested: names
                .iter()
                .filter_map(|item| item.strip_prefix(&prefix))
                .collect(),
        }
    }
    fn owns(&self, short: &str) -> bool {
        self.nested.is_empty() || git_config::remote_owner(short, &self.nested).is_none()
    }
}
fn remote_inventory(
    root: &str,
    scope: &RemoteScope<'_>,
    cancel: Option<&AtomicBool>,
) -> AppResult<(BTreeMap<String, String>, BTreeMap<String, Tag>)> {
    let args = git_graph::strings(&["ls-remote", "--heads", "--tags", "--", scope.name]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let bytes = git_graph::run_command_timeout(
        &mut command,
        root,
        &args,
        git_graph::limits().structured_bytes,
        cancel,
        None,
        180,
    )?;
    let mut branches = BTreeMap::new();
    let mut tags: BTreeMap<String, Tag> = BTreeMap::new();
    for line in String::from_utf8_lossy(&bytes).lines() {
        let Some((sha, reference)) = line.split_once('\t') else {
            continue;
        };
        git_graph::valid_sha(sha)?;
        if let Some(name) = reference.strip_prefix("refs/heads/") {
            if scope.owns(name) {
                branches.insert(name.into(), sha.into());
            }
        } else if let Some(name) = reference.strip_prefix("refs/tags/") {
            if !scope.owns(name) {
                continue;
            }
            if let Some(name) = name.strip_suffix("^{}") {
                if let Some(tag) = tags.get_mut(name) {
                    tag.target = sha.into();
                }
            } else {
                tags.insert(
                    name.into(),
                    Tag {
                        object: sha.into(),
                        target: sha.into(),
                    },
                );
            }
        }
    }
    Ok((branches, tags))
}
fn report(
    root: &str,
    scope: &RemoteScope<'_>,
    branches: &BTreeMap<String, String>,
    tags: &BTreeMap<String, Tag>,
) -> AppResult<RemoteReport> {
    let local = local_tags(root)?;
    let prefix = format!("refs/remotes/{}/", scope.name);
    let bytes = git_graph::bounded(
        root,
        &git_graph::strings(&[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(symref)",
            &prefix,
        ]),
        git_graph::limits().structured_bytes,
        None,
    )?;
    let mut tracking = BTreeMap::new();
    for line in String::from_utf8_lossy(&bytes).lines() {
        let fields: Vec<_> = line.split('\0').collect();
        if fields.len() == 3 && fields[2].is_empty() {
            if let Some(name) = fields[0]
                .strip_prefix(&prefix)
                .filter(|name| scope.owns(name))
            {
                tracking.insert(name.to_owned(), fields[1].to_owned());
            }
        }
    }
    let differences = branches
        .iter()
        .filter(|(name, sha)| tracking.get(*name) != Some(*sha))
        .count()
        + tracking
            .keys()
            .filter(|name| !branches.contains_key(*name))
            .count();
    Ok(RemoteReport {
        name: scope.name.into(),
        branch_differences: differences,
        missing_tags: tags
            .keys()
            .filter(|name| !local.contains_key(*name))
            .take(1000)
            .cloned()
            .collect(),
        local_only_tags: local
            .keys()
            .filter(|name| scope.owns(name) && !tags.contains_key(*name))
            .take(1000)
            .cloned()
            .collect(),
        conflicting_tags: tags
            .iter()
            .filter(|(name, tag)| {
                local
                    .get(*name)
                    .is_some_and(|value| value.target != tag.target)
            })
            .take(1000)
            .map(|(name, _)| name.clone())
            .collect(),
    })
}
fn local_branches(root: &str) -> AppResult<Vec<(String, String)>> {
    let bytes = git_graph::bounded(
        root,
        &git_graph::strings(&[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:lstrip=2)%00%(objectname)",
            "refs/heads",
        ]),
        git_graph::limits().structured_bytes,
        None,
    )?;
    Ok(String::from_utf8_lossy(&bytes)
        .lines()
        .filter_map(|line| {
            line.split_once('\0')
                .map(|(name, sha)| (name.into(), sha.into()))
        })
        .collect())
}
pub(super) fn reset_target_branch(root: &str) -> AppResult<String> {
    if let Ok(reference) = probe(root, &["symbolic-ref", "--quiet", "HEAD"]) {
        if let Some(name) = reference.strip_prefix("refs/heads/") {
            return Ok(name.into());
        }
    }
    let branches = local_branches(root)?;
    // Rebase detaches HEAD internally; its original branch outranks checkout history.
    let gitdir = probe(root, &["rev-parse", "--absolute-git-dir"])?;
    for directory in ["rebase-merge", "rebase-apply"] {
        let path = Path::new(&gitdir).join(directory).join("head-name");
        let Ok(file) = std::fs::File::open(path) else {
            continue;
        };
        let mut bytes = Vec::new();
        file.take(4097)
            .read_to_end(&mut bytes)
            .map_err(|error| AppError::new(error.to_string()))?;
        if bytes.len() > 4096 {
            return Err(AppError::c("git.invalidQuery"));
        }
        if let Some(name) = String::from_utf8_lossy(&bytes)
            .trim()
            .strip_prefix("refs/heads/")
        {
            return branches
                .iter()
                .find(|(branch, _)| branch == name)
                .map(|(branch, _)| branch.clone())
                .ok_or_else(|| AppError::c("git.noReturnBranch"));
        }
    }
    let recent = probe(root, &["reflog", "-32", "--format=%gs"]).unwrap_or_default();
    for line in recent.lines() {
        if let Some((from, to)) = line
            .strip_prefix("checkout: moving from ")
            .and_then(|line| line.split_once(" to "))
        {
            for name in [to, from] {
                if branches.iter().any(|(branch, _)| branch == name) {
                    return Ok(name.into());
                }
            }
        }
    }
    branches
        .into_iter()
        .next()
        .map(|(name, _)| name)
        .ok_or_else(|| AppError::c("git.noReturnBranch"))
}
pub(super) fn target_branch(root: &str) -> AppResult<(String, String)> {
    let branches = local_branches(root)?;
    // Reflog reflects the last checked-out local branch, including a detached checkout.
    let recent = probe(root, &["reflog", "-32", "--format=%gs"]).unwrap_or_default();
    let previous = recent.lines().filter_map(|line| {
        line.strip_prefix("checkout: moving from ")
            .and_then(|line| line.split_once(" to "))
            .map(|(name, _)| name)
    });
    for name in ["master", "main"].into_iter().chain(previous) {
        if let Some(value) = branches.iter().find(|(branch, _)| branch == name) {
            return Ok(value.clone());
        }
    }
    branches
        .into_iter()
        .next()
        .ok_or_else(|| AppError::c("git.noReturnBranch"))
}
fn preview(root: &str, cancel: Option<&AtomicBool>) -> AppResult<RepairPreview> {
    let locks = git_repair::scan(root)?;
    let head = probe(root, &["rev-parse", "--verify", "HEAD"])?;
    let (target, target_head) = target_branch(root)?;
    let mut issues = Vec::new();
    let operation = match git::read_status(Path::new(root)) {
        Ok(status) => {
            if let Some(error) = status.error {
                issues.push(AppError::new(error));
            }
            status.operation.map(|op| op.kind)
        }
        Err(error) => {
            issues.push(error);
            None
        }
    };
    let mut remotes = Vec::new();
    let configured = git_config::remote_names(root, cancel)?;
    let names = configured.iter().map(String::as_str).collect();
    for remote in &configured {
        let scope = RemoteScope::new(remote, &names);
        match remote_inventory(root, &scope, cancel)
            .and_then(|(branches, tags)| report(root, &scope, &branches, &tags))
        {
            Ok(value) => remotes.push(value),
            Err(error) => {
                if error.code == "git.readCancelled" {
                    return Err(error);
                }
                issues.push(error);
            }
        }
    }
    let reset_preview = git_graph_actions::return_preview(root, None).ok();
    Ok(RepairPreview {
        locks,
        head,
        target,
        target_head,
        operation,
        remotes,
        issues,
        reset_preview,
    })
}
/// Tracking refs and per-source tag caches are replaceable; local tags are never forced or pruned here.
pub(super) fn sync_remote_options(
    root: &str,
    remote: &str,
    prune: bool,
    store_tags: bool,
    names: &HashSet<&str>,
) -> AppResult<String> {
    sync_remote_with_tag_targets(
        root,
        &RemoteScope::new(remote, names),
        prune,
        store_tags,
        store_tags,
    )
}
fn sync_remote_with_tag_targets(
    root: &str,
    scope: &RemoteScope<'_>,
    prune: bool,
    cache_tags: bool,
    store_local_tags: bool,
) -> AppResult<String> {
    let remote = scope.name;
    probe(
        root,
        &["check-ref-format", &format!("refs/remotes/{remote}/probe")],
    )?;
    let heads = format!("+refs/heads/*:refs/remotes/{remote}/*");
    let tags = format!("+refs/tags/*:refs/gitgt/remote-tags/{remote}/*");
    let mut args = vec![
        "fetch".to_owned(),
        if prune { "--prune" } else { "--no-prune" }.to_owned(),
        "--no-prune-tags".to_owned(),
        if store_local_tags {
            "--tags"
        } else {
            "--no-tags"
        }
        .to_owned(),
        "--".to_owned(),
        remote.to_owned(),
        heads,
    ];
    if cache_tags {
        args.push(tags);
    }
    for nested in &scope.nested {
        args.push(format!("^refs/heads/{nested}/*"));
        if cache_tags {
            args.push(format!("^refs/tags/{nested}/*"));
        }
    }
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let (ok, text) = git::run_with_timeout(root, &refs, git::NET_TIMEOUT)?;
    if !ok {
        return Err(AppError::new(text));
    }
    // Repair the symbolic remote HEAD after all advertised branch tips are present.
    let (head_ok, head_output) = git::run_with_timeout(
        root,
        &["ls-remote", "--symref", "--", remote, "HEAD"],
        git::NET_TIMEOUT,
    )?;
    if head_ok {
        if let Some(branch) = head_output
            .lines()
            .find_map(|line| {
                line.strip_prefix("ref: refs/heads/")
                    .and_then(|line| line.strip_suffix("\tHEAD"))
            })
            .filter(|branch| scope.owns(branch))
        {
            // Symbolic remote HEAD is a convenience hint. It must not turn a successful fetch
            // into a reported failure if a server omits HEAD or refuses this local metadata write.
            let _ = git::run_with_timeout(
                root,
                &["remote", "set-head", "--", remote, branch],
                git::NET_TIMEOUT,
            );
        }
    }
    Ok(text)
}
fn apply(root: &str, request: RepairRequest) -> AppResult<RepairResult> {
    if !request.confirmed || request.locks.len() > 256 {
        return Err(AppError::c("git.invalidQuery"));
    }
    if probe(root, &["rev-parse", "--verify", "HEAD"])? != request.expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    probe(
        root,
        &[
            "check-ref-format",
            &format!("refs/heads/{}", request.target),
        ],
    )?;
    if probe(
        root,
        &[
            "rev-parse",
            "--verify",
            &format!("refs/heads/{}", request.target),
        ],
    )? != request.expected_target_head
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let removed_locks = if request.locks.is_empty() {
        Vec::new()
    } else {
        git_repair::remove_selected(root, request.locks)?
    };
    let mut reports = Vec::new();
    if request.sync_remotes {
        let configured = git_config::remote_names(root, None)?;
        let names = configured.iter().map(String::as_str).collect();
        for remote in &configured {
            let scope = RemoteScope::new(remote, &names);
            sync_remote_with_tag_targets(root, &scope, true, true, false)?;
            let (branches, tags) = remote_inventory(root, &scope, None)?;
            // Fetch only missing local tags; conflicting and local-only tags survive.
            let local = local_tags(root)?;
            for (name, tag) in &tags {
                if !local.contains_key(name) {
                    let cached = format!("refs/gitgt/remote-tags/{remote}/{name}");
                    let actual = probe(root, &["rev-parse", "--verify", &cached])?;
                    if actual != tag.object {
                        return Err(AppError::c("git.graphChanged"));
                    }
                    let target = format!("refs/tags/{name}");
                    probe(root, &["check-ref-format", &target])?;
                    // An all-zero expected old value refuses a concurrent local tag creation.
                    let zero = "0".repeat(actual.len());
                    let (ok, text) = git::run_with_timeout(
                        root,
                        &["update-ref", &target, &actual, &zero],
                        git::NET_TIMEOUT,
                    )?;
                    if !ok {
                        return Err(AppError::new(text));
                    }
                }
            }
            reports.push(report(root, &scope, &branches, &tags)?);
        }
    }
    if probe(root, &["rev-parse", "--verify", "HEAD"])? != request.expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    if probe(
        root,
        &[
            "rev-parse",
            "--verify",
            &format!("refs/heads/{}", request.target),
        ],
    )? != request.expected_target_head
    {
        return Err(AppError::c("git.graphChanged"));
    }
    if request.reset_changes {
        let plan = request
            .reset_preview
            .ok_or_else(|| AppError::c("git.graphChanged"))?;
        if plan.head != request.expected_head
            || plan.branch != request.target
            || plan.target != request.expected_target_head
        {
            return Err(AppError::c("git.graphChanged"));
        }
        git_graph_actions::execute_return_reset_with_untracked(root, &plan, true)?;
    } else {
        if let Some(operation) = git::read_status(Path::new(root))?.operation {
            return Err(AppError::p(
                "git.operationInProgress",
                [("operation", operation.kind)],
            ));
        }
        let (ok, text) = git::run_with_timeout(
            root,
            &["switch", "--no-overwrite-ignore", "--", &request.target],
            git::NET_TIMEOUT,
        )?;
        if !ok {
            return Err(AppError::new(text));
        }
    }
    Ok(RepairResult {
        removed_locks,
        reports,
        target: request.target,
    })
}
#[tauri::command(async)]
pub fn git_repair_preview(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
) -> AppResult<RepairPreview> {
    let root = state
        .authorize_window(window.label(), &root)?
        .to_string_lossy()
        .into_owned();
    let guard = git_graph::read_job(&state, &window, &root, &request_id)?;
    preview(&root, Some(&guard.job.cancel))
}
#[tauri::command(async)]
pub fn git_repair_apply(
    state: State<'_, AppState>,
    root: String,
    request: RepairRequest,
) -> AppResult<RepairResult> {
    let _write = crate::state::begin_git_write()?;
    apply(&state.authorize(&root)?.to_string_lossy(), request)
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;
    #[test]
    fn recovery_preserves_changes_tags_and_refreshes_namespaced_remote_refs() {
        let local = TestRepo::new();
        local.write("file", "base");
        let base = local.commit("base");
        let remote = TestRepo::new();
        remote.write("remote-file", "remote");
        let remote_head = remote.commit("remote");
        remote.git(&["tag", "v1"]);
        remote.git(&["tag", "missing"]);
        local.git(&["remote", "add", "origin", remote.path()]);
        local.git(&["tag", "v1"]);
        local.git(&["tag", "local-only"]);
        local.git(&["switch", "-c", "topic"]);
        local.write("file", "keep my work");
        let plan = preview(local.path(), None).unwrap();
        assert_eq!(plan.target, "main");
        assert!(plan.remotes[0].conflicting_tags.contains(&"v1".into()));
        let result = apply(
            local.path(),
            RepairRequest {
                expected_head: plan.head,
                target: plan.target,
                expected_target_head: plan.target_head,
                locks: vec![],
                sync_remotes: true,
                reset_changes: false,
                confirmed: true,
                reset_preview: None,
            },
        )
        .unwrap();
        assert_eq!(result.target, "main");
        assert_eq!(
            std::fs::read_to_string(local.root.join("file")).unwrap(),
            "keep my work"
        );
        assert_eq!(local.git(&["rev-parse", "refs/tags/v1"]).trim(), base);
        assert_eq!(
            local.git(&["rev-parse", "refs/tags/missing"]).trim(),
            remote_head
        );
        assert_eq!(
            local
                .git(&["rev-parse", "refs/gitgt/remote-tags/origin/v1"])
                .trim(),
            remote_head
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/remotes/origin/main"]).trim(),
            remote_head
        );
        assert!(local.git(&["tag", "--list"]).contains("local-only"));
    }
    #[test]
    fn fetch_updates_refs_without_integrating_and_stores_tags_only_when_requested() {
        let remote = TestRepo::new();
        remote.write("remote", "base");
        let remote_head = remote.commit("remote head");
        remote.git(&["tag", "v1", &remote_head]);
        remote.git(&["tag", "v2", &remote_head]);

        let local = TestRepo::new();
        local.write("local", "base");
        let local_head = local.commit("local head");
        local.git(&["remote", "add", "origin", remote.path()]);
        let names = HashSet::from(["origin"]);
        sync_remote_options(local.path(), "origin", false, false, &names).unwrap();
        assert_eq!(local.git(&["rev-parse", "HEAD"]).trim(), local_head);
        assert!(
            !git::run_text_with_timeout(local.path(), &["show-ref", "--verify", "refs/tags/v1"])
                .unwrap()
                .0
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/remotes/origin/main"]).trim(),
            remote_head
        );
        assert!(
            !git::run_text_with_timeout(
                local.path(),
                &["show-ref", "--verify", "refs/gitgt/remote-tags/origin/v1"]
            )
            .unwrap()
            .0
        );

        sync_remote_options(local.path(), "origin", false, true, &names).unwrap();
        assert_eq!(local.git(&["rev-parse", "HEAD"]).trim(), local_head);
        assert_eq!(
            local
                .git(&["rev-parse", "refs/gitgt/remote-tags/origin/v1"])
                .trim(),
            remote_head
        );
        assert_eq!(
            local
                .git(&["rev-parse", "refs/gitgt/remote-tags/origin/v2"])
                .trim(),
            remote_head
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/tags/v1"]).trim(),
            remote_head
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/tags/v2"]).trim(),
            remote_head
        );
    }
    #[test]
    fn parent_fetch_and_repair_neither_replace_nor_prune_nested_sources() {
        let local = TestRepo::new();
        local.write("local", "local");
        let original = local.commit("local");
        let parent = TestRepo::new();
        parent.write("parent", "parent");
        let tip = parent.commit("parent");
        for prefix in ["fork", "forked"] {
            parent.git(&["branch", &format!("{prefix}/main")]);
            parent.git(&["tag", &format!("{prefix}/v1")]);
        }
        parent.git(&["symbolic-ref", "HEAD", "refs/heads/fork/main"]);
        local.git(&["remote", "add", "team", parent.path()]);
        local.git(&["remote", "add", "team/fork", local.path()]);
        let protected = [
            "refs/remotes/team/fork/main",
            "refs/remotes/team/fork/other",
            "refs/gitgt/remote-tags/team/fork/v1",
            "refs/gitgt/remote-tags/team/fork/other",
        ];
        for reference in protected {
            local.git(&["update-ref", reference, &original]);
        }
        let names = HashSet::from(["team", "team/fork"]);
        for (prune, tags) in [(false, false), (true, false), (true, true)] {
            sync_remote_options(local.path(), "team", prune, tags, &names).unwrap();
            for reference in protected {
                assert_eq!(local.git(&["rev-parse", reference]).trim(), original);
            }
        }
        for reference in [
            "refs/remotes/team/forked/main",
            "refs/gitgt/remote-tags/team/forked/v1",
        ] {
            assert_eq!(local.git(&["rev-parse", reference]).trim(), tip);
        }
        let scope = RemoteScope::new("team", &names);
        let (branches, tags) = remote_inventory(local.path(), &scope, None).unwrap();
        assert!(!branches.contains_key("fork/main") && !tags.contains_key("fork/v1"));
        assert!(branches.contains_key("forked/main") && tags.contains_key("forked/v1"));
        let result = report(local.path(), &scope, &branches, &tags).unwrap();
        assert_eq!(result.branch_differences, 0);
        assert!(result.missing_tags.is_empty());
    }
    #[test]
    fn reset_recovery_rejects_changes_after_confirmation_and_main_master_priority_is_explicit() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        repo.commit("base");
        repo.git(&["branch", "master"]);
        let plan = preview(repo.path(), None).unwrap();
        assert_eq!(plan.target, "master");
        let reset = plan.reset_preview.as_ref().unwrap();
        assert_eq!(reset.branch, "main");
        let target = reset.branch.clone();
        let target_head = reset.target.clone();
        repo.write("file", "new changes");
        let result = apply(
            repo.path(),
            RepairRequest {
                expected_head: plan.head,
                target,
                expected_target_head: target_head,
                locks: vec![],
                sync_remotes: false,
                reset_changes: true,
                confirmed: true,
                reset_preview: plan.reset_preview,
            },
        );
        assert!(result.is_err());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("file")).unwrap(),
            "new changes"
        );
    }
    #[test]
    fn recovery_reset_option_uses_reset_all_target_instead_of_safe_recovery_default() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        repo.commit("base");
        repo.git(&["branch", "master"]);
        repo.git(&["switch", "-c", "topic"]);
        repo.write("file", "dirty");
        repo.write("new", "discard");
        let plan = preview(repo.path(), None).unwrap();
        assert_eq!(plan.target, "master");
        let reset = plan.reset_preview.unwrap();
        assert_eq!(reset.branch, "topic");
        let result = apply(
            repo.path(),
            RepairRequest {
                expected_head: plan.head,
                target: reset.branch.clone(),
                expected_target_head: reset.target.clone(),
                locks: vec![],
                sync_remotes: false,
                reset_changes: true,
                confirmed: true,
                reset_preview: Some(reset),
            },
        )
        .unwrap();
        assert_eq!(result.target, "topic");
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "topic");
        assert_eq!(
            std::fs::read_to_string(repo.root.join("file")).unwrap(),
            "base"
        );
        assert!(!repo.root.join("new").exists());
    }
}
