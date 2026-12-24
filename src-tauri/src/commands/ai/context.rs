use super::super::{git, git_actions, git_graph};
use crate::{
    error::{AppError, AppResult},
    state,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::{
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
    pub estimated_tokens: usize,
    pub carry_tokens: usize,
    pub large: bool,
    pub truncated: bool,
    pub cacheable: bool,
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
        capture_diff,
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
    if text.len() <= remaining {
        target.push_str(text);
        false
    } else {
        target.push_str(&text[..text.floor_char_boundary(remaining)]);
        true
    }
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
    let status = git::read_status_cancel(root, cancel)?;
    if !status.is_repo || status.error.is_some() {
        return Err(AppError::new("Repository status is unavailable."));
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
    if scope.kind == "chat" {
        let base = collect_single(app, root, &status, scope, true, cancel)?;
        summary = base.summary;
        full = base.full;
        truncated |= base.truncated;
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
        let heading = format!("\nSelected {} {}\n", item.kind, item.revision);
        truncated |= add_text(&mut summary, &heading, SUMMARY_LIMIT);
        truncated |= add_text(&mut summary, &context.summary, SUMMARY_LIMIT);
        truncated |= add_text(&mut full, &heading, FULL_LIMIT);
        truncated |= add_text(&mut full, &context.full, FULL_LIMIT);
    }
    let mut context = finish(summary, full, truncated)?;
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
    let paths = status
        .staged
        .iter()
        .chain(&status.changes)
        .chain(&status.untracked)
        .flat_map(|file| std::iter::once(file.path.as_str()).chain(file.original_path.as_deref()))
        .filter(|path| !sensitive_path(path))
        .collect::<std::collections::BTreeSet<_>>();
    if paths.len() > PATH_LIMIT {
        return Ok(None);
    }
    let mut digest = Sha256::new();
    digest.update(status.head.as_bytes());
    digest.update([0]);
    digest.update(status.branch.as_bytes());
    let mut remaining = 32 * 1024 * 1024;
    let mut buffer = [0; 8192];
    for path in paths {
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

fn project_header(root: &Path, status: &git::GitStatus) -> String {
    format!("Project: {}\nPlatform: {}\nBranch: {}\nHEAD: {}\nAhead: {}; behind: {}\nOperation: {}\nStaged: {}; unstaged: {}; untracked: {}; conflicts: {}\n",
        root.display(), std::env::consts::OS, status.branch, status.head, status.ahead, status.behind,
        status.operation.as_ref().map(|operation| operation.kind.as_str()).unwrap_or("none"),
        status.staged.len(), status.changes.len(), status.untracked.len(), status.conflicts.len())
}

fn collect_single(
    app: &AppHandle,
    root: &Path,
    status: &git::GitStatus,
    scope: &Scope,
    include_project: bool,
    cancel: Option<&AtomicBool>,
) -> AppResult<Context> {
    let root_text = root.to_string_lossy();
    let mut summary = if include_project {
        project_header(root, status)
    } else {
        String::new()
    };
    let mut paths = scope.paths.clone();
    let allowed_paths = match scope.kind.as_str() {
        "staged" => Some(
            status
                .staged
                .iter()
                .map(|file| file.path.clone())
                .collect::<Vec<_>>(),
        ),
        "changes" => Some(
            status
                .changes
                .iter()
                .chain(&status.untracked)
                .chain(&status.conflicts)
                .map(|file| file.path.clone())
                .collect(),
        ),
        "conflict" => Some(
            status
                .conflicts
                .iter()
                .map(|file| file.path.clone())
                .collect(),
        ),
        "chat" | "error" | "action" => Some(Vec::new()),
        "commit" | "branch" => None,
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    if let Some(allowed) = &allowed_paths {
        if paths.is_empty() {
            paths = allowed.clone();
        } else if paths.iter().any(|path| !allowed.contains(path)) {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    let mut truncated = paths.len() > PATH_LIMIT;
    let mut cacheable = !truncated;
    let mut identity = Sha256::new();
    paths.truncate(PATH_LIMIT);
    for path in &paths {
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
        state::assert_inside(root, &target)?;
        truncated |= add_text(&mut summary, &format!("{path}\n"), SUMMARY_LIMIT);
    }
    let mut patch_args = vec![
        "--literal-pathspecs".to_owned(),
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
                    "--literal-pathspecs".into(),
                    "show".into(),
                    "--format=".into(),
                    "--no-ext-diff".into(),
                    "--no-textconv".into(),
                    "--full-index".into(),
                    sha,
                ];
            }
        }
        "branch" => {
            let sha = ref_sha(&root_text, &scope.revision, cancel)?;
            patch_args.extend(["HEAD".into(), sha.clone()]);
            let log = git_text(
                &root_text,
                &[
                    "log",
                    "--left-right",
                    "--oneline",
                    "-n",
                    "100",
                    &format!("HEAD...{sha}"),
                ],
                SUMMARY_LIMIT,
                cancel,
            )?;
            truncated |= add_text(
                &mut summary,
                &format!("\nUnique commits:\n{log}"),
                SUMMARY_LIMIT,
            );
        }
        _ => {}
    }
    let has_diff = matches!(
        scope.kind.as_str(),
        "staged" | "changes" | "conflict" | "commit" | "branch"
    );
    let mut full = String::new();
    if has_diff {
        let mut stats = patch_args.clone();
        stats.push("--stat".into());
        stats.push("--".into());
        stats.extend(paths.iter().cloned());
        let refs: Vec<_> = stats.iter().map(String::as_str).collect();
        if let Ok(stat) = git_text(&root_text, &refs, SUMMARY_LIMIT, cancel) {
            truncated |= add_text(&mut summary, &stat, SUMMARY_LIMIT);
        }
        let safe_paths: Vec<_> = paths
            .iter()
            .filter(|path| !sensitive_path(path))
            .cloned()
            .collect();
        if !paths.is_empty() && safe_paths.len() != paths.len() {
            add_text(
                &mut summary,
                "\nSensitive configuration contents omitted.\n",
                SUMMARY_LIMIT,
            );
        }
        patch_args.push("--".into());
        patch_args.extend(safe_paths.iter().cloned());
        // Exclude known credential files even in whole-branch/history scopes.
        if paths.is_empty() {
            // Literal pathspecs are not suitable for exclusion magic. Enumerate changed paths first.
            let mut list = patch_args.clone();
            list.insert(list.len() - 1, "--name-only".into());
            list.insert(list.len() - 1, "-z".into());
            let refs: Vec<_> = list.iter().map(String::as_str).collect();
            let names = git_text(&root_text, &refs, 32 * 1024, cancel)?;
            let complete = names.rsplit_once('\0').map_or("", |(complete, _)| complete);
            let selected: Vec<_> = complete
                .split('\0')
                .filter(|name| !name.is_empty())
                .filter(|name| !sensitive_path(name))
                .take(PATH_LIMIT)
                .map(str::to_owned)
                .collect();
            truncated |=
                names.len() >= 32 * 1024 || names.split_terminator('\0').count() > selected.len();
            cacheable &= !truncated;
            patch_args.extend(selected);
            if patch_args.last().is_some_and(|arg| arg == "--") {
                return finish(summary, full, truncated);
            }
        }
        if paths.is_empty() || !safe_paths.is_empty() {
            let (diff, digest, clipped) = diff_snapshot(&root_text, &patch_args, cancel)?;
            identity.update(digest);
            truncated |= clipped;
            truncated |= add_text(&mut full, &super::redact(&diff), FULL_LIMIT);
        }
        if scope.kind == "changes" || scope.kind == "conflict" {
            for path in safe_paths.iter().filter(|path| {
                scope.kind == "conflict" || status.untracked.iter().any(|file| &file.path == *path)
            }) {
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
                                truncated |= add_text(
                                    &mut full,
                                    &format!("\nFile {path}:\n{}", super::redact(&text)),
                                    FULL_LIMIT,
                                );
                            }
                        }
                    }
                }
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
        estimated_tokens,
        carry_tokens: 0,
        large: truncated || estimated_tokens > 24_000,
        truncated,
        cacheable: !truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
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
        let edited = identity();
        assert_ne!(edited, pending);
        run_git(&["reset", "-q", "HEAD", "--", "tracked.txt", "new.txt"]);
        assert_eq!(identity(), edited);
        std::fs::remove_file(root.join("tracked.txt")).unwrap();
        let deleted = identity();
        assert_ne!(deleted, edited);
        run_git(&["add", "-u", "--", "tracked.txt"]);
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
