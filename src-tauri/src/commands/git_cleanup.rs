//! Explicit batch cleanup. Preview and execution share fresh ref/worktree guards.
use super::{
    git,
    git_graph::{bounded, limits, read_job, run_command_timeout, strings},
    git_recovery, git_ui,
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
    #[serde(default, skip_serializing_if = "Vec::is_empty", skip_deserializing)]
    pub branches: Vec<BranchRow>,
    #[serde(default, skip_serializing_if = "Option::is_none", skip_deserializing)]
    pub merge_base: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_ref: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty", skip_deserializing)]
    pub remote_bases: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selected: Option<Vec<String>>,
    #[serde(default)]
    pub delete_remote: bool,
    pub remote_fingerprint: Option<String>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchRow {
    name: String,
    tip: String,
    upstream: String,
    remote: Option<String>,
    #[serde(skip)]
    lease: Option<(String, String)>,
    ahead: u32,
    behind: u32,
    gone: bool,
    date: String,
    merged: bool,
    protected: bool,
}
struct Plan {
    preview: CleanupPreview,
    refs: Vec<(String, String)>,
    unmerged_refs: Vec<(String, String)>,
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
    plan_for(root, kind, force, cancel, None)
}
fn plan_for(
    root: &str,
    kind: &str,
    force: bool,
    cancel: Option<&AtomicBool>,
    base_ref: Option<&str>,
) -> AppResult<Plan> {
    if base_ref.is_some() && (kind != "branches" || force) {
        return Err(AppError::c("git.invalidQuery"));
    }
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
    let mut merge_base = None;
    if kind == "branches" {
        let status = git::read_status(Path::new(root))?;
        status.require_no_operation()?;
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
        // Resolve only enumerated refs. Never parse a user-supplied revision expression.
        let remote = if base_ref.is_some_and(|v| v.starts_with("refs/remotes/")) {
            read(
                root,
                &[
                    "for-each-ref",
                    "--format=%(refname)%00%(objectname)",
                    "refs/remotes/",
                ],
                cancel,
            )?
        } else {
            String::new()
        };
        let base = if let Some(target) = base_ref {
            let tip = refs
                .lines()
                .chain(remote.lines())
                .filter_map(|row| row.split_once('\0'))
                .find(|(name, _)| *name == target)
                .map(|(_, sha)| sha)
                .ok_or_else(|| AppError::c("git.cleanupChanged"))?;
            super::git_graph::valid_sha(tip)?;
            if let Some(name) = target.strip_prefix("refs/heads/") {
                protected.insert(name.to_owned());
            }
            hash.update(target.as_bytes());
            hash.update(tip.as_bytes());
            tip
        } else {
            &status.head
        };
        if !base.is_empty() {
            merge_base = Some(
                if status.branch == "(detached)" || status.branch.is_empty() {
                    format!("HEAD · {}", status.head.chars().take(8).collect::<String>())
                } else {
                    status.branch.clone()
                },
            );
            let names = read(
                root,
                &[
                    "for-each-ref",
                    &format!("--merged={base}"),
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
    let mut unmerged_refs = Vec::new();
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
                    unmerged_refs.push((name.to_owned(), sha.to_owned()));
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
            branches: Vec::new(),
            base_ref: base_ref.map(str::to_owned),
            remote_bases: Vec::new(),
            merge_base,
            selected: None,
            delete_remote: false,
            remote_fingerprint: None,
            kind: kind.into(),
            count,
            names,
            omitted_names,
            protected,
            unmerged,
            force,
            fingerprint: format!("{:x}", hash.finalize()),
        },
        refs: candidates,
        unmerged_refs,
    })
}
pub(super) fn execute(root: &str, expected: &CleanupPreview) -> AppResult<()> {
    if (expected.base_ref.is_some() || expected.delete_remote) && expected.selected.is_none() {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut current = plan_for(
        root,
        &expected.kind,
        expected.force && expected.selected.is_none(),
        None,
        expected.base_ref.as_deref(),
    )?;
    if current.preview.fingerprint != expected.fingerprint
        || current.preview.count != expected.count
    {
        return Err(AppError::c("git.cleanupChanged"));
    }
    let mut upstreams = Vec::new();
    if let Some(selected) = &expected.selected {
        if expected.kind != "branches" || selected.is_empty() {
            return Err(AppError::c("git.invalidQuery"));
        }
        let names: HashSet<_> = selected.iter().map(String::as_str).collect();
        if expected.force {
            if !current
                .unmerged_refs
                .iter()
                .any(|(name, _)| names.contains(&name["refs/heads/".len()..]))
            {
                return Err(AppError::c("git.invalidQuery"));
            }
            current.refs.append(&mut current.unmerged_refs);
        }
        current.refs.retain(|(name, _)| {
            name.strip_prefix("refs/heads/")
                .is_some_and(|short| names.contains(short))
        });
        if current.refs.len() != selected.len() {
            return Err(AppError::c("git.cleanupChanged"));
        }
        if expected.delete_remote {
            review(root, &mut current.preview, None)?;
            if current.preview.remote_fingerprint != expected.remote_fingerprint {
                return Err(AppError::c("git.cleanupChanged"));
            }
            let mut seen = HashSet::new();
            for row in &current.preview.branches {
                if !names.contains(row.name.as_str()) {
                    continue;
                }
                let (Some(label), Some((tracking, tip))) = (&row.remote, &row.lease) else {
                    continue;
                };
                let source = git_ui::upstream(root, &row.name)?;
                let branch = source
                    .destination
                    .strip_prefix("refs/heads/")
                    .ok_or_else(|| AppError::c("git.invalidQuery"))?;
                if &source.tracking != tracking
                    || format!("{}/{branch}", source.remote) != *label
                    || git_ui::oid(root, tracking)? != *tip
                {
                    return Err(AppError::c("git.cleanupChanged"));
                }
                if seen.insert((source.remote.clone(), source.destination.clone())) {
                    git_ui::require_branch_write_target(root, &source.remote)?;
                    let tip = tip.clone();
                    upstreams.push((source, tip));
                }
            }
            if upstreams.is_empty() {
                return Err(AppError::c("git.noUpstream"));
            }
        }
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
        for (source, tip) in upstreams {
            let mut result = git_ui::BranchDeleteResult {
                local_deleted: true,
                remote_deleted: false,
                error: None,
            };
            git_ui::delete_upstream(root, source, tip, &mut result)?;
            if let Some(error) = result.error {
                return Err(error);
            }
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
fn review(root: &str, result: &mut CleanupPreview, cancel: Option<&AtomicBool>) -> AppResult<()> {
    let remotes = read(
        root,
        &[
            "for-each-ref",
            "--format=%(symref)%00%(refname:strip=2)%00%(objectname)",
            "refs/remotes/",
        ],
        cancel,
    )?;
    let mut tips = HashMap::new();
    for line in remotes.lines() {
        if let Some(name) = line.strip_prefix('\0') {
            if result.remote_bases.len() >= limits().normal.refs {
                return Err(AppError::c("git.outputLimit"));
            }
            if let Some((name, sha)) = name.split_once('\0') {
                tips.insert(format!("refs/remotes/{name}"), sha);
                result.remote_bases.push(name.to_owned());
            }
        }
    }
    let output = read(
            root,
            &[
                "for-each-ref",
                "--sort=-committerdate",
                "--format=%(refname:strip=2)%00%(objectname)%00%(upstream:short)%00%(upstream:track)%00%(committerdate:short)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)",
                "refs/heads/",
            ],
            cancel,
        )?;
    let mut snapshot = Sha256::new();
    snapshot.update(remotes.as_bytes());
    snapshot.update(output.as_bytes());
    result.remote_fingerprint = Some(format!("{:x}", snapshot.finalize()));
    let candidates: HashSet<_> = result
        .names
        .iter()
        .chain(&result.omitted_names)
        .map(String::as_str)
        .collect();
    for line in output.lines() {
        let fields = line.split('\0').collect::<Vec<_>>();
        let [name, tip, upstream, tracking, date, tracking_ref, remote, dest] = fields.as_slice()
        else {
            return Err(AppError::c("git.invalidQuery"));
        };
        if result.branches.len() >= limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
        let lease = tips
            .get(*tracking_ref)
            .filter(|_| {
                !remote.is_empty()
                    && dest.starts_with("refs/heads/")
                    && *tracking != "[gone]"
                    && result.base_ref.as_deref() != Some(*tracking_ref)
            })
            .map(|sha| (tracking_ref.to_string(), sha.to_string()));
        result.branches.push(BranchRow {
            name: name.to_string(),
            tip: tip.to_string(),
            upstream: upstream.to_string(),
            remote: lease
                .as_ref()
                .map(|_| format!("{remote}/{}", &dest["refs/heads/".len()..])),
            lease,
            ahead: git::tracking_count(tracking, "ahead"),
            behind: git::tracking_count(tracking, "behind"),
            gone: *tracking == "[gone]",
            date: date.to_string(),
            merged: candidates.contains(*name),
            protected: result.protected.iter().any(|v| v == *name),
        });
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
    organize: Option<bool>,
    base_ref: Option<String>,
) -> AppResult<CleanupPreview> {
    let root = state.authorize_window(window.label(), &root)?;
    let root = root.to_string_lossy();
    let guard = read_job(&state, &window, &root, &request_id)?;
    let cancel = Some(&guard.job.cancel);
    let mut result = if let Some(target) = base_ref.as_deref() {
        plan_for(&root, &kind, force, cancel, Some(target))?
    } else {
        plan(&root, &kind, force, cancel)?
    }
    .preview;
    if organize == Some(true) && kind == "branches" && !force {
        review(&root, &mut result, cancel)?;
    }
    result.protected.truncate(100);
    Ok(result)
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
    fn switching_merge_target_replans_without_checking_out_or_allowing_stale_deletion() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["checkout", "-b", "feature"]);
        repo.write("a", "feature");
        let tip = repo.commit("feature");
        repo.git(&["branch", "review"]);
        repo.git(&["update-ref", "refs/remotes/origin/review", &tip]);
        repo.git(&["checkout", "main"]);
        let original = plan(repo.path(), "branches", false, None).unwrap().preview;
        assert!(original.names.is_empty());
        let mut local = plan_for(
            repo.path(),
            "branches",
            false,
            None,
            Some("refs/heads/review"),
        )
        .unwrap()
        .preview;
        assert_eq!(local.names, ["feature"]);
        assert!(local.protected.contains(&"review".to_owned()));
        assert!(plan_for(repo.path(), "branches", false, None, Some("HEAD~1")).is_err());
        let mut remote = plan_for(
            repo.path(),
            "branches",
            false,
            None,
            Some("refs/remotes/origin/review"),
        )
        .unwrap()
        .preview;
        assert_eq!(remote.count, 2);
        remote.selected = Some(vec!["feature".into()]);
        repo.git(&["update-ref", "refs/remotes/origin/review", "main"]);
        assert!(execute(repo.path(), &remote).is_err());
        local.selected = Some(vec!["feature".into()]);
        repo.git(&["branch", "-f", "review", "main"]);
        assert!(execute(repo.path(), &local).is_err());
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "main");
        assert_eq!(repo.git(&["rev-parse", "feature"]).trim(), tip);
    }
    #[test]
    fn organized_force_requires_an_unmerged_selection_and_keeps_protected_refs() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.git(&["checkout", "-b", "topic"]);
        repo.write("a", "new");
        repo.commit("topic");
        repo.git(&["checkout", "main"]);
        let mut preview = plan(repo.path(), "branches", false, None).unwrap().preview;
        preview.selected = Some(vec!["topic".into()]);
        assert!(execute(repo.path(), &preview).is_err());
        preview.force = true;
        preview.selected = Some(vec!["main".into(), "topic".into()]);
        assert!(execute(repo.path(), &preview).is_err());
        preview.selected = Some(vec!["topic".into()]);
        execute(repo.path(), &preview).unwrap();
        assert_eq!(repo.git(&["branch", "--list"]).trim(), "* main");
    }

    #[test]
    fn organized_remote_deletion_requires_an_opt_in_and_a_fresh_tracking_tip() {
        let remote = TestRepo::new();
        remote.write("a", "base");
        remote.commit("base");
        remote.git(&["branch", "topic"]);
        let repo = TestRepo::new();
        repo.git(&["remote", "add", "origin", remote.path()]);
        repo.git(&["fetch", "origin"]);
        repo.git(&["checkout", "-b", "local", "origin/main"]);
        repo.git(&["branch", "--track", "other", "origin/topic"]);
        let preview = || {
            let mut result = plan(repo.path(), "branches", false, None).unwrap().preview;
            review(repo.path(), &mut result, None).unwrap();
            result.selected = Some(vec!["other".into()]);
            result
        };
        let local = preview();
        assert_eq!(
            local
                .branches
                .iter()
                .find(|r| r.name == "other")
                .unwrap()
                .remote
                .as_deref(),
            Some("origin/topic")
        );
        execute(repo.path(), &local).unwrap();
        assert_eq!(remote.git(&["branch", "--list", "topic"]).trim(), "topic");
        repo.git(&["branch", "--track", "other", "origin/topic"]);
        let mut both = preview();
        both.delete_remote = true;
        remote.git(&["checkout", "topic"]);
        remote.write("a", "advanced");
        remote.commit("advanced");
        remote.git(&["checkout", "main"]);
        repo.git(&["fetch", "origin"]);
        assert!(execute(repo.path(), &both).is_err());
        assert_eq!(repo.git(&["branch", "--list", "other"]).trim(), "other");
        both = preview();
        both.delete_remote = true;
        execute(repo.path(), &both).unwrap();
        assert!(remote.git(&["branch", "--list", "topic"]).trim().is_empty());
    }

    #[test]
    fn selected_cleanup_cannot_expand_beyond_safe_candidates() {
        let repo = TestRepo::new();
        repo.write("file", "v1");
        repo.commit("start");
        for name in ["keep", "remove"] {
            repo.git(&["branch", name]);
        }
        let mut preview = plan(repo.path(), "branches", false, None).unwrap().preview;
        preview.selected = Some(vec!["main".into(), "remove".into()]);
        assert!(execute(repo.path(), &preview).is_err());
        preview.selected = Some(vec!["remove".into()]);
        execute(repo.path(), &preview).unwrap();
        assert_eq!(
            repo.git(&["branch", "--format=%(refname:short)"])
                .lines()
                .collect::<Vec<_>>(),
            ["keep", "main"]
        );
    }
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
        assert_eq!(preview.merge_base.as_deref(), Some("main"));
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
