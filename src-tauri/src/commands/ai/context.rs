use super::super::{git, git_actions, git_graph};
use crate::{
    error::{AppError, AppResult},
    state,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeSet, HashSet},
    io::Read,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::AppHandle;

const FULL_LIMIT: usize = 192 * 1024;
const SUMMARY_LIMIT: usize = 24 * 1024;
const PATH_LIMIT: usize = 256;

#[derive(Clone, Deserialize, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Scope {
    pub kind: String,
    pub paths: Vec<String>,
    pub revision: String,
    pub parent: String,
    pub items: Vec<Scope>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Context {
    #[serde(skip_serializing)]
    pub summary: String,
    #[serde(skip_serializing)]
    pub full: String,
    pub fingerprint: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_fingerprint: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch_match: Option<BranchMatch>,
    pub estimated_tokens: usize,
    pub carry_tokens: usize,
    pub large: bool,
    pub truncated: bool,
    // Redaction is independent of request size and must not trigger the large-request dialog.
    pub omitted: bool,
    pub cacheable: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BranchMatch {
    Commit,
    Tree,
}

fn git_text(
    root: &str,
    args: &[&str],
    max: usize,
    cancel: Option<&AtomicBool>,
) -> AppResult<String> {
    let (ok, output) = git::run_text_limited_cancel(root, args, max, cancel)?;
    if ok {
        Ok(output)
    } else {
        Err(AppError::new(super::redact(&output)))
    }
}

/// Capture the bounded model input and hash all diff output in the same read.
/// A large omitted tail still invalidates the suggestion or a pending candidate.
fn diff_snapshot(
    root: &str,
    args: &[String],
    cancel: Option<&AtomicBool>,
) -> AppResult<(String, [u8; 32], bool)> {
    let mut command = git::git_cmd(root);
    command.args(args);
    git_graph::stream(
        &mut command,
        root,
        args,
        cancel,
        None,
        20,
        Arc::new(AtomicBool::new(false)),
        |output| capture_diff(output),
    )
}

fn capture_diff(mut output: impl Read) -> std::io::Result<(String, [u8; 32], bool)> {
    let mut digest = Sha256::new();
    let mut retained = Vec::new();
    let mut truncated = false;
    let mut buffer = [0; 8192];
    loop {
        let count = output.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
        let take = count.min(FULL_LIMIT.saturating_sub(retained.len()));
        retained.extend_from_slice(&buffer[..take]);
        truncated |= take < count;
    }
    Ok((
        String::from_utf8_lossy(&retained).into_owned(),
        digest.finalize().into(),
        truncated,
    ))
}

fn ref_sha(root: &str, reference: &str, cancel: Option<&AtomicBool>) -> AppResult<String> {
    if reference.is_empty() || reference.len() > 1024 || reference.chars().any(char::is_control) {
        return Err(AppError::c("git.invalidQuery"));
    }
    let value = git_text(
        root,
        &[
            "rev-parse",
            "--verify",
            "--end-of-options",
            &format!("{reference}^{{commit}}"),
        ],
        256,
        cancel,
    )?;
    let sha = value.trim();
    if !matches!(sha.len(), 40 | 64) || !sha.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(sha.to_owned())
}

fn sensitive_path(path: &str) -> bool {
    let name = path
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(path)
        .to_ascii_lowercase();
    name == ".env"
        || name.starts_with(".env.")
        || name.ends_with(".pem")
        || name.ends_with(".key")
        || name == "id_rsa"
        || name == "id_ed25519"
        || name == ".npmrc"
        || name == ".envrc"
        || name == ".netrc"
        || name == ".pypirc"
        || name == ".git-credentials"
        || name == "credentials.json"
        || path.to_ascii_lowercase().ends_with(".aws/credentials")
        || path.to_ascii_lowercase().ends_with(".docker/config.json")
}

fn add_text(target: &mut String, text: &str, limit: usize) -> bool {
    let remaining = limit.saturating_sub(target.len());
    target.push_str(crate::text::prefix(text, remaining));
    text.len() > remaining
}

fn package_context(bytes: &[u8]) -> String {
    let Ok(Value::Object(mut package)) = serde_json::from_slice::<Value>(bytes) else {
        return super::excerpt(&super::redact(&String::from_utf8_lossy(bytes)), 4096);
    };
    let mut relevant = Map::new();
    for key in [
        "name",
        "description",
        "packageManager",
        "type",
        "engines",
        "scripts",
        "dependencies",
        "devDependencies",
        "workspaces",
    ] {
        if let Some(value) = package.remove(key) {
            relevant.insert(key.to_owned(), value);
        }
    }
    super::excerpt(
        &super::redact(&serde_json::to_string_pretty(&relevant).unwrap_or_default()),
        4096,
    )
}

pub fn collect(
    app: &AppHandle,
    root: &Path,
    scope: &Scope,
    cancel: Option<&AtomicBool>,
) -> AppResult<Context> {
    if scope.kind == "branch" && scope.items.is_empty() {
        return branch_context(root, scope, cancel);
    }
    let status = git::read_status_cancel(root, cancel)?;
    if !status.is_repo || status.error.is_some() {
        return Err(AppError::new("Repository status is unavailable."));
    }
    if matches!(scope.kind.as_str(), "assistant" | "assistantGuard") {
        if !scope.items.is_empty()
            || !scope.paths.is_empty()
            || !scope.revision.is_empty()
            || !scope.parent.is_empty()
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        if scope.kind == "assistantGuard" {
            return assistant_guard(root, &status, cancel);
        }
        // The planner receives no file bodies, prior conversation or Action definitions.
        let mut summary = project_header(root, &status);
        let mut truncated = false;
        for (area, files) in [
            ("staged", &status.staged),
            ("changes", &status.changes),
            ("untracked", &status.untracked),
            ("conflict", &status.conflicts),
        ] {
            for file in files.iter().take(PATH_LIMIT) {
                truncated |= add_text(
                    &mut summary,
                    &format!("{area} {:?}\n", file.path),
                    SUMMARY_LIMIT,
                );
            }
            truncated |= files.len() > PATH_LIMIT;
        }
        return finish(summary, String::new(), truncated);
    }
    if scope.kind == "commitDraft" {
        if !scope.items.is_empty()
            || !scope.paths.is_empty()
            || !scope.revision.is_empty()
            || !scope.parent.is_empty()
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        let draft_fingerprint = draft_fingerprint(root, &status, cancel).ok().flatten();
        let evidence = Scope {
            kind: if status.staged.is_empty() {
                "changes"
            } else {
                "staged"
            }
            .into(),
            ..Scope::default()
        };
        let mut context = collect_single(app, root, &status, &evidence, true, cancel)?;
        context.draft_fingerprint = draft_fingerprint;
        return Ok(context);
    }
    if scope.items.is_empty() {
        return collect_single(app, root, &status, scope, true, cancel);
    }
    if !matches!(scope.kind.as_str(), "chat" | "selection")
        || scope.items.len() > 1024
        || scope.items.iter().any(|item| {
            !item.items.is_empty()
                || !matches!(
                    item.kind.as_str(),
                    "staged" | "changes" | "commit" | "branch" | "conflict"
                )
        })
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut summary = project_header(root, &status);
    let mut full = String::new();
    let mut truncated = scope.items.len() > 64;
    let mut omitted = false;
    if scope.kind == "chat" {
        let base = collect_single(app, root, &status, scope, true, cancel)?;
        summary = base.summary;
        full = base.full;
        truncated |= base.truncated;
        omitted |= base.omitted;
    }
    let mut seen = Vec::new();
    let mut identity = Sha256::new();
    for item in scope.items.iter().take(64) {
        if seen.contains(&item) {
            continue;
        }
        seen.push(item);
        if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
            return Err(AppError::c("git.readCancelled"));
        }
        if summary.len() >= SUMMARY_LIMIT && full.len() >= FULL_LIMIT {
            truncated = true;
            break;
        }
        let context = collect_single(app, root, &status, item, false, cancel)?;
        identity.update(context.fingerprint.as_bytes());
        truncated |= context.truncated;
        omitted |= context.omitted;
        let heading = format!("\nSelected {} {}\n", item.kind, item.revision);
        truncated |= add_text(&mut summary, &heading, SUMMARY_LIMIT);
        truncated |= add_text(&mut summary, &context.summary, SUMMARY_LIMIT);
        truncated |= add_text(&mut full, &heading, FULL_LIMIT);
        truncated |= add_text(&mut full, &context.full, FULL_LIMIT);
    }
    let mut context = finish(summary, full, truncated)?;
    context.omitted = omitted;
    identity.update(context.fingerprint.as_bytes());
    context.fingerprint = format!("{:x}", identity.finalize());
    Ok(context)
}

// Only commit-draft reuse ignores the index/worktree split. The model still receives the
// actual staged patch when present, and strict snapshot fingerprints still guard other tasks.
fn draft_fingerprint(
    root: &Path,
    status: &git::GitStatus,
    cancel: Option<&AtomicBool>,
) -> AppResult<Option<String>> {
    // A worktree digest cannot identify a subset of staged files or hunks.
    // Use the strict staged snapshot in that case and skip the working-file scan.
    if !status.staged.is_empty() && (!status.changes.is_empty() || !status.untracked.is_empty()) {
        return Ok(None);
    }
    let paths = status
        .staged
        .iter()
        .chain(&status.changes)
        .chain(&status.untracked)
        .flat_map(|file| std::iter::once(file.path.as_str()).chain(file.original_path.as_deref()))
        .filter(|path| !sensitive_path(path));
    working_digest(root, status, paths, cancel)
}

// Local only. The digest binds approval to file contents, including untracked
// files and the index when an unstaged edit masks a staged change.
fn assistant_guard(
    root: &Path,
    status: &git::GitStatus,
    cancel: Option<&AtomicBool>,
) -> AppResult<Context> {
    let paths = status
        .changes
        .iter()
        .chain(&status.untracked)
        .chain(&status.conflicts)
        .map(|file| file.path.as_str());
    let work = working_digest(root, status, paths, cancel)?
        .ok_or_else(|| AppError::c("ai.targetChanged"))?;
    let mut hash = Sha256::new();
    hash.update(serde_json::to_vec(status).map_err(|_| AppError::c("ai.targetChanged"))?);
    hash.update(work);
    if !status.staged.is_empty() || !status.conflicts.is_empty() {
        let args = [
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--raw",
            "--no-abbrev",
            "-z",
            "--",
        ]
        .map(String::from);
        let (_, digest, _) = diff_snapshot(&root.to_string_lossy(), &args, cancel)?;
        hash.update(digest);
    }
    let mut context = finish(String::new(), String::new(), false)?;
    context.fingerprint = format!("{:x}", hash.finalize());
    Ok(context)
}

fn working_digest<'a>(
    root: &Path,
    status: &git::GitStatus,
    paths: impl Iterator<Item = &'a str>,
    cancel: Option<&AtomicBool>,
) -> AppResult<Option<String>> {
    let mut unique = BTreeSet::new();
    for path in paths {
        unique.insert(path);
        if unique.len() > PATH_LIMIT {
            return Ok(None);
        }
    }
    let mut digest = Sha256::new();
    digest.update(status.head.as_bytes());
    digest.update([0]);
    digest.update(status.branch.as_bytes());
    let mut remaining = 32 * 1024 * 1024;
    let mut buffer = [0; 8192];
    for path in unique {
        if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
            return Err(AppError::c("git.readCancelled"));
        }
        let target = state::resolve_in_root(root, path)?;
        state::assert_inside(root, &target)?;
        digest.update([0]);
        digest.update(path.as_bytes());
        digest.update([0]);
        let metadata = match std::fs::symlink_metadata(&target) {
            Ok(metadata) if metadata.is_file() => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                digest.update(b"missing");
                continue;
            }
            _ => return Ok(None),
        };
        if metadata.len() > remaining {
            return Ok(None);
        }
        let mut file = std::fs::File::open(target)?;
        let mut content = Sha256::new();
        loop {
            if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
                return Err(AppError::c("git.readCancelled"));
            }
            let count = file.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            let Some(left) = remaining.checked_sub(count as u64) else {
                return Ok(None);
            };
            remaining = left;
            content.update(&buffer[..count]);
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            digest.update([u8::from(metadata.permissions().mode() & 0o100 != 0)]);
        }
        digest.update(content.finalize());
    }
    Ok(Some(format!("{:x}", digest.finalize())))
}

fn validate_path(root: &Path, path: &str) -> AppResult<()> {
    if path.is_empty()
        || path.len() > 4096
        || path.chars().any(char::is_control)
        || path
            .split(['/', '\\'])
            .any(|segment| segment.eq_ignore_ascii_case(".git"))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let target = state::resolve_in_root(root, path)?;
    state::assert_preview_inside(root, &target)
}

// Enumerate names before requesting patch text, so sensitive paths never enter the prompt.
fn changed_paths(
    root: &str,
    args: &[String],
    cancel: Option<&AtomicBool>,
) -> AppResult<(Vec<String>, bool)> {
    let mut list = args.to_vec();
    list.insert(list.len() - 1, "--no-renames".into());
    list.insert(list.len() - 1, "--name-only".into());
    list.insert(list.len() - 1, "-z".into());
    let refs: Vec<_> = list.iter().map(String::as_str).collect();
    let names = git_text(root, &refs, 32 * 1024, cancel)?;
    let complete = names.rsplit_once('\0').map_or("", |(complete, _)| complete);
    let selected: Vec<_> = complete
        .split('\0')
        .filter(|name| !name.is_empty() && !sensitive_path(name))
        .take(PATH_LIMIT)
        .map(str::to_owned)
        .collect();
    let incomplete =
        names.len() >= 32 * 1024 || names.split_terminator('\0').count() > selected.len();
    Ok((selected, incomplete))
}

// Even a literal path matches descendants. A file on one side of the diff
// may be a directory containing unselected or sensitive files on the other.
// Keep selected descendants in a separate invocation so that the parent's
// exclusion cannot suppress them. Ordinary selections need just one batch.
fn file_batches<'a>(paths: impl Iterator<Item = &'a str>) -> AppResult<Vec<Vec<String>>> {
    let files: BTreeSet<_> = paths.collect();
    let mut levels: Vec<Vec<String>> = Vec::new();
    for &path in &files {
        if sensitive_path(path) || path.split('/').any(|part| matches!(part, "" | "." | "..")) {
            return Err(AppError::c("git.invalidQuery"));
        }
        let depth = path
            .match_indices('/')
            .filter(|(i, _)| files.contains(&path[..*i]))
            .count();
        if depth >= levels.len() {
            levels.resize_with(depth + 1, Vec::new);
        }
        levels[depth].extend(git::file_pathspecs(path));
    }
    let mut batches = Vec::new();
    for mut level in levels {
        while !level.is_empty() {
            // Never split the pair of positive and negative pathspecs.
            let count = git::path_argument_count(&level) / 2 * 2;
            if count == 0 {
                return Err(AppError::c("git.invalidQuery"));
            }
            let rest = level.split_off(count);
            batches.push(level);
            level = rest;
        }
    }
    Ok(batches)
}

fn branch_context(root: &Path, scope: &Scope, cancel: Option<&AtomicBool>) -> AppResult<Context> {
    let root_text = root.to_string_lossy();
    let left = ref_sha(&root_text, "HEAD", cancel)?;
    let right = ref_sha(&root_text, &scope.revision, cancel)?;
    let mut summary = format!("Current: {left}\nTarget: {right}\n");
    if left == right {
        let mut context = finish(summary, String::new(), false)?;
        context.branch_match = Some(BranchMatch::Commit);
        return Ok(context);
    }

    // Pin both endpoints. No index, working-tree contents or unrelated project history.
    let mut args = vec![
        "--no-literal-pathspecs".into(),
        "diff".into(),
        "--no-ext-diff".into(),
        "--no-textconv".into(),
        "--no-color".into(),
        "--ignore-submodules=none".into(),
        "--unified=1".into(),
        left.clone(),
        right.clone(),
        "--".into(),
    ];
    let (paths, incomplete) = if scope.paths.is_empty() {
        changed_paths(&root_text, &args, cancel)?
    } else {
        let mut selected = Vec::new();
        for path in scope.paths.iter().take(PATH_LIMIT) {
            validate_path(root, path)?;
            if !sensitive_path(path) {
                selected.push(path.clone());
            }
        }
        let incomplete = selected.len() != scope.paths.len();
        (selected, incomplete)
    };
    let mut truncated = incomplete;
    if paths.is_empty() && !truncated {
        let mut context = finish(summary, String::new(), false)?;
        if scope.paths.is_empty() {
            context.branch_match = Some(BranchMatch::Tree);
        }
        return Ok(context);
    }
    let log = git_text(
        &root_text,
        &[
            "log",
            "--left-right",
            "--no-color",
            "--no-decorate",
            "--oneline",
            "-n",
            "24",
            &format!("{left}...{right}"),
        ],
        8 * 1024,
        cancel,
    )?;
    truncated |= add_text(
        &mut summary,
        &format!(
            "Recent unique commits (up to 24, < current, > target):\n{}",
            super::redact(&log)
        ),
        SUMMARY_LIMIT,
    );
    let mut full = String::new();
    let mut omitted = false;
    if !paths.is_empty() {
        // Pure renames of eligible paths need only the rename metadata.
        args.insert(args.len() - 1, "--find-renames=100%".into());
        let base = args.len();
        for batch in file_batches(paths.iter().map(String::as_str))? {
            args.truncate(base);
            args.extend(batch);
            let (diff, _, clipped) = diff_snapshot(&root_text, &args, cancel)?;
            let (text, hidden) = super::redact_evidence(&diff);
            truncated |= clipped;
            truncated |= add_text(&mut full, &text, FULL_LIMIT);
            omitted |= hidden;
        }
    }
    let mut context = finish(summary, full, truncated)?;
    context.omitted = omitted;
    Ok(context)
}

fn project_header(root: &Path, status: &git::GitStatus) -> String {
    format!("Project: {}\nPlatform: {}\nBranch: {}\nHEAD: {}\nAhead: {}; behind: {}\nOperation: {}\nStaged: {}; unstaged: {}; untracked: {}; conflicts: {}\n",
        root.display(), std::env::consts::OS, status.branch, status.head, status.ahead, status.behind,
        status.operation.as_ref().map(|operation| operation.kind.as_str()).unwrap_or("none"),
        status.staged.len(), status.changes.len(), status.untracked.len(), status.conflicts.len())
}

fn missing_paths<'a, 'b>(
    requested: impl Iterator<Item = &'a str>,
    files: impl IntoIterator<Item = &'b git::GitFile>,
) -> HashSet<&'a str> {
    let mut missing: HashSet<_> = requested.collect();
    for file in files {
        missing.remove(file.path.as_str());
        if missing.is_empty() {
            break;
        }
    }
    missing
}

/// Keep Git's order for whole sections and the user's order for explicit selections.
/// Validate the entire selection, even when only its first page fits in the prompt.
fn task_paths<'a>(status: &'a git::GitStatus, scope: &'a Scope) -> AppResult<(Vec<&'a str>, bool)> {
    let sections: &[&[git::GitFile]] = match scope.kind.as_str() {
        "staged" => &[&status.staged],
        "changes" => &[&status.changes, &status.untracked, &status.conflicts],
        "conflict" => &[&status.conflicts],
        "chat" | "error" | "action" | "commit" => &[],
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    let files = sections.iter().flat_map(|section| section.iter());
    if scope.paths.is_empty() {
        let count = sections.iter().map(|section| section.len()).sum::<usize>();
        return Ok((
            files
                .take(PATH_LIMIT)
                .map(|file| file.path.as_str())
                .collect(),
            count > PATH_LIMIT,
        ));
    }
    if scope.kind != "commit"
        && !missing_paths(scope.paths.iter().map(String::as_str), files).is_empty()
    {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok((
        scope
            .paths
            .iter()
            .take(PATH_LIMIT)
            .map(String::as_str)
            .collect(),
        scope.paths.len() > PATH_LIMIT,
    ))
}

fn collect_single(
    app: &AppHandle,
    root: &Path,
    status: &git::GitStatus,
    scope: &Scope,
    include_project: bool,
    cancel: Option<&AtomicBool>,
) -> AppResult<Context> {
    if scope.kind == "branch" {
        return branch_context(root, scope, cancel);
    }
    let root_text = root.to_string_lossy();
    let mut summary = if include_project {
        project_header(root, status)
    } else {
        String::new()
    };
    let (paths, mut truncated) = task_paths(status, scope)?;
    let mut omitted = false;
    let mut cacheable = !truncated;
    let mut identity = Sha256::new();
    for path in &paths {
        validate_path(root, path)?;
        truncated |= add_text(&mut summary, &format!("{path}\n"), SUMMARY_LIMIT);
    }
    let mut patch_args = vec![
        "--no-literal-pathspecs".to_owned(),
        "diff".to_owned(),
        "--no-ext-diff".to_owned(),
        "--no-textconv".to_owned(),
        "--no-color".to_owned(),
        "--full-index".to_owned(),
    ];
    match scope.kind.as_str() {
        "staged" => patch_args.push("--cached".into()),
        "commit" => {
            let sha = ref_sha(&root_text, &scope.revision, cancel)?;
            if let Ok(subject) = git_text(
                &root_text,
                &["show", "-s", "--format=%s%n%b", &sha],
                8 * 1024,
                cancel,
            ) {
                truncated |= add_text(
                    &mut summary,
                    &format!("\nSelected commit {sha}:\n{}\n", super::redact(&subject)),
                    SUMMARY_LIMIT,
                );
            }
            let parent = if scope.parent.is_empty() {
                ref_sha(&root_text, &format!("{sha}^"), cancel).ok()
            } else {
                Some(ref_sha(&root_text, &scope.parent, cancel)?)
            };
            if let Some(parent) = parent {
                patch_args.extend([parent, sha]);
            } else {
                patch_args = vec![
                    "--no-literal-pathspecs".into(),
                    "show".into(),
                    "--format=".into(),
                    "--no-ext-diff".into(),
                    "--no-textconv".into(),
                    "--full-index".into(),
                    sha,
                ];
            }
        }
        _ => {}
    }
    let has_diff = matches!(
        scope.kind.as_str(),
        "staged" | "changes" | "conflict" | "commit"
    );
    let mut full = String::new();
    if has_diff {
        let all_paths = paths.len();
        let mut safe_paths = paths;
        safe_paths.retain(|path| !sensitive_path(path));
        if safe_paths.len() != all_paths {
            omitted = true;
            add_text(
                &mut summary,
                "\nSensitive configuration contents omitted.\n",
                SUMMARY_LIMIT,
            );
        }
        patch_args.push("--".into());
        // Only a whole-commit request lacks a list of files. An empty local
        // section (e.g. a resolved conflict) must never widen to all changes.
        let selected;
        if scope.kind == "commit" && all_paths == 0 {
            let (files, incomplete) = changed_paths(&root_text, &patch_args, cancel)?;
            selected = files;
            truncated |= incomplete;
            cacheable &= !truncated;
            safe_paths.extend(selected.iter().map(String::as_str));
        }
        let base = patch_args.len();
        for batch in file_batches(safe_paths.iter().copied())? {
            patch_args.truncate(base);
            patch_args.extend(batch);
            let mut stats: Vec<_> = patch_args.iter().map(String::as_str).collect();
            stats.insert(base - 1, "--stat");
            if let Ok(stat) = git_text(&root_text, &stats, SUMMARY_LIMIT, cancel) {
                truncated |= add_text(&mut summary, &stat, SUMMARY_LIMIT);
            }
            let (diff, digest, clipped) = diff_snapshot(&root_text, &patch_args, cancel)?;
            identity.update(digest);
            truncated |= clipped;
            let (diff, hidden) = super::redact_evidence(&diff);
            omitted |= hidden;
            truncated |= add_text(&mut full, &diff, FULL_LIMIT);
        }
        if scope.kind == "changes" || scope.kind == "conflict" {
            if scope.kind == "changes" {
                let tracked = missing_paths(safe_paths.iter().copied(), &status.untracked);
                safe_paths.retain(|path| !tracked.contains(path));
            }
            for path in safe_paths {
                if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
                    return Err(AppError::c("git.readCancelled"));
                }
                let target = state::resolve_in_root(root, path)?;
                if std::fs::symlink_metadata(&target)
                    .is_ok_and(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
                {
                    if let Ok(file) = std::fs::File::open(&target) {
                        let mut bytes = Vec::new();
                        file.take((32 * 1024 + 1) as u64).read_to_end(&mut bytes)?;
                        truncated |= bytes.len() > 32 * 1024;
                        cacheable &= bytes.len() <= 32 * 1024;
                        identity.update(Sha256::digest(&bytes));
                        bytes.truncate(32 * 1024);
                        if let Ok(text) = String::from_utf8(bytes) {
                            if !text.contains('\0') {
                                let (text, hidden) = super::redact_evidence(&text);
                                omitted |= hidden;
                                truncated |= add_text(
                                    &mut full,
                                    &format!("\nFile {path}:\n{text}"),
                                    FULL_LIMIT,
                                );
                                continue;
                            }
                        }
                    }
                }
                omitted = true;
            }
        }
    }
    if include_project && matches!(scope.kind.as_str(), "staged" | "changes" | "chat" | "error") {
        if let Ok(log) = git_text(
            &root_text,
            &["log", "--no-merges", "-15", "--format=%s"],
            12 * 1024,
            cancel,
        ) {
            truncated |= add_text(
                &mut summary,
                &format!(
                    "\nRecent commit subjects (format examples only):\n{}",
                    super::redact(&log)
                ),
                SUMMARY_LIMIT,
            );
        }
    }
    if matches!(scope.kind.as_str(), "chat" | "error" | "action") {
        let project_key = match git_actions::ai_environment_names(app, root) {
            Ok((key, global, project)) => {
                truncated |= add_text(&mut summary, &super::excerpt(
                    &format!("\nConfigured Actions variables (names only): global {global:?}; project {project:?}\n"), 2048), SUMMARY_LIMIT);
                Some(key)
            }
            Err(_) => {
                add_text(
                    &mut summary,
                    "\nActions environment metadata unavailable.\n",
                    SUMMARY_LIMIT,
                );
                None
            }
        };
        // Reuse the status snapshot, including index/worktree distinction and renames.
        for (area, files) in [
            ("staged", &status.staged),
            ("unstaged", &status.changes),
            ("untracked", &status.untracked),
            ("conflict", &status.conflicts),
        ] {
            for file in files.iter().take(PATH_LIMIT) {
                truncated |= add_text(
                    &mut summary,
                    &format!(
                        "{area} {} {}{}\n",
                        file.status,
                        file.original_path
                            .as_ref()
                            .map(|path| format!("{path} -> "))
                            .unwrap_or_default(),
                        file.path
                    ),
                    SUMMARY_LIMIT,
                );
            }
            truncated |= files.len() > PATH_LIMIT;
        }
        if !status.pending_message.is_empty() {
            truncated |= add_text(
                &mut summary,
                &format!(
                    "\nPending operation message: {}\n",
                    super::excerpt(&super::redact(&status.pending_message), 1024)
                ),
                SUMMARY_LIMIT,
            );
        }
        if let Ok(actions) = git_actions::git_actions(app.clone()) {
            let mut action_text = String::new();
            for action in actions.actions {
                let trigger = action.trigger.as_ref().filter(|trigger| trigger.enabled);
                let applies = trigger.is_some_and(|trigger| {
                    project_key
                        .as_ref()
                        .is_some_and(|key| trigger.projects.contains(key))
                });
                let detail = if let Some(trigger) = trigger.filter(|_| applies) {
                    format!(
                        "; trigger conditions {:?}; branches {:?}; auto-run {}",
                        trigger.conditions, trigger.branches, trigger.auto_run
                    )
                } else {
                    String::new()
                };
                let script = if scope.kind == "action" || scope.kind == "error" {
                    format!(
                        "\n{}",
                        super::excerpt(&super::redact(&action.command), 1024)
                    )
                } else {
                    String::new()
                };
                if add_text(
                    &mut action_text,
                    &format!("Action: {}{detail}{script}\n", action.name),
                    4096,
                ) {
                    action_text.push_str("\n[Additional Action metadata omitted]\n");
                    break;
                }
            }
            truncated |= add_text(&mut summary, &action_text, SUMMARY_LIMIT);
        }
        for name in [
            "package.json",
            "Cargo.toml",
            "pyproject.toml",
            "go.mod",
            "AGENTS.md",
            "README.md",
        ] {
            let path = root.join(name);
            if std::fs::symlink_metadata(&path)
                .is_ok_and(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
            {
                if let Ok(file) = std::fs::File::open(path) {
                    let mut data = Vec::new();
                    let limit = match name {
                        "package.json" => 32 * 1024,
                        "AGENTS.md" => 6 * 1024,
                        "README.md" => 1536,
                        _ => 4096,
                    };
                    file.take((limit + 1) as u64).read_to_end(&mut data)?;
                    let clipped = data.len() > limit;
                    data.truncate(limit);
                    let content = if name == "package.json" {
                        package_context(&data)
                    } else {
                        super::redact(&String::from_utf8_lossy(&data))
                    };
                    truncated |= add_text(
                        &mut full,
                        &format!(
                            "\n{name}{}:\n{}",
                            if clipped || name == "package.json" {
                                " (relevant excerpt)"
                            } else {
                                ""
                            },
                            content
                        ),
                        FULL_LIMIT,
                    );
                }
            }
        }
    }
    if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
        return Err(AppError::c("git.readCancelled"));
    }
    let mut context = finish(summary, full, truncated)?;
    context.omitted = omitted;
    identity.update(context.fingerprint.as_bytes());
    context.fingerprint = format!("{:x}", identity.finalize());
    context.cacheable = cacheable;
    Ok(context)
}

fn finish(summary: String, full: String, truncated: bool) -> AppResult<Context> {
    let estimated_tokens = (summary.len() + full.len()).div_ceil(3);
    let fingerprint = format!(
        "{:x}",
        Sha256::digest(format!("{summary}\n{full}").as_bytes())
    );
    Ok(Context {
        summary,
        full,
        fingerprint,
        draft_fingerprint: None,
        branch_match: None,
        estimated_tokens,
        carry_tokens: 0,
        large: truncated || estimated_tokens > 24_000,
        truncated,
        omitted: false,
        cacheable: !truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn branch_context_skips_identical_trees_and_only_captures_changes_between_pinned_tips() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("shared.txt", &"common content\n".repeat(10_000));
        repo.write("small.txt", "skip this\nnearby\nold\nafter\nskip that\n");
        let base = repo.commit("shared history");
        repo.git(&["branch", "feature"]);
        let compare = || {
            branch_context(
                &repo.root,
                &Scope {
                    kind: "branch".into(),
                    revision: "refs/heads/feature".into(),
                    ..Scope::default()
                },
                None,
            )
            .unwrap()
        };
        let same = compare();
        assert_eq!(same.branch_match, Some(BranchMatch::Commit));
        assert!(same.full.is_empty());
        repo.git(&["checkout", "-q", "feature"]);
        repo.git(&["commit", "--allow-empty", "-qm", "empty"]);
        repo.git(&["checkout", "-q", "main"]);
        let equal_tree = compare();
        assert_eq!(equal_tree.branch_match, Some(BranchMatch::Tree));
        assert!(equal_tree.full.is_empty());
        assert_ne!(same.fingerprint, equal_tree.fingerprint);
        repo.git(&["checkout", "-q", "feature"]);
        repo.write("small.txt", "skip this\nnearby\nnew\nafter\nskip that\n");
        let right = repo.commit("feature only");
        repo.git(&["checkout", "-q", "main"]);
        repo.write("small.txt", "private worktree change");
        repo.git(&["add", "small.txt"]);
        let diff = compare();
        assert_eq!(diff.branch_match, None);
        assert!(diff.summary.contains(&base) && diff.summary.contains(&right));
        assert!(diff.summary.contains("feature only") && !diff.summary.contains("shared history"));
        assert!(diff.full.contains("-old") && diff.full.contains("+new"));
        for excluded in [
            "common content",
            "shared.txt",
            "\n skip this",
            "\n skip that",
            "private worktree change",
        ] {
            assert!(
                !diff.full.contains(excluded),
                "Unexpected {excluded}: {}",
                diff.full
            );
        }
        assert!(!diff.large);
        repo.git(&["reset", "--hard", "-q", "HEAD"]);
        repo.git(&["checkout", "-q", "feature"]);
        repo.git(&["mv", "shared.txt", "renamed.txt"]);
        repo.commit("rename");
        repo.git(&["checkout", "-q", "main"]);
        let renamed = compare();
        assert!(renamed.full.contains("rename from shared.txt"));
        assert!(!renamed.full.contains("common content"));
        assert_ne!(renamed.fingerprint, diff.fingerprint);
    }

    #[test]
    fn branch_evidence_does_not_expand_a_replaced_file_into_a_directory() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("[unit]", "file side\n");
        let file = repo.commit("file");
        std::fs::remove_file(repo.root.join("[unit]")).unwrap();
        std::fs::create_dir(repo.root.join("[unit]")).unwrap();
        repo.write("[unit]/readme", "ordinary child\n");
        repo.write("[unit]/.env", "synthetic hidden child\n");
        repo.write("u", "wildcard sibling\n");
        let directory = repo.commit("directory");
        for (left, right) in [(&file, &directory), (&directory, &file)] {
            repo.git(&["checkout", "-q", left]);
            for paths in [
                vec![],
                vec!["[unit]".into()],
                vec!["[unit]/readme".into()],
                vec!["[unit]".into(), "[unit]/readme".into()],
            ] {
                let scope = Scope {
                    kind: "branch".into(),
                    revision: right.clone(),
                    paths,
                    ..Scope::default()
                };
                let diff = branch_context(&repo.root, &scope, None).unwrap();
                assert!(!diff.full.contains("synthetic hidden child"));
                for (name, text) in [
                    ("[unit]", "file side"),
                    ("[unit]/readme", "ordinary child"),
                    ("u", "wildcard sibling"),
                ] {
                    assert_eq!(
                        diff.full.contains(text),
                        scope.paths.is_empty() || scope.paths.iter().any(|p| p == name)
                    );
                }
            }
        }
    }

    #[test]
    fn long_evidence_batches_retain_exact_files_and_skip_unselected_children() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        let paths: Vec<_> = (0..PATH_LIMIT)
            .map(|i| format!("[{i}] {}", "x".repeat(70)))
            .collect();
        for path in &paths {
            repo.write(path, "old\n");
        }
        repo.commit("original");
        for path in &paths {
            repo.write(path, "new\n");
        }
        for path in [&paths[0], &paths[PATH_LIMIT - 1]] {
            std::fs::remove_file(repo.root.join(path)).unwrap();
            std::fs::create_dir(repo.root.join(path)).unwrap();
            repo.write(&format!("{path}/.env"), "hidden\n");
        }
        repo.git(&["add", "-A"]);
        let batches = file_batches(paths.iter().map(String::as_str)).unwrap();
        assert!(batches.len() > 1);
        let mut actual = Vec::new();
        for batch in &batches {
            let mut args = vec![
                "--no-literal-pathspecs",
                "diff",
                "--cached",
                "--name-only",
                "-z",
                "--",
            ];
            args.extend(batch.iter().map(String::as_str));
            actual.extend(repo.git(&args).split_terminator('\0').map(str::to_owned));
        }
        let mut expected = paths;
        expected.sort();
        assert_eq!(actual, expected);
    }

    #[test]
    fn branch_context_does_not_treat_hidden_changes_as_an_identical_tree() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("file", "base");
        repo.commit("base");
        repo.git(&["branch", "source"]);
        repo.write(".env", "private");
        repo.commit("hidden");
        let scope = Scope {
            kind: "branch".into(),
            revision: "refs/heads/source".into(),
            ..Scope::default()
        };
        let diff = branch_context(&repo.root, &scope, None).unwrap();
        assert_eq!(diff.branch_match, None);
        assert!(diff.truncated || diff.omitted);
        assert!(!diff.full.contains("private"));
        assert!(branch_context(
            &repo.root,
            &Scope {
                revision: "--invalid".into(),
                ..scope
            },
            None
        )
        .is_err());
    }

    #[test]
    fn task_paths_bound_whole_sections_and_validate_even_the_omitted_tail() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        let mut status = git::read_status(&repo.root).unwrap();
        let file = |index: usize| git::GitFile {
            path: format!("file-{index}"),
            original_path: None,
            status: "M".into(),
        };
        status.changes.push(file(0));
        status.untracked = (1..PATH_LIMIT).map(file).collect();
        let mut scope = Scope {
            kind: "changes".into(),
            ..Scope::default()
        };
        assert!(!task_paths(&status, &scope).unwrap().1);
        status.conflicts.push(file(PATH_LIMIT));
        let (all, truncated) = task_paths(&status, &scope).unwrap();
        assert!(truncated);
        assert_eq!(all.len(), PATH_LIMIT);
        assert_eq!(all[0], "file-0");
        assert_eq!(
            missing_paths(all.into_iter(), &status.untracked),
            HashSet::from(["file-0"])
        );
        scope.paths = (0..=PATH_LIMIT)
            .rev()
            .map(|index| file(index).path)
            .collect();
        let (selected, truncated) = task_paths(&status, &scope).unwrap();
        assert!(truncated);
        assert_eq!(selected, scope.paths[..PATH_LIMIT]);
        status.changes.clear();
        assert_eq!(
            task_paths(&status, &scope).unwrap_err().code,
            "git.graphChanged"
        );
        scope.kind = "commit".into();
        assert!(task_paths(&status, &scope).is_ok());
    }

    #[test]
    fn assistant_approval_tracks_index_and_worktree_even_when_paths_and_status_match() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("file", "base");
        repo.commit("initial");
        let key = || {
            let context =
                assistant_guard(&repo.root, &git::read_status(&repo.root).unwrap(), None).unwrap();
            assert!(context.full.is_empty() && context.summary.is_empty());
            context.fingerprint
        };
        repo.write("file", "one");
        repo.git(&["add", "file"]);
        repo.write("file", "working");
        let previous = key();
        assert_eq!(previous, key());
        repo.write("file", "two");
        repo.git(&["add", "file"]);
        repo.write("file", "working");
        assert_ne!(previous, key());
        for path in ["file", "untracked"] {
            repo.write(path, "abc");
            let before = key();
            repo.write(path, "def");
            assert_ne!(before, key());
        }
    }

    #[test]
    fn partial_staging_never_reuses_a_whole_worktree_draft() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.write("b", "base");
        repo.commit("base");
        let key =
            || draft_fingerprint(&repo.root, &git::read_status(&repo.root).unwrap(), None).unwrap();
        repo.write("a", "first");
        repo.write("b", "second");
        let all = key();
        assert!(all.is_some());
        for path in ["a", "b"] {
            repo.git(&["add", path]);
            assert_eq!(key(), None);
            repo.git(&["reset", "-q", "HEAD", "--", path]);
            assert_eq!(key(), all);
        }
        repo.git(&["add", "a", "b"]);
        assert_eq!(key(), all);
        repo.write("new", "untracked");
        assert_eq!(key(), None);
    }

    #[test]
    fn commit_draft_identity_survives_staging_without_ignoring_real_edits() {
        struct Fixture(std::path::PathBuf);
        impl Drop for Fixture {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }
        let dir =
            Fixture(std::env::temp_dir().join(format!("gitgt-ai-draft-{}", uuid::Uuid::new_v4())));
        std::fs::create_dir(&dir.0).unwrap();
        let root = crate::paths::canon(&dir.0).unwrap();
        let run_git = |args: &[&str]| {
            assert!(
                git::run_text(root.to_str().unwrap(), args).unwrap().0,
                "{args:?}"
            );
        };
        run_git(&["init", "-q", "-b", "draft-12"]);
        let identity = || {
            draft_fingerprint(&root, &git::read_status(&root).unwrap(), None)
                .unwrap()
                .unwrap()
        };
        std::fs::write(root.join("tracked.txt"), "base").unwrap();
        let new_file = identity();
        run_git(&["add", "--", "tracked.txt"]);
        assert_eq!(identity(), new_file);
        run_git(&[
            "-c",
            "user.name=GitGT",
            "-c",
            "user.email=tests@example.invalid",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-qm",
            "base",
        ]);
        std::fs::write(root.join("tracked.txt"), "staged edit").unwrap();
        std::fs::write(root.join("new.txt"), "new file").unwrap();
        let pending = identity();
        run_git(&["add", "--", "tracked.txt", "new.txt"]);
        assert_eq!(identity(), pending);
        std::fs::write(root.join("tracked.txt"), "edited after staging").unwrap();
        assert!(
            draft_fingerprint(&root, &git::read_status(&root).unwrap(), None)
                .unwrap()
                .is_none()
        );
        run_git(&["reset", "-q", "HEAD", "--", "tracked.txt", "new.txt"]);
        let edited = identity();
        assert_ne!(edited, pending);
        run_git(&["add", "--", "tracked.txt", "new.txt"]);
        assert_eq!(identity(), edited);
        run_git(&["reset", "-q", "HEAD", "--", "tracked.txt", "new.txt"]);
        std::fs::remove_file(root.join("tracked.txt")).unwrap();
        let deleted = identity();
        assert_ne!(deleted, edited);
        run_git(&["add", "-u", "--", "tracked.txt"]);
        run_git(&["add", "--", "new.txt"]);
        assert_eq!(identity(), deleted);
    }

    #[test]
    fn full_diff_identity_changes_even_when_visible_excerpt_is_identical() {
        let mut left = vec![b'a'; FULL_LIMIT + 1];
        let (prefix, digest, truncated) = capture_diff(left.as_slice()).unwrap();
        assert!(truncated);
        assert_eq!(prefix.len(), FULL_LIMIT);
        left[FULL_LIMIT] = b'b';
        let (other_prefix, other_digest, _) = capture_diff(left.as_slice()).unwrap();
        assert_eq!(prefix, other_prefix);
        assert_ne!(digest, other_digest);
    }
    #[test]
    fn package_context_keeps_stack_and_commands_without_unrelated_fields() {
        let package = br#"{"name":"demo","scripts":{"test":"vitest run"},"dependencies":{"react":"^19"},"privateNote":"omit this","token":"credential"}"#;
        let context = package_context(package);
        for expected in ["demo", "vitest run", "react"] {
            assert!(context.contains(expected));
        }
        assert!(!context.contains("omit this"));
        assert!(!context.contains("credential"));
    }
    #[test]
    fn context_preflight_is_content_based_and_bounds_utf8() {
        let small = finish("file".into(), "tiny".into(), false).unwrap();
        assert!(!small.large);
        let preview = serde_json::to_value(&small).unwrap();
        assert!(preview.get("summary").is_none());
        assert!(preview.get("full").is_none());
        assert!(preview.get("fingerprint").is_some());
        assert!(
            finish("file".into(), "x".repeat(75_000), false)
                .unwrap()
                .large
        );
        assert!(finish("file".into(), "tiny".into(), true).unwrap().large);
        let mut value = String::new();
        assert!(add_text(&mut value, "你好", 4));
        assert_eq!(value, "你");
        assert_ne!(
            finish("file".into(), "a".into(), false)
                .unwrap()
                .fingerprint,
            finish("file".into(), "b".into(), false)
                .unwrap()
                .fingerprint
        );
        assert!(sensitive_path("config/.env.local"));
        assert!(!sensitive_path("src/env.ts"));
    }
}
