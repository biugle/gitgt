//! Repository-local Git-flow wizard implemented with ordinary Git. No extension or remote push.
use super::git_graph::{bounded, read_job, strings, valid_sha};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{State, Window};
#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub production: String,
    pub development: String,
    pub feature: String,
    pub release: String,
    pub hotfix: String,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    version: u8,
    pub branch: String,
    pub sha: String,
    pub kind: String,
    pub config: Config,
    pub tag: Option<String>,
    pub delete_branch: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub configured: bool,
    pub config: Config,
    pub branches: Vec<String>,
    pub current: String,
    pub pending: Option<Plan>,
}
fn query(root: &Path, args: &[&str], cancel: Option<&AtomicBool>) -> AppResult<String> {
    Ok(String::from_utf8_lossy(&bounded(
        &root.to_string_lossy(),
        &strings(args),
        super::git_graph::limits().structured_bytes,
        cancel,
    )?)
    .trim_end_matches('\n')
    .to_owned())
}
fn value(root: &Path, key: &str, cancel: Option<&AtomicBool>) -> AppResult<Option<String>> {
    match query(root, &["config", "--local", "--get", key], cancel) {
        Ok(value) => Ok(Some(value)),
        Err(error)
            if error
                .params
                .get("exitCode")
                .is_some_and(|value| value == "1") =>
        {
            Ok(None)
        }
        Err(error) => Err(error),
    }
}
fn ref_name(root: &Path, name: &str) -> AppResult<()> {
    if name.is_empty()
        || name.len() > 255
        || name.starts_with('-')
        || name.chars().any(char::is_control)
    {
        return Err(AppError::c("git.invalidBranch"));
    }
    let (ok, _) = super::git::run_text(
        &root.to_string_lossy(),
        &["check-ref-format", "--branch", name],
    )?;
    if !ok {
        return Err(AppError::c("git.invalidBranch"));
    }
    Ok(())
}
fn tip(root: &Path, branch: &str) -> AppResult<String> {
    ref_name(root, branch)?;
    let value = query(
        root,
        &[
            "rev-parse",
            "--verify",
            &format!("refs/heads/{branch}^{{commit}}"),
        ],
        None,
    )?;
    valid_sha(&value)?;
    Ok(value)
}
fn validate(root: &Path, config: &Config) -> AppResult<()> {
    ref_name(root, &config.production)?;
    ref_name(root, &config.development)?;
    if config.production == config.development {
        return Err(AppError::c("git.flowInvalidConfig"));
    }
    let prefixes = [&config.feature, &config.release, &config.hotfix];
    for prefix in prefixes {
        if prefix.len() > 100 || !prefix.ends_with('/') {
            return Err(AppError::c("git.flowInvalidConfig"));
        }
        ref_name(root, &format!("{prefix}validation"))?;
        if config.production.starts_with(prefix) || config.development.starts_with(prefix) {
            return Err(AppError::c("git.flowInvalidConfig"));
        }
    }
    if prefixes.iter().enumerate().any(|(i, prefix)| {
        prefixes
            .iter()
            .enumerate()
            .any(|(j, other)| i != j && prefix.starts_with(other.as_str()))
    }) {
        return Err(AppError::c("git.flowInvalidConfig"));
    }
    Ok(())
}
fn prefix<'a>(config: &'a Config, kind: &str) -> AppResult<&'a str> {
    match kind {
        "feature" => Ok(&config.feature),
        "release" => Ok(&config.release),
        "hotfix" => Ok(&config.hotfix),
        _ => Err(AppError::c("git.flowInvalidConfig")),
    }
}
fn clean(root: &Path) -> AppResult<()> {
    let status = super::git::read_status(root)?;
    if status.operation.is_some() {
        return Err(AppError::c("git.operationActive"));
    }
    if !status.staged.is_empty()
        || !status.changes.is_empty()
        || !status.untracked.is_empty()
        || !status.conflicts.is_empty()
    {
        return Err(AppError::c("git.dirtyWorktree"));
    }
    Ok(())
}
fn plan_path(root: &Path) -> AppResult<PathBuf> {
    let directory = query(root, &["rev-parse", "--absolute-git-dir"], None)?;
    let path = crate::paths::canon(Path::new(&directory))?.join("gitgt-flow.json");
    if std::fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.file_type().is_symlink()) {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    Ok(path)
}
fn plan(root: &Path) -> AppResult<Option<Plan>> {
    let path = plan_path(root)?;
    match std::fs::metadata(&path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
        Ok(metadata) => {
            if metadata.len() > 16 * 1024 {
                return Err(AppError::c("git.flowInvalidState"));
            }
            let value: Plan = serde_json::from_slice(&std::fs::read(path)?)
                .map_err(|_| AppError::c("git.flowInvalidState"))?;
            if value.version != 1 {
                return Err(AppError::c("git.flowInvalidState"));
            }
            validate(root, &value.config)?;
            ref_name(root, &value.branch)?;
            valid_sha(&value.sha)?;
            if !value
                .branch
                .starts_with(prefix(&value.config, &value.kind)?)
            {
                return Err(AppError::c("git.flowInvalidState"));
            }
            if let Some(tag) = &value.tag {
                ref_name(root, tag)?;
            }
            Ok(Some(value))
        }
    }
}
pub(super) fn info(root: &Path, cancel: Option<&AtomicBool>) -> AppResult<Info> {
    let branches: Vec<String> = query(
        root,
        &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
        cancel,
    )?
    .lines()
    .take(5000)
    .map(str::to_owned)
    .collect();
    let production = value(root, "gitflow.branch.master", cancel)?;
    let development = value(root, "gitflow.branch.develop", cancel)?;
    let current = query(
        root,
        &["symbolic-ref", "--quiet", "--short", "HEAD"],
        cancel,
    )
    .unwrap_or_default();
    let config = Config {
        production: production.clone().unwrap_or_else(|| {
            if branches.iter().any(|branch| branch == "master") {
                "master".into()
            } else {
                "main".into()
            }
        }),
        development: development.clone().unwrap_or_else(|| "develop".into()),
        feature: value(root, "gitflow.prefix.feature", cancel)?
            .unwrap_or_else(|| "feature/".into()),
        release: value(root, "gitflow.prefix.release", cancel)?
            .unwrap_or_else(|| "release/".into()),
        hotfix: value(root, "gitflow.prefix.hotfix", cancel)?.unwrap_or_else(|| "hotfix/".into()),
    };
    if cancel.is_some_and(|value| value.load(Ordering::Relaxed)) {
        return Err(AppError::c("git.readCancelled"));
    }
    let configured = production.is_some()
        && development.is_some()
        && tip(root, &config.production).is_ok()
        && tip(root, &config.development).is_ok();
    Ok(Info {
        configured,
        config,
        branches,
        current,
        pending: plan(root)?,
    })
}
pub(super) fn initialize(root: &Path, config: Config) -> AppResult<()> {
    clean(root)?;
    validate(root, &config)?;
    if plan(root)?.is_some() {
        return Err(AppError::c("git.flowPending"));
    }
    let base = tip(root, &config.production)?;
    if tip(root, &config.development).is_err() {
        run(root, &["branch", &config.development, &base])?;
    }
    for (key, value) in [
        ("gitflow.branch.master", &config.production),
        ("gitflow.branch.develop", &config.development),
        ("gitflow.prefix.feature", &config.feature),
        ("gitflow.prefix.release", &config.release),
        ("gitflow.prefix.hotfix", &config.hotfix),
    ] {
        run(root, &["config", "--local", key, value])?;
    }
    Ok(())
}
fn run(root: &Path, args: &[&str]) -> AppResult<()> {
    let (ok, message) = super::git::mutation_text(&root.to_string_lossy(), args)?;
    if !ok {
        return Err(AppError::new(message));
    }
    Ok(())
}
fn run_commit_operation(root: &Path, args: &[&str]) -> AppResult<()> {
    super::git::run_with_timeout_and_hook_detection(
        &root.to_string_lossy(),
        args,
        std::time::Duration::from_secs(120),
        super::git::HookPolicy::SkipForHistoryOperation,
    )?;
    Ok(())
}
pub(super) fn start(root: &Path, kind: &str, name: &str) -> AppResult<()> {
    clean(root)?;
    let state = info(root, None)?;
    if !state.configured {
        return Err(AppError::c("git.flowNotConfigured"));
    }
    if state.pending.is_some() {
        return Err(AppError::c("git.flowPending"));
    }
    validate(root, &state.config)?;
    let branch = format!("{}{name}", prefix(&state.config, kind)?);
    ref_name(root, &branch)?;
    if name.is_empty() || tip(root, &branch).is_ok() {
        return Err(AppError::c("git.branchExists"));
    }
    let base = tip(
        root,
        if kind == "hotfix" {
            &state.config.production
        } else {
            &state.config.development
        },
    )?;
    run(root, &["checkout", "-b", &branch, &base])
}
fn merged(root: &Path, source: &str, target: &str) -> AppResult<bool> {
    Ok(super::git::run_text(
        &root.to_string_lossy(),
        &["merge-base", "--is-ancestor", source, &tip(root, target)?],
    )?
    .0)
}
pub(super) fn finish(
    root: &Path,
    branch: &str,
    kind: &str,
    tag: Option<String>,
    delete_branch: bool,
) -> AppResult<()> {
    clean(root)?;
    let state = info(root, None)?;
    if !state.configured {
        return Err(AppError::c("git.flowNotConfigured"));
    }
    let pending = if let Some(plan) = state.pending {
        if branch != plan.branch || kind != plan.kind {
            return Err(AppError::c("git.flowPending"));
        }
        plan
    } else {
        validate(root, &state.config)?;
        if !branch.starts_with(prefix(&state.config, kind)?)
            || branch == state.config.production
            || branch == state.config.development
        {
            return Err(AppError::c("git.flowInvalidConfig"));
        }
        if let Some(tag) = &tag {
            ref_name(root, tag)?;
            if query(
                root,
                &["rev-parse", "--verify", &format!("refs/tags/{tag}")],
                None,
            )
            .is_ok()
            {
                return Err(AppError::c("git.tagExists"));
            }
        }
        Plan {
            version: 1,
            sha: tip(root, branch)?,
            branch: branch.into(),
            kind: kind.into(),
            config: state.config.clone(),
            tag: if kind == "feature" { None } else { tag },
            delete_branch,
        }
    };
    if pending.config != state.config || tip(root, &pending.branch)? != pending.sha {
        return Err(AppError::c("git.flowSourceChanged"));
    }
    let targets: Vec<&str> = if pending.kind == "feature" {
        vec![&pending.config.development]
    } else {
        vec![&pending.config.production, &pending.config.development]
    };
    let root_text = root.to_string_lossy();
    for target in &targets {
        if !merged(root, &pending.sha, target)?
            && super::git_ui::branch_is_checked_out_elsewhere(&root_text, target)?
        {
            return Err(AppError::c("git.branchInUse"));
        }
    }
    if super::git_ui::branch_is_checked_out_elsewhere(&root_text, &pending.config.development)?
        || (pending.delete_branch
            && super::git_ui::branch_is_checked_out_elsewhere(&root_text, &pending.branch)?)
    {
        return Err(AppError::c("git.branchInUse"));
    }
    let path = plan_path(root)?;
    crate::paths::write_atomic(
        &path,
        &serde_json::to_vec(&pending).map_err(|_| AppError::c("git.flowInvalidState"))?,
    )?;
    for target in targets {
        if !merged(root, &pending.sha, target)? {
            run(root, &["checkout", target])?;
            run_commit_operation(
                root,
                &[
                    "merge",
                    "--no-ff",
                    "-m",
                    &format!("Finish {} {}", pending.kind, pending.branch),
                    &pending.sha,
                ],
            )?;
        }
    }
    if let Some(tag) = &pending.tag {
        let target = tip(root, &pending.config.production)?;
        let existing = query(
            root,
            &[
                "rev-parse",
                "--verify",
                &format!("refs/tags/{tag}^{{commit}}"),
            ],
            None,
        );
        match existing {
            Ok(existing) if existing != target => return Err(AppError::c("git.tagExists")),
            Ok(_) => {}
            Err(_) => run(
                root,
                &["tag", "-a", tag, &target, "-m", &format!("Release {tag}")],
            )?,
        }
    }
    run(root, &["checkout", &pending.config.development])?;
    if pending.delete_branch {
        if tip(root, &pending.branch)? != pending.sha {
            return Err(AppError::c("git.flowSourceChanged"));
        }
        run(root, &["branch", "-d", "--", &pending.branch])?;
    }
    std::fs::remove_file(path)?;
    Ok(())
}
#[tauri::command(async)]
pub fn git_flow_info(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
) -> AppResult<Info> {
    let root = state.authorize_window(window.label(), &root)?;
    let guard = read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    info(&root, Some(&guard.job.cancel))
}
#[tauri::command(async)]
pub fn git_flow_initialize(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    config: Config,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    initialize(&state.authorize_window(window.label(), &root)?, config)
}
#[tauri::command(async)]
pub fn git_flow_start(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    kind: String,
    name: String,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    start(
        &state.authorize_window(window.label(), &root)?,
        &kind,
        &name,
    )
}
#[tauri::command(async)]
pub fn git_flow_finish(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    branch: String,
    kind: String,
    tag: Option<String>,
    delete_branch: bool,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    finish(
        &state.authorize_window(window.label(), &root)?,
        &branch,
        &kind,
        tag,
        delete_branch,
    )
}
#[tauri::command(async)]
pub fn git_flow_clear_plan(
    state: State<'_, AppState>,
    window: Window,
    root: String,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    let path = plan_path(&root)?;
    if path.exists() {
        std::fs::remove_file(path)?;
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    fn config() -> Config {
        Config {
            production: "main".into(),
            development: "develop".into(),
            feature: "feature/".into(),
            release: "release/".into(),
            hotfix: "hotfix/".into(),
        }
    }
    #[test]
    fn completes_feature_release_and_hotfix_without_remote_writes() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "base\n");
        repo.commit("Base");
        initialize(&repo.root, config()).unwrap();
        start(&repo.root, "feature", "one").unwrap();
        repo.write("feature", "new\n");
        repo.commit("Feature");
        finish(&repo.root, "feature/one", "feature", None, true).unwrap();
        assert!(repo.root.join("feature").exists());
        assert_eq!(repo.git(&["branch", "--show-current"]), "develop\n");
        start(&repo.root, "release", "1.0").unwrap();
        finish(
            &repo.root,
            "release/1.0",
            "release",
            Some("v1.0".into()),
            true,
        )
        .unwrap();
        assert_eq!(
            repo.git(&["rev-parse", "v1.0^{commit}"]),
            repo.git(&["rev-parse", "main"])
        );
        start(&repo.root, "hotfix", "fix").unwrap();
        repo.write("fix", "fixed\n");
        repo.commit("Fix");
        finish(
            &repo.root,
            "hotfix/fix",
            "hotfix",
            Some("v1.0.1".into()),
            false,
        )
        .unwrap();
        assert!(tip(&repo.root, "hotfix/fix").is_ok());
        assert!(info(&repo.root, None).unwrap().pending.is_none());
    }
    #[cfg(unix)]
    #[test]
    fn release_finish_bypasses_hooks_for_both_integration_commits() {
        use std::os::unix::fs::PermissionsExt;

        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "base\n");
        repo.commit("Base");
        initialize(&repo.root, config()).unwrap();
        start(&repo.root, "release", "2.0").unwrap();
        repo.write("release", "ready\n");
        let release = repo.commit("Release");

        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("hook-count");
        let script = "#!/bin/sh\nprintf x >> .git/no-hooks/hook-count\nexit 1\n";
        for name in ["pre-merge-commit", "commit-msg"] {
            let path = hooks.join(name);
            std::fs::write(&path, script).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        }

        finish(&repo.root, "release/2.0", "release", None, false).unwrap();

        assert!(!hook.exists());
        assert!(info(&repo.root, None).unwrap().pending.is_none());
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "develop");
        for target in ["main", "develop"] {
            assert!(repo
                .git(&["merge-base", "--is-ancestor", &release, target])
                .is_empty());
        }
        assert_eq!(
            repo.git(&["config", "--get", "core.hooksPath"]).trim(),
            ".git/no-hooks"
        );
    }
    #[test]
    fn keeps_a_pending_flow_after_conflicts_and_resumes_after_git_resolution() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        repo.commit("Base");
        initialize(&repo.root, config()).unwrap();
        start(&repo.root, "feature", "conflict").unwrap();
        repo.write("file", "feature\n");
        repo.commit("Feature");
        repo.git(&["checkout", "develop"]);
        repo.write("file", "develop\n");
        repo.commit("Develop");
        assert!(finish(&repo.root, "feature/conflict", "feature", None, true).is_err());
        assert!(info(&repo.root, None).unwrap().pending.is_some());
        repo.write("file", "manual result\n");
        repo.commit("Resolve merge");
        finish(&repo.root, "feature/conflict", "feature", None, true).unwrap();
        assert!(info(&repo.root, None).unwrap().pending.is_none());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("file")).unwrap(),
            "manual result\n"
        );
    }

    #[test]
    fn refuses_to_finish_when_a_flow_target_is_checked_out_in_another_worktree() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("base", "base\n");
        repo.commit("Base");
        initialize(&repo.root, config()).unwrap();
        start(&repo.root, "feature", "guard").unwrap();
        let linked = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-flow-{}", uuid::Uuid::new_v4()));
        repo.git(&["worktree", "add", linked.to_str().unwrap(), "develop"]);

        assert_eq!(
            finish(&repo.root, "feature/guard", "feature", None, true)
                .unwrap_err()
                .code,
            "git.branchInUse"
        );
        assert_eq!(
            repo.git(&["branch", "--show-current"]).trim(),
            "feature/guard"
        );
        assert!(info(&repo.root, None).unwrap().pending.is_none());
        repo.git(&["worktree", "remove", linked.to_str().unwrap()]);
    }
}
