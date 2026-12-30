//! History mutations use full commit IDs, a fresh HEAD guard and a small recovery reference.
use super::{
    git,
    git_command_history::StreamCommand,
    git_graph::{
        bounded, hash_output, limits, read_job, run_mutation_timeout,
        run_mutation_timeout_with_hook_detection, strings, valid_sha,
    },
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{State, Window};

fn head(root: &str) -> AppResult<String> {
    let (ok, value) = git::run_text_with_timeout(root, &["rev-parse", "--verify", "HEAD"])?;
    if !ok {
        return Err(AppError::c("git.noCommitToReset"));
    }
    Ok(value.trim().into())
}
fn branch(root: &str) -> AppResult<String> {
    git::attached_branch(root, None)?.ok_or_else(|| AppError::c("git.detachedHead"))
}
fn guard(root: &Path, expected_head: Option<&str>, require_clean: bool) -> AppResult<()> {
    git::require_work_repo(&root.to_string_lossy())?;
    if let Some(expected_head) = expected_head {
        if head(&root.to_string_lossy())? != expected_head {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    let status = git::read_status(root)?;
    if status.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }
    if require_clean
        && (!status.changes.is_empty() || !status.staged.is_empty() || !status.conflicts.is_empty())
    {
        return Err(AppError::c("git.branchDirty"));
    }
    Ok(())
}
fn clean(root: &Path, expected_head: &str) -> AppResult<()> {
    guard(root, Some(expected_head), true)
}
fn recovery_ref(root: &str) -> AppResult<String> {
    Ok(branch_recovery_ref(&branch(root)?))
}
pub(super) fn branch_recovery_ref(name: &str) -> String {
    format!("refs/gitgt/recovery/{:x}", Sha256::digest(name.as_bytes()))
}
fn backup(root: &str, sha: &str) -> AppResult<()> {
    bounded(
        root,
        &strings(&["update-ref", &recovery_ref(root)?, sha]),
        64 * 1024,
        None,
    )?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryAction {
    pub action: String,
    pub sha: String,
    pub expected_head: String,
    pub name: Option<String>,
    pub mode: Option<String>,
    pub mainline: Option<u32>,
    pub identity: Option<super::git_ui::GitIdentity>,
    pub checkout: Option<bool>,
    pub source: Option<super::git_ui::BranchTarget>,
    pub no_commit: Option<bool>,
    pub include_source: Option<bool>,
}
fn history_branch_args(
    root: &str,
    sha: &str,
    name: &str,
    checkout: bool,
) -> AppResult<Vec<String>> {
    valid_sha(sha)?;
    bounded(
        root,
        &strings(&["check-ref-format", "--branch", name]),
        1024,
        None,
    )?;
    Ok(if checkout {
        strings(&["switch", "-c", name, sha])
    } else {
        strings(&["branch", "--", name, sha])
    })
}
fn history_merge_args(root: &str, sha: &str) -> AppResult<Vec<String>> {
    valid_sha(sha)?;
    branch(root)?;
    let preferences = super::git_config::load_project(root)?;
    let mut args = strings(&["merge", "--no-edit"]);
    if !git::run_text_with_timeout(root, &["config", "--get", "merge.log"])?.0
        && preferences.merge_log
    {
        args.push("--log".into());
    }
    if !preferences.merge_auto_commit {
        args.push("--no-commit".into());
    }
    args.extend(["--".into(), sha.into()]);
    Ok(args)
}
fn cherry_pick_options(no_commit: bool, include_source: bool) -> AppResult<Vec<String>> {
    if no_commit && include_source {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(if no_commit {
        strings(&["--no-commit"])
    } else if include_source {
        strings(&["-x"])
    } else {
        vec![]
    })
}
fn checkout_branches(root: &str, sha: &str) -> AppResult<Vec<String>> {
    valid_sha(sha)?;
    let bytes = bounded(
        root,
        &strings(&[
            "for-each-ref",
            "--format=%(refname:strip=2)",
            "--points-at",
            sha,
            "refs/heads/",
        ]),
        16 * 1024,
        None,
    )?;
    Ok(String::from_utf8_lossy(&bytes)
        .lines()
        .map(String::from)
        .collect())
}
#[tauri::command(async)]
pub fn git_checkout_branches(
    state: State<'_, AppState>,
    root: String,
    sha: String,
) -> AppResult<Vec<String>> {
    checkout_branches(&state.authorize(&root)?.to_string_lossy(), &sha)
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutTarget {
    name: String,
    kind: String,
}
fn checkout_targets(
    root: &str,
    sha: &str,
    cancel: Option<&std::sync::atomic::AtomicBool>,
) -> AppResult<Vec<CheckoutTarget>> {
    valid_sha(sha)?;
    let bytes = bounded(
        root,
        &strings(&[
            "for-each-ref",
            "--format=%(refname)%09%(symref)",
            "--points-at",
            sha,
            "refs/heads/",
            "refs/remotes/",
        ]),
        64 * 1024,
        cancel,
    )?;
    let mut result = Vec::new();
    for line in String::from_utf8_lossy(&bytes).lines() {
        let (reference, symbolic) = line.split_once('\t').unwrap_or((line, ""));
        if !symbolic.is_empty() {
            continue;
        }
        let (kind, name) = if let Some(name) = reference.strip_prefix("refs/heads/") {
            ("local", name)
        } else if let Some(name) = reference.strip_prefix("refs/remotes/") {
            ("remote", name)
        } else {
            continue;
        };
        result.push(CheckoutTarget {
            name: name.into(),
            kind: kind.into(),
        });
        if result.len() >= 500 {
            return Err(AppError::c("git.outputLimit"));
        }
    }
    Ok(result)
}
#[tauri::command(async)]
pub fn git_checkout_targets(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    sha: String,
    request_id: String,
) -> AppResult<Vec<CheckoutTarget>> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = read_job(&state, &window, &root, &request_id)?;
    checkout_targets(&root, &sha, Some(&guard.job.cancel))
}
fn remote_checkout_args(
    root: &str,
    sha: &str,
    name: &str,
    source: &super::git_ui::BranchTarget,
) -> AppResult<Vec<String>> {
    if source.kind != "remote" {
        return Err(AppError::c("git.invalidQuery"));
    }
    let full = super::git_ui::full_ref(root, source)?;
    let current = bounded(
        root,
        &strings(&["rev-parse", "--verify", &full]),
        1024,
        None,
    )?;
    if String::from_utf8_lossy(&current).trim() != sha {
        return Err(AppError::c("git.graphChanged"));
    }
    super::git_ui::validate_name(root, name)?;
    let exists = git::run_text(
        root,
        &[
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{name}"),
        ],
    )?
    .0;
    if exists {
        return checkout_args(root, sha, Some(name));
    }
    Ok(strings(&["switch", "--track", "-c", name, "--", &full]))
}
fn checkout_args(root: &str, sha: &str, name: Option<&str>) -> AppResult<Vec<String>> {
    valid_sha(sha)?;
    if let Some(name) = name.filter(|name| !name.is_empty()) {
        if !checkout_branches(root, sha)?
            .iter()
            .any(|branch| branch == name)
        {
            return Err(AppError::c("git.graphChanged"));
        }
        if super::git_ui::branch_is_checked_out_elsewhere(root, name)? {
            return Err(AppError::c("git.branchInUse"));
        }
        Ok(strings(&["switch", "--", name]))
    } else {
        Ok(strings(&["switch", "--detach", sha]))
    }
}

#[derive(Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ResetReturnPreview {
    pub(super) branch: String,
    pub(super) head: String,
    pub(super) target: String,
    fingerprint: String,
}
pub(super) fn return_preview(root: &str, preferred: Option<&str>) -> AppResult<ResetReturnPreview> {
    let current = head(root)?;
    let name = if let Some(name) = preferred.filter(|name| !name.is_empty()) {
        name.to_owned()
    } else {
        super::git_recovery::reset_target_branch(root)?
    };
    bounded(
        root,
        &strings(&["check-ref-format", "--branch", &name]),
        1024,
        None,
    )?;
    let (ok, target) = git::run_text_with_timeout(
        root,
        &["rev-parse", "--verify", &format!("refs/heads/{name}")],
    )?;
    if !ok {
        return Err(AppError::c("git.noReturnBranch"));
    }
    let branch = name;
    let target = target.trim().to_owned();
    valid_sha(&target)?;
    let mut hash = Sha256::new();
    for args in [
        strings(&["status", "--porcelain=v2", "-z", "--untracked-files=all"]),
        strings(&["diff", "--binary", "HEAD", "--"]),
    ] {
        hash.update(hash_output(root, &args)?);
    }
    let status = git::read_status(Path::new(root))?;
    for file in &status.untracked {
        let path = crate::state::resolve_in_root(Path::new(root), &file.path)?;
        if let Ok(metadata) = std::fs::symlink_metadata(&path) {
            hash.update(file.path.as_bytes());
            hash.update(metadata.len().to_le_bytes());
            if let Ok(modified) = metadata.modified().and_then(|time| {
                time.duration_since(std::time::UNIX_EPOCH)
                    .map_err(std::io::Error::other)
            }) {
                hash.update(modified.as_nanos().to_le_bytes());
            }
        }
    }
    hash.update(status.branch.as_bytes());
    if let Some(operation) = status.operation {
        hash.update(operation.kind.as_bytes());
    }
    Ok(ResetReturnPreview {
        branch,
        head: current,
        target,
        fingerprint: format!("{:x}", hash.finalize()),
    })
}
#[tauri::command(async)]
pub fn git_return_preview(
    state: State<'_, AppState>,
    root: String,
    return_branch: Option<String>,
) -> AppResult<ResetReturnPreview> {
    return_preview(
        &state.authorize(&root)?.to_string_lossy(),
        return_branch.as_deref(),
    )
}
#[cfg(test)]
fn execute_return_reset(root: &str, preview: &ResetReturnPreview) -> AppResult<String> {
    execute_return_reset_with_untracked(root, preview, false)
}

// An ignored directory is reported as one entry. Check only the path we would
// restore into it, without walking unrelated contents or following links.
fn ignored_path_blocked(root: &Path, relative: &[u8]) -> AppResult<bool> {
    let name = std::str::from_utf8(relative).map_err(|_| AppError::c("git.branchDirty"))?;
    let path = crate::state::resolve_in_root(root, name)?;
    let mut current = root.to_path_buf();
    for component in path.strip_prefix(root).unwrap().components() {
        current.push(component);
        match std::fs::symlink_metadata(&current) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            Err(error) => return Err(error.into()),
            Ok(metadata) if !metadata.is_dir() || current.join(".git").exists() => return Ok(true),
            Ok(_) => {}
        }
    }
    Ok(true)
}

fn check_reset_paths(
    root: &str,
    preview: &ResetReturnPreview,
    remove_untracked: bool,
) -> AppResult<()> {
    // Reset first materializes HEAD, even if the final switch targets another tree.
    // Only missing tracked paths can collide. Renames must include the old name.
    let read = |args: &[&str]| bounded(root, &strings(args), limits().structured_bytes, None);
    let missing = |rev: &str| {
        read(&[
            "diff",
            "--no-renames",
            "--no-ext-diff",
            "--no-textconv",
            "--name-only",
            "--diff-filter=D",
            "-z",
            rev,
            "--",
        ])
    };
    let mut restored = missing(&preview.head)?;
    if preview.head != preview.target {
        restored.extend(missing(&preview.target)?);
    }
    if restored.is_empty() {
        return Ok(());
    }
    // --killed includes directories that have replaced a tracked file. Collapse
    // ignored directories so a dependency tree is never loaded into memory.
    let mut ignored = read(&[
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "--directory",
        "--no-empty-directory",
        "--killed",
        "-z",
    ])?;
    let mut other = read(&["ls-files", "--others", "--exclude-standard", "-z"])?;
    let (found, value) =
        git::run_text_with_timeout(root, &["config", "--bool", "core.ignorecase"])?;
    let fold = found && value.trim() == "true";
    if fold {
        ignored.make_ascii_lowercase();
        other.make_ascii_lowercase();
    }
    // A trailing slash without --directory denotes an untracked nested repository.
    let mut protected: Vec<_> = other
        .split(|b| *b == 0)
        .filter_map(|path| {
            path.strip_suffix(b"/")
                .or_else(|| (!remove_untracked).then_some(path))
        })
        .chain(ignored.split(|b| *b == 0))
        .filter(|path| !path.is_empty())
        .collect();
    if protected.is_empty() {
        return Ok(());
    }
    protected.sort_unstable();
    let mut key = Vec::new();
    for original in restored.split(|b| *b == 0).filter(|path| !path.is_empty()) {
        key.clear();
        key.extend_from_slice(original);
        if fold {
            key.make_ascii_lowercase();
        }
        // Probe exact paths and ancestor files, then the first possible child.
        for (index, _) in key.iter().enumerate().filter(|(_, b)| **b == b'/') {
            if protected.binary_search(&&key[..index]).is_ok()
                || (protected.binary_search(&&key[..=index]).is_ok()
                    && ignored_path_blocked(Path::new(root), original)?)
            {
                return Err(AppError::c("git.branchDirty"));
            }
        }
        if protected.binary_search(&key.as_slice()).is_ok() {
            return Err(AppError::c("git.branchDirty"));
        }
        key.push(b'/');
        let first = protected.partition_point(|path| *path < key.as_slice());
        if protected
            .get(first)
            .is_some_and(|path| path.starts_with(&key))
        {
            return Err(AppError::c("git.branchDirty"));
        }
    }
    Ok(())
}

pub(super) fn execute_return_reset_with_untracked(
    root: &str,
    preview: &ResetReturnPreview,
    remove_untracked: bool,
) -> AppResult<String> {
    git::ensure_reset_paths_are_not_nested_repositories(Path::new(root))?;
    let canonical = crate::paths::canon(Path::new(root))?;
    for worktree in super::git_repositories::worktree_list(root)? {
        if worktree.branch == preview.branch
            && crate::paths::canon(Path::new(&worktree.path)).ok().as_ref() != Some(&canonical)
        {
            return Err(AppError::p(
                "git.returnBranchInUse",
                [("branch", preview.branch.clone()), ("path", worktree.path)],
            ));
        }
    }
    if return_preview(root, Some(&preview.branch))? != *preview {
        return Err(AppError::c("git.graphChanged"));
    }
    check_reset_paths(root, preview, remove_untracked)?;
    if branch(root).is_ok() {
        backup(root, &preview.head)?;
    }
    let execute = |args: Vec<String>| -> AppResult<String> {
        let mut command = git::git_cmd(root);
        command.args(&args);
        Ok(String::from_utf8_lossy(&run_mutation_timeout(
            &mut command,
            root,
            &args,
            None,
            limits().operation_timeout_seconds,
        )?)
        .into_owned())
    };
    if let Some(operation) = git::read_status(Path::new(root))?.operation {
        if operation.kind == "rebase" {
            // Rebase owns an original branch tip. Discard confirmed edits before aborting so
            // locally modified merge results cannot block returning to that original branch.
            execute(strings(&["reset", "--hard", "HEAD", "--"]))?;
            if remove_untracked {
                execute(strings(&["clean", "-fd", "--"]))?;
            }
            execute(strings(&["rebase", "--abort"]))?;
        } else {
            // Quit preserves already completed pick/revert/am commits and accepts edits made
            // after a conflict. The confirmed hard reset below discards their pending changes.
            execute(strings(&[&operation.kind, "--quit"]))?;
        }
    }
    let gitdir = bounded(
        root,
        &strings(&["rev-parse", "--absolute-git-dir"]),
        16 * 1024,
        None,
    )?;
    let gitdir = std::path::PathBuf::from(String::from_utf8_lossy(&gitdir).trim());
    if gitdir.join("sequencer").is_dir() {
        execute(strings(&["cherry-pick", "--quit"]))?;
    }
    cleanup_rebase_plan(&gitdir);
    let (ok, current_target) = git::run_text_with_timeout(
        root,
        &[
            "rev-parse",
            "--verify",
            &format!("refs/heads/{}", preview.branch),
        ],
    )?;
    if !ok || current_target.trim() != preview.target {
        return Err(AppError::c("git.graphChanged"));
    }
    execute(strings(&["reset", "--hard", "HEAD", "--"]))?;
    if remove_untracked {
        execute(strings(&["clean", "-fd", "--"]))?;
    }
    if branch(root).ok().as_deref() == Some(&preview.branch) {
        Ok(String::new())
    } else {
        execute(strings(&[
            "switch",
            "--no-overwrite-ignore",
            "--",
            &preview.branch,
        ]))
    }
}
#[tauri::command(async)]
pub fn git_reset_return(
    state: State<'_, AppState>,
    root: String,
    preview: ResetReturnPreview,
    remove_untracked: Option<bool>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    execute_return_reset_with_untracked(
        &state.authorize(&root)?.to_string_lossy(),
        &preview,
        remove_untracked.unwrap_or(false),
    )
}
#[tauri::command(async)]
pub fn git_history_action(
    state: State<'_, AppState>,
    root: String,
    request: HistoryAction,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let path = state.authorize(&root)?;
    execute_history_action(&path, request)
}

/// Run a history rewrite or integration with a one-command empty hooks path.
/// Replaying committed changes must not let project hooks stop the operation halfway through.
fn run_history_mutation<'a>(
    command: impl Into<StreamCommand<'a>>,
    root: &str,
    args: &mut Vec<String>,
    seconds: u64,
) -> AppResult<Vec<u8>> {
    let hook_bypass = git::OneShotHooksBypass::new()?;
    hook_bypass.prepend_to(args);
    let mut command = command.into();
    command.command_mut().args(&*args);
    run_mutation_timeout_with_hook_detection(command, root, args, seconds)
}

pub(super) fn execute_history_action(path: &Path, request: HistoryAction) -> AppResult<String> {
    let root = path.to_string_lossy();
    valid_sha(&request.sha)?;
    valid_sha(&request.expected_head)?;
    // Let Git's non-forced checkout decide whether switching would overwrite local changes.
    let require_clean = !matches!(
        request.action.as_str(),
        "branch" | "checkout-as" | "checkout" | "return" | "tag" | "reset"
    );
    // Checkout resolves the confirmed target against current Git state; an unrelated HEAD
    // change while the graph refreshes cannot invalidate it. History rewrites keep their guard.
    guard(
        path,
        (request.action != "checkout").then_some(request.expected_head.as_str()),
        require_clean,
    )?;
    let parents = bounded(
        &root,
        &strings(&["show", "-s", "--format=%P", &request.sha, "--"]),
        16 * 1024,
        None,
    )?;
    let parent_count = String::from_utf8_lossy(&parents).split_whitespace().count();
    let mut args = Vec::new();
    if let Some(identity) = request.identity {
        super::git_ui::validate_identity(&identity)?;
        args.extend([
            "-c".into(),
            format!("user.name={}", identity.name),
            "-c".into(),
            format!("user.email={}", identity.email),
        ]);
    }
    match request.action.as_str() {
        "branch" | "checkout-as" => {
            if let Some(source) = &request.source {
                let full = super::git_ui::full_ref(&root, source)?;
                let sha = bounded(
                    &root,
                    &strings(&["rev-parse", "--verify", &full]),
                    1024,
                    None,
                )?;
                if String::from_utf8_lossy(&sha).trim() != request.sha {
                    return Err(AppError::c("git.graphChanged"));
                }
            }
            args.extend(history_branch_args(
                &root,
                &request.sha,
                &request
                    .name
                    .ok_or_else(|| AppError::c("git.invalidBranch"))?,
                request.action == "checkout-as" || request.checkout.unwrap_or(false),
            )?);
        }
        "merge" => args.extend(history_merge_args(&root, &request.sha)?),
        "checkout" => {
            if let Some(source) = request
                .source
                .as_ref()
                .filter(|source| source.kind == "remote")
            {
                args.extend(remote_checkout_args(
                    &root,
                    &request.sha,
                    request
                        .name
                        .as_deref()
                        .ok_or_else(|| AppError::c("git.invalidBranch"))?,
                    source,
                )?);
            } else {
                args.extend(checkout_args(&root, &request.sha, request.name.as_deref())?);
            }
        }
        "return" => {
            let name = request
                .name
                .ok_or_else(|| AppError::c("git.invalidBranch"))?;
            bounded(
                &root,
                &strings(&["check-ref-format", "--branch", &name]),
                64 * 1024,
                None,
            )?;
            args.extend(["switch".into(), "--".into(), name]);
        }
        "tag" => {
            let name = request
                .name
                .ok_or_else(|| AppError::c("git.invalidBranch"))?;
            bounded(
                &root,
                &strings(&["check-ref-format", &format!("refs/tags/{name}")]),
                64 * 1024,
                None,
            )?;
            args.extend(["tag".into(), "--".into(), name, request.sha]);
        }
        "reset" => {
            let mode = request.mode.unwrap_or_else(|| "mixed".into());
            if !["soft", "mixed", "hard"].contains(&mode.as_str()) {
                return Err(AppError::c("git.invalidQuery"));
            }
            backup(&root, &request.expected_head)?;
            args.extend([
                "reset".into(),
                format!("--{mode}"),
                request.sha,
                "--".into(),
            ]);
        }
        "recover" => {
            let reference = recovery_ref(&root)?;
            let saved = bounded(
                &root,
                &strings(&["rev-parse", "--verify", &reference]),
                1024,
                None,
            )?;
            let saved = String::from_utf8_lossy(&saved).trim().to_owned();
            valid_sha(&saved)?;
            args.extend(["reset".into(), "--hard".into(), saved, "--".into()]);
        }
        "rebase" => {
            backup(&root, &request.expected_head)?;
            args.extend(["rebase".into(), "--rebase-merges".into(), request.sha]);
        }
        "revert" | "cherry-pick" => {
            args.push(request.action.clone());
            if request.action == "revert" {
                args.push("--no-edit".into());
            } else {
                args.extend(cherry_pick_options(
                    request.no_commit.unwrap_or(false),
                    request.include_source.unwrap_or(false),
                )?);
            }
            if parent_count > 1 {
                let mainline = request
                    .mainline
                    .filter(|parent| *parent > 0 && (*parent as usize) <= parent_count)
                    .ok_or_else(|| AppError::c("git.invalidQuery"))?;
                args.extend(["-m".into(), mainline.to_string()]);
            }
            args.extend(["--".into(), request.sha]);
        }
        _ => return Err(AppError::c("git.invalidQuery")),
    }
    let mut command = git::git_cmd(&root);
    let result = if matches!(
        request.action.as_str(),
        "merge" | "rebase" | "revert" | "cherry-pick"
    ) {
        run_history_mutation(
            &mut command,
            &root,
            &mut args,
            limits().operation_timeout_seconds,
        )
    } else {
        command.args(&args);
        run_mutation_timeout(
            &mut command,
            &root,
            &args,
            None,
            limits().operation_timeout_seconds,
        )
    }?;
    Ok(String::from_utf8_lossy(&result).into_owned())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RebaseEntry {
    pub sha: String,
    pub subject: String,
    pub parents: Vec<String>,
    pub time: i64,
    pub action: String,
    pub message: Option<String>,
    pub segment: usize,
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RebasePlan {
    pub root: String,
    pub gitdir: String,
    pub head: String,
    pub branch: String,
    pub base: String,
    pub entries: Vec<RebaseEntry>,
    pub order: Vec<String>,
}
#[tauri::command(async)]
pub fn git_rebase_plan(
    state: State<'_, AppState>,
    root: String,
    sha: String,
    limit: usize,
) -> AppResult<RebasePlan> {
    let path = state.authorize(&root)?;
    let root = path.to_string_lossy().into_owned();
    valid_sha(&sha)?;
    if limit == 0 || limit > limits().normal.rebase_commits {
        return Err(AppError::c("git.invalidQuery"));
    }
    let current = head(&root)?;
    guard(&path, Some(&current), false)?;
    if !git::run_text_with_timeout(&root, &["merge-base", "--is-ancestor", &sha, "HEAD"])?.0 {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    let parents = bounded(
        &root,
        &strings(&["show", "-s", "--format=%P", &sha, "--"]),
        16 * 1024,
        None,
    )?;
    let base = String::from_utf8_lossy(&parents)
        .split_whitespace()
        .next()
        .unwrap_or("")
        .to_owned();
    let mut args = strings(&[
        "log",
        "--reverse",
        "--topo-order",
        "--no-show-signature",
        "--format=%H%x00%P%x00%ct%x00%s%x00",
    ]);
    args.push(format!("--max-count={}", limit + 1));
    args.push(if base.is_empty() {
        "HEAD".into()
    } else {
        format!("{base}..HEAD")
    });
    args.push("--".into());
    let output = bounded(&root, &args, 512 * 1024, None)?;
    let text = String::from_utf8_lossy(&output);
    let mut entries = Vec::new();
    for parts in text.split('\0').collect::<Vec<_>>().chunks(4) {
        if parts.len() != 4 {
            continue;
        }
        entries.push(RebaseEntry {
            sha: parts[0].trim_start_matches('\n').into(),
            parents: parts[1].split_whitespace().map(String::from).collect(),
            time: parts[2].parse().unwrap_or(0),
            subject: parts[3].into(),
            action: "pick".into(),
            message: None,
            segment: 0,
        });
        if entries.len() > limit {
            return Err(AppError::c("git.rebaseRangeLimit"));
        }
    }
    let mut children = HashMap::<String, usize>::new();
    for entry in &entries {
        for parent in &entry.parents {
            *children.entry(parent.clone()).or_default() += 1;
        }
    }
    let mut segment = 0;
    for index in 0..entries.len() {
        let boundary = entries[index].parents.len() > 1
            || children.get(&entries[index].sha).copied().unwrap_or(0) > 1;
        if boundary
            || (index > 0 && entries[index].parents.first() != Some(&entries[index - 1].sha))
        {
            segment += 1;
        }
        entries[index].segment = segment;
        if boundary {
            segment += 1;
        }
    }
    let gitdir = git::run_text_with_timeout(&root, &["rev-parse", "--absolute-git-dir"])?
        .1
        .trim()
        .to_owned();
    let order = entries.iter().map(|entry| entry.sha.clone()).collect();
    Ok(RebasePlan {
        root,
        gitdir,
        head: current,
        branch: branch(&path.to_string_lossy())?,
        base,
        entries,
        order,
    })
}

#[tauri::command(async)]
pub fn git_rebase_message(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    sha: String,
) -> AppResult<String> {
    let root = state
        .authorize_window(window.label(), &root)?
        .to_string_lossy()
        .into_owned();
    valid_sha(&sha)?;
    let guard = read_job(&state, &window, &root, &request_id)?;
    let data = bounded(
        &root,
        &strings(&[
            "show",
            "--no-show-signature",
            "-s",
            "--format=%B",
            &sha,
            "--",
        ]),
        limits().rebase_message_bytes,
        Some(&guard.job.cancel),
    )?;
    Ok(String::from_utf8_lossy(&data).trim_end().to_owned())
}

fn command_quote(path: &Path) -> String {
    // Git executes editor commands through its POSIX shell on Windows as well.
    format!("'{}'", path.to_string_lossy().replace('\'', "'\\''"))
}

fn interactive_rebase_args(plan: &RebasePlan) -> Vec<String> {
    // The confirmed plan owns squash and branch scope. Config overrides also work on
    // older Git versions that do not recognize --no-update-refs.
    let mut args = strings(&[
        "-c",
        "rebase.abbreviateCommands=false",
        "-c",
        "rebase.autoSquash=false",
        "-c",
        "rebase.updateRefs=false",
        "-c",
        &format!("core.abbrev={}", plan.head.len()),
        "rebase",
        "-i",
        "--rebase-merges",
    ]);
    args.push(if plan.base.is_empty() {
        "--root".into()
    } else {
        plan.base.clone()
    });
    args
}

fn should_abort_unstarted_rebase(gitdir: &Path, error: &AppError) -> bool {
    !error.params.contains_key("failedHook")
        && gitdir.join("rebase-merge").exists()
        && std::fs::read_to_string(gitdir.join("rebase-merge/done"))
            .unwrap_or_default()
            .trim()
            .is_empty()
}

#[tauri::command(async)]
pub fn git_execute_rebase(
    state: State<'_, AppState>,
    root: String,
    plan: RebasePlan,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let path = state.authorize(&root)?;
    execute_rebase_plan(&path, plan)
}

const REBASE_RECOVERY_PLAN: &str = "rebase-merge/gitgt-rebase-plan.json";

struct InitialRebasePlan(PathBuf);
impl Drop for InitialRebasePlan {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn write_private_rebase_plan(path: &Path, data: &[u8]) -> AppResult<()> {
    if data.len() > limits().rebase_plan_bytes {
        return Err(AppError::c("git.outputLimit"));
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = options.open(path)?;
    if let Err(error) = output.write_all(data).and_then(|_| output.flush()) {
        drop(output);
        let _ = std::fs::remove_file(path);
        return Err(error.into());
    }
    Ok(())
}

fn execute_rebase_plan(path: &Path, mut plan: RebasePlan) -> AppResult<String> {
    let root = path.to_string_lossy().into_owned();
    clean(path, &plan.head)?;
    if branch(&root)? != plan.branch
        || plan.entries.is_empty()
        || plan.entries.len() > limits().normal.rebase_commits
    {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    if !plan.base.is_empty() {
        valid_sha(&plan.base)?;
    }
    let range = if plan.base.is_empty() {
        "HEAD".into()
    } else {
        format!("{}..HEAD", plan.base)
    };
    let data = bounded(
        &root,
        &strings(&["rev-list", "--reverse", "--topo-order", &range, "--"]),
        32 * 1024,
        None,
    )?;
    let order: Vec<_> = String::from_utf8_lossy(&data)
        .split_whitespace()
        .map(String::from)
        .collect();
    if order != plan.order {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    let expected: std::collections::HashSet<_> = String::from_utf8_lossy(&data)
        .split_whitespace()
        .map(String::from)
        .collect();
    let mut supplied = std::collections::HashSet::new();
    for entry in &mut plan.entries {
        valid_sha(&entry.sha)?;
        if !supplied.insert(entry.sha.clone())
            || !expected.contains(&entry.sha)
            || !["pick", "edit", "reword", "squash", "drop"].contains(&entry.action.as_str())
            || entry.message.as_ref().is_some_and(|message| {
                message.is_empty() || message.len() > limits().rebase_message_bytes
            })
        {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
        let canonical = bounded(
            &root,
            &strings(&["show", "-s", "--format=%P%x00%s", &entry.sha, "--"]),
            64 * 1024,
            None,
        )?;
        let canonical = String::from_utf8_lossy(&canonical);
        let (parents, subject) = canonical
            .split_once('\0')
            .ok_or_else(|| AppError::c("git.rebasePlanChanged"))?;
        if entry.parents
            != parents
                .split_whitespace()
                .map(String::from)
                .collect::<Vec<_>>()
        {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
        entry.subject = subject.trim_end().into();
        if entry.action == "reword" && entry.message.is_none() {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
        if entry.parents.len() > 1 && !["pick", "edit", "reword"].contains(&entry.action.as_str()) {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
    }
    if supplied != expected {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    backup(&root, &plan.head)?;
    plan.root = root.clone();
    plan.gitdir = git::run_text_with_timeout(&root, &["rev-parse", "--absolute-git-dir"])?
        .1
        .trim()
        .into();
    let gitdir = Path::new(&plan.gitdir);
    // Discard the previous format's marker only after validating that no operation is active.
    cleanup_rebase_plan(gitdir);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let file = gitdir.join(format!("gitgt-rebase-{}-{stamp}.json", std::process::id()));
    let data = serde_json::to_vec(&plan).map_err(|_| AppError::c("git.rebasePlanChanged"))?;
    write_private_rebase_plan(&file, &data)?;
    let initial_plan = InitialRebasePlan(file);
    let executable = command_quote(&std::env::current_exe()?);
    let mut args = interactive_rebase_args(&plan);
    let mut command = git::git_cmd(&root);
    command
        .env("GITGT_GIT_PLAN", &initial_plan.0)
        .env(
            "GIT_SEQUENCE_EDITOR",
            format!("{executable} --gitgt-git-sequence-editor"),
        )
        .env(
            "GIT_EDITOR",
            format!("{executable} --gitgt-git-message-editor"),
        );
    // Keep the command transcript literal while distinguishing a message-only rewrite.
    let command = if is_message_only_rebase(&plan) {
        StreamCommand::Reword(&mut command)
    } else {
        StreamCommand::from(&mut command)
    };
    let result = run_history_mutation(
        command,
        &root,
        &mut args,
        limits().operation_timeout_seconds,
    );
    if result
        .as_ref()
        .err()
        .is_some_and(|error| should_abort_unstarted_rebase(Path::new(&plan.gitdir), error))
    {
        let _ = bounded(&root, &strings(&["rebase", "--abort"]), 64 * 1024, None);
    }
    cleanup_rebase_plan(Path::new(&plan.gitdir));
    result.map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
}

fn is_message_only_rebase(plan: &RebasePlan) -> bool {
    plan.entries.iter().map(|entry| &entry.sha).eq(&plan.order)
        && plan.entries.iter().any(|entry| entry.action == "reword")
        && plan
            .entries
            .iter()
            .all(|entry| matches!(entry.action.as_str(), "pick" | "reword"))
}

fn legacy_plan_file(gitdir: &Path) -> AppResult<Option<std::path::PathBuf>> {
    let marker = gitdir.join("gitgt-rebase-plan");
    if !marker.exists() {
        return Ok(None);
    }
    if std::fs::metadata(&marker)?.len() > 256 {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    let name = std::fs::read_to_string(marker)?;
    if !name.starts_with("gitgt-rebase-") || !name.ends_with(".json") || name.contains(['/', '\\'])
    {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    let file = gitdir.join(name);
    if std::fs::metadata(&file)?.len() > 2 * 1024 * 1024 {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    Ok(Some(file))
}
pub(super) fn configure_rebase_editor(
    command: &mut std::process::Command,
    gitdir: &Path,
) -> AppResult<()> {
    if !gitdir.join("rebase-merge").is_dir() {
        return Ok(());
    }
    let state_plan = gitdir.join(REBASE_RECOVERY_PLAN);
    let file = if state_plan.is_file() {
        Some(state_plan)
    } else if let Some(legacy) = legacy_plan_file(gitdir)? {
        // Previous releases kept the recovery marker outside Git's rebase directory. Only
        // recover a legacy plan whose original head and branch still identify this operation.
        let plan: RebasePlan = serde_json::from_slice(&std::fs::read(&legacy)?)
            .map_err(|_| AppError::c("git.rebasePlanChanged"))?;
        let state = gitdir.join("rebase-merge");
        let orig_head = std::fs::read_to_string(state.join("orig-head")).unwrap_or_default();
        let head_name = std::fs::read_to_string(state.join("head-name")).unwrap_or_default();
        if orig_head.trim() == plan.head
            && head_name.trim() == format!("refs/heads/{}", plan.branch)
        {
            Some(legacy)
        } else {
            None
        }
    } else {
        None
    };
    if let Some(file) = file {
        command
            .args(["-c", "rebase.abbreviateCommands=false"])
            .env("GITGT_GIT_PLAN", file)
            .env(
                "GIT_EDITOR",
                format!(
                    "{} --gitgt-git-message-editor",
                    command_quote(&std::env::current_exe()?)
                ),
            );
    }
    Ok(())
}
pub(super) fn cleanup_rebase_plan(gitdir: &Path) {
    if gitdir.join("rebase-merge").exists() || gitdir.join("rebase-apply").exists() {
        return;
    }
    if let Ok(Some(file)) = legacy_plan_file(gitdir) {
        let _ = std::fs::remove_file(file);
    }
    let _ = std::fs::remove_file(gitdir.join("gitgt-rebase-plan"));
}
/// Validate against Git's actual merge-control segments before applying any commit.
fn transform_todo(original: &str, plan: &RebasePlan) -> AppResult<String> {
    let entries: HashMap<_, _> = plan
        .entries
        .iter()
        .enumerate()
        .map(|(rank, entry)| (entry.sha.clone(), (rank, entry)))
        .collect();
    let mut membership = HashMap::<String, usize>::new();
    let mut group = 0;
    for line in original.lines() {
        let fields: Vec<_> = line.split_whitespace().collect();
        let sha = if fields.first() == Some(&"pick") {
            fields.get(1)
        } else if fields.first() == Some(&"merge") {
            fields.get(2)
        } else {
            None
        };
        if let Some(sha) = sha {
            if let Some((_, entry)) = entries
                .values()
                .find(|(_, entry)| entry.sha.starts_with(*sha))
            {
                membership.insert(entry.sha.clone(), group);
            }
        }
        if fields.first() != Some(&"pick") {
            group += 1;
        }
    }
    for (before, after) in plan.order.iter().zip(&plan.entries) {
        if membership.get(before) != membership.get(&after.sha) {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
    }
    let mut transformed = Vec::new();
    let mut picks: Vec<(usize, String)> = Vec::new();
    let flush = |picks: &mut Vec<(usize, String)>, output: &mut Vec<String>| -> AppResult<()> {
        picks.sort_by_key(|(rank, _)| *rank);
        output.extend(picks.drain(..).map(|(_, line)| line));
        Ok(())
    };
    for line in original.lines() {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.first() == Some(&"pick") && fields.len() >= 2 {
            let (rank, entry) = entries
                .values()
                .find(|(_, entry)| entry.sha.starts_with(fields[1]))
                .ok_or_else(|| AppError::c("git.rebasePlanChanged"))?;
            // Only the action changes. The subject stays Git-generated, so client text cannot inject commands.
            picks.push((*rank, line.replacen("pick", &entry.action, 1)));
            continue;
        }
        flush(&mut picks, &mut transformed)?;
        if fields.first() == Some(&"merge") {
            let entry = fields
                .get(2)
                .and_then(|sha| {
                    entries
                        .values()
                        .find(|(_, entry)| entry.sha.starts_with(*sha))
                })
                .map(|(_, entry)| *entry);
            if let Some(entry) = entry {
                if entry.action == "reword" {
                    transformed.push(line.replacen("-C", "-c", 1));
                    continue;
                }
                transformed.push(line.into());
                if entry.action == "edit" {
                    transformed.push("break".into());
                }
                continue;
            }
        }
        transformed.push(line.into());
    }
    flush(&mut picks, &mut transformed)?;
    for (index, line) in transformed.iter().enumerate() {
        if line.starts_with("squash ")
            && (index == 0
                || !["pick ", "reword ", "edit ", "squash "]
                    .iter()
                    .any(|prefix| transformed[index - 1].starts_with(prefix)))
        {
            return Err(AppError::c("git.rebasePlanChanged"));
        }
    }
    Ok(transformed.join("\n") + "\n")
}

/// Small CLI helper used only by Git; handled before Tauri initializes a window.
pub fn editor_helper() -> Option<i32> {
    let args: Vec<_> = std::env::args_os().collect();
    let mode = args.get(1)?.to_string_lossy();
    if !["--gitgt-git-sequence-editor", "--gitgt-git-message-editor"].contains(&mode.as_ref()) {
        return None;
    }
    let result = (|| -> AppResult<()> {
        let file = std::env::var_os("GITGT_GIT_PLAN")
            .ok_or_else(|| AppError::c("git.rebasePlanChanged"))?;
        let target = Path::new(
            args.get(2)
                .ok_or_else(|| AppError::c("git.rebasePlanChanged"))?,
        );
        apply_editor(Path::new(&file), target, &mode)
    })();
    if let Err(error) = result {
        eprintln!("{error}");
        Some(1)
    } else {
        Some(0)
    }
}

fn apply_editor(file: &Path, target: &Path, mode: &str) -> AppResult<()> {
    if std::fs::metadata(file)?.len() > limits().rebase_plan_bytes as u64 {
        return Err(AppError::c("git.outputLimit"));
    }
    let plan: RebasePlan = serde_json::from_slice(&std::fs::read(file)?)
        .map_err(|_| AppError::c("git.rebasePlanChanged"))?;

    let canonical = crate::paths::canon(target)?;
    let gitdir = crate::paths::canon(Path::new(&plan.gitdir))?;
    if !crate::paths::is_inside(&gitdir, &canonical) {
        return Err(AppError::c("git.rebasePlanChanged"));
    }
    if mode == "--gitgt-git-message-editor" {
        let done = std::fs::read_to_string(gitdir.join("rebase-merge/done"))?;
        let command = done
            .lines()
            .rev()
            .find(|line| !line.starts_with('#') && !line.trim().is_empty())
            .unwrap_or("");
        let fields: Vec<_> = command.split_whitespace().collect();
        let token = if fields.first() == Some(&"merge") {
            fields.get(2)
        } else {
            fields.get(1)
        };
        if let Some(token) = token
            .filter(|token| token.len() >= 4 && token.bytes().all(|byte| byte.is_ascii_hexdigit()))
        {
            let matches: Vec<_> = plan
                .entries
                .iter()
                .filter(|entry| entry.sha.starts_with(*token))
                .collect();
            if matches.len() != 1 {
                return Err(AppError::c("git.rebasePlanChanged"));
            }
            if matches[0].action == "reword" || matches[0].action == "squash" {
                if let Some(message) = &matches[0].message {
                    std::fs::write(target, message)?;
                }
            }
        }
        return Ok(());
    }
    let original = std::fs::read_to_string(target)?;
    let updated = transform_todo(&original, &plan)?;
    // Git owns the lifetime of this directory, including an external --abort or --continue.
    // Store recovery data before changing the todo so a stopped replay can reopen safely.
    let recovery = gitdir.join(REBASE_RECOVERY_PLAN);
    let data = serde_json::to_vec(&plan).map_err(|_| AppError::c("git.rebasePlanChanged"))?;
    write_private_rebase_plan(&recovery, &data)?;
    std::fs::write(target, updated)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interactive_rebase_keeps_hook_blocked_state_for_explicit_recovery() {
        let gitdir =
            std::env::temp_dir().join(format!("gitgt-rebase-recovery-{}", uuid::Uuid::new_v4()));
        let rebase = gitdir.join("rebase-merge");
        std::fs::create_dir_all(&rebase).unwrap();
        let done = rebase.join("done");
        std::fs::write(&done, "").unwrap();

        let ordinary_error = AppError::new("sequence editor failed");
        assert!(should_abort_unstarted_rebase(&gitdir, &ordinary_error));

        let mut hook_error = AppError::new("custom commit hook rejected this commit");
        hook_error.params.insert("failedHook", "true".to_owned());
        assert!(!should_abort_unstarted_rebase(&gitdir, &hook_error));

        std::fs::write(&done, "reword abc123 message\n").unwrap();
        assert!(!should_abort_unstarted_rebase(&gitdir, &ordinary_error));
        std::fs::remove_dir_all(gitdir).unwrap();
    }

    #[test]
    fn recovery_plan_is_scoped_to_git_rebase_state_and_external_abort() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        let base = repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("file", "topic\n");
        let topic = repo.commit("topic");
        repo.git(&["switch", "main"]);
        repo.write("file", "main\n");
        repo.commit("main");
        repo.git(&["switch", "topic"]);
        let gitdir = repo.root.join(".git");
        let start = || {
            let (ok, _) = git::run_text(repo.path(), &["rebase", "main"]).unwrap();
            assert!(!ok && gitdir.join("rebase-merge").is_dir());
        };
        start();
        let plan = RebasePlan {
            root: repo.path().into(),
            gitdir: gitdir.to_string_lossy().into_owned(),
            head: topic.clone(),
            branch: "topic".into(),
            base,
            order: vec![topic.clone()],
            entries: vec![RebaseEntry {
                sha: topic.clone(),
                subject: "topic".into(),
                parents: vec![],
                time: 0,
                action: "reword".into(),
                message: Some("updated".into()),
                segment: 0,
            }],
        };
        let initial_path = gitdir.join("gitgt-rebase-test-initial.json");
        write_private_rebase_plan(&initial_path, &serde_json::to_vec(&plan).unwrap()).unwrap();
        let initial = InitialRebasePlan(initial_path.clone());
        let todo = gitdir.join("rebase-merge/gitgt-test-todo");
        std::fs::write(&todo, format!("pick {topic} topic\n")).unwrap();
        apply_editor(&initial.0, &todo, "--gitgt-git-sequence-editor").unwrap();
        drop(initial);
        assert!(!initial_path.exists());
        let recovery = gitdir.join(REBASE_RECOVERY_PLAN);
        assert!(recovery.is_file());
        let mut command = git::git_cmd(repo.path());
        configure_rebase_editor(&mut command, &gitdir).unwrap();
        assert!(command
            .get_envs()
            .any(|(key, value)| key == "GITGT_GIT_PLAN" && value == Some(recovery.as_os_str())));
        repo.git(&["rebase", "--abort"]);
        assert!(!recovery.exists());
        start();
        let mut command = git::git_cmd(repo.path());
        configure_rebase_editor(&mut command, &gitdir).unwrap();
        assert!(!command.get_envs().any(|(key, _)| key == "GITGT_GIT_PLAN"));
        repo.git(&["rebase", "--abort"]);
    }

    #[test]
    fn cherry_pick_source_footer_and_no_commit_follow_git_semantics() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        repo.git(&["switch", "-c", "feature"]);
        repo.write("b", "feature");
        let source = repo.commit("feature");
        repo.git(&["switch", "main"]);
        let mut args = vec!["cherry-pick".to_owned()];
        args.extend(super::cherry_pick_options(false, true).unwrap());
        args.push(source.clone());
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert!(repo.git(&["log", "-1", "--format=%B"]).contains(&source));
        repo.git(&["reset", "--hard", &base]);
        let mut args = vec!["cherry-pick".to_owned()];
        args.extend(super::cherry_pick_options(true, false).unwrap());
        args.push(source);
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), base);
        assert!(!repo.git(&["diff", "--cached", "--name-only"]).is_empty());
        assert!(super::cherry_pick_options(true, true).is_err());
    }
    #[test]
    fn history_checkout_discovers_remote_tips_and_creates_a_named_tracking_branch() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let sha = repo.commit("base");
        repo.git(&["remote", "add", "origin", repo.path()]);
        repo.git(&["update-ref", "refs/remotes/origin/review", &sha]);
        repo.git(&[
            "symbolic-ref",
            "refs/remotes/origin/HEAD",
            "refs/remotes/origin/review",
        ]);
        let targets = checkout_targets(repo.path(), &sha, None).unwrap();
        assert!(targets
            .iter()
            .any(|target| target.kind == "local" && target.name == "main"));
        assert!(targets
            .iter()
            .any(|target| target.kind == "remote" && target.name == "origin/review"));
        assert!(!targets.iter().any(|target| target.name == "origin/HEAD"));
        let source = super::super::git_ui::BranchTarget {
            name: "origin/review".into(),
            kind: "remote".into(),
        };
        let args = remote_checkout_args(repo.path(), &sha, "custom-review", &source).unwrap();
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert_eq!(branch(repo.path()).unwrap(), "custom-review");
        assert_eq!(
            repo.git(&["rev-parse", "--abbrev-ref", "@{upstream}"])
                .trim(),
            "origin/review"
        );
        assert!(remote_checkout_args(repo.path(), &sha, "--unsafe", &source).is_err());
        repo.write("a", "later");
        let later = repo.commit("later");
        repo.git(&["update-ref", "refs/remotes/origin/review", &later]);
        assert!(remote_checkout_args(repo.path(), &sha, "another-review", &source).is_err());
    }
    #[test]
    fn branch_actions_preserve_local_changes_and_defer_overwrite_checks_to_git() {
        use super::super::git_test_repo::TestRepo;

        for (action, switches) in [
            ("branch", false),
            ("branch", true),
            ("checkout-as", true),
            ("checkout", true),
            ("return", true),
        ] {
            for (same_head, edited_file) in
                [(true, "changed"), (false, "shared"), (false, "changed")]
            {
                let repo = TestRepo::new();
                repo.write("changed", "base\n");
                repo.write("shared", "base\n");
                let base = repo.commit("base");
                repo.write("changed", "later\n");
                let tip = repo.commit("later");
                let target = if same_head { &tip } else { &base };
                let existing_branch = matches!(action, "checkout" | "return");
                if existing_branch {
                    repo.git(&["branch", "review", target]);
                }
                repo.write(edited_file, "staged draft\n");
                repo.git(&["add", "--", edited_file]);
                repo.write(edited_file, "unstaged draft\n");
                repo.write("untracked", "new draft\n");
                let status = repo.git(&["status", "--porcelain"]);

                let result = execute_history_action(
                    &repo.root,
                    HistoryAction {
                        action: action.into(),
                        sha: target.clone(),
                        expected_head: tip.clone(),
                        name: Some("review".into()),
                        checkout: Some(switches),
                        mode: None,
                        mainline: None,
                        identity: None,
                        source: None,
                        no_commit: None,
                        include_source: None,
                    },
                );

                let blocked = switches && !same_head && edited_file == "changed";
                if blocked {
                    let error = result.unwrap_err();
                    assert!(error.params.contains_key("exitCode"), "{error}");
                } else {
                    result.unwrap();
                }
                let expected_branch = if switches && !blocked {
                    "review"
                } else {
                    "main"
                };
                assert_eq!(branch(repo.path()).unwrap(), expected_branch);
                if blocked && !existing_branch {
                    assert!(repo.git(&["branch", "--list", "review"]).is_empty());
                } else {
                    assert_eq!(repo.git(&["rev-parse", "refs/heads/review"]).trim(), target);
                }
                assert_eq!(repo.git(&["status", "--porcelain"]), status);
                assert_eq!(
                    repo.git(&["show", &format!(":{edited_file}")]),
                    "staged draft\n"
                );
                assert_eq!(
                    std::fs::read_to_string(repo.root.join(edited_file)).unwrap(),
                    "unstaged draft\n"
                );
                assert_eq!(
                    std::fs::read_to_string(repo.root.join("untracked")).unwrap(),
                    "new draft\n"
                );
            }
        }
    }

    #[test]
    fn checkout_ignores_unrelated_old_head_but_preserves_target_and_rewrite_guards() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        repo.git(&["branch", "review"]);
        repo.write("a", "later");
        let later = repo.commit("later");
        let request = |action: &str, sha: &str, expected: &str| HistoryAction {
            action: action.into(),
            sha: sha.into(),
            expected_head: expected.into(),
            name: Some("review".into()),
            mode: Some("hard".into()),
            mainline: None,
            identity: None,
            checkout: None,
            source: None,
            no_commit: None,
            include_source: None,
        };
        execute_history_action(&repo.root, request("checkout", &base, &base)).unwrap();
        assert_eq!(branch(repo.path()).unwrap(), "review");
        assert_eq!(
            execute_history_action(&repo.root, request("reset", &later, &later))
                .unwrap_err()
                .code,
            "git.graphChanged"
        );
        repo.git(&["switch", "main"]);
        repo.git(&["update-ref", "refs/heads/review", &later]);
        assert_eq!(
            execute_history_action(&repo.root, request("checkout", &base, &later))
                .unwrap_err()
                .code,
            "git.graphChanged"
        );
    }

    #[test]
    fn checkout_prefers_the_confirmed_local_branch_and_rejects_moved_refs() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        let args = history_branch_args(repo.path(), &base, "review", false).unwrap();
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert_eq!(branch(repo.path()).unwrap(), "main");
        let args = checkout_args(repo.path(), &base, Some("review")).unwrap();
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert_eq!(branch(repo.path()).unwrap(), "review");
        repo.write("a", "later");
        repo.commit("later");
        assert!(checkout_args(repo.path(), &base, Some("review")).is_err());
        let args = checkout_args(repo.path(), &base, None).unwrap();
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert!(branch(repo.path()).is_err());
        assert!(history_branch_args(repo.path(), &base, "--bad", true).is_err());
    }

    #[test]
    fn history_checkout_rejects_a_branch_checked_out_in_a_linked_worktree() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "base\n");
        let sha = repo.commit("base");
        repo.git(&["branch", "occupied"]);
        let linked = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-history-checkout-{}", uuid::Uuid::new_v4()));
        repo.git(&["worktree", "add", linked.to_str().unwrap(), "occupied"]);

        assert_eq!(
            checkout_args(repo.path(), &sha, Some("occupied"))
                .unwrap_err()
                .code,
            "git.branchInUse"
        );
        repo.git(&["worktree", "remove", linked.to_str().unwrap()]);
    }

    #[test]
    fn reset_primary_aborts_conflicts_discards_tracked_changes_and_keeps_untracked() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["switch", "-c", "feature"]);
        repo.write("a", "feature");
        repo.commit("feature");
        repo.git(&["switch", "main"]);
        repo.write("a", "main");
        repo.commit("main");
        repo.git(&["switch", "feature"]);
        assert!(!git::run_text(repo.path(), &["merge", "main"]).unwrap().0);
        repo.write("keep.txt", "untracked");
        let preview = return_preview(repo.path(), Some("main")).unwrap();
        execute_return_reset(repo.path(), &preview).unwrap();
        assert_eq!(branch(repo.path()).unwrap(), "main");
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "main"
        );
        assert!(repo.root.join("keep.txt").is_file());
        assert!(git::read_status(&repo.root).unwrap().operation.is_none());
        repo.write("a", "staged");
        repo.git(&["add", "a"]);
        repo.write("a", "unstaged");
        let preview = return_preview(repo.path(), Some("main")).unwrap();
        repo.write("a", "changed after confirmation");
        assert!(execute_return_reset(repo.path(), &preview).is_err());
        execute_return_reset(
            repo.path(),
            &return_preview(repo.path(), Some("main")).unwrap(),
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "main"
        );
        assert!(repo.root.join("keep.txt").is_file());
    }
    #[test]
    fn reset_protects_replacements_at_the_intermediate_head_before_switching() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "original");
        repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("draft", "tracked");
        repo.commit("new file");
        repo.git(&["rm", "--cached", "draft"]);
        repo.write("draft", "untracked replacement");
        repo.write("base", "edits");
        let plan = return_preview(repo.path(), Some("main")).unwrap();
        assert_eq!(
            execute_return_reset(repo.path(), &plan).unwrap_err().code,
            "git.branchDirty"
        );
        assert_eq!(
            std::fs::read_to_string(repo.root.join("draft")).unwrap(),
            "untracked replacement"
        );
        assert_eq!(
            std::fs::read_to_string(repo.root.join("base")).unwrap(),
            "edits"
        );
        assert_eq!(branch(repo.path()).unwrap(), "topic");
        execute_return_reset_with_untracked(repo.path(), &plan, true).unwrap();
        assert_eq!(branch(repo.path()).unwrap(), "main");
        assert!(!repo.root.join("draft").exists());
    }

    #[test]
    fn reset_rejects_ignored_file_and_directory_collisions_in_both_modes() {
        for directory in [false, true] {
            let repo = super::super::git_test_repo::TestRepo::new();
            repo.write("item", "tracked");
            repo.commit("base");
            repo.git(&["rm", "item"]);
            repo.write(".gitignore", "item\n");
            let replacement = if directory {
                std::fs::create_dir(repo.root.join("item")).unwrap();
                "item/local"
            } else {
                "item"
            };
            repo.write(replacement, "ignored");
            let plan = return_preview(repo.path(), None).unwrap();
            for clean in [false, true] {
                assert_eq!(
                    execute_return_reset_with_untracked(repo.path(), &plan, clean)
                        .unwrap_err()
                        .code,
                    "git.branchDirty"
                );
                assert_eq!(
                    std::fs::read_to_string(repo.root.join(replacement)).unwrap(),
                    "ignored"
                );
            }
        }
    }

    #[test]
    fn reset_checks_case_folded_ancestors_but_allows_unrelated_siblings() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "original");
        repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        std::fs::create_dir(repo.root.join("docs")).unwrap();
        repo.write("docs/item", "tracked");
        repo.commit("nested file");
        repo.git(&["switch", "main"]);
        repo.git(&["config", "core.ignorecase", "true"]);
        repo.write("DOCS", "untracked");
        let preview = || return_preview(repo.path(), Some("topic")).unwrap();
        assert_eq!(
            execute_return_reset(repo.path(), &preview())
                .unwrap_err()
                .code,
            "git.branchDirty"
        );
        std::fs::remove_file(repo.root.join("DOCS")).unwrap();
        std::fs::create_dir(repo.root.join("docs")).unwrap();
        repo.write("docs/item-extra", "other");
        repo.write(".gitignore", "docs/\n");
        execute_return_reset(repo.path(), &preview()).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("docs/item-extra")).unwrap(),
            "other"
        );
        assert_eq!(
            std::fs::read_to_string(repo.root.join("docs/item")).unwrap(),
            "tracked"
        );
    }

    #[test]
    fn reset_return_uses_confirmed_branch_and_protects_untracked_collisions() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["branch", "-m", "master"]);
        assert_eq!(
            return_preview(repo.path(), Some("master")).unwrap().branch,
            "master"
        );
        repo.git(&["switch", "-c", "other"]);
        let other = head(repo.path()).unwrap();
        repo.git(&["switch", "master"]);
        repo.write("collision", "tracked");
        repo.commit("target");
        repo.git(&["switch", "other"]);
        repo.write("collision", "keep");
        repo.write("a", "dirty");
        assert!(execute_return_reset(
            repo.path(),
            &return_preview(repo.path(), Some("master")).unwrap()
        )
        .is_err());
        assert_eq!(head(repo.path()).unwrap(), other);
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "dirty"
        );
        repo.git(&["branch", "-D", "master"]);
        assert_eq!(
            return_preview(repo.path(), Some("master"))
                .unwrap_err()
                .code,
            "git.noReturnBranch"
        );
    }
    #[test]
    fn history_merge_retains_git_merge_options() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["switch", "-c", "feature"]);
        repo.write("feature", "new");
        let target = repo.commit("feature");
        repo.git(&["switch", "main"]);
        repo.git(&["config", "merge.ff", "false"]);
        repo.git(&["config", "merge.log", "false"]);
        let args = history_merge_args(repo.path(), &target).unwrap();
        assert!(!args.iter().any(|arg| arg == "--log"));
        repo.git(&args.iter().map(String::as_str).collect::<Vec<_>>());
        assert!(
            repo.git(&["show", "-s", "--format=%P", "HEAD"])
                .split_whitespace()
                .count()
                == 2
        );
    }
    #[cfg(unix)]
    #[test]
    fn history_commit_actions_bypass_hooks_without_persisting_the_override() {
        use std::os::unix::fs::PermissionsExt;

        for action in ["merge", "rebase", "revert", "cherry-pick"] {
            let repo = super::super::git_test_repo::TestRepo::new();
            repo.write("base", "base\n");
            repo.commit("base");
            repo.git(&["switch", "-c", "topic"]);
            repo.write("topic", "topic\n");
            let topic = repo.commit("topic");
            repo.git(&["switch", "main"]);
            repo.write("main", "main\n");
            let expected_head = repo.commit("main");

            let hooks = repo.root.join(".git/no-hooks");
            std::fs::create_dir_all(&hooks).unwrap();
            let script = "#!/bin/sh\nprintf x >> .git/no-hooks/hook-count\nexit 1\n";
            for name in [
                "pre-rebase",
                "pre-commit",
                "prepare-commit-msg",
                "commit-msg",
                "pre-merge-commit",
            ] {
                let path = hooks.join(name);
                std::fs::write(&path, script).unwrap();
                std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
            }

            let result = execute_history_action(
                &repo.root,
                HistoryAction {
                    action: action.into(),
                    sha: if action == "revert" {
                        expected_head.clone()
                    } else {
                        topic.clone()
                    },
                    expected_head: expected_head.clone(),
                    name: None,
                    mode: None,
                    mainline: None,
                    identity: None,
                    checkout: None,
                    source: None,
                    no_commit: None,
                    include_source: None,
                },
            );
            assert!(result.is_ok(), "{action}: {result:?}");
            assert!(git::read_status(&repo.root).unwrap().operation.is_none());
            assert!(!repo.root.join(".git/no-hooks/hook-count").exists());
            assert_eq!(
                repo.git(&["config", "--get", "core.hooksPath"]).trim(),
                ".git/no-hooks"
            );
        }
    }
    #[test]
    fn todo_subjects_cannot_inject_commands_or_ignore_cross_segment_moves() {
        let entries = (1..=3)
            .map(|i| RebaseEntry {
                sha: format!("{i:x}").repeat(40),
                subject: "unsafe\nexec touch injected".into(),
                parents: vec![],
                time: 0,
                action: "pick".into(),
                message: None,
                segment: 0,
            })
            .collect::<Vec<_>>();
        let mut plan = RebasePlan {
            root: String::new(),
            gitdir: String::new(),
            head: String::new(),
            branch: String::new(),
            base: String::new(),
            order: entries.iter().map(|entry| entry.sha.clone()).collect(),
            entries,
        };
        let original = "pick 1111111 first\npick 2222222 second\nlabel boundary\nreset boundary\npick 3333333 third\n";
        let safe = transform_todo(original, &plan).unwrap();
        assert!(!safe.contains("exec"));
        plan.entries.swap(0, 1);
        let reordered = transform_todo(original, &plan).unwrap();
        assert!(reordered.starts_with("pick 2222222 second\npick 1111111 first"));
        plan.entries.swap(0, 2);
        assert!(transform_todo(original, &plan).is_err());
    }
    #[test]
    fn squash_message_editor_preserves_the_portable_user_edit() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let gitdir = repo.root.join(".git");
        let sha = "a".repeat(40);
        let message =
            "Release (+1 squashed commits)\n\nSquashed commits:\n[bbbbbbbbbb] 修复历史顺序";
        let plan = RebasePlan {
            root: repo.path().into(),
            gitdir: gitdir.to_string_lossy().into_owned(),
            head: sha.clone(),
            branch: "main".into(),
            base: String::new(),
            order: vec![sha.clone()],
            entries: vec![RebaseEntry {
                sha: sha.clone(),
                subject: "Release".into(),
                parents: vec![],
                time: 0,
                action: "squash".into(),
                message: Some(message.into()),
                segment: 0,
            }],
        };
        let plan_file = gitdir.join("gitgt-rebase-test.json");
        std::fs::write(&plan_file, serde_json::to_vec(&plan).unwrap()).unwrap();
        std::fs::create_dir_all(gitdir.join("rebase-merge")).unwrap();
        std::fs::write(
            gitdir.join("rebase-merge/done"),
            format!("pick {} base\nsquash {} combined\n", &sha[..8], &sha[..8]),
        )
        .unwrap();
        let target = gitdir.join("SQUASH_MSG");
        std::fs::write(&target, "Git-generated default").unwrap();

        apply_editor(&plan_file, &target, "--gitgt-git-message-editor").unwrap();

        assert_eq!(std::fs::read_to_string(target).unwrap(), message);
    }
    #[test]
    fn subprocess_editor() {
        // Invoked by Git from a child test process; no process-wide environment mutation.
        let Some(mode) = std::env::var_os("GITGT_GIT_TEST_EDITOR") else {
            return;
        };
        apply_editor(
            Path::new(&std::env::var_os("GITGT_GIT_PLAN").unwrap()),
            Path::new(&std::env::var_os("GITGT_GIT_TEST_TARGET").unwrap()),
            &mode.to_string_lossy(),
        )
        .unwrap();
    }
    #[test]
    fn real_interactive_rebase_rewords_and_preserves_merge_structure() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        repo.git(&["checkout", "-qb", "feature"]);
        repo.write("feature", "feature");
        repo.commit("feature");
        repo.git(&["commit", "--amend", "--no-edit", "--date=@1700000000 +0000"]);
        let feature = head(repo.path()).unwrap();
        repo.write("feature", "fixup content");
        let unsquashed = repo.commit("fixup! feature");
        repo.git(&["checkout", "-q", "main"]);
        repo.write("main", "main");
        let main = repo.commit("main");
        repo.write("followup", "followup");
        let followup = repo.commit("followup");
        repo.git(&["merge", "--no-ff", "--no-edit", "feature"]);
        let merge = head(repo.path()).unwrap();
        let gitdir = repo.root.join(".git");
        let entries = vec![
            RebaseEntry {
                sha: main.clone(),
                subject: "main".into(),
                parents: vec![base.clone()],
                time: 0,
                action: "pick".into(),
                message: None,
                segment: 0,
            },
            RebaseEntry {
                sha: followup,
                subject: "followup".into(),
                parents: vec![main],
                time: 0,
                action: "pick".into(),
                message: None,
                segment: 0,
            },
            RebaseEntry {
                sha: feature.clone(),
                subject: "feature".into(),
                parents: vec![base.clone()],
                time: 0,
                action: "reword".into(),
                message: Some("feature renamed\n\nFull body preserved.\n\nSigned-off-by: Test User <test@example.invalid>".into()),
                segment: 1,
            },
            RebaseEntry {
                sha: unsquashed.clone(),
                subject: "fixup! feature".into(),
                parents: vec![feature.clone()],
                time: 0,
                action: "pick".into(),
                message: None,
                segment: 1,
            },
            RebaseEntry {
                sha: merge.clone(),
                subject: "merge".into(),
                parents: vec![],
                time: 0,
                action: "pick".into(),
                message: None,
                segment: 2,
            },
        ];
        let mut plan = RebasePlan {
            root: repo.path().into(),
            gitdir: gitdir.to_string_lossy().into_owned(),
            head: merge,
            branch: "main".into(),
            base: base.clone(),
            order: entries.iter().map(|entry| entry.sha.clone()).collect(),
            entries,
        };
        assert!(is_message_only_rebase(&plan));
        plan.entries.swap(0, 1);
        assert!(!is_message_only_rebase(&plan));
        plan.entries.swap(0, 1);
        plan.entries[0].action = "edit".into();
        assert!(!is_message_only_rebase(&plan));
        plan.entries[0].action = "pick".into();
        plan.entries[1].action = "squash".into();
        plan.entries[1].message = Some("Explicit squash".into());
        assert!(!is_message_only_rebase(&plan));
        repo.git(&["config", "user.name", "History Editor"]);
        repo.git(&["config", "user.email", "editor@example.invalid"]);
        repo.git(&["config", "rebase.autoSquash", "true"]);
        repo.git(&["config", "rebase.updateRefs", "true"]);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let hooks = gitdir.join("no-hooks");
            std::fs::create_dir_all(&hooks).unwrap();
            let hook = "#!/bin/sh\nprintf x >> .git/no-hooks/hook-count\nexit 1\n";
            for name in ["pre-rebase", "pre-commit", "commit-msg", "post-rewrite"] {
                let path = hooks.join(name);
                std::fs::write(&path, hook).unwrap();
                std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
            }
            repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);
        }
        let file = gitdir.join("plan.json");
        std::fs::write(&file, serde_json::to_vec(&plan).unwrap()).unwrap();
        let executable = command_quote(&std::env::current_exe().unwrap());
        for (name, mode) in [
            ("sequence.sh", "--gitgt-git-sequence-editor"),
            ("message.sh", "--gitgt-git-message-editor"),
        ] {
            let script = gitdir.join(name);
            let plan_arg = command_quote(&file);
            std::fs::write(
                &script,
                format!("#!/bin/sh\nGITGT_GIT_TEST_TARGET=\"$1\" GITGT_GIT_PLAN={plan_arg} GITGT_GIT_TEST_EDITOR='{mode}' {executable} --exact commands::git_graph_actions::tests::subprocess_editor --nocapture\n"),
            )
            .unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o700)).unwrap();
            }
        }
        let mut args = interactive_rebase_args(&plan);
        let mut command = git::git_cmd(repo.path());
        command
            .env("GITGT_GIT_PLAN", &file)
            .env(
                "GIT_SEQUENCE_EDITOR",
                command_quote(&gitdir.join("sequence.sh")),
            )
            .env("GIT_EDITOR", command_quote(&gitdir.join("message.sh")));
        run_history_mutation(&mut command, repo.path(), &mut args, 30).unwrap();
        assert_eq!(
            repo.git(&["show", "-s", "--format=%P", "HEAD"])
                .split_whitespace()
                .count(),
            2
        );
        assert!(repo
            .git(&["log", "--format=%B"])
            .contains("feature renamed\n\nFull body preserved.\n\nSigned-off-by: Test User <test@example.invalid>"));
        assert_eq!(
            repo.git(&["show", "-s", "--format=%s", "HEAD^2"]).trim(),
            "fixup! feature"
        );
        assert_eq!(
            repo.git(&["show", "-s", "--format=%s", "HEAD^1"]).trim(),
            "Explicit squash"
        );
        assert_eq!(repo.git(&["rev-parse", "HEAD^1^"]).trim(), base);
        assert_eq!(repo.git(&["show", "HEAD^1:followup"]), "followup");
        assert_eq!(
            repo.git(&["rev-parse", "refs/heads/feature"]).trim(),
            unsquashed
        );
        for key in ["rebase.autoSquash", "rebase.updateRefs"] {
            assert_eq!(repo.git(&["config", "--get", key]).trim(), "true");
        }
        let rewritten = repo.git(&["rev-parse", "HEAD^2^"]);
        let detail =
            super::super::git_graph::read_graph_detail(repo.path(), rewritten.trim(), None)
                .unwrap();
        assert_eq!(detail.author, "GitGT tests");
        assert_eq!(detail.email, "tests@example.invalid");
        assert_eq!(detail.author_time, 1_700_000_000);
        assert_eq!(detail.committer, "History Editor");
        assert_eq!(detail.committer_email, "editor@example.invalid");
        assert!(detail.time > detail.author_time);
        assert_eq!(detail.subject, "feature renamed");
        assert!(repo.root.join("feature").exists());
        assert!(repo.root.join("main").exists());
        #[cfg(unix)]
        {
            assert!(!repo.root.join(".git/no-hooks/hook-count").exists());
            assert_eq!(
                repo.git(&["config", "--get", "core.hooksPath"]).trim(),
                ".git/no-hooks"
            );
        }
    }
    #[test]
    fn explicit_return_reset_clears_new_files_and_rechecks_preview() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "one");
        repo.commit("initial");
        repo.git(&["switch", "-c", "feature"]);
        repo.write("new", "remove");
        let preview = return_preview(repo.path(), Some("main")).unwrap();
        repo.write("new", "changed");
        assert!(execute_return_reset_with_untracked(repo.path(), &preview, true).is_err());
        let preview = return_preview(repo.path(), Some("main")).unwrap();
        execute_return_reset_with_untracked(repo.path(), &preview, true).unwrap();
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "main");
        assert!(!repo.root.join("new").exists());
    }
    #[test]
    fn reset_all_keeps_current_or_recent_branch_and_aborts_rebase() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        let base = repo.commit("base");
        repo.git(&["branch", "master"]);
        repo.git(&["switch", "-c", "topic"]);
        repo.write("file", "topic\n");
        let topic = repo.commit("topic");
        repo.git(&["tag", "topic"]);
        repo.write(".git/info/exclude", "ignored\n");
        repo.write("ignored", "keep");
        repo.write("file", "dirty");
        repo.write("new", "discard");
        let preview = return_preview(repo.path(), None).unwrap();
        assert_eq!(preview.branch, "topic");
        execute_return_reset_with_untracked(repo.path(), &preview, true).unwrap();
        assert_eq!(
            repo.git(&["symbolic-ref", "HEAD"]).trim(),
            "refs/heads/topic"
        );
        assert_eq!(head(repo.path()).unwrap(), topic);
        assert!(!repo.root.join("new").exists());
        repo.git(&["switch", "--detach", &base]);
        let preview = return_preview(repo.path(), None).unwrap();
        assert_eq!(preview.branch, "topic");
        execute_return_reset_with_untracked(repo.path(), &preview, true).unwrap();
        assert_eq!(head(repo.path()).unwrap(), topic);
        repo.git(&["switch", "main"]);
        repo.write("file", "main\n");
        repo.commit("main");
        repo.git(&["switch", "topic"]);
        assert!(!git::run_text(repo.path(), &["rebase", "main"]).unwrap().0);
        assert!(git::read_status(&repo.root).unwrap().operation.is_some());
        let preview = return_preview(repo.path(), None).unwrap();
        assert_eq!(preview.branch, "topic");
        execute_return_reset_with_untracked(repo.path(), &preview, true).unwrap();
        assert_eq!(head(repo.path()).unwrap(), topic);
        assert_eq!(
            repo.git(&["symbolic-ref", "HEAD"]).trim(),
            "refs/heads/topic"
        );
        let status = git::read_status(&repo.root).unwrap();
        assert!(status.operation.is_none());
        assert!(
            status.changes.is_empty() && status.staged.is_empty() && status.conflicts.is_empty()
        );
        assert!(repo.root.join("ignored").exists());
    }
    #[test]
    fn reset_all_clears_post_conflict_edits_and_keeps_completed_pick_commits() {
        for operation in ["merge", "cherry-pick"] {
            let repo = super::super::git_test_repo::TestRepo::new();
            repo.write("conflict", "base\n");
            repo.write("normal", "base\n");
            repo.commit("base");
            repo.git(&["switch", "-c", "topic"]);
            repo.write("normal", "topic\n");
            let first = repo.commit("first change");
            repo.write("conflict", "topic\n");
            let second = repo.commit("conflicting change");
            repo.git(&["switch", "main"]);
            repo.write("conflict", "main\n");
            repo.commit("main");
            let args = if operation == "merge" {
                vec!["merge", "topic"]
            } else {
                vec!["cherry-pick", &first, &second]
            };
            assert!(!git::run_text(repo.path(), &args).unwrap().0);
            assert!(!git::read_status(&repo.root).unwrap().conflicts.is_empty());
            repo.write("normal", "edited after conflict\n");
            repo.write("untracked", "discard\n");
            let confirmed_head = head(repo.path()).unwrap();
            let preview = return_preview(repo.path(), None).unwrap();
            execute_return_reset_with_untracked(repo.path(), &preview, true).unwrap();
            assert_eq!(head(repo.path()).unwrap(), confirmed_head);
            assert_eq!(branch(repo.path()).unwrap(), "main");
            let status = git::read_status(&repo.root).unwrap();
            assert!(status.operation.is_none());
            assert!(
                status.staged.is_empty()
                    && status.changes.is_empty()
                    && status.conflicts.is_empty()
                    && status.untracked.is_empty()
            );
        }
    }
    #[test]
    fn reset_confirmation_streams_large_diffs_and_still_rejects_changes() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("large.txt", "base\n");
        repo.commit("base");
        let large = "changed content with a long line for the bounded fingerprint\n".repeat(60000);
        repo.write("large.txt", &large);
        let preview = return_preview(repo.path(), Some("main")).unwrap();
        repo.write(
            "large.txt",
            &(large.clone() + "changed after confirmation\n"),
        );
        assert_eq!(
            execute_return_reset(repo.path(), &preview)
                .unwrap_err()
                .code,
            "git.graphChanged"
        );
        let current = return_preview(repo.path(), Some("main")).unwrap();
        execute_return_reset(repo.path(), &current).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("large.txt")).unwrap(),
            "base\n"
        );
    }
}
