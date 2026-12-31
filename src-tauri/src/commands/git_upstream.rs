//! Local branch tracking only. No checkout, network access, branch creation or ref updates.
use super::{
    git_command_history,
    git_config::{edit_locked, remote_names, remote_owner},
    git_graph::{bounded, limits, local_bounded, read_job, strings, valid_sha},
    git_remote::{change_value, configured},
    git_repositories::common_git_directory,
    git_ui::FetchRules,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{Emitter, State, Window};

#[derive(Serialize, Deserialize, PartialEq, Debug)]
pub struct Target {
    remote: String,
    branch: String,
}

pub(super) type TrackingSettings = [Option<String>; 2];

#[derive(Serialize)]
pub struct Preview {
    current: Option<Target>,
    choices: BTreeMap<String, BTreeSet<String>>,
    snapshot: String,
    #[serde(skip)]
    settings: TrackingSettings,
}

fn keys(branch: &str) -> [String; 2] {
    [
        format!("branch.{branch}.remote"),
        format!("branch.{branch}.merge"),
    ]
}

fn preview(
    root: &str,
    branch: &str,
    expected_tip: Option<&str>,
    cancel: &AtomicBool,
) -> AppResult<Preview> {
    if branch.is_empty()
        || branch.len() > 1024
        || branch.starts_with('-')
        || branch.chars().any(char::is_control)
    {
        return Err(AppError::c("git.invalidBranch"));
    }
    let local = format!("refs/heads/{branch}");
    local_bounded(root, &["check-ref-format", &local], 1024, cancel)?;
    let remotes = remote_names(root, Some(cancel))?;
    let names: HashSet<_> = remotes.iter().map(String::as_str).collect();
    let mut digest = Sha256::new();
    digest.update(local.as_bytes());
    let mut settings = [None, None];
    let keys = keys(branch);
    let mut rules = HashMap::<&str, FetchRules>::new();
    let mut available = HashSet::new();
    // Read all relevant config once, including broken upstreams whose tracking ref is gone.
    // Neither URLs nor unrecognized branch.remote values are sent to the WebView.
    let args = strings(&[
        "config",
        "--null",
        "--get-regexp",
        r"^(remote\..+\.(url|fetch)|branch\..+\.(remote|merge))$",
    ]);
    let config = {
        let _private = git_command_history::suppress();
        match bounded(root, &args, limits().normal.output_bytes, Some(cancel)) {
            Ok(value) => value,
            Err(e) if e.params.get("exitCode").map(String::as_str) == Some("1") => Vec::new(),
            Err(e) => return Err(e),
        }
    };
    for record in std::str::from_utf8(&config)
        .map_err(|_| AppError::c("git.invalidRemote"))?
        .split_terminator('\0')
    {
        let Some((key, value)) = record.split_once('\n') else {
            continue;
        };
        if let Some(index) = keys.iter().position(|k| k == key) {
            if settings[index].replace(value.to_owned()).is_some() {
                return Err(AppError::c("git.upstreamComplex"));
            }
        } else if let Some((name, field)) = key
            .strip_prefix("remote.")
            .and_then(|key| key.rsplit_once('.'))
        {
            if field == "fetch" {
                rules.entry(name).or_default().add(name, value);
            } else if !value.is_empty() {
                available.insert(name);
            }
        } else {
            continue;
        }
        digest.update([0]);
        digest.update(record.as_bytes());
    }
    let current = settings[1].as_deref().map(|merge| Target {
        remote: settings[0]
            .as_deref()
            .filter(|name| names.contains(name))
            .unwrap_or_default()
            .into(),
        branch: merge.strip_prefix("refs/heads/").unwrap_or(merge).into(),
    });
    let refs = local_bounded(
        root,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(symref)",
            &local,
            "refs/remotes/",
        ],
        limits().normal.output_bytes,
        cancel,
    )?;
    let mut choices = BTreeMap::<String, BTreeSet<String>>::new();
    let mut found = false;
    let mut budget = limits().normal.output_bytes;
    let mut output = limits().normal.output_bytes;
    for (index, line) in std::str::from_utf8(&refs)
        .map_err(|_| AppError::c("git.invalidBranch"))?
        .lines()
        .enumerate()
    {
        if cancel.load(Ordering::Relaxed) {
            return Err(AppError::c("git.readCancelled"));
        }
        if index >= limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
        let mut fields = line.split('\0');
        let reference = fields.next().unwrap_or_default();
        let tip = fields.next().unwrap_or_default();
        if fields.next() != Some("") {
            continue;
        }
        valid_sha(tip)?;
        if reference == local {
            found = expected_tip.is_none_or(|id| id.len() >= 4 && tip.starts_with(id));
        } else if let Some(path) = reference.strip_prefix("refs/remotes/") {
            let Some(owner) = remote_owner(path, &names) else {
                continue;
            };
            let Some(mapping) = rules.get(owner).filter(|_| available.contains(owner)) else {
                continue;
            };
            let Some(target) = mapping.branch(owner, path, &mut budget)? else {
                continue;
            };
            if remote_owner(&format!("{owner}/{target}"), &names) != Some(owner)
                || target.starts_with('-')
            {
                continue;
            }
            output = output
                .checked_sub(target.len() + owner.len())
                .ok_or_else(|| AppError::c("git.outputLimit"))?;
            choices.entry(owner.into()).or_default().insert(target);
        } else {
            continue;
        }
        digest.update([0]);
        digest.update(line.as_bytes());
    }
    if !found {
        return Err(AppError::c("git.upstreamChanged"));
    }
    Ok(Preview {
        current,
        choices,
        snapshot: format!("{:x}", digest.finalize()),
        settings,
    })
}

// A single matching local remote can be kept while adding the missing merge key.
// Inherited, conflicting or ambiguous settings require explicit review.
pub(super) fn first_push_settings(
    root: &str,
    branch: &str,
    remote: &str,
) -> AppResult<Option<TrackingSettings>> {
    let [remote_key, merge_key] = keys(branch);
    let values = configured(root, &remote_key, false, None)?;
    let existing = match values.as_slice() {
        [] => None,
        [name] if name == remote && configured(root, &remote_key, true, None)? == values => {
            Some(name.clone())
        }
        _ => return Ok(None),
    };
    if !configured(root, &merge_key, false, None)?.is_empty() {
        return Ok(None);
    }
    Ok(Some([existing, None]))
}

fn edit_tracking(
    root: &str,
    branch: &str,
    target: Option<&Target>,
    check: impl FnOnce() -> AppResult<TrackingSettings>,
) -> AppResult<()> {
    let config = common_git_directory(Path::new(root))?.join("config");
    if std::fs::symlink_metadata(&config)?.file_type().is_symlink() {
        return Err(AppError::c("git.configUnavailable"));
    }
    edit_locked(&config, |lock| {
        let settings = check()?;
        let desired = [
            target.map(|t| t.remote.clone()),
            target.map(|t| format!("refs/heads/{}", t.branch)),
        ];
        for ((key, previous), next) in keys(branch).iter().zip(settings).zip(desired) {
            if previous != next {
                let mode = if next.is_some() {
                    "--replace-all"
                } else {
                    "--unset-all"
                };
                change_value(root, lock, mode, key, next.as_deref())?;
            }
        }
        Ok(())
    })
}

pub(super) fn track_pushed(
    root: &str,
    branch: &str,
    sha: &str,
    remote: &str,
    destination: &str,
    first_push: Option<&TrackingSettings>,
) -> AppResult<()> {
    let target = Target {
        remote: remote.into(),
        branch: destination.into(),
    };
    // Do not hold config.lock during the network operation or a user hook.
    edit_tracking(root, branch, Some(&target), || {
        if let Some(expected) = first_push {
            if super::git::attached_branch(root, None)?.as_deref() != Some(branch)
                || super::git_ui::oid(root, "HEAD")? != sha
            {
                return Err(AppError::c("git.upstreamChanged"));
            }
            return first_push_settings(root, branch, remote)?
                .filter(|settings| settings == expected)
                .ok_or_else(|| AppError::c("git.upstreamChanged"));
        }
        // Explicit Push may retarget a different local branch, but a complex merge
        // setting must never leave the old branch paired with a newly written remote.
        if super::git_ui::oid(root, &format!("refs/heads/{branch}"))? != sha {
            return Err(AppError::c("git.graphChanged"));
        }
        let mut settings = [None, None];
        for (key, value) in keys(branch).iter().zip(&mut settings) {
            let values = configured(root, key, false, None)?;
            if values.is_empty() {
                continue;
            }
            if values.len() > 1 || configured(root, key, true, None)? != values {
                return Err(AppError::c("git.upstreamComplex"));
            }
            *value = values.into_iter().next();
        }
        Ok(settings)
    })
}

fn set(root: &str, branch: &str, snapshot: &str, target: Option<&Target>) -> AppResult<()> {
    edit_tracking(root, branch, target, || {
        let actual = preview(root, branch, None, &AtomicBool::new(false))?;
        if actual.snapshot != snapshot {
            return Err(AppError::c("git.upstreamChanged"));
        }
        if let Some(target) = target {
            if !actual
                .choices
                .get(&target.remote)
                .is_some_and(|branches| branches.contains(&target.branch))
            {
                return Err(AppError::c("git.invalidBranch"));
            }
        } else if actual.current.is_none() {
            return Err(AppError::c("git.noUpstream"));
        }
        let keys = keys(branch);
        // Includes, worktree overrides and global settings must never be rewritten or masked.
        for (key, value) in keys.iter().zip(&actual.settings) {
            if configured(root, key, true, None)? != value.as_slice() {
                return Err(AppError::c("git.upstreamComplex"));
            }
        }
        Ok(actual.settings)
    })
}

#[tauri::command(async)]
pub fn git_upstream_preview(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    branch: String,
    tip: String,
    request_id: String,
) -> AppResult<Preview> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = read_job(&state, &window, &root, &request_id)?;
    preview(&root, &branch, Some(&tip), &guard.job.cancel)
}

#[tauri::command(async)]
pub fn git_set_upstream(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    root: String,
    branch: String,
    snapshot: String,
    target: Option<Target>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    set(&root.to_string_lossy(), &branch, &snapshot, target.as_ref())?;
    let _ = app.emit("git:refs-changed", ());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;

    fn plan(repo: &TestRepo, branch: &str) -> Preview {
        preview(repo.path(), branch, None, &AtomicBool::new(false)).unwrap()
    }

    fn target(remote: &str, branch: &str) -> Target {
        Target {
            remote: remote.into(),
            branch: branch.into(),
        }
    }

    #[test]
    fn first_push_does_not_complete_settings_changed_during_transfer() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        let sha = repo.commit("base");
        let read = || {
            first_push_settings(repo.path(), "main", "origin")
                .unwrap()
                .unwrap()
        };
        let empty = read();
        repo.git(&["config", "--local", "branch.main.remote", "origin"]);
        let partial = read();
        let reject = |expected| {
            let error = track_pushed(repo.path(), "main", &sha, "origin", "main", Some(expected))
                .unwrap_err();
            assert_eq!(error.code, "git.upstreamChanged");
            assert!(!repo.root.join(".git/config.lock").exists());
        };
        reject(&empty);
        assert_eq!(read(), partial);
        repo.git(&["config", "--local", "--unset", "branch.main.remote"]);
        reject(&partial);
        assert_eq!(read(), empty);
    }

    #[test]
    fn explicit_push_keeps_both_old_settings_if_one_key_cannot_be_replaced() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        let sha = repo.commit("base");
        repo.git(&["branch", "side"]);
        repo.git(&["config", "branch.side.remote", "original"]);
        repo.git(&["config", "branch.side.merge", "refs/heads/old"]);
        let track = || track_pushed(repo.path(), "side", &sha, "next", "release/v2", None);
        for (key, value) in [
            ("branch.side.remote", "other"),
            ("branch.side.merge", "refs/heads/other"),
        ] {
            repo.git(&["config", "--add", key, value]);
            let config = repo.root.join(".git/config");
            let before = std::fs::read(&config).unwrap();
            assert_eq!(track().unwrap_err().code, "git.upstreamComplex");
            assert_eq!(std::fs::read(&config).unwrap(), before);
            assert!(!repo.root.join(".git/config.lock").exists());
            repo.git(&["config", "--unset", key, value]);
        }
        track().unwrap();
        assert_eq!(repo.git(&["config", "branch.side.remote"]).trim(), "next");
        assert_eq!(
            repo.git(&["config", "branch.side.merge"]).trim(),
            "refs/heads/release/v2"
        );
    }

    #[test]
    fn set_change_and_remove_only_affect_the_selected_local_branch() {
        let local = TestRepo::new();
        let first = TestRepo::new();
        let second = TestRepo::new();
        let root = local.path();
        local.write("file", "local");
        let tip = local.commit("base");
        let name = "feature/topic";
        local.git(&["branch", name]);
        local.git(&["config", "branch.feature/topic.pushRemote", "team"]);
        local.git(&["config", "branch.feature/topic.rebase", "true"]);
        for (remote, repo) in [("team", &first), ("team/fork", &second)] {
            repo.write("remote", remote);
            repo.commit(remote);
            repo.git(&["branch", "release/v1"]);
            local.configure_legacy_remote(remote, repo.path());
        }
        local.git(&[
            "config",
            "remote.team/fork.fetch",
            "+refs/heads/*:refs/remotes/team/fork/cache/*",
        ]);
        for remote in ["team", "team/fork"] {
            local.git(&["fetch", "--no-tags", remote]);
        }
        local.git(&[
            "symbolic-ref",
            "refs/remotes/team/HEAD",
            "refs/remotes/team/main",
        ]);
        local.write("file", "staged");
        local.git(&["add", "file"]);
        local.write("file", "unstaged");
        let state = || {
            (
                local.git(&["for-each-ref", "--format=%(refname) %(objectname)"]),
                local.git(&["symbolic-ref", "HEAD"]),
                local.git(&["write-tree"]),
                local.git(&["diff"]),
                first.git(&["show-ref"]),
                second.git(&["show-ref"]),
            )
        };
        let unchanged = state();
        let preview = preview(root, name, Some(&tip[..7]), &AtomicBool::new(false)).unwrap();
        assert_eq!(preview.current, None);
        assert_eq!(preview.choices.len(), 2);
        for choices in preview.choices.values() {
            assert_eq!(
                choices.iter().map(String::as_str).collect::<Vec<_>>(),
                ["main", "release/v1"]
            );
        }
        let initial = target("team", "main");
        set(root, name, &preview.snapshot, Some(&initial)).unwrap();
        let changed = plan(&local, name);
        assert_eq!(changed.current, Some(initial));
        let replacement = target("team/fork", "release/v1");
        set(root, name, &changed.snapshot, Some(&replacement)).unwrap();
        assert_eq!(
            local
                .git(&[
                    "rev-parse",
                    "--symbolic-full-name",
                    "feature/topic@{upstream}"
                ])
                .trim(),
            "refs/remotes/team/fork/cache/release/v1"
        );
        let current = plan(&local, name);
        assert_eq!(current.current, Some(replacement));
        set(root, name, &current.snapshot, None).unwrap();
        assert_eq!(plan(&local, name).current, None);
        for key in keys(name) {
            assert!(configured(root, &key, true, None).unwrap().is_empty());
        }
        assert_eq!(
            local
                .git(&["config", "--get", "branch.feature/topic.pushRemote"])
                .trim(),
            "team"
        );
        assert_eq!(
            local
                .git(&["config", "--get", "branch.feature/topic.rebase"])
                .trim(),
            "true"
        );
        assert_eq!(state(), unchanged);
    }

    #[test]
    fn rejects_stale_tips_settings_missing_targets_and_interrupted_reads() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        let base = repo.commit("base");
        repo.write("file", "new");
        let next = repo.commit("new");
        repo.git(&["remote", "add", "origin", "local-only"]);
        let reference = "refs/remotes/origin/topic";
        repo.git(&["update-ref", reference, &base]);
        let root = repo.path();
        let branch = "main";
        let destination = target("origin", "topic");
        assert!(preview(root, branch, Some(&base), &AtomicBool::new(false)).is_err());
        assert!(preview(root, branch, None, &AtomicBool::new(true)).is_err());
        let before = plan(&repo, branch);
        for invalid in [
            target("missing", "topic"),
            target("origin", "unknown"),
            target("origin", "HEAD"),
        ] {
            assert!(set(root, branch, &before.snapshot, Some(&invalid)).is_err());
        }
        let stale = |expected: &Preview| {
            let path = repo.root.join(".git/config");
            let config = std::fs::read(&path).unwrap();
            assert_eq!(
                set(root, branch, &expected.snapshot, Some(&destination))
                    .unwrap_err()
                    .code,
                "git.upstreamChanged"
            );
            assert_eq!(std::fs::read(path).unwrap(), config);
            assert!(!repo.root.join(".git/config.lock").exists());
        };
        repo.git(&["update-ref", reference, &next]);
        stale(&before);
        let before = plan(&repo, branch);
        repo.git(&["remote", "set-url", "origin", "different"]);
        stale(&before);
        let before = plan(&repo, branch);
        repo.git(&["config", "branch.main.remote", "origin"]);
        repo.git(&["config", "branch.main.merge", "refs/heads/missing"]);
        stale(&before);
        let before = plan(&repo, branch);
        assert_eq!(before.current, Some(target("origin", "missing")));
        repo.git(&["update-ref", "refs/heads/main", &base]);
        stale(&before);
        set(root, branch, &plan(&repo, branch).snapshot, None).unwrap();
        assert_eq!(plan(&repo, branch).current, None);
    }

    #[test]
    fn included_or_multiple_upstreams_are_never_flattened() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        repo.commit("base");
        repo.git(&["remote", "add", "origin", "unused"]);
        repo.git(&[
            "config",
            "--file",
            ".git/shared.inc",
            "branch.main.remote",
            "origin",
        ]);
        repo.git(&[
            "config",
            "--file",
            ".git/shared.inc",
            "branch.main.merge",
            "refs/heads/old",
        ]);
        repo.git(&["config", "include.path", "shared.inc"]);
        let current = plan(&repo, "main");
        assert_eq!(
            set(repo.path(), "main", &current.snapshot, None)
                .unwrap_err()
                .code,
            "git.upstreamComplex"
        );
        assert_eq!(plan(&repo, "main").current, current.current);
        repo.git(&["config", "--add", "branch.main.merge", "refs/heads/other"]);
        assert_eq!(
            preview(repo.path(), "main", None, &AtomicBool::new(false))
                .err()
                .unwrap()
                .code,
            "git.upstreamComplex"
        );
    }
}
