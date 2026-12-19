use super::git::{
    read_status, run_text_with_timeout, run_with_timeout, run_with_timeout_and_hook_detection,
    HookPolicy, NET_TIMEOUT,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::path::Path;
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

fn resolve_default_push_remote(
    root: &str,
    current: &str,
    remotes: &[super::git_config::GitRemote],
) -> AppResult<String> {
    if !current.is_empty() {
        if let Some(remote) =
            configured_remote(root, &format!("branch.{current}.pushRemote"), remotes)?
        {
            return Ok(remote);
        }
    }
    if let Some(remote) = configured_remote(root, "remote.pushDefault", remotes)? {
        return Ok(remote);
    }
    if let Some(remote) = remotes.iter().find(|remote| remote.name == "origin") {
        return Ok(remote.name.clone());
    }
    if remotes.len() == 1 {
        return Ok(remotes[0].name.clone());
    }
    Ok(String::new())
}

fn repository_refs(
    root: &str,
    cancel: Option<&std::sync::atomic::AtomicBool>,
) -> AppResult<RepositoryRefs> {
    use super::git_graph::{bounded, limits, strings};
    use sha2::{Digest, Sha256};
    let bytes = bounded(
        root,
        &strings(&[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(upstream:short)%00%(symref)",
            "refs/heads/",
            "refs/remotes/",
            "refs/tags/",
        ]),
        limits().normal.output_bytes,
        cancel,
    )?;
    let mut refs = Vec::new();
    let mut tags = Sha256::new();
    for line in String::from_utf8_lossy(&bytes).lines() {
        let fields: Vec<_> = line.split('\0').collect();
        if fields.len() != 4 || !fields[3].is_empty() {
            continue;
        }
        if fields[0].starts_with("refs/tags/") {
            tags.update(line.as_bytes());
            tags.update([0]);
            continue;
        }
        let (name, kind) = if let Some(name) = fields[0].strip_prefix("refs/heads/") {
            (name, "local")
        } else if let Some(name) = fields[0].strip_prefix("refs/remotes/") {
            (name, "remote")
        } else {
            continue;
        };
        refs.push(RepositoryRef {
            name: name.into(),
            kind: kind.into(),
            sha: fields[1].into(),
            upstream: fields[2].into(),
        });
        if refs.len() > limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
    }
    let (ok, head) = run_text_with_timeout(root, &["rev-parse", "--verify", "HEAD"])?;
    let current = current(root).unwrap_or_default();
    let remotes = super::git_config::remotes(root)?;
    let default_push_remote = resolve_default_push_remote(root, &current, &remotes)?;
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
        tag_snapshot: format!("{:x}", tags.finalize()),
    })
}
#[tauri::command(async)]
pub fn git_repository_refs(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
    request_id: String,
) -> AppResult<RepositoryRefs> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = super::git_graph::read_job(&state, &window, &root, &request_id)?;
    repository_refs(&root, Some(&guard.job.cancel))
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
pub(super) fn pull_branch(
    root: &str,
    remote: &str,
    branch: &str,
    options: &PullOptions,
    identity: Option<&GitIdentity>,
) -> AppResult<String> {
    if !super::git_config::remotes(root)?
        .iter()
        .any(|item| item.name == remote)
    {
        return Err(AppError::c("git.unknownRemote"));
    }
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
    args.extend([remote.to_owned(), branch.to_owned()]);
    run_with_hook_detection(root, args)
}
fn pull_selection(root: &Path, request: &PullSelection) -> AppResult<String> {
    let text = root.to_string_lossy();
    let snapshot = repository_refs(&text, None)?;
    if snapshot.head != request.expected_head
        || snapshot.current != request.expected_current
        || !snapshot
            .remotes
            .iter()
            .any(|remote| remote.name == request.remote && remote.url == request.expected_url)
        || !snapshot.refs.iter().any(|r| {
            r.kind == "local"
                && r.name == request.local_branch
                && r.sha == request.expected_local_head
        })
    {
        return Err(AppError::c("git.graphChanged"));
    }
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
    expected_url: String,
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
    use super::git_graph::{bounded, strings, valid_sha};
    let snapshot = repository_refs(root, None)?;
    if !snapshot
        .remotes
        .iter()
        .any(|remote| remote.name == request.remote && remote.url == request.expected_url)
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
    for item in &request.branches {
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
    let mut tag_count = 0;
    if request.tags {
        let bytes = bounded(
            root,
            &strings(&[
                "for-each-ref",
                "--format=%(objectname):%(refname)",
                "refs/tags/",
            ]),
            super::git_graph::limits().normal.output_bytes,
            None,
        )?;
        let tags: Vec<_> = String::from_utf8_lossy(&bytes)
            .lines()
            .map(String::from)
            .collect();
        tag_count = tags.len();
        args.extend(tags);
    }
    if request.branches.is_empty() && tag_count == 0 {
        return Err(AppError::c("git.invalidQuery"));
    }
    let output = super::git::run_push(
        root,
        &request.remote,
        &args,
        request.retry_snapshot.as_deref(),
    )?;
    let mut tracking_error = None;
    for item in request.branches.iter().filter(|item| item.track) {
        let tracked = (|| -> AppResult<()> {
            if oid(root, &format!("refs/heads/{}", item.local))? != item.sha {
                return Err(AppError::c("git.graphChanged"));
            }
            run(
                root,
                strings(&[
                    "config",
                    "--local",
                    &format!("branch.{}.remote", item.local),
                    &request.remote,
                ]),
            )?;
            run(
                root,
                strings(&[
                    "config",
                    "--local",
                    &format!("branch.{}.merge", item.local),
                    &format!("refs/heads/{}", item.remote),
                ]),
            )?;
            Ok(())
        })();
        if let Err(error) = tracked {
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
    }
    let mut result = DeleteSelectionResult {
        completed: vec![],
        error: None,
    };
    for target in targets {
        let delete_upstream = if target.kind == "local" && delete_remote {
            upstream(root, &target.name)
                .map(|full| !seen.contains(&full))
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
    let (ok, name) = run_text_with_timeout(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])?;
    if !ok {
        return Err(AppError::c("git.noCurrentBranch"));
    }
    Ok(name.trim().to_owned())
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
fn oid(root: &str, full: &str) -> AppResult<String> {
    let (ok, value) = run_text_with_timeout(root, &["rev-parse", "--verify", full])?;
    if !ok {
        return Err(AppError::c("git.invalidBranch"));
    }
    Ok(value.trim().to_owned())
}
fn remote_ref(root: &str, full: &str) -> AppResult<(String, String, String)> {
    let name = full
        .strip_prefix("refs/remotes/")
        .ok_or_else(|| AppError::c("git.noUpstream"))?;
    let (ok, remotes) = run_text_with_timeout(root, &["remote"])?;
    if !ok {
        return Err(AppError::c("git.unknownRemote"));
    }
    let mut remotes: Vec<_> = remotes
        .lines()
        .filter(|r| !r.is_empty() && !r.starts_with('-'))
        .collect();
    remotes.sort_by_key(|r| std::cmp::Reverse(r.len()));
    for remote in remotes {
        if let Some(branch) = name.strip_prefix(&format!("{remote}/")) {
            validate_name(root, branch)?;
            return Ok((
                remote.to_owned(),
                format!("refs/heads/{branch}"),
                oid(root, full)?,
            ));
        }
    }
    Err(AppError::c("git.unknownRemote"))
}
fn upstream(root: &str, name: &str) -> AppResult<String> {
    let (ok, text) = run_text_with_timeout(
        root,
        &[
            "for-each-ref",
            "--format=%(upstream)",
            &format!("refs/heads/{name}"),
        ],
    )?;
    if !ok || text.trim().is_empty() {
        return Err(AppError::c("git.noUpstream"));
    }
    Ok(text.trim().to_owned())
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
    let (remote, dest, expected) = remote_ref(root, &upstream(root, &name)?)?;
    let source = oid(root, "HEAD")?;
    let mut args = super::git::submodule_push_prefix(root)?;
    args.extend(vec![
        "push".into(),
        format!("--force-with-lease={dest}:{expected}"),
        "--".into(),
        remote.clone(),
        format!("{source}:{dest}"),
    ]);
    super::git::run_push(root, &remote, &args, retry)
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
    let remote_full = if target.kind == "local" {
        match upstream(root, &target.name) {
            Ok(value) => value,
            Err(error) if error.code == "git.noUpstream" => {
                return run(root, vec!["fetch".into(), "--all".into(), "--prune".into()])
            }
            Err(error) => return Err(error),
        }
    } else {
        full
    };
    let (remote, dest, _) = remote_ref(root, &remote_full)?;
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
    match current(root) {
        Ok(branch) => Ok(Some(branch)),
        Err(error) if error.code == "git.noCurrentBranch" => Ok(None),
        Err(error) => Err(error),
    }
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
    let remote_tracking_ref = upstream(root, &target.name)?;
    let _ = remote_ref(root, &remote_tracking_ref)?;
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
    let (remote, old, expected) = remote_ref(root, &full)?;
    let new = format!("refs/heads/{name}");
    let new_tracking = format!("refs/remotes/{remote}/{name}");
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
                        format!("--set-upstream-to={remote}/{name}"),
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
    let remote = if target.kind == "remote" {
        Some(remote_ref(root, &full)?)
    } else if delete_remote {
        Some(remote_ref(root, &upstream(root, &target.name)?)?)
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
    if let Some((remote, dest, expected)) = remote {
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
        let tracking = format!(
            "refs/remotes/{remote}/{}",
            dest.trim_start_matches("refs/heads/")
        );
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
        local.git(&["switch", "-c", "feature"]);
        local.write("feature", "new");
        let feature = local.commit("feature");
        let snapshot = repository_refs(local.path(), None).unwrap();
        let request = PushSelection {
            retry_snapshot: None,
            remote: "origin".into(),
            expected_url: snapshot.remotes[0].url.clone(),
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
