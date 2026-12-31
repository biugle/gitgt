use super::git::{
    read_status, run_text_with_timeout, run_with_timeout, run_with_timeout_and_hook_detection,
    HookPolicy, NET_TIMEOUT,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryRef {
    name: String,
    kind: String,
    sha: String,
    upstream: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryRefs {
    head: String,
    current: String,
    refs: Vec<RepositoryRef>,
    remotes: Vec<super::git_config::GitRemote>,
    default_push_remote: String,
    default_fetch_remote: String,
    has_tags: bool,
    tag_snapshot: String,
}

fn configured_remote(
    root: &str,
    key: &str,
    remotes: &[super::git_config::GitRemote],
) -> AppResult<Option<String>> {
    let (ok, value) = run_text_with_timeout(root, &["config", "--get", key])?;
    let name = value.trim();
    Ok((ok && remotes.iter().any(|remote| remote.name == name)).then(|| name.to_owned()))
}

// The branch remote is authoritative even if branch.merge is unset or two
// remote names share a prefix. Share this choice with the preview and Fetch.
pub(super) fn resolve_default_fetch_remote(
    root: &str,
    current: &str,
    remotes: &[super::git_config::GitRemote],
) -> AppResult<String> {
    if remotes.len() > 1 && !current.is_empty() {
        if let Some(remote) = configured_remote(root, &format!("branch.{current}.remote"), remotes)?
        {
            return Ok(remote);
        }
    }
    Ok(remotes
        .iter()
        .find(|r| r.name == "origin")
        .or_else(|| remotes.first())
        .map(|r| r.name.clone())
        .unwrap_or_default())
}

#[derive(Default)]
pub(super) struct FetchRules {
    direct: bool,
    mappings: Vec<(String, String)>,
    excluded: Vec<String>,
}

fn match_ref<'a>(pattern: &str, path: &'a str) -> Option<&'a str> {
    if let Some((prefix, suffix)) = pattern.split_once('*') {
        path.strip_prefix(prefix)?.strip_suffix(suffix)
    } else {
        (path == pattern).then_some("")
    }
}

impl FetchRules {
    pub(super) fn add(&mut self, remote: &str, spec: &str) {
        if let Some(pattern) = spec.strip_prefix("^refs/heads/") {
            self.excluded.push(pattern.to_owned());
            return;
        }
        let Some((src, dst)) = spec.trim_start_matches('+').split_once(':') else {
            return;
        };
        let (Some(src), Some(dst)) = (
            src.strip_prefix("refs/heads/"),
            dst.strip_prefix("refs/remotes/"),
        ) else {
            return;
        };
        if src == "*" && dst.strip_prefix(remote) == Some("/*") {
            self.direct = true;
        } else {
            self.mappings.push((src.to_owned(), dst.to_owned()));
        }
    }

    // The ref under refs/remotes is a local cache key. Only a unique inverse mapping
    // identifies a server branch and its force-with-lease object ID.
    pub(super) fn branch(
        &self,
        remote: &str,
        path: &str,
        budget: &mut usize,
    ) -> AppResult<Option<String>> {
        let direct = &path[remote.len() + 1..];
        let mut found = self.direct.then(|| direct.to_owned());
        for (source, destination) in &self.mappings {
            *budget = budget
                .checked_sub(1)
                .ok_or_else(|| AppError::c("git.outputLimit"))?;
            let Some(capture) = match_ref(destination, path) else {
                continue;
            };
            let branch = source.replacen('*', capture, 1);
            if found.as_ref().is_some_and(|other| other != &branch) {
                return Ok(None);
            }
            found = Some(branch);
        }
        if let Some(branch) = &found {
            for pattern in &self.excluded {
                *budget = budget
                    .checked_sub(1)
                    .ok_or_else(|| AppError::c("git.outputLimit"))?;
                if match_ref(pattern, branch).is_some() {
                    return Ok(None);
                }
            }
        }
        Ok(found)
    }

    // Rename must update the tracking ref that a later Fetch would update. Require
    // the forward and inverse mappings to agree before changing the server.
    fn tracking(&self, remote: &str, branch: &str) -> AppResult<String> {
        let mut path = self.direct.then(|| format!("{remote}/{branch}"));
        for (source, destination) in &self.mappings {
            let Some(capture) = match_ref(source, branch) else {
                continue;
            };
            let candidate = destination.replacen('*', capture, 1);
            if path.as_ref().is_some_and(|other| other != &candidate) {
                return Err(AppError::c("git.invalidBranch"));
            }
            path = Some(candidate);
        }
        let path = path.ok_or_else(|| AppError::c("git.invalidBranch"))?;
        let mut budget = super::git_graph::limits().normal.output_bytes;
        if !path.starts_with(&format!("{remote}/"))
            || self.branch(remote, &path, &mut budget)?.as_deref() != Some(branch)
        {
            return Err(AppError::c("git.invalidBranch"));
        }
        Ok(path)
    }
}

// Batch the two Push preferences with fetch mappings so custom refspecs need no extra processes.
fn push_and_fetch_config(
    root: &str,
    current: &str,
    names: &HashSet<&str>,
    cancel: Option<&AtomicBool>,
) -> AppResult<(String, HashMap<String, FetchRules>)> {
    use super::git_graph::{bounded, limits, strings};
    let args = strings(&[
        "config",
        "--null",
        "--get-regexp",
        r"^(branch\..+\.pushremote|remote\.(pushdefault|.+\.fetch))$",
    ]);
    let bytes = match bounded(root, &args, limits().normal.output_bytes, cancel) {
        Ok(value) => value,
        Err(error) if error.params.get("exitCode").map(String::as_str) == Some("1") => Vec::new(),
        Err(error) => return Err(error),
    };
    let config = std::str::from_utf8(&bytes).map_err(|_| AppError::c("git.invalidRemote"))?;
    let key = format!("branch.{current}.pushremote");
    let mut branch = "";
    let mut default = "";
    let mut rules = HashMap::<String, FetchRules>::new();
    for (index, row) in config.split_terminator('\0').enumerate() {
        if index >= limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
        let Some((field, value)) = row.split_once('\n') else {
            continue;
        };
        if field == key {
            branch = value.trim();
        } else if field == "remote.pushdefault" {
            default = value.trim();
        } else if let Some(name) = field
            .strip_prefix("remote.")
            .and_then(|s| s.strip_suffix(".fetch"))
        {
            if names.contains(name) {
                rules.entry(name.into()).or_default().add(name, value);
            }
        }
    }
    let preferred = [branch, default, "origin"]
        .into_iter()
        .find(|value| names.contains(*value))
        .or_else(|| {
            (names.len() == 1)
                .then(|| names.iter().next().copied())
                .flatten()
        })
        .unwrap_or_default();
    Ok((preferred.to_owned(), rules))
}

fn repository_refs(
    root: &str,
    cancel: Option<&std::sync::atomic::AtomicBool>,
) -> AppResult<RepositoryRefs> {
    read_repository_refs(root, cancel, None)
}

fn read_repository_refs(
    root: &str,
    cancel: Option<&AtomicBool>,
    mut tag_refspecs: Option<&mut Vec<String>>,
) -> AppResult<RepositoryRefs> {
    use super::git_graph::{bounded, limits, strings};
    use sha2::{Digest, Sha256};
    let remotes = super::git_config::remote_list(root, cancel)?;
    let names = remotes
        .iter()
        .map(|remote| remote.name.as_str())
        .collect::<HashSet<_>>();
    let current = super::git::attached_branch(root, cancel)?.unwrap_or_default();
    let (default_push_remote, rules) = push_and_fetch_config(root, &current, &names, cancel)?;
    let bytes = bounded(
        root,
        &strings(&[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(upstream)%00%(symref)%00%(upstream:remotename)%00%(upstream:remoteref)",
            "refs/heads/",
            "refs/remotes/",
            "refs/tags/",
        ]),
        limits().normal.output_bytes,
        cancel,
    )?;
    let mut refs: Vec<RepositoryRef> = Vec::new();
    let mut mapped = HashMap::<String, usize>::new();
    let mut mapping_budget = limits().normal.output_bytes;
    let mut output_budget = limits().normal.output_bytes;
    let mut tags = Sha256::new();
    let mut has_tags = false;
    for line in String::from_utf8_lossy(&bytes).lines() {
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            return Err(AppError::c("git.readCancelled"));
        }
        let fields: Vec<_> = line.split('\0').collect();
        if fields.len() != 6 || !fields[3].is_empty() {
            continue;
        }
        if fields[0].starts_with("refs/tags/") {
            has_tags = true;
            tags.update(line.as_bytes());
            tags.update([0]);
            // Only pin the exact objects covered by this snapshot, never a second, later listing.
            if let Some(refspecs) = tag_refspecs.as_deref_mut() {
                if refspecs.len() >= limits().normal.refs {
                    return Err(AppError::c("git.outputLimit"));
                }
                refspecs.push(format!("{}:{}", fields[1], fields[0]));
            }
            continue;
        }
        let (name, kind) = if let Some(name) = fields[0].strip_prefix("refs/heads/") {
            (name.to_owned(), "local")
        } else if let Some(name) = fields[0].strip_prefix("refs/remotes/") {
            let Some(owner) = super::git_config::remote_owner(name, &names) else {
                continue;
            };
            let custom = rules
                .get(owner)
                .filter(|r| !r.direct || !r.mappings.is_empty() || !r.excluded.is_empty());
            if let Some(custom) = custom {
                let Some(branch) = custom.branch(owner, name, &mut mapping_budget)? else {
                    continue;
                };
                let candidate = format!("{owner}/{branch}");
                if super::git_config::remote_owner(&candidate, &names) != Some(owner) {
                    continue;
                }
                if let Some(index) = mapped.get(&candidate) {
                    // A second local cache with a different SHA is not a reliable lease.
                    if refs[*index].sha != fields[1] {
                        refs[*index].sha.clear();
                    }
                    continue;
                }
                mapped.insert(candidate.clone(), refs.len());
                (candidate, "remote")
            } else {
                (name.to_owned(), "remote")
            }
        } else {
            continue;
        };
        // Never offer a nested remote as the default for its parent's overlapping branch.
        let upstream = fields[2]
            .strip_prefix("refs/remotes/")
            .filter(|path| super::git_config::remote_owner(path, &names) == Some(fields[4]))
            .and_then(|_| fields[5].strip_prefix("refs/heads/"))
            .map(|branch| format!("{}/{branch}", fields[4]))
            .filter(|path| super::git_config::remote_owner(path, &names) == Some(fields[4]))
            .unwrap_or_default();
        output_budget = output_budget
            .checked_sub(name.len() + upstream.len() + fields[1].len())
            .ok_or_else(|| AppError::c("git.outputLimit"))?;
        refs.push(RepositoryRef {
            name,
            kind: kind.into(),
            sha: fields[1].into(),
            upstream,
        });
        if refs.len() > limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
    }
    if !mapped.is_empty() {
        refs.retain(|reference| !reference.sha.is_empty());
    }
    let (ok, head) = run_text_with_timeout(root, &["rev-parse", "--verify", "HEAD"])?;
    let default_fetch_remote = resolve_default_fetch_remote(root, &current, &remotes)?;
    Ok(RepositoryRefs {
        head: if ok {
            head.trim().into()
        } else {
            String::new()
        },
        current,
        refs,
        remotes,
        default_push_remote,
        default_fetch_remote,
        has_tags,
        tag_snapshot: format!("{:x}", tags.finalize()),
    })
}
#[tauri::command(async)]
pub fn git_repository_refs(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
    request_id: String,
    include_push: Option<bool>,
) -> AppResult<RepositoryRefs> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = super::git_graph::read_job(&state, &window, &root, &request_id)?;
    let mut snapshot = repository_refs(&root, Some(&guard.job.cancel))?;
    if include_push.unwrap_or_default() {
        let mut size = 0;
        for remote in &mut snapshot.remotes {
            let targets =
                match super::git_remote::push_targets(&root, &remote.name, Some(&guard.job.cancel))
                {
                    Ok(targets) => targets,
                    Err(e) if e.code == "git.invalidRemote" => super::git_remote::PushTargets {
                        urls: Vec::new(),
                        snapshot: String::new(),
                    },
                    Err(e) => return Err(e),
                };
            size += targets.urls.iter().map(String::len).sum::<usize>();
            if size > super::git_graph::limits().normal.output_bytes {
                return Err(AppError::c("git.outputLimit"));
            }
            remote.push = Some(targets);
        }
    }
    Ok(snapshot)
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullOptions {
    pub merge_auto_commit: bool,
    pub merge_log: bool,
    pub merge_no_ff: bool,
    pub pull_rebase: bool,
}
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub struct MergeDialogOptions {
    pub commit: bool,
    pub log: bool,
}
#[derive(Clone, Copy)]
struct MergeOverrides {
    commit: Option<bool>,
    log: Option<bool>,
    no_ff: Option<bool>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullSelection {
    remote: String,
    expected_url: String,
    remote_branch: String,
    local_branch: String,
    expected_head: String,
    expected_local_head: String,
    expected_current: String,
    identity: Option<GitIdentity>,
    #[serde(default)]
    options: Option<PullOptions>,
}
fn check_destination(
    names: &std::collections::HashSet<&str>,
    remote: &str,
    branch: &str,
) -> AppResult<()> {
    if !names.contains(remote) || remote.starts_with('-') {
        return Err(AppError::c("git.unknownRemote"));
    }
    if super::git_config::remote_owner(&format!("{remote}/{branch}"), names) != Some(remote) {
        return Err(AppError::c("git.remoteOverlap"));
    }
    Ok(())
}
fn check_branch_owner(root: &str, remote: &str, branch: &str) -> AppResult<()> {
    let names = super::git_config::remote_names(root, None)?;
    check_destination(&names.iter().map(String::as_str).collect(), remote, branch)
}
pub(super) fn pull_branch(
    root: &str,
    remote: &str,
    branch: &str,
    options: &PullOptions,
    identity: Option<&GitIdentity>,
) -> AppResult<String> {
    check_branch_owner(root, remote, branch)?;
    validate_name(root, branch)?;
    let status = read_status(Path::new(root))?;
    if status.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }
    let mut args = Vec::new();
    if let Some(identity) = identity {
        validate_identity(identity)?;
        args.extend([
            "-c".into(),
            format!("user.name={}", identity.name),
            "-c".into(),
            format!("user.email={}", identity.email),
        ]);
    }
    args.push("pull".into());
    args.push(if options.merge_auto_commit {
        "--commit".into()
    } else {
        "--no-commit".into()
    });
    args.push(format!("--rebase={}", options.pull_rebase));
    args.push(if options.merge_log {
        "--log".into()
    } else {
        "--no-log".into()
    });
    if options.merge_no_ff {
        args.push("--no-ff".into());
    }
    args.extend([
        "--".into(),
        remote.to_owned(),
        format!("refs/heads/{branch}"),
    ]);
    run_with_hook_detection(root, args)
}
fn pull_selection(root: &Path, request: &PullSelection) -> AppResult<String> {
    let text = root.to_string_lossy();
    let snapshot = repository_refs(&text, None)?;
    if snapshot.head != request.expected_head
        || snapshot.current != request.expected_current
        || !snapshot.remotes.iter().any(|remote| {
            remote.name == request.remote && remote.matches_url(&request.expected_url)
        })
        || !snapshot.refs.iter().any(|r| {
            r.kind == "local"
                && r.name == request.local_branch
                && r.sha == request.expected_local_head
        })
    {
        return Err(AppError::c("git.graphChanged"));
    }
    check_destination(
        &snapshot.remotes.iter().map(|r| r.name.as_str()).collect(),
        &request.remote,
        &request.remote_branch,
    )?;
    validate_name(&text, &request.remote_branch)?;
    validate_name(&text, &request.local_branch)?;
    let status = read_status(root)?;
    if status.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }
    if let Some(options) = &request.options {
        super::git_config::remember_project_options(
            &text,
            &[
                ("mergeAutoCommit", options.merge_auto_commit),
                ("mergeLog", options.merge_log),
                ("mergeNoFf", options.merge_no_ff),
                ("pullRebase", options.pull_rebase),
            ],
        )?;
    }
    if current(&text)? != request.expected_current
        || read_status(root)?.head != request.expected_head
        || oid(&text, &format!("refs/heads/{}", request.local_branch))?
            != request.expected_local_head
    {
        return Err(AppError::c("git.graphChanged"));
    }
    if current(&text)? != request.local_branch {
        run(
            &text,
            vec![
                "switch".into(),
                "--no-overwrite-ignore".into(),
                "--".into(),
                request.local_branch.clone(),
            ],
        )?;
        // includeIf.onbranch and post-checkout can change the destination on switch.
        if !super::git_config::read_remote(&text, request.remote.clone(), None)?
            .is_some_and(|remote| remote.matches_url(&request.expected_url))
        {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    if current(&text)? != request.local_branch
        || oid(&text, &format!("refs/heads/{}", request.local_branch))?
            != request.expected_local_head
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let preferences = super::git_config::load_project(&text)?;
    let fallback = PullOptions {
        merge_auto_commit: preferences.merge_auto_commit,
        merge_log: preferences.merge_log,
        merge_no_ff: preferences.merge_no_ff,
        pull_rebase: preferences.pull_rebase,
    };
    let options = request.options.as_ref().unwrap_or(&fallback);
    pull_branch(
        &text,
        &request.remote,
        &request.remote_branch,
        options,
        request.identity.as_ref(),
    )
}
#[tauri::command(async)]
pub fn git_pull_selection(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    root: String,
    request: PullSelection,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let result = pull_selection(&state.authorize(&root)?, &request);
    if request.options.is_some() {
        let _ = tauri::Emitter::emit(&app, "git:config-changed", ());
    }
    result
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushBranch {
    local: String,
    remote: String,
    sha: String,
    remote_sha: Option<String>,
    track: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushSelection {
    remote: String,
    expected_push: Option<String>,
    expected_url: String,
    // Only the commit editor's first publish carries this precondition.
    #[serde(default)]
    require_no_upstream: bool,
    #[serde(default)]
    retry_snapshot: Option<String>,
    branches: Vec<PushBranch>,
    tags: bool,
    tag_snapshot: String,
    force: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushSelectionResult {
    output: String,
    tracking_error: Option<AppError>,
}
fn push_selection(root: &str, request: &PushSelection) -> AppResult<PushSelectionResult> {
    use super::git_graph::{strings, valid_sha};
    let mut tags = Vec::new();
    let snapshot = read_repository_refs(root, None, request.tags.then_some(&mut tags))?;
    if !snapshot
        .remotes
        .iter()
        .any(|remote| remote.name == request.remote && remote.matches_url(&request.expected_url))
    {
        return Err(AppError::c("git.graphChanged"));
    }
    if request.branches.is_empty() && !request.tags
        || request.branches.len() > super::git_graph::limits().normal.refs
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    if request.tags && snapshot.tag_snapshot != request.tag_snapshot {
        return Err(AppError::c("git.graphChanged"));
    }
    let mut args = super::git::submodule_push_prefix(root)?;
    args.extend(strings(&[
        "-c",
        "push.followTags=false",
        "push",
        "--porcelain",
    ]));
    let mut destinations = std::collections::HashSet::new();
    let names = snapshot.remotes.iter().map(|r| r.name.as_str()).collect();
    for item in &request.branches {
        check_destination(&names, &request.remote, &item.remote)?;
        validate_name(root, &item.local)?;
        validate_name(root, &item.remote)?;
        valid_sha(&item.sha)?;
        if !snapshot.refs.iter().any(|reference| {
            reference.kind == "local" && reference.name == item.local && reference.sha == item.sha
        }) || !destinations.insert(item.remote.clone())
        {
            return Err(AppError::c("git.graphChanged"));
        }
        if request.force {
            let reference = format!("{}/{}", request.remote, item.remote);
            let expected = snapshot
                .refs
                .iter()
                .find(|reference_item| {
                    reference_item.kind == "remote" && reference_item.name == reference
                })
                .map(|reference| reference.sha.as_str());
            if expected != item.remote_sha.as_deref() {
                return Err(AppError::c("git.graphChanged"));
            }
            if let Some(sha) = expected {
                valid_sha(sha)?;
            }
            args.push(format!(
                "--force-with-lease=refs/heads/{}:{}",
                item.remote,
                expected.unwrap_or("")
            ));
        }
    }
    args.extend(["--".into(), request.remote.clone()]);
    args.extend(
        request
            .branches
            .iter()
            .map(|item| format!("{}:refs/heads/{}", item.sha, item.remote)),
    );
    if request.branches.is_empty() && tags.is_empty() {
        return Err(AppError::c("git.invalidQuery"));
    }
    args.extend(tags);
    let first_push_settings = if request.require_no_upstream {
        let [item] = request.branches.as_slice() else {
            return Err(AppError::c("git.invalidQuery"));
        };
        if !item.track || item.remote != item.local || request.tags {
            return Err(AppError::c("git.invalidQuery"));
        }
        if snapshot.current != item.local || snapshot.head != item.sha {
            return Err(AppError::c("git.graphChanged"));
        }
        let settings =
            super::git_upstream::first_push_settings(root, &item.local, &request.remote)?;
        if settings.is_none() {
            return Err(AppError::c("git.graphChanged"));
        }
        settings
    } else {
        None
    };
    let output = super::git::run_push(
        root,
        &request.remote,
        &args,
        request.retry_snapshot.as_deref(),
        request.expected_push.as_deref(),
    )?;
    let mut tracking_error = None;
    for item in request.branches.iter().filter(|item| item.track) {
        if let Err(error) = super::git_upstream::track_pushed(
            root,
            &item.local,
            &item.sha,
            &request.remote,
            &item.remote,
            first_push_settings.as_ref(),
        ) {
            tracking_error = Some(error);
            break;
        }
    }
    Ok(PushSelectionResult {
        output,
        tracking_error,
    })
}
#[tauri::command(async)]
pub fn git_push_selection(
    state: State<'_, AppState>,
    root: String,
    request: PushSelection,
) -> AppResult<PushSelectionResult> {
    let _write = crate::state::begin_git_write()?;
    push_selection(&state.authorize(&root)?.to_string_lossy(), &request)
}

#[derive(Deserialize)]
pub struct DeleteRef {
    name: String,
    kind: String,
    sha: String,
}
#[derive(Serialize)]
pub struct DeleteSelectionResult {
    completed: Vec<String>,
    error: Option<AppError>,
}
fn delete_selection(
    root: &str,
    targets: &[DeleteRef],
    delete_remote: bool,
    force: bool,
) -> AppResult<DeleteSelectionResult> {
    if let Some(operation) = read_status(Path::new(root))?.operation {
        return Err(AppError::p(
            "git.operationInProgress",
            [("operation", operation.kind)],
        ));
    }
    if targets.is_empty() || targets.len() > super::git_graph::limits().normal.refs {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut seen = std::collections::HashSet::new();
    let mut checked_remotes = HashSet::new();
    for target in targets {
        if target.kind == "remote" && !delete_remote {
            return Err(AppError::c("git.invalidQuery"));
        }
        let full = full_ref(
            root,
            &BranchTarget {
                name: target.name.clone(),
                kind: target.kind.clone(),
            },
        )?;
        if !seen.insert(full.clone()) || oid(root, &full)? != target.sha {
            return Err(AppError::c("git.graphChanged"));
        }
        if target.kind == "local" && current(root).ok().as_deref() == Some(&target.name) {
            return Err(AppError::c("git.currentBranchCannotDelete"));
        }
        if run_text_with_timeout(root, &["symbolic-ref", "--quiet", &full])?.0 {
            return Err(AppError::c("git.invalidBranch"));
        }
        if target.kind == "local" && branch_is_checked_out_elsewhere(root, &target.name)? {
            return Err(AppError::p(
                "git.batchDeleteBranchInUse",
                [("branch", target.name.clone())],
            ));
        }
        if delete_remote {
            let remote = if target.kind == "remote" {
                remote_ref(root, &full)?.0.remote
            } else {
                match upstream(root, &target.name) {
                    Ok(source) => source.remote,
                    Err(error) if error.code == "git.noUpstream" => continue,
                    Err(error) => return Err(error),
                }
            };
            if checked_remotes.insert(remote.clone()) {
                require_branch_write_target(root, &remote)?;
            }
        }
    }
    let mut result = DeleteSelectionResult {
        completed: vec![],
        error: None,
    };
    for target in targets {
        let delete_upstream = if target.kind == "local" && delete_remote {
            upstream(root, &target.name)
                .map(|target| !seen.contains(&target.tracking))
                .unwrap_or(false)
        } else {
            false
        };
        match delete_branch(
            root,
            &BranchTarget {
                name: target.name.clone(),
                kind: target.kind.clone(),
            },
            target.kind == "remote" || delete_upstream,
            force,
        ) {
            Ok(deleted) if deleted.error.is_none() => result
                .completed
                .push(format!("{}:{}", target.kind, target.name)),
            Ok(deleted) => {
                result.error = deleted.error;
                break;
            }
            Err(error) => {
                result.error = Some(error);
                break;
            }
        }
    }
    Ok(result)
}
#[tauri::command(async)]
pub fn git_delete_selection(
    state: State<'_, AppState>,
    root: String,
    targets: Vec<DeleteRef>,
    delete_remote: bool,
    force: bool,
) -> AppResult<DeleteSelectionResult> {
    let _write = crate::state::begin_git_write()?;
    delete_selection(
        &state.authorize(&root)?.to_string_lossy(),
        &targets,
        delete_remote,
        force,
    )
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GitIdentity {
    pub name: String,
    pub email: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitIdentityInfo {
    pub global: GitIdentity,
    pub effective: GitIdentity,
    pub use_global: bool,
}
#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GitCommitOptions {
    pub amend: bool,
    pub allow_empty_message: bool,
    pub skip_hooks: bool,
    pub retry_snapshot: Option<String>,
    pub sign_off: bool,
    pub sign: bool,
    pub identity: Option<GitIdentity>,
    pub reset_author: bool,
}
#[derive(Clone, Deserialize)]
pub struct BranchTarget {
    pub name: String,
    pub kind: String,
}
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BranchDeleteResult {
    pub local_deleted: bool,
    pub remote_deleted: bool,
    pub error: Option<AppError>,
}
#[derive(Serialize)]
pub struct StashEntry {
    pub selector: String,
    pub sha: String,
    pub time: i64,
    pub message: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StashPage {
    pub entries: Vec<StashEntry>,
    pub has_more: bool,
}

pub(super) fn validate_identity(identity: &GitIdentity) -> AppResult<()> {
    if identity.name.trim().is_empty()
        || identity.name.chars().count() > 200
        || identity.name.contains(['\0', '\n', '\r', '<', '>'])
        || identity.email.len() > 320
        || !identity.email.contains('@')
        || identity.email.starts_with('@')
        || identity.email.ends_with('@')
        || identity
            .email
            .chars()
            .any(|c| c.is_whitespace() || matches!(c, '\0' | '<' | '>'))
    {
        return Err(AppError::c("git.invalidIdentity"));
    }
    Ok(())
}

fn config(root: &str, key: &str, global: bool) -> AppResult<String> {
    let args = if global {
        vec!["config", "--global", "--includes", "--get", key]
    } else {
        vec!["config", "--get", key]
    };
    let (ok, value) = run_text_with_timeout(root, &args)?;
    Ok(if ok {
        value.trim().to_owned()
    } else {
        String::new()
    })
}
struct ConfigIdentity {
    name: String,
    email: String,
    has_local_identity: bool,
}
fn config_identity(root: &str, scope: Option<&str>) -> AppResult<ConfigIdentity> {
    // Windows process startup dominates these tiny lookups; read both keys per scope together.
    let mut args = vec!["config"];
    if let Some(scope) = scope {
        args.push(scope);
    }
    args.extend([
        "--includes",
        "--null",
        "--get-regexp",
        r"^user\.(name|email)$",
    ]);
    let (ok, output) = run_text_with_timeout(root, &args)?;
    let mut identity = ConfigIdentity {
        name: String::new(),
        email: String::new(),
        has_local_identity: false,
    };
    if !ok {
        return Ok(identity);
    }
    for entry in output.split('\0') {
        let Some((key, value)) = entry.split_once('\n') else {
            continue;
        };
        let value = value.trim().to_owned();
        if key.eq_ignore_ascii_case("user.name") {
            identity.name = value;
            identity.has_local_identity = true;
        } else if key.eq_ignore_ascii_case("user.email") {
            identity.email = value;
            identity.has_local_identity = true;
        }
    }
    Ok(identity)
}
fn run(root: &str, args: Vec<String>) -> AppResult<String> {
    let refs: Vec<_> = args.iter().map(String::as_str).collect();
    let (ok, text) = run_with_timeout(root, &refs, NET_TIMEOUT)?;
    if !ok {
        return Err(AppError::new(text.trim().to_owned()));
    }
    Ok(text.trim().to_owned())
}
fn run_with_hook_detection(root: &str, args: Vec<String>) -> AppResult<String> {
    let refs: Vec<_> = args.iter().map(String::as_str).collect();
    run_with_timeout_and_hook_detection(root, &refs, NET_TIMEOUT, HookPolicy::BypassOnce)
}

#[tauri::command(async)]
pub fn git_stash_list(
    state: State<'_, AppState>,
    root: String,
    offset: usize,
) -> AppResult<StashPage> {
    let _guard = super::git::STASH_LOCK.lock();
    let root = state.authorize(&root)?;
    let text = run(
        &root.to_string_lossy(),
        vec![
            "stash".into(),
            "list".into(),
            format!("--skip={offset}"),
            "--max-count=101".into(),
            "--format=%gd%x00%H%x00%ct%x00%gs".into(),
        ],
    )?;
    let mut entries: Vec<_> = text
        .lines()
        .filter_map(|line| {
            let mut parts = line.splitn(4, '\0');
            Some(StashEntry {
                selector: parts.next()?.to_owned(),
                sha: parts.next()?.to_owned(),
                time: parts.next()?.parse().unwrap_or(0),
                message: parts.next()?.to_owned(),
            })
        })
        .collect();
    let has_more = entries.len() > 100;
    entries.truncate(100);
    Ok(StashPage { entries, has_more })
}
#[tauri::command(async)]
pub fn git_stash_clear(state: State<'_, AppState>, root: String) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let _guard = super::git::STASH_LOCK.lock();
    let root = state.authorize(&root)?;
    run(
        &root.to_string_lossy(),
        vec!["stash".into(), "clear".into()],
    )?;
    Ok(())
}
fn current(root: &str) -> AppResult<String> {
    current_branch_if_attached(root)?.ok_or_else(|| AppError::c("git.noCurrentBranch"))
}
pub(super) fn validate_name(root: &str, name: &str) -> AppResult<()> {
    if name.is_empty() || name.starts_with('-') {
        return Err(AppError::c("git.invalidBranch"));
    }
    let (ok, _) =
        run_text_with_timeout(root, &["check-ref-format", &format!("refs/heads/{name}")])?;
    if !ok {
        return Err(AppError::c("git.invalidBranch"));
    }
    Ok(())
}
pub(super) fn full_ref(root: &str, target: &BranchTarget) -> AppResult<String> {
    validate_name(root, &target.name)?;
    let prefix = match target.kind.as_str() {
        "local" => "refs/heads",
        "remote" => "refs/remotes",
        _ => return Err(AppError::c("git.invalidBranch")),
    };
    let full = format!("{prefix}/{}", target.name);
    let (ok, _) = run_text_with_timeout(root, &["show-ref", "--verify", "--quiet", &full])?;
    if !ok {
        return Err(AppError::c("git.invalidBranch"));
    }
    Ok(full)
}
/// Use the familiar ref name in Git's generated Merge/Rebase text only when it resolves to the
/// exact ref we validated. Keep the canonical ref whenever a tag or another branch makes it
/// ambiguous, so display cleanup can never change which commit the operation targets.
fn short_unambiguous_ref(root: &str, full: &str) -> AppResult<String> {
    let short = full
        .strip_prefix("refs/heads/")
        .or_else(|| full.strip_prefix("refs/remotes/"));
    let Some(short) = short else {
        return Ok(full.to_owned());
    };
    let expected = oid(root, full)?;
    let expression = format!("{short}^{{commit}}");
    let (ok, resolved) = run_text_with_timeout(root, &["rev-parse", "--verify", &expression])?;
    if ok && resolved.trim() == expected {
        Ok(short.to_owned())
    } else {
        Ok(full.to_owned())
    }
}
pub(super) fn oid(root: &str, full: &str) -> AppResult<String> {
    let (ok, value) = run_text_with_timeout(root, &["rev-parse", "--verify", full])?;
    if !ok {
        return Err(AppError::c("git.invalidBranch"));
    }
    Ok(value.trim().to_owned())
}
fn require_branch_write_target(root: &str, remote: &str) -> AppResult<()> {
    // A branch rename/delete confirms one target. Unlike a regular Push, there
    // is no confirmation of additional push URLs. Keep separate read/write URLs.
    if super::git_remote::push_targets(root, remote, None)?
        .urls
        .len()
        != 1
    {
        return Err(AppError::c("git.branchWriteDestinations"));
    }
    Ok(())
}
fn remote_ref(root: &str, full: &str) -> AppResult<(Upstream, FetchRules)> {
    let (remote, cached) = remote_branch(root, full)?;
    let specs =
        super::git_remote::configured(root, &format!("remote.{remote}.fetch"), false, None)?;
    let mut rules = FetchRules {
        direct: specs.is_empty(),
        ..Default::default()
    };
    for spec in specs {
        rules.add(&remote, &spec);
    }
    let mut budget = super::git_graph::limits().normal.output_bytes;
    let branch = rules
        .branch(&remote, &format!("{remote}/{cached}"), &mut budget)?
        .ok_or_else(|| AppError::c("git.invalidBranch"))?;
    if branch != cached {
        validate_name(root, &branch)?;
        check_branch_owner(root, &remote, &branch)?;
    }
    Ok((
        Upstream {
            remote,
            tracking: full.to_owned(),
            destination: format!("refs/heads/{branch}"),
        },
        rules,
    ))
}
pub(super) fn remote_branch<'a>(root: &str, full: &'a str) -> AppResult<(String, &'a str)> {
    let name = full
        .strip_prefix("refs/remotes/")
        .ok_or_else(|| AppError::c("git.noUpstream"))?;
    let remotes = super::git_config::remote_names(root, None)?;
    let names = remotes
        .iter()
        .map(String::as_str)
        .filter(|r| !r.starts_with('-'))
        .collect();
    let remote = super::git_config::remote_owner(name, &names)
        .ok_or_else(|| AppError::c("git.unknownRemote"))?;
    let branch = &name[remote.len() + 1..];
    validate_name(root, branch)?;
    Ok((remote.to_owned(), branch))
}
struct Upstream {
    tracking: String,
    remote: String,
    destination: String,
}
fn upstream(root: &str, name: &str) -> AppResult<Upstream> {
    let (ok, text) = run_text_with_timeout(
        root,
        &[
            "for-each-ref",
            "--format=%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)",
            &format!("refs/heads/{name}"),
        ],
    )?;
    let mut fields = text.trim().split('\0');
    let tracking = fields.next().unwrap_or_default();
    let remote = fields.next().unwrap_or_default();
    let destination = fields.next().unwrap_or_default();
    if !ok || !tracking.starts_with("refs/remotes/") || remote.is_empty() {
        return Err(AppError::c("git.noUpstream"));
    }
    // The configured fetch mapping can rename branches. The tracking path identifies
    // the source and lease, but the actual remote branch is branch.<local>.merge.
    let (owner, tracked_name) = remote_branch(root, tracking)?;
    if owner != remote {
        return Err(AppError::c("git.remoteOverlap"));
    }
    let branch = destination
        .strip_prefix("refs/heads/")
        .ok_or_else(|| AppError::c("git.noUpstream"))?;
    if branch != tracked_name {
        validate_name(root, branch)?;
        check_branch_owner(root, remote, branch)?;
    }
    Ok(Upstream {
        tracking: tracking.into(),
        remote: remote.into(),
        destination: destination.into(),
    })
}
pub(super) fn tracked_target(root: &str, local: &str) -> AppResult<(String, String, String)> {
    let target = upstream(root, local)?;
    Ok((
        target.remote,
        target.destination,
        oid(root, &target.tracking)?,
    ))
}

pub(super) fn read_identity(root: &str) -> AppResult<GitIdentityInfo> {
    let local = config_identity(root, Some("--local"))?;
    let global = config_identity(root, Some("--global"))?;
    let effective = config_identity(root, None)?;
    Ok(GitIdentityInfo {
        global: GitIdentity {
            name: global.name,
            email: global.email,
        },
        effective: GitIdentity {
            name: effective.name,
            email: effective.email,
        },
        use_global: !local.has_local_identity,
    })
}
#[tauri::command(async)]
pub fn git_identity(state: State<'_, AppState>, root: String) -> AppResult<GitIdentityInfo> {
    let root = state.authorize(&root)?;
    read_identity(&root.to_string_lossy())
}
#[tauri::command(async)]
pub fn git_last_message(state: State<'_, AppState>, root: String) -> AppResult<String> {
    let root = state.authorize(&root)?;
    run(
        &root.to_string_lossy(),
        vec!["log".into(), "-1".into(), "--format=%B".into()],
    )
}
pub(super) fn force_push(root: &str, retry: Option<&str>) -> AppResult<String> {
    let name = current(root)?;
    let (remote, dest, expected) = tracked_target(root, &name)?;
    let source = oid(root, "HEAD")?;
    let mut args = super::git::submodule_push_prefix(root)?;
    args.extend(vec![
        "push".into(),
        format!("--force-with-lease={dest}:{expected}"),
        "--".into(),
        remote.clone(),
        format!("{source}:{dest}"),
    ]);
    super::git::run_push(root, &remote, &args, retry, None)
}
#[tauri::command(async)]
pub fn git_force_push(
    state: State<'_, AppState>,
    root: String,
    retry_snapshot: Option<String>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    force_push(&root.to_string_lossy(), retry_snapshot.as_deref())
}
pub(super) fn fetch_branch(root: &str, target: &BranchTarget) -> AppResult<String> {
    super::git_config::load_project(root)?;
    let full = full_ref(root, target)?;
    let (remote, dest, remote_full) = if target.kind == "local" {
        match upstream(root, &target.name) {
            Ok(value) => (value.remote, value.destination, value.tracking),
            Err(error) if error.code == "git.noUpstream" => {
                let remotes = super::git_config::remote_names(root, None)?;
                let names = remotes.iter().map(String::as_str).collect();
                if remotes
                    .iter()
                    .any(|r| super::git_config::remote_owner(r, &names).is_some())
                {
                    let mut output = Vec::new();
                    for remote in &remotes {
                        output.push(super::git_recovery::sync_remote_options(
                            root, remote, true, false, &names,
                        )?);
                    }
                    return Ok(output.join("\n"));
                }
                return run(root, vec!["fetch".into(), "--all".into(), "--prune".into()]);
            }
            Err(error) => return Err(error),
        }
    } else {
        let (value, _) = remote_ref(root, &full)?;
        (value.remote, value.destination, full)
    };
    run(
        root,
        vec![
            "fetch".into(),
            "--prune".into(),
            remote,
            format!("+{dest}:{remote_full}"),
        ],
    )
}
#[tauri::command(async)]
pub fn git_fetch_branch(
    state: State<'_, AppState>,
    root: String,
    target: BranchTarget,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    fetch_branch(&root.to_string_lossy(), &target)
}
fn current_branch_if_attached(root: &str) -> AppResult<Option<String>> {
    super::git::attached_branch(root, None)
}
pub(super) fn branch_is_checked_out(root: &str, name: &str) -> AppResult<bool> {
    let (ok, worktrees) = run_text_with_timeout(root, &["worktree", "list", "--porcelain", "-z"])?;
    if !ok {
        return Err(AppError::new(worktrees.trim().to_owned()));
    }
    let target = format!("branch refs/heads/{name}");
    Ok(worktrees.split('\0').any(|field| field == target))
}
pub(super) fn branch_is_checked_out_elsewhere(root: &str, name: &str) -> AppResult<bool> {
    if current_branch_if_attached(root)?.as_deref() == Some(name) {
        return Ok(false);
    }
    branch_is_checked_out(root, name)
}
fn pull_selected_local_branch(root: &str, target: &BranchTarget) -> AppResult<String> {
    if target.kind != "local" {
        return Err(AppError::c("git.invalidBranch"));
    }
    super::git_config::load_project(root)?;
    let local_ref = full_ref(
        root,
        &BranchTarget {
            name: target.name.clone(),
            kind: "local".into(),
        },
    )?;
    let remote_tracking_ref = upstream(root, &target.name)?.tracking;
    oid(root, &remote_tracking_ref)?;
    let current_before = current_branch_if_attached(root)?;
    let head_before = oid(root, "HEAD")?;
    let local_before = oid(root, &local_ref)?;
    let is_current = current_before.as_deref() == Some(target.name.as_str());

    if !is_current && branch_is_checked_out(root, &target.name)? {
        return Err(AppError::c("git.branchInUse"));
    }
    let status_before = read_status(Path::new(root))?;
    if status_before.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }

    fetch_branch(
        root,
        &BranchTarget {
            name: target.name.clone(),
            kind: "local".into(),
        },
    )?;

    if current_branch_if_attached(root)? != current_before
        || oid(root, "HEAD")? != head_before
        || oid(root, &local_ref)? != local_before
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let remote_tip = oid(root, &remote_tracking_ref)?;
    if local_before == remote_tip {
        return Ok("Already up to date.".into());
    }

    let (local_is_ancestor, _) = run_text_with_timeout(
        root,
        &["merge-base", "--is-ancestor", &local_before, &remote_tip],
    )?;
    if !local_is_ancestor {
        let (remote_is_ancestor, _) = run_text_with_timeout(
            root,
            &["merge-base", "--is-ancestor", &remote_tip, &local_before],
        )?;
        return if remote_is_ancestor {
            Ok("Already up to date.".into())
        } else {
            Err(AppError::c("git.pullNotFastForward"))
        };
    }

    if is_current {
        let status = read_status(Path::new(root))?;
        if status.operation.is_some() {
            return Err(AppError::c("git.operationInProgress"));
        }
        if !status.staged.is_empty()
            || !status.changes.is_empty()
            || !status.untracked.is_empty()
            || !status.conflicts.is_empty()
        {
            return Err(AppError::c("git.pullDirty"));
        }
        if current_branch_if_attached(root)?.as_deref() != Some(target.name.as_str())
            || oid(root, "HEAD")? != head_before
            || oid(root, &local_ref)? != local_before
        {
            return Err(AppError::c("git.graphChanged"));
        }
        return run(
            root,
            vec![
                "merge".into(),
                "--ff-only".into(),
                "--no-edit".into(),
                remote_tracking_ref,
            ],
        );
    }

    if branch_is_checked_out(root, &target.name)? || oid(root, &local_ref)? != local_before {
        return Err(AppError::c("git.graphChanged"));
    }
    run(
        root,
        vec!["update-ref".into(), local_ref, remote_tip, local_before],
    )
}
#[tauri::command(async)]
pub fn git_pull_branch(
    state: State<'_, AppState>,
    root: String,
    target: BranchTarget,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    pull_selected_local_branch(&root.to_string_lossy(), &target)
}
pub(super) fn rename_branch(root: &str, target: &BranchTarget, name: &str) -> AppResult<String> {
    let full = full_ref(root, target)?;
    validate_name(root, name)?;
    if target.kind == "local" {
        if branch_is_checked_out_elsewhere(root, &target.name)? {
            return Err(AppError::c("git.branchInUse"));
        }
        return run(
            root,
            vec![
                "branch".into(),
                "-m".into(),
                target.name.clone(),
                name.to_owned(),
            ],
        );
    }
    let (source, rules) = remote_ref(root, &full)?;
    let remote = source.remote;
    let old = source.destination;
    let expected = oid(root, &full)?;
    require_branch_write_target(root, &remote)?;
    check_branch_owner(root, &remote, name)?;
    let new = format!("refs/heads/{name}");
    let new_tracking = format!("refs/remotes/{}", rules.tracking(&remote, name)?);
    if remote_branch(root, &new_tracking)?.0 != remote {
        return Err(AppError::c("git.remoteOverlap"));
    }
    if run_text_with_timeout(root, &["show-ref", "--verify", "--quiet", &new_tracking])?.0 {
        return Err(AppError::c("git.branchExists"));
    }
    let text = run(
        root,
        vec![
            "push".into(),
            "--atomic".into(),
            format!("--force-with-lease={old}:{expected}"),
            format!("--force-with-lease={new}:"),
            remote.clone(),
            format!("{expected}:{new}"),
            format!(":{old}"),
        ],
    )?;
    // Successful push may already update/delete the local tracking refs. Respect that and leases.
    if !run_text_with_timeout(root, &["show-ref", "--verify", "--quiet", &new_tracking])?.0 {
        run(
            root,
            vec![
                "update-ref".into(),
                new_tracking.clone(),
                expected.clone(),
                String::new(),
            ],
        )?;
    }
    if run_text_with_timeout(root, &["show-ref", "--verify", "--quiet", &full])?.0 {
        run(
            root,
            vec!["update-ref".into(), "-d".into(), full.clone(), expected],
        )?;
    }
    let (_, locals) = run_text_with_timeout(
        root,
        &[
            "for-each-ref",
            "--format=%(refname:strip=2)%00%(upstream)",
            "refs/heads",
        ],
    )?;
    for line in locals.lines() {
        if let Some((local, parent)) = line.split_once('\0') {
            if parent == full {
                run(
                    root,
                    vec![
                        "branch".into(),
                        format!("--set-upstream-to={new_tracking}"),
                        local.to_owned(),
                    ],
                )?;
            }
        }
    }
    Ok(text)
}
#[tauri::command(async)]
pub fn git_rename_branch(
    state: State<'_, AppState>,
    root: String,
    target: BranchTarget,
    name: String,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    rename_branch(&root.to_string_lossy(), &target, name.trim())
}
pub(super) fn delete_branch(
    root: &str,
    target: &BranchTarget,
    delete_remote: bool,
    force: bool,
) -> AppResult<BranchDeleteResult> {
    let full = full_ref(root, target)?;
    if target.kind == "local" && current(root).ok().as_deref() == Some(target.name.as_str()) {
        return Err(AppError::c("git.currentBranchCannotDelete"));
    }
    if target.kind == "local" && branch_is_checked_out_elsewhere(root, &target.name)? {
        return Err(AppError::c("git.branchInUse"));
    }
    let upstream = if target.kind == "remote" {
        Some(remote_ref(root, &full)?.0)
    } else if delete_remote {
        Some(upstream(root, &target.name)?)
    } else {
        None
    };
    let remote = if let Some(source) = upstream {
        require_branch_write_target(root, &source.remote)?;
        let expected = oid(root, &source.tracking)?;
        Some((source, expected))
    } else {
        None
    };
    let mut result = BranchDeleteResult {
        local_deleted: false,
        remote_deleted: false,
        error: None,
    };
    if target.kind == "local" {
        run(
            root,
            vec![
                "branch".into(),
                if force { "-D".into() } else { "-d".into() },
                target.name.clone(),
            ],
        )?;
        result.local_deleted = true;
    }
    if let Some((source, expected)) = remote {
        let Upstream {
            remote,
            destination: dest,
            tracking,
        } = source;
        if let Err(error) = run(
            root,
            vec![
                "push".into(),
                format!("--force-with-lease={dest}:{expected}"),
                remote.clone(),
                format!(":{dest}"),
            ],
        ) {
            result.error = Some(error);
            return Ok(result);
        }
        result.remote_deleted = true;
        if run_text_with_timeout(root, &["show-ref", "--verify", "--quiet", &tracking])?.0 {
            if let Err(error) = run(
                root,
                vec!["update-ref".into(), "-d".into(), tracking, expected],
            ) {
                result.error = Some(error);
            }
        }
    }
    Ok(result)
}
#[tauri::command(async)]
pub fn git_delete_branch(
    state: State<'_, AppState>,
    root: String,
    target: BranchTarget,
    delete_remote: bool,
    force: bool,
) -> AppResult<BranchDeleteResult> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    delete_branch(&root.to_string_lossy(), &target, delete_remote, force)
}
pub(super) fn integrate_branch(
    root: &Path,
    target: &BranchTarget,
    rebase: bool,
    identity: Option<&GitIdentity>,
) -> AppResult<String> {
    integrate_branch_options(root, target, rebase, identity, None)
}
fn integrate_branch_options(
    root: &Path,
    target: &BranchTarget,
    rebase: bool,
    identity: Option<&GitIdentity>,
    options: Option<&PullOptions>,
) -> AppResult<String> {
    let overrides = options.map(|options| MergeOverrides {
        commit: Some(options.merge_auto_commit),
        log: Some(options.merge_log),
        no_ff: Some(options.merge_no_ff),
    });
    integrate_branch_with_overrides(root, target, rebase, identity, overrides)
}
fn integrate_branch_with_overrides(
    root: &Path,
    target: &BranchTarget,
    rebase: bool,
    identity: Option<&GitIdentity>,
    overrides: Option<MergeOverrides>,
) -> AppResult<String> {
    let root_str = root.to_string_lossy();
    let preferences = super::git_config::load_project(&root_str)?;
    current(&root_str)?;
    let target = full_ref(&root_str, target)?;
    let merge_target = short_unambiguous_ref(&root_str, &target)?;
    let status = read_status(root)?;
    if status.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }
    if !status.staged.is_empty() || !status.changes.is_empty() || !status.conflicts.is_empty() {
        return Err(AppError::c("git.branchDirty"));
    }
    let mut args = Vec::new();
    if let Some(identity) = identity {
        validate_identity(identity)?;
        args.extend([
            "-c".into(),
            format!("user.name={}", identity.name),
            "-c".into(),
            format!("user.email={}", identity.email),
        ]);
    }
    args.push(if rebase {
        "rebase".into()
    } else {
        "merge".into()
    });
    if !rebase {
        args.push("--no-edit".into());
        if let Some(options) = overrides {
            if let Some(log) = options.log {
                args.push(if log { "--log" } else { "--no-log" }.into());
            }
            if let Some(commit) = options.commit {
                args.push(if commit { "--commit" } else { "--no-commit" }.into());
            }
            if let Some(no_ff) = options.no_ff {
                args.push(if no_ff { "--no-ff" } else { "--ff" }.into());
            }
        } else {
            if config(&root_str, "merge.log", false)?.is_empty() && preferences.merge_log {
                args.push("--log".into());
            }
            if !preferences.merge_auto_commit {
                args.push("--no-commit".into());
            }
        }
    }
    args.extend(["--".into(), merge_target]);
    run_with_hook_detection(&root_str, args)
}
fn integrate_branch_dialog(
    root: &Path,
    target: &BranchTarget,
    identity: Option<&GitIdentity>,
    options: MergeDialogOptions,
) -> AppResult<String> {
    integrate_branch_with_overrides(
        root,
        target,
        false,
        identity,
        Some(MergeOverrides {
            commit: Some(options.commit),
            log: Some(options.log),
            no_ff: None,
        }),
    )
}
#[tauri::command(async)]
pub fn git_integrate_branch(
    state: State<'_, AppState>,
    root: String,
    target: BranchTarget,
    rebase: bool,
    identity: Option<GitIdentity>,
    options: Option<MergeDialogOptions>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    if !rebase {
        if let Some(options) = options {
            return integrate_branch_dialog(&root, &target, identity.as_ref(), options);
        }
    }
    integrate_branch(&root, &target, rebase, identity.as_ref())
}

#[cfg(test)]
mod selection_tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;
    #[test]
    fn overlapping_remotes_cannot_retarget_explicit_or_tracked_operations() {
        let local = TestRepo::new();
        local.write("file", "demo");
        let sha = local.commit("initial");
        for name in ["team", "team/fork"] {
            local.configure_legacy_remote(name, "unreachable");
        }
        local.git(&["update-ref", "refs/remotes/team/fork/main", &sha]);
        local.git(&["config", "branch.main.remote", "team"]);
        local.git(&["config", "branch.main.merge", "refs/heads/fork/main"]);
        let root = local.path();
        assert_eq!(
            tracked_target(root, "main").unwrap_err().code,
            "git.remoteOverlap"
        );
        let preview_upstream = || {
            repository_refs(root, None)
                .unwrap()
                .refs
                .into_iter()
                .find(|reference| reference.kind == "local" && reference.name == "main")
                .unwrap()
                .upstream
        };
        assert!(preview_upstream().is_empty());
        for branch in ["fork/main", "fork/topic/a"] {
            assert_eq!(
                check_branch_owner(root, "team", branch).unwrap_err().code,
                "git.remoteOverlap"
            );
            assert!(check_branch_owner(root, "team/fork", branch).is_ok());
        }
        assert!(check_branch_owner(root, "team", "forked/main").is_ok());
        local.git(&["config", "branch.main.remote", "team/fork"]);
        local.git(&["config", "branch.main.merge", "refs/heads/main"]);
        assert_eq!(preview_upstream(), "team/fork/main");
        assert_eq!(
            tracked_target(root, "main").unwrap(),
            ("team/fork".to_owned(), "refs/heads/main".to_owned(), sha)
        );
    }
    #[test]
    fn push_and_pull_use_the_selected_remote_and_its_differently_named_branch() {
        let local = TestRepo::new();
        let origin = TestRepo::new();
        let fork = TestRepo::new();
        local.write("base", "shared");
        let base = local.commit("base");
        let root = local.path();
        for (name, repo) in [("origin", &origin), ("team/fork", &fork)] {
            local.git(&["remote", "add", name, repo.path()]);
            local.git(&["push", name, "HEAD:refs/heads/review/topic"]);
        }
        local.git(&["config", "remote.pushDefault", "origin"]);
        local.git(&["config", "branch.main.pushRemote", "team/fork"]);
        local.write("local", "publish");
        let published = local.commit("publish");
        let plan = repository_refs(root, None).unwrap();
        assert_eq!(plan.default_push_remote, "team/fork");
        assert_eq!(plan.default_fetch_remote, "origin");
        assert!(!plan.has_tags);
        let expected = super::super::git_remote::push_targets(root, "team/fork", None).unwrap();
        let push = PushSelection {
            remote: plan.default_push_remote,
            require_no_upstream: false,
            expected_url: fork.path().to_owned(),
            expected_push: Some(expected.snapshot),
            retry_snapshot: None,
            branches: vec![PushBranch {
                local: "main".into(),
                remote: "review/topic".into(),
                sha: published.clone(),
                remote_sha: Some(base.clone()),
                track: true,
            }],
            tags: false,
            tag_snapshot: plan.tag_snapshot,
            force: false,
        };
        assert!(push_selection(root, &push)
            .unwrap()
            .tracking_error
            .is_none());
        assert_eq!(
            origin.git(&["rev-parse", "refs/heads/review/topic"]).trim(),
            base
        );
        assert_eq!(
            fork.git(&["rev-parse", "refs/heads/review/topic"]).trim(),
            published
        );
        for repo in [&origin, &fork] {
            assert!(repo.git(&["for-each-ref", "refs/heads/main"]).is_empty());
            repo.git(&["switch", "review/topic"]);
        }
        origin.write("origin-only", "ignored");
        let origin_tip = origin.commit("other source");
        fork.write("fork-only", "incoming");
        let incoming = fork.commit("selected source");
        fork.git(&["tag", "review/topic", &base]);
        local.git(&["tag", "local-release"]);
        let plan = repository_refs(root, None).unwrap();
        assert_eq!(plan.default_fetch_remote, "team/fork");
        assert!(plan.has_tags);
        assert_eq!(
            plan.refs
                .iter()
                .find(|r| r.kind == "local")
                .unwrap()
                .upstream,
            "team/fork/review/topic"
        );
        let pull = PullSelection {
            remote: plan.default_fetch_remote,
            expected_url: fork.path().to_owned(),
            remote_branch: "review/topic".into(),
            local_branch: "main".into(),
            expected_head: plan.head.clone(),
            expected_local_head: plan.head,
            expected_current: "main".into(),
            identity: None,
            options: None,
        };
        pull_selection(&local.root, &pull).unwrap();
        assert_eq!(local.git(&["rev-parse", "HEAD"]).trim(), incoming);
        assert!(local.root.join("fork-only").is_file());
        assert!(!local.root.join("origin-only").exists());
        assert_eq!(
            local
                .git(&["rev-parse", "refs/remotes/origin/review/topic"])
                .trim(),
            base
        );
        assert_eq!(origin.git(&["rev-parse", "HEAD"]).trim(), origin_tip);
    }

    #[test]
    fn a_custom_fetch_mapping_is_never_used_as_the_push_destination() {
        let local = TestRepo::new();
        let remote = TestRepo::new();
        remote.write("base", "shared");
        let base = remote.commit("base");
        remote.git(&["branch", "release/v2"]);
        local.git(&["remote", "add", "backup", remote.path()]);
        local.git(&[
            "config",
            "remote.backup.fetch",
            "+refs/heads/*:refs/remotes/backup/cache/*",
        ]);
        local.git(&["fetch", "backup"]);
        local.git(&["reset", "--hard", "refs/remotes/backup/cache/release/v2"]);
        local.git(&["config", "branch.main.remote", "backup"]);
        local.git(&["config", "branch.main.merge", "refs/heads/release/v2"]);
        let root = local.path();
        assert_eq!(
            tracked_target(root, "main").unwrap(),
            (
                "backup".into(),
                "refs/heads/release/v2".into(),
                base.clone()
            )
        );
        let plan = repository_refs(root, None).unwrap();
        assert_eq!(
            plan.refs
                .iter()
                .find(|r| r.kind == "local")
                .unwrap()
                .upstream,
            "backup/release/v2"
        );
        let candidates: HashMap<_, _> = plan
            .refs
            .iter()
            .filter(|r| r.kind == "remote")
            .map(|r| (r.name.as_str(), r.sha.as_str()))
            .collect();
        assert_eq!(
            candidates,
            HashMap::from([
                ("backup/main", base.as_str()),
                ("backup/release/v2", base.as_str())
            ])
        );
        local.write("published", "change");
        let published = local.commit("publish");
        let request = PushSelection {
            remote: "backup".into(),
            require_no_upstream: false,
            expected_url: remote.path().into(),
            expected_push: Some(
                super::super::git_remote::push_targets(root, "backup", None)
                    .unwrap()
                    .snapshot,
            ),
            retry_snapshot: None,
            branches: vec![PushBranch {
                local: "main".into(),
                remote: "release/v2".into(),
                sha: published.clone(),
                remote_sha: Some(candidates["backup/release/v2"].into()),
                track: true,
            }],
            force: true,
            tags: false,
            tag_snapshot: plan.tag_snapshot,
        };
        assert!(push_selection(root, &request)
            .unwrap()
            .tracking_error
            .is_none());
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/release/v2"]).trim(),
            published
        );
        assert!(remote.git(&["for-each-ref", "refs/heads/cache"]).is_empty());
        assert_eq!(
            local
                .git(&["rev-parse", "refs/remotes/backup/cache/release/v2"])
                .trim(),
            published
        );
        assert_eq!(remote.git(&["rev-parse", "refs/heads/main"]).trim(), base);
    }

    #[test]
    fn remote_actions_resolve_the_server_branch_and_keep_other_tracking_refs() {
        let local = TestRepo::new();
        let server = TestRepo::new();
        server.write("base", "shared");
        let base = server.commit("base");
        for branch in ["release/v1", "cache/release/v1", "cache/release/v2"] {
            server.git(&["branch", branch]);
        }
        local.git(&["remote", "add", "team", server.path()]);
        local.git(&[
            "config",
            "remote.team.fetch",
            "+refs/heads/*:refs/remotes/team/cache/*",
        ]);
        local.git(&["fetch", "team"]);
        local.git(&["reset", "--hard", "refs/remotes/team/cache/release/v1"]);
        local.git(&["config", "branch.main.remote", "team"]);
        local.git(&["config", "branch.main.merge", "refs/heads/release/v1"]);
        let root = local.path();
        let target = |name: &str| BranchTarget {
            name: format!("team/cache/release/{name}"),
            kind: "remote".into(),
        };
        server.write("base", "update");
        let next = server.commit("update");
        server.git(&["branch", "-f", "release/v1", &next]);
        fetch_branch(root, &target("v1")).unwrap();
        assert_eq!(
            oid(root, "refs/remotes/team/cache/release/v1").unwrap(),
            next
        );
        rename_branch(root, &target("v1"), "release/v2").unwrap();
        assert_eq!(
            tracked_target(root, "main").unwrap().1,
            "refs/heads/release/v2"
        );
        assert!(oid(root, "refs/remotes/team/release/v2").is_err());
        assert_eq!(
            oid(root, "refs/remotes/team/cache/release/v2").unwrap(),
            next
        );
        assert!(oid(server.path(), "refs/heads/release/v1").is_err());
        assert_eq!(oid(server.path(), "refs/heads/release/v2").unwrap(), next);
        assert!(
            delete_branch(root, &target("v2"), true, false)
                .unwrap()
                .remote_deleted
        );
        assert!(oid(server.path(), "refs/heads/release/v2").is_err());
        for name in ["v1", "v2"] {
            assert_eq!(
                oid(server.path(), &format!("refs/heads/cache/release/{name}")).unwrap(),
                base
            );
            assert_eq!(
                oid(
                    root,
                    &format!("refs/remotes/team/cache/cache/release/{name}")
                )
                .unwrap(),
                base
            );
        }
    }

    #[test]
    fn destructive_branch_actions_never_fan_out_or_delete_local_branches_before_preflight() {
        let local = TestRepo::new();
        let server = TestRepo::new();
        let mirror = TestRepo::new();
        local.write("base", "shared");
        let sha = local.commit("base");
        local.git(&["remote", "add", "origin", server.path()]);
        for repo in [&server, &mirror] {
            local.git(&["config", "--add", "remote.origin.pushurl", repo.path()]);
        }
        local.git(&["push", "origin", "HEAD:refs/heads/topic"]);
        local.git(&["branch", "temp"]);
        local.git(&["branch", "--track", "side", "origin/topic"]);
        let root = local.path();
        let remote = BranchTarget {
            name: "origin/topic".into(),
            kind: "remote".into(),
        };
        let local_target = BranchTarget {
            name: "side".into(),
            kind: "local".into(),
        };
        let code = "git.branchWriteDestinations";
        assert_eq!(rename_branch(root, &remote, "new").unwrap_err().code, code);
        for branch in [&remote, &local_target] {
            assert_eq!(
                delete_branch(root, branch, true, true).err().unwrap().code,
                code
            );
            let targets = [
                DeleteRef {
                    name: "temp".into(),
                    kind: "local".into(),
                    sha: sha.clone(),
                },
                DeleteRef {
                    name: branch.name.clone(),
                    kind: branch.kind.clone(),
                    sha: sha.clone(),
                },
            ];
            assert_eq!(
                delete_selection(root, &targets, true, true)
                    .err()
                    .unwrap()
                    .code,
                code
            );
        }
        for branch in ["side", "temp"] {
            assert_eq!(oid(root, &format!("refs/heads/{branch}")).unwrap(), sha);
        }
        for repo in [&server, &mirror] {
            assert_eq!(oid(repo.path(), "refs/heads/topic").unwrap(), sha);
            assert!(oid(repo.path(), "refs/heads/new").is_err());
        }
        assert!(
            delete_branch(root, &local_target, false, false)
                .unwrap()
                .local_deleted
        );
        local.git(&[
            "config",
            "--replace-all",
            "remote.origin.pushurl",
            mirror.path(),
        ]);
        assert!(
            delete_branch(root, &remote, true, false)
                .unwrap()
                .remote_deleted
        );
        assert_eq!(oid(server.path(), "refs/heads/topic").unwrap(), sha);
        assert!(oid(mirror.path(), "refs/heads/topic").is_err());
    }

    #[test]
    fn only_unambiguous_non_excluded_branch_mappings_supply_remote_candidates() {
        let mut rules = FetchRules::default();
        for spec in [
            "+refs/heads/main:refs/remotes/team/primary",
            "refs/heads/release/*:refs/remotes/team/cache/*-tip",
            "^refs/heads/release/private/*",
            "refs/heads/archive:refs/remotes/team/ambiguous",
            "refs/heads/snapshot:refs/remotes/team/ambiguous",
            "refs/tags/*:refs/remotes/team/tags/*",
        ] {
            rules.add("team", spec);
        }
        for (name, expected) in [
            ("primary", Some("main")),
            ("cache/v2/build-tip", Some("release/v2/build")),
            ("cache/private/v2-tip", None),
            ("ambiguous", None),
            ("cache/v2", None),
            ("tags/v1", None),
        ] {
            let mut budget = 100;
            assert_eq!(
                rules
                    .branch("team", &format!("team/{name}"), &mut budget)
                    .unwrap()
                    .as_deref(),
                expected
            );
        }
        let mut budget = 0;
        assert_eq!(
            rules
                .branch("team", "team/primary", &mut budget)
                .unwrap_err()
                .code,
            "git.outputLimit"
        );
    }

    #[test]
    fn a_remote_without_fetch_rules_keeps_its_plain_tracking_candidates() {
        let local = TestRepo::new();
        local.write("file", "local");
        let tip = local.commit("base");
        local.git(&["config", "remote.backup.url", local.path()]);
        local.git(&["update-ref", "refs/remotes/backup/topic", &tip]);
        let plan = repository_refs(local.path(), None).unwrap();
        assert_eq!(plan.default_push_remote, "backup");
        assert!(plan
            .refs
            .iter()
            .any(|r| r.kind == "remote" && r.name == "backup/topic" && r.sha == tip));
    }

    #[test]
    fn pull_rechecks_the_effective_fetch_address_after_switching_local_branches() {
        let local = TestRepo::new();
        let source = TestRepo::new();
        let alternate = TestRepo::new();
        local.write("base", "shared");
        let base = local.commit("base");
        local.git(&["branch", "review"]);
        local.git(&["remote", "add", "origin", source.path()]);
        local.git(&[
            "config",
            "--file",
            ".git/review.inc",
            &format!("url.{}.insteadOf", alternate.path()),
            source.path(),
        ]);
        local.git(&["config", "includeIf.onbranch:review.path", "review.inc"]);
        let pull = PullSelection {
            remote: "origin".into(),
            expected_url: source.path().into(),
            remote_branch: "main".into(),
            local_branch: "review".into(),
            expected_head: base.clone(),
            expected_local_head: base.clone(),
            expected_current: "main".into(),
            identity: None,
            options: None,
        };
        assert_eq!(
            pull_selection(&local.root, &pull).unwrap_err().code,
            "git.graphChanged"
        );
        assert_eq!(local.git(&["branch", "--show-current"]).trim(), "review");
        assert_eq!(
            local.git(&["remote", "get-url", "origin"]).trim(),
            alternate.path()
        );
        assert_eq!(local.git(&["rev-parse", "HEAD"]).trim(), base);
        assert!(!local.root.join(".git/FETCH_HEAD").exists());
    }
    #[test]
    fn renamed_local_branch_can_publish_its_new_name_without_moving_the_old_upstream() {
        let local = TestRepo::new();
        let remote = TestRepo::new();
        remote.git(&["config", "core.bare", "true"]);
        local.git(&[
            "remote",
            "add",
            "origin",
            remote.root.join(".git").to_str().unwrap(),
        ]);
        local.write("file", "old");
        let old = local.commit("base");
        local.git(&["switch", "-c", "topic/old"]);
        local.git(&["push", "-u", "origin", "topic/old"]);
        rename_branch(
            local.path(),
            &BranchTarget {
                kind: "local".into(),
                name: "topic/old".into(),
            },
            "topic/new",
        )
        .unwrap();
        local.write("file", "new");
        let new = local.commit("new commit");
        let upstream = || {
            local
                .git(&["rev-parse", "--abbrev-ref", "@{upstream}"])
                .trim()
                .to_string()
        };
        assert_eq!(upstream(), "origin/topic/old");
        let snapshot = repository_refs(local.path(), None).unwrap();
        let mut request = PushSelection {
            remote: "origin".into(),
            require_no_upstream: false,
            expected_url: snapshot.remotes[0].url.clone(),
            expected_push: None,
            branches: vec![PushBranch {
                local: "topic/new".into(),
                remote: "topic/new".into(),
                sha: old.clone(),
                remote_sha: None,
                track: true,
            }],
            force: false,
            tags: false,
            tag_snapshot: snapshot.tag_snapshot,
            retry_snapshot: None,
        };
        assert!(push_selection(local.path(), &request).is_err());
        assert_eq!(upstream(), "origin/topic/old");
        request.branches[0].sha = new.clone();
        assert!(push_selection(local.path(), &request)
            .unwrap()
            .tracking_error
            .is_none());
        assert_eq!(upstream(), "origin/topic/new");
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/topic/new"]).trim(),
            new
        );
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/topic/old"]).trim(),
            old
        );
    }

    fn first_push() -> (TestRepo, TestRepo, PushSelection) {
        let local = TestRepo::new();
        let remote = TestRepo::new();
        local.write("a", "base");
        let sha = local.commit("base");
        local.git(&["switch", "-c", "topic"]);
        local.git(&["remote", "add", "origin", remote.path()]);
        let destination =
            super::super::git_remote::push_targets(local.path(), "origin", None).unwrap();
        let mut input = serde_json::json!({
            "remote": "origin", "expectedUrl": remote.path(), "expectedPush": destination.snapshot,
            "branches": [{"local":"topic", "remote":"topic", "sha":sha, "track":true}],
            "tags":false, "tagSnapshot":"", "force":false
        });
        let explicit: PushSelection = serde_json::from_value(input.clone()).unwrap();
        assert!(!explicit.require_no_upstream);
        input["requireNoUpstream"] = true.into();
        (local, remote, serde_json::from_value(input).unwrap())
    }

    #[test]
    fn first_push_requires_the_same_current_branch_and_no_conflicting_configuration() {
        let (local, remote, request) = first_push();
        let rejected = || {
            let error = push_selection(local.path(), &request).err().unwrap();
            assert_eq!(error.code, "git.graphChanged");
            assert!(remote.git(&["for-each-ref", "refs/heads/topic"]).is_empty());
        };
        local.git(&["switch", "main"]); // Same SHA, different checked-out branch.
        rejected();
        local.git(&["switch", "topic"]);
        // A conflicting remote, missing tracking ref or inherited setting may be
        // invisible in %(upstream), but must still stop the transfer.
        for (key, value) in [
            ("branch.topic.remote", "elsewhere"),
            ("branch.topic.merge", "refs/heads/other"),
            ("branch.topic.merge", "refs/heads/topic"),
        ] {
            local.git(&["config", "--local", key, value]);
            rejected();
            assert_eq!(local.git(&["config", "--get", key]).trim(), value);
            local.git(&["config", "--local", "--unset", key]);
        }
        local.write(".git/included", "[branch \"topic\"]\n\tremote = origin\n");
        local.git(&["config", "--local", "include.path", "included"]);
        rejected();
        local.git(&["config", "--local", "--unset", "include.path"]);
        local.git(&["config", "--local", "branch.topic.remote", "origin"]);
        local.git(&[
            "config",
            "--local",
            "branch.topic.merge",
            "refs/heads/removed",
        ]);
        rejected();
        local.git(&["config", "--local", "--unset", "branch.topic.merge"]);
        local.git(&[
            "config",
            "--local",
            "--add",
            "branch.topic.remote",
            "origin",
        ]);
        rejected();
        local.git(&["config", "--local", "--unset-all", "branch.topic.remote"]);
        let result = push_selection(local.path(), &request).unwrap();
        assert!(result.tracking_error.is_none());
        assert_eq!(
            local
                .git(&["rev-parse", "--abbrev-ref", "@{upstream}"])
                .trim(),
            "origin/topic"
        );
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/topic"]).trim(),
            request.branches[0].sha
        );
    }

    #[test]
    fn first_push_preserves_a_matching_local_remote_and_only_adds_merge() {
        let (local, remote, request) = first_push();
        let path = local.root.join(".git/config");
        let setting = "\tremote = origin # prefer this remote";
        let config = std::fs::read_to_string(&path).unwrap();
        local.write(
            ".git/config",
            &format!("{config}\n[branch \"topic\"]\n{setting}\n"),
        );
        let result = push_selection(local.path(), &request).unwrap();
        assert!(result.tracking_error.is_none());
        assert!(std::fs::read_to_string(path).unwrap().contains(setting));
        assert_eq!(
            local
                .git(&["config", "--local", "--get-all", "branch.topic.remote"])
                .trim(),
            "origin"
        );
        assert_eq!(
            local
                .git(&["config", "--local", "--get-all", "branch.topic.merge"])
                .trim(),
            "refs/heads/topic"
        );
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/topic"]).trim(),
            request.branches[0].sha
        );
    }

    #[cfg(unix)]
    #[test]
    fn first_push_retains_the_upstream_changed_by_a_pre_push_hook() {
        use std::os::unix::fs::PermissionsExt;
        let (local, remote, request) = first_push();
        let hooks = local.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("pre-push");
        std::fs::write(&hook, "#!/bin/sh\nset -e\ngit config --local branch.topic.remote elsewhere\ngit config --local branch.topic.merge refs/heads/review\n").unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o700)).unwrap();
        let result = push_selection(local.path(), &request).unwrap();
        assert_eq!(result.tracking_error.unwrap().code, "git.upstreamChanged");
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/topic"]).trim(),
            request.branches[0].sha
        );
        assert_eq!(
            local.git(&["config", "branch.topic.remote"]).trim(),
            "elsewhere"
        );
        assert_eq!(
            local.git(&["config", "branch.topic.merge"]).trim(),
            "refs/heads/review"
        );
        assert!(!local.root.join(".git/config.lock").exists());
    }

    #[test]
    fn push_pins_refs_sets_tracking_and_protects_remote_updates() {
        let local = TestRepo::new();
        let remote = TestRepo::new();
        remote.git(&["config", "core.bare", "true"]);
        local.git(&[
            "remote",
            "add",
            "origin",
            remote.root.join(".git").to_str().unwrap(),
        ]);
        local.write("a", "base");
        let base = local.commit("base");
        local.git(&["tag", "v1"]);
        local.git(&["symbolic-ref", "refs/tags/alias", "refs/heads/main"]);
        local.git(&["switch", "-c", "feature"]);
        local.write("feature", "new");
        let feature = local.commit("feature");
        let snapshot = repository_refs(local.path(), None).unwrap();
        let request = PushSelection {
            retry_snapshot: None,
            require_no_upstream: false,
            remote: "origin".into(),
            expected_url: snapshot.remotes[0].url.clone(),
            expected_push: None,
            branches: vec![
                PushBranch {
                    local: "main".into(),
                    remote: "main".into(),
                    sha: base.clone(),
                    remote_sha: None,
                    track: true,
                },
                PushBranch {
                    local: "feature".into(),
                    remote: "review".into(),
                    sha: feature.clone(),
                    remote_sha: None,
                    track: false,
                },
            ],
            tags: true,
            tag_snapshot: snapshot.tag_snapshot,
            force: false,
        };
        assert!(push_selection(local.path(), &request)
            .unwrap()
            .tracking_error
            .is_none());
        assert_eq!(
            remote.git(&["rev-parse", "refs/heads/review"]).trim(),
            feature
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/remotes/origin/main"]).trim(),
            base
        );
        assert_eq!(remote.git(&["rev-parse", "refs/tags/v1"]).trim(), base);
        assert!(oid(remote.path(), "refs/tags/alias").is_err());
        assert_eq!(
            local.git(&["config", "--get", "branch.main.merge"]).trim(),
            "refs/heads/main"
        );
        assert!(
            !run_text_with_timeout(local.path(), &["config", "--get", "branch.feature.remote"])
                .unwrap()
                .0
        );
        local.write("feature", "later");
        let later = local.commit("later");
        let force = PushSelection {
            branches: vec![PushBranch {
                local: "feature".into(),
                remote: "review".into(),
                sha: later,
                remote_sha: Some(feature),
                track: false,
            }],
            force: true,
            tags: false,
            ..request
        };
        remote.git(&["update-ref", "refs/heads/review", &base]);
        assert!(push_selection(local.path(), &force).is_err());
        assert_eq!(remote.git(&["rev-parse", "refs/heads/review"]).trim(), base);
        assert!(push_selection(
            local.path(),
            &PushSelection {
                branches: vec![],
                tags: false,
                ..force
            }
        )
        .is_err());
    }
    #[test]
    fn batch_delete_preflights_current_refs_and_reports_partial_completion() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        repo.git(&["branch", "merged"]);
        repo.git(&["switch", "-c", "unmerged"]);
        repo.write("feature", "new");
        let feature = repo.commit("feature");
        repo.git(&["switch", "main"]);
        let targets = [
            DeleteRef {
                name: "merged".into(),
                kind: "local".into(),
                sha: base.clone(),
            },
            DeleteRef {
                name: "main".into(),
                kind: "local".into(),
                sha: base.clone(),
            },
        ];
        assert!(delete_selection(repo.path(), &targets, false, true).is_err());
        assert!(
            run_text_with_timeout(repo.path(), &["show-ref", "--verify", "refs/heads/merged"])
                .unwrap()
                .0
        );
        let targets = [
            DeleteRef {
                name: "merged".into(),
                kind: "local".into(),
                sha: base,
            },
            DeleteRef {
                name: "unmerged".into(),
                kind: "local".into(),
                sha: feature,
            },
        ];
        let result = delete_selection(repo.path(), &targets, false, false).unwrap();
        assert_eq!(result.completed, ["local:merged"]);
        assert!(result.error.is_some());
        assert_eq!(
            delete_selection(repo.path(), &targets[1..], false, true)
                .unwrap()
                .completed,
            ["local:unmerged"]
        );
    }
    #[test]
    fn worktree_branches_reject_rename_and_forced_single_or_batch_deletion() {
        let repo = TestRepo::new();
        repo.write("base", "base\n");
        repo.commit("base");
        repo.git(&["branch", "safe"]);
        repo.git(&["branch", "occupied"]);
        let linked = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-occupied-{}", uuid::Uuid::new_v4()));
        repo.git(&["worktree", "add", linked.to_str().unwrap(), "occupied"]);
        let target = BranchTarget {
            name: "occupied".into(),
            kind: "local".into(),
        };

        assert_eq!(
            rename_branch(repo.path(), &target, "renamed")
                .unwrap_err()
                .code,
            "git.branchInUse"
        );
        assert_eq!(
            delete_branch(repo.path(), &target, false, true)
                .unwrap_err()
                .code,
            "git.branchInUse"
        );
        let safe_sha = repo.git(&["rev-parse", "refs/heads/safe"]);
        let occupied_sha = repo.git(&["rev-parse", "refs/heads/occupied"]);
        let error = delete_selection(
            repo.path(),
            &[
                DeleteRef {
                    name: "safe".into(),
                    kind: "local".into(),
                    sha: safe_sha.trim().into(),
                },
                DeleteRef {
                    name: "occupied".into(),
                    kind: "local".into(),
                    sha: occupied_sha.trim().into(),
                },
            ],
            false,
            true,
        )
        .err()
        .unwrap();
        assert_eq!(error.code, "git.batchDeleteBranchInUse");
        assert_eq!(
            error.params.get("branch").map(String::as_str),
            Some("occupied")
        );
        assert_eq!(repo.git(&["rev-parse", "refs/heads/safe"]), safe_sha);
        assert_eq!(
            repo.git(&["rev-parse", "refs/heads/occupied"]),
            occupied_sha
        );
        repo.git(&["worktree", "remove", linked.to_str().unwrap()]);
    }
    #[test]
    fn batch_delete_does_not_delete_a_tracking_remote_twice() {
        let remote = TestRepo::new();
        remote.write("a", "base");
        let base = remote.commit("base");
        remote.git(&["branch", "feature"]);
        let local = TestRepo::new();
        local.git(&["remote", "add", "origin", remote.path()]);
        local.git(&["fetch", "origin"]);
        local.git(&["branch", "--track", "feature", "origin/feature"]);
        let targets = [
            DeleteRef {
                name: "feature".into(),
                kind: "local".into(),
                sha: base.clone(),
            },
            DeleteRef {
                name: "origin/feature".into(),
                kind: "remote".into(),
                sha: base,
            },
        ];
        let result = delete_selection(local.path(), &targets, true, false).unwrap();
        assert!(result.error.is_none());
        assert_eq!(result.completed, ["local:feature", "remote:origin/feature"]);
        assert!(
            !run_text_with_timeout(
                remote.path(),
                &["show-ref", "--verify", "refs/heads/feature"]
            )
            .unwrap()
            .0
        );
    }
    #[test]
    fn explicit_merge_options_create_a_commit_log_or_leave_a_pending_merge() {
        use super::super::git_test_repo::TestRepo;
        for commit_now in [true, false] {
            let repo = TestRepo::new();
            repo.write("base", "base");
            let base = repo.commit("base");
            repo.git(&["switch", "-c", "incoming"]);
            repo.write("incoming", "incoming");
            repo.commit("incoming change");
            repo.git(&["switch", "main"]);
            let options = PullOptions {
                merge_auto_commit: commit_now,
                merge_log: commit_now,
                merge_no_ff: true,
                pull_rebase: false,
            };
            integrate_branch_options(
                &repo.root,
                &BranchTarget {
                    name: "incoming".into(),
                    kind: "local".into(),
                },
                false,
                None,
                Some(&options),
            )
            .unwrap();
            if commit_now {
                assert_eq!(
                    repo.git(&["rev-list", "--parents", "-n", "1", "HEAD"])
                        .split_whitespace()
                        .count(),
                    3
                );
                assert!(repo
                    .git(&["log", "-1", "--format=%B"])
                    .contains("incoming change"));
            } else {
                assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), base);
                assert!(repo.root.join(".git/MERGE_HEAD").is_file());
                assert!(!std::fs::read_to_string(repo.root.join(".git/MERGE_MSG"))
                    .unwrap()
                    .contains("incoming change"));
            }
        }
    }
    #[test]
    fn merge_dialog_options_match_commit_and_log_choices() {
        for (commit, log) in [(true, true), (true, false), (false, false)] {
            let repo = TestRepo::new();
            repo.write("base", "base");
            repo.commit("base");
            repo.git(&["switch", "-c", "incoming"]);
            repo.write("incoming", "incoming");
            repo.commit("incoming change");
            repo.git(&["switch", "main"]);
            repo.write("main", "main");
            repo.commit("main change");
            let before = repo.git(&["rev-parse", "HEAD"]);
            integrate_branch_dialog(
                &repo.root,
                &BranchTarget {
                    name: "incoming".into(),
                    kind: "local".into(),
                },
                None,
                MergeDialogOptions { commit, log },
            )
            .unwrap();
            if commit {
                assert_ne!(repo.git(&["rev-parse", "HEAD"]), before);
                let message = repo.git(&["log", "-1", "--format=%B"]);
                assert_eq!(message.contains("incoming change"), log);
            } else {
                assert_eq!(repo.git(&["rev-parse", "HEAD"]), before);
                assert!(repo.root.join(".git/MERGE_HEAD").is_file());
                let message = std::fs::read_to_string(repo.root.join(".git/MERGE_MSG")).unwrap();
                assert_eq!(message.contains("incoming change"), log);
            }
        }
    }
    #[test]
    fn merge_messages_use_short_names_without_changing_ambiguous_targets() {
        for branch in ["master", "release/next"] {
            let repo = TestRepo::new();
            repo.write("base", "base");
            repo.commit("base");
            repo.git(&["branch", "-m", "uat"]);
            repo.git(&["switch", "-c", branch]);
            repo.write("incoming", "incoming");
            repo.commit("incoming change");
            repo.git(&["switch", "uat"]);
            repo.write("current", "current");
            repo.commit("current change");

            integrate_branch_dialog(
                &repo.root,
                &BranchTarget {
                    name: branch.into(),
                    kind: "local".into(),
                },
                None,
                MergeDialogOptions {
                    commit: true,
                    log: true,
                },
            )
            .unwrap();

            let message = repo.git(&["log", "-1", "--format=%B"]);
            assert!(
                message.starts_with(&format!("Merge branch '{branch}' into uat")),
                "unexpected automatic message for {branch}: {message}"
            );
            assert!(message.contains("incoming change"));
            assert!(!message.contains("refs/heads/"));
        }

        let repo = TestRepo::new();
        repo.write("base", "base");
        let base = repo.commit("base");
        repo.git(&["switch", "-c", "same"]);
        repo.write("incoming", "incoming");
        repo.commit("incoming change");
        let target = repo
            .git(&["rev-parse", "refs/heads/same"])
            .trim()
            .to_owned();
        repo.git(&["switch", "main"]);
        repo.write("current", "current");
        repo.commit("current change");
        repo.git(&["tag", "same", &base]);

        integrate_branch_dialog(
            &repo.root,
            &BranchTarget {
                name: "same".into(),
                kind: "local".into(),
            },
            None,
            MergeDialogOptions {
                commit: true,
                log: false,
            },
        )
        .unwrap();

        let parents: Vec<_> = repo
            .git(&["rev-list", "--parents", "-n", "1", "HEAD"])
            .split_whitespace()
            .skip(1)
            .map(str::to_owned)
            .collect();
        assert!(parents.contains(&target));
    }
    #[cfg(unix)]
    #[test]
    fn merge_bypasses_project_hooks_and_completes_without_persisting_override() {
        use std::os::unix::fs::PermissionsExt;
        let repo = TestRepo::new();
        repo.write("base", "base");
        repo.commit("base");
        repo.git(&["switch", "-c", "incoming"]);
        repo.write("incoming", "incoming");
        repo.commit("incoming change");
        repo.git(&["switch", "main"]);
        repo.write("main", "main");
        repo.commit("main change");
        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let marker = hooks.join("merge-hook-ran");
        let hook = hooks.join("commit-msg");
        std::fs::write(
            &hook,
            "#!/bin/sh\nprintf invoked > .git/no-hooks/merge-hook-ran\nexit 1\n",
        )
        .unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();

        integrate_branch_dialog(
            &repo.root,
            &BranchTarget {
                name: "incoming".into(),
                kind: "local".into(),
            },
            None,
            MergeDialogOptions {
                commit: true,
                log: true,
            },
        )
        .unwrap();
        assert!(!marker.exists());
        assert!(!repo.root.join(".git/MERGE_HEAD").exists());
        assert!(super::super::git::read_status(&repo.root)
            .unwrap()
            .operation
            .is_none());
        assert!(repo
            .git(&["log", "-1", "--format=%s"])
            .contains("Merge branch"));
        assert_eq!(
            repo.git(&["config", "--get", "core.hooksPath"]).trim(),
            ".git/no-hooks"
        );
    }
    #[test]
    fn direct_rebase_uses_plain_git_rebase_even_when_pull_preserves_merges() {
        let repo = TestRepo::new();
        repo.write("base.txt", "base\n");
        repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("topic.txt", "topic\n");
        repo.commit("topic change");
        repo.git(&["switch", "-c", "side"]);
        repo.write("side.txt", "side\n");
        repo.commit("side change");
        repo.git(&["switch", "topic"]);
        repo.git(&["merge", "--no-ff", "--no-edit", "side"]);
        repo.git(&["switch", "main"]);
        repo.write("upstream.txt", "upstream\n");
        repo.commit("upstream change");
        repo.git(&["config", "pull.rebase", "merges"]);
        repo.git(&["switch", "topic"]);

        integrate_branch(
            &repo.root,
            &BranchTarget {
                name: "main".into(),
                kind: "local".into(),
            },
            true,
            None,
        )
        .unwrap();
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "topic");
        assert!(repo
            .git(&["rev-list", "--merges", "HEAD"])
            .trim()
            .is_empty());
        assert!(repo.root.join("side.txt").is_file());
        assert!(repo.root.join("topic.txt").is_file());
    }
    #[test]
    fn fetch_preview_selects_the_exact_configured_remote_even_without_an_upstream() {
        let repo = TestRepo::new();
        repo.write("a", "a");
        repo.commit("base");
        repo.git(&["tag", "main"]);
        for remote in ["origin", "team", "team/shared"] {
            repo.configure_legacy_remote(remote, repo.path());
        }
        for (configured, expected) in [
            ("team/shared", "team/shared"),
            ("team", "team"),
            ("missing", "origin"),
            (".", "origin"),
        ] {
            repo.git(&["config", "branch.main.remote", configured]);
            assert_eq!(
                repository_refs(repo.path(), None)
                    .unwrap()
                    .default_fetch_remote,
                expected
            );
        }
        repo.git(&["switch", "--detach"]);
        assert_eq!(
            repository_refs(repo.path(), None)
                .unwrap()
                .default_fetch_remote,
            "origin"
        );
    }

    #[test]
    fn selected_pull_fetches_only_local_test_remote_and_rejects_stale_url() {
        let remote = super::super::git_test_repo::TestRepo::new();
        remote.write("base", "one");
        remote.commit("base");
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.git(&["remote", "add", "origin", remote.path()]);
        repo.git(&["fetch", "origin"]);
        repo.git(&["reset", "--hard", "origin/main"]);
        let snapshot = repository_refs(repo.path(), None).unwrap();
        let request = PullSelection {
            remote: "origin".into(),
            expected_url: remote.path().into(),
            remote_branch: "main".into(),
            local_branch: "main".into(),
            expected_head: snapshot.head.clone(),
            expected_local_head: snapshot.head,
            expected_current: "main".into(),
            identity: None,
            options: None,
        };
        remote.write("incoming", "two");
        remote.commit("upstream");
        pull_selection(&repo.root, &request).unwrap();
        assert!(repo.root.join("incoming").is_file());
        let snapshot = repository_refs(repo.path(), None).unwrap();
        let request = PullSelection {
            expected_url: "changed".into(),
            expected_head: snapshot.head.clone(),
            expected_local_head: snapshot.head,
            ..request
        };
        assert_eq!(
            pull_selection(&repo.root, &request).unwrap_err().code,
            "git.graphChanged"
        );
    }
    #[cfg(unix)]
    #[test]
    fn pull_uses_git_pull_for_ahead_and_behind_rebase() {
        use std::os::unix::fs::PermissionsExt;

        let remote = super::super::git_test_repo::TestRepo::new();
        remote.write("base", "shared");
        remote.commit("base");
        let local = super::super::git_test_repo::TestRepo::new();
        local.git(&["remote", "add", "origin", remote.path()]);
        local.git(&["fetch", "origin"]);
        local.git(&["reset", "--hard", "origin/main"]);

        local.write("local-only", "ahead");
        let local_commit = local.commit("local ahead");
        remote.write("remote-only", "behind");
        let remote_commit = remote.commit("remote behind");
        local.git(&["fetch", "origin"]);
        assert_eq!(
            local
                .git(&["rev-list", "--left-right", "--count", "HEAD...origin/main"])
                .split_whitespace()
                .collect::<Vec<_>>(),
            ["1", "1"]
        );
        assert_ne!(local_commit, remote_commit);

        let hooks = local.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = "#!/bin/sh\nprintf x >> .git/no-hooks/hook-count\nexit 1\n";
        for name in [
            "pre-rebase",
            "pre-commit",
            "prepare-commit-msg",
            "commit-msg",
        ] {
            let path = hooks.join(name);
            std::fs::write(&path, hook).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        }

        pull_branch(
            local.path(),
            "origin",
            "main",
            &PullOptions {
                merge_auto_commit: true,
                merge_log: true,
                merge_no_ff: false,
                pull_rebase: true,
            },
            None,
        )
        .unwrap();

        assert!(local.root.join("local-only").is_file());
        assert!(local.root.join("remote-only").is_file());
        assert_eq!(
            local
                .git(&["rev-list", "--left-right", "--count", "HEAD...origin/main"])
                .split_whitespace()
                .collect::<Vec<_>>(),
            ["1", "0"]
        );
        assert!(!local.root.join(".git/no-hooks/hook-count").exists());
        assert_eq!(
            local.git(&["config", "--get", "core.hooksPath"]).trim(),
            ".git/no-hooks"
        );
        assert_eq!(
            local.git(&["log", "-1", "--format=%s"]).trim(),
            "local ahead"
        );
        assert_eq!(
            local
                .git(&["rev-list", "--count", "--merges", "HEAD"])
                .trim(),
            "0"
        );
    }
}
