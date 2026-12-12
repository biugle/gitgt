//! Explicit local-only batch cleanup. Preview and execution share fresh ref/worktree guards.
use super::{
    git,
    git_graph::{bounded, limits, read_job, run_command_timeout, strings},
    git_recovery,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::atomic::AtomicBool,
};
use tauri::{AppHandle, Emitter, State, Window};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupPreview {
    pub kind: String,
    pub count: usize,
    pub names: Vec<String>,
    pub omitted_names: Vec<String>,
    pub protected: Vec<String>,
    pub unmerged: usize,
    pub force: bool,
    pub fingerprint: String,
}
struct Plan {
    preview: CleanupPreview,
    refs: Vec<(String, String)>,
}
fn read(root: &str, args: &[&str], cancel: Option<&AtomicBool>) -> AppResult<String> {
    Ok(String::from_utf8_lossy(&bounded(
        root,
        &strings(args),
        limits().structured_bytes,
        cancel,
    )?)
    .into_owned())
}
fn plan(root: &str, kind: &str, force: bool, cancel: Option<&AtomicBool>) -> AppResult<Plan> {
    let prefix = match kind {
        "stashes" => "refs/stash",
        "tags" => "refs/tags/",
        "branches" => "refs/heads/",
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    if force && kind != "branches" {
        return Err(AppError::c("git.invalidQuery"));
    }
    let refs = read(
        root,
        &[
            "for-each-ref",
            "--sort=refname",
            "--format=%(refname)%00%(objectname)",
            prefix,
        ],
        cancel,
    )?;
    let mut hash = Sha256::new();
    hash.update(kind.as_bytes());
    hash.update([force as u8]);
    hash.update(refs.as_bytes());
    let mut protected = HashSet::new();
    let mut merged = HashSet::new();
    if kind == "branches" {
        let status = git::read_status(Path::new(root))?;
        if status.operation.is_some() {
            return Err(AppError::c("git.branchDirty"));
        }
        if let Ok(current) = git_recovery::reset_target_branch(root) {
            protected.insert(current);
        }
        let worktrees = read(root, &["worktree", "list", "--porcelain"], cancel)?;
        hash.update(worktrees.as_bytes());
        hash.update(status.head.as_bytes());
        hash.update(status.branch.as_bytes());
        for line in worktrees.lines() {
            if let Some(name) = line.strip_prefix("branch refs/heads/") {
                protected.insert(name.to_owned());
            }
        }
        if !status.head.is_empty() {
            let names = read(
                root,
                &[
                    "for-each-ref",
                    "--merged=HEAD",
                    "--format=%(refname)",
                    "refs/heads/",
                ],
                cancel,
            )?;
            hash.update(names.as_bytes());
            merged.extend(names.lines().map(str::to_owned));
        }
    }
    let mut names = Vec::new();
    let mut omitted_names = Vec::new();
    let mut candidates = Vec::new();
    let mut unmerged = 0;
    for line in refs.lines() {
        let Some((name, sha)) = line.split_once('\0') else {
            return Err(AppError::c("git.invalidQuery"));
        };
        if kind == "stashes" && name != "refs/stash" {
            continue;
        }
        if !name.starts_with(prefix) || name.chars().any(char::is_control) {
            return Err(AppError::c("git.invalidQuery"));
        }
        super::git_graph::valid_sha(sha)?;
        let short = name.strip_prefix(prefix).unwrap_or(name);
        if kind == "branches" {
            if protected.contains(short) {
                continue;
            }
            if !merged.contains(name) {
                unmerged += 1;
                if !force {
                    continue;
                }
            }
        }
        if candidates.len() >= 10000 {
            return Err(AppError::c("git.outputLimit"));
        }
        if names.len() < 100 {
            names.push(short.to_owned());
        } else {
            omitted_names.push(short.to_owned());
        }
        candidates.push((name.to_owned(), sha.to_owned()));
    }
    let count = if kind == "stashes" && !candidates.is_empty() {
        let stack = read(
            root,
            &["reflog", "show", "--format=%H%x00%gs", "refs/stash"],
            cancel,
        )?;
        hash.update(stack.as_bytes());
        let entries = stack.lines().collect::<Vec<_>>();
        if entries.len() > limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
        let format_stash = |index: usize, line: &str| {
            format!(
                "stash@{{{index}}} {}",
                line.split_once('\0')
                    .map(|(_, message)| message)
                    .unwrap_or("")
            )
        };
        names = entries
            .iter()
            .take(100)
            .enumerate()
            .map(|(index, line)| format_stash(index, line))
            .collect();
        omitted_names = entries
            .iter()
            .enumerate()
            .skip(100)
            .map(|(index, line)| format_stash(index, line))
            .collect();
        entries.len()
    } else {
        candidates.len()
    };
    let mut protected: Vec<String> = protected.into_iter().collect();
    protected.sort();
    hash.update(protected.join("\n").as_bytes());
    Ok(Plan {
        preview: CleanupPreview {
            kind: kind.into(),
            count,
            names,
            omitted_names,
            protected: protected.into_iter().take(100).collect(),
            unmerged,
            force,
            fingerprint: format!("{:x}", hash.finalize()),
        },
        refs: candidates,
    })
}
pub(super) fn execute(root: &str, expected: &CleanupPreview) -> AppResult<()> {
    let current = plan(root, &expected.kind, expected.force, None)?;
    if current.preview.fingerprint != expected.fingerprint
        || current.preview.count != expected.count
    {
        return Err(AppError::c("git.cleanupChanged"));
    }
    if current.refs.is_empty() {
        return Ok(());
    }
    if expected.kind == "branches" {
        // Git's branch command still protects worktrees, including concurrent external checkouts.
        let mut at = 0;
        while at < current.refs.len() {
            let actual = read(
                root,
                &[
                    "for-each-ref",
                    "--format=%(refname)%00%(objectname)",
                    "refs/heads/",
                ],
                None,
            )?;
            let actual: HashMap<&str, &str> = actual
                .lines()
                .filter_map(|line| line.split_once('\0'))
                .collect();
            let mut args = strings(&["branch", if expected.force { "-D" } else { "-d" }, "--"]);
            let mut bytes = 0;
            while at < current.refs.len() && bytes < 12000 {
                let (name, sha) = &current.refs[at];
                if actual.get(name.as_str()).copied() != Some(sha.as_str()) {
                    return Err(AppError::c("git.cleanupChanged"));
                }
                let name = name.strip_prefix("refs/heads/").unwrap();
                bytes += name.len() + 1;
                args.push(name.to_owned());
                at += 1;
            }
            let mut command = git::git_cmd(root);
            command.args(&args);
            super::git_graph::run_mutation_timeout(
                &mut command,
                root,
                &args,
                None,
                limits().operation_timeout_seconds,
            )?;
        }
    } else {
        let mut input = String::from("start\n");
        for (name, sha) in current.refs {
            input.push_str(&format!("delete {name} {sha}\n"));
        }
        input.push_str("prepare\ncommit\n");
        if input.len() > limits().structured_bytes {
            return Err(AppError::c("git.outputLimit"));
        }
        let args = strings(&["update-ref", "--stdin"]);
        let mut command = git::git_cmd(root);
        command.args(&args);
        run_command_timeout(
            &mut command,
            root,
            &args,
            limits().mutation_log_bytes,
            None,
            Some(input.as_bytes()),
            limits().operation_timeout_seconds,
        )?;
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_cleanup_preview(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    kind: String,
    force: bool,
    request_id: String,
) -> AppResult<CleanupPreview> {
    let root = state.authorize_window(window.label(), &root)?;
    let root = root.to_string_lossy();
    let guard = read_job(&state, &window, &root, &request_id)?;
    Ok(plan(&root, &kind, force, Some(&guard.job.cancel))?.preview)
}
#[tauri::command(async)]
pub fn git_cleanup_execute(
    app: AppHandle,
    state: State<'_, AppState>,
    window: Window,
    root: String,
    preview: CleanupPreview,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    execute(&root.to_string_lossy(), &preview)?;
    app.emit("git:refs-changed", ())
        .map_err(|error| AppError::new(error.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;
    #[test]
    fn cleanup_preserves_current_occupied_and_unmerged_branches_and_rechecks_preview() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["branch", "merged"]);
        repo.git(&["branch", "occupied"]);
        let worktree = repo.root.join("another-worktree");
        repo.git(&["worktree", "add", worktree.to_str().unwrap(), "occupied"]);
        repo.git(&["checkout", "-b", "unmerged"]);
        repo.write("b", "new");
        repo.commit("unmerged");
        repo.git(&["checkout", "main"]);
        let preview = plan(repo.path(), "branches", false, None).unwrap().preview;
        assert_eq!(preview.names, ["merged"]);
        assert_eq!(preview.unmerged, 1);
        repo.git(&["branch", "added-after-preview"]);
        assert_eq!(
            execute(repo.path(), &preview).unwrap_err().code,
            "git.cleanupChanged"
        );
        let preview = plan(repo.path(), "branches", false, None).unwrap().preview;
        execute(repo.path(), &preview).unwrap();
        let names = repo.git(&["branch", "--format=%(refname:short)"]);
        assert!(names.contains("main") && names.contains("occupied") && names.contains("unmerged"));
        assert!(!names.lines().any(|name| name == "merged"));
        let preview = plan(repo.path(), "branches", true, None).unwrap().preview;
        assert_eq!(preview.names, ["unmerged"]);
        execute(repo.path(), &preview).unwrap();
        repo.git(&["worktree", "remove", worktree.to_str().unwrap()]);
    }
    #[test]
    fn tags_clear_only_local_tags_and_stashes_clear_reflogs_without_touching_changes() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        let sha = repo.commit("base");
        repo.git(&["tag", "local"]);
        repo.git(&["update-ref", "refs/gitgt/remote-tags/origin/remote", &sha]);
        execute(
            repo.path(),
            &plan(repo.path(), "tags", false, None).unwrap().preview,
        )
        .unwrap();
        assert!(repo.git(&["tag", "--list"]).is_empty());
        assert_eq!(
            repo.git(&["rev-parse", "refs/gitgt/remote-tags/origin/remote"])
                .trim(),
            sha
        );
        for i in 0..2 {
            repo.write("a", &format!("stash {i}"));
            repo.git(&["stash", "push", "-m", &format!("entry {i}")]);
        }
        repo.write("a", "keep this work");
        let preview = plan(repo.path(), "stashes", false, None).unwrap().preview;
        assert_eq!(preview.count, 2);
        execute(repo.path(), &preview).unwrap();
        assert!(repo.git(&["stash", "list"]).is_empty());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "keep this work"
        );
    }

    #[test]
    fn tag_cleanup_keeps_the_first_hundred_and_returns_every_omitted_name() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        for index in 0..101 {
            repo.git(&["tag", &format!("preview-{index:03}")]);
        }

        let preview = plan(repo.path(), "tags", false, None).unwrap().preview;
        assert_eq!(preview.count, 101);
        assert_eq!(preview.names.len(), 100);
        assert_eq!(preview.omitted_names, ["preview-100"]);
        assert_eq!(
            preview.names.first().map(String::as_str),
            Some("preview-000")
        );
        assert_eq!(
            preview.names.last().map(String::as_str),
            Some("preview-099")
        );

        execute(repo.path(), &preview).unwrap();
        assert!(repo.git(&["tag", "--list"]).is_empty());
    }
}
