//! Explicit installed-Git-LFS operations; no extension download or global config writes.
use super::git_graph::{bounded, read_job, strings, valid_sha};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::Serialize;
use std::{
    io::{BufRead, BufReader, Read},
    path::Path,
    sync::atomic::AtomicBool,
};
use tauri::{State, Window};
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub available: bool,
    pub version: String,
    pub patterns: Vec<String>,
    pub truncated: bool,
}
fn attributes(root: &Path) -> AppResult<std::path::PathBuf> {
    let path = root.join(".gitattributes");
    if std::fs::symlink_metadata(&path).is_ok_and(|value| value.file_type().is_symlink()) {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    crate::state::assert_inside(root, &path)?;
    Ok(path)
}
pub(super) fn info(root: &Path, cancel: Option<&AtomicBool>) -> AppResult<Info> {
    let version = match bounded(
        &root.to_string_lossy(),
        &strings(&["lfs", "version"]),
        4096,
        cancel,
    ) {
        Ok(value) => String::from_utf8_lossy(&value).trim().to_owned(),
        Err(error) if error.code == "git.readCancelled" => return Err(error),
        Err(_) => {
            return Ok(Info {
                available: false,
                version: String::new(),
                patterns: vec![],
                truncated: false,
            })
        }
    };
    let path = attributes(root)?;
    let mut patterns = Vec::new();
    let mut truncated = false;
    if path.exists() {
        let mut bytes = Vec::new();
        std::fs::File::open(path)?
            .take(128 * 1024 + 1)
            .read_to_end(&mut bytes)?;
        truncated = bytes.len() > 128 * 1024;
        bytes.truncate(128 * 1024);
        for line in BufReader::new(bytes.as_slice()).lines() {
            let line = line?;
            if let Some(index) = line.find(" filter=lfs") {
                let raw = line[..index].trim();
                let pattern = if raw.starts_with('"') {
                    serde_json::from_str::<String>(raw).unwrap_or_else(|_| raw.to_owned())
                } else {
                    raw.into()
                };
                if patterns.len() >= 2000 {
                    truncated = true;
                    break;
                }
                patterns.push(pattern);
            }
        }
    }
    Ok(Info {
        available: true,
        version,
        patterns,
        truncated,
    })
}
fn installed(root: &Path) -> AppResult<()> {
    let (ok, _) = super::git::run_text(&root.to_string_lossy(), &["lfs", "version"])?;
    if !ok {
        return Err(AppError::c("git.lfsUnavailable"));
    }
    Ok(())
}
fn hooks(root: &Path) -> AppResult<()> {
    let output = bounded(
        &root.to_string_lossy(),
        &strings(&["rev-parse", "--git-path", "hooks"]),
        4096,
        None,
    )?;
    let text = String::from_utf8_lossy(&output);
    let path = Path::new(text.trim());
    let path = if path.is_absolute() {
        path.to_path_buf()
    } else {
        root.join(path)
    };
    let common = bounded(
        &root.to_string_lossy(),
        &strings(&["rev-parse", "--git-common-dir"]),
        4096,
        None,
    )?;
    let common = String::from_utf8_lossy(&common);
    let common = Path::new(common.trim());
    let common = crate::paths::canon(&if common.is_absolute() {
        common.to_path_buf()
    } else {
        root.join(common)
    })?;
    if crate::state::assert_inside(root, &path).is_err()
        && crate::state::assert_inside(&common, &path).is_err()
    {
        return Err(AppError::c("git.lfsExternalHooks"));
    }
    Ok(())
}
pub(super) fn action(
    root: &Path,
    action: &str,
    remote: Option<&str>,
    revision: Option<&str>,
    pattern: Option<&str>,
) -> AppResult<()> {
    installed(root)?;
    let prune_config;
    let push_head;
    let mut args = vec!["lfs"];
    match action {
        "initialize" => {
            hooks(root)?;
            args.extend(["install", "--local"]);
        }
        "track" | "untrack" => {
            attributes(root)?;
            let pattern = pattern
                .filter(|value| {
                    !value.is_empty()
                        && value.len() <= 1024
                        && !value.starts_with('-')
                        && !value.chars().any(char::is_control)
                })
                .ok_or_else(|| AppError::c("git.invalidQuery"))?;
            args.extend([action, "--", pattern]);
        }
        "pull" | "fetch" | "push" => {
            let remote = remote
                .filter(|value| {
                    !value.is_empty()
                        && !value.starts_with('-')
                        && value.len() <= 200
                        && !value.chars().any(char::is_control)
                })
                .ok_or_else(|| AppError::c("git.invalidQuery"))?;
            let available = super::git::run_text(&root.to_string_lossy(), &["remote"])?.1;
            if !available.lines().any(|value| value == remote) {
                return Err(AppError::c("git.noRemote"));
            }
            args.extend([action, remote]);
            if action == "fetch" || action == "push" {
                if let Some(revision) = revision {
                    valid_sha(revision)?;
                    args.push(revision);
                } else if action == "push" {
                    let (ok, value) = super::git::run_text(
                        &root.to_string_lossy(),
                        &["rev-parse", "--verify", "HEAD"],
                    )?;
                    if !ok {
                        return Err(AppError::c("git.graphChanged"));
                    }
                    push_head = value.trim().to_owned();
                    valid_sha(&push_head)?;
                    args.push(&push_head);
                }
            }
        }
        "checkout" => args.push("checkout"),
        // Verification refuses pruning local-only content instead of guessing whether it is uploaded.
        "prune" => {
            let remote = remote.ok_or_else(|| AppError::c("git.noRemote"))?;
            let available = super::git::run_text(&root.to_string_lossy(), &["remote"])?.1;
            if remote.is_empty()
                || remote.len() > 200
                || remote.starts_with('-')
                || remote.chars().any(char::is_control)
                || !available.lines().any(|value| value == remote)
            {
                return Err(AppError::c("git.noRemote"));
            }
            prune_config = format!("lfs.pruneremotetocheck={remote}");
            args = vec!["-c", &prune_config, "lfs", "prune", "--verify-remote"];
        }
        _ => return Err(AppError::c("git.invalidQuery")),
    }
    let (ok, message) = super::git::mutation_text_timeout(&root.to_string_lossy(), &args, 900)?;
    if !ok {
        return Err(AppError::new(message));
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_lfs_info(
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
pub fn git_lfs_action(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    action: String,
    remote: Option<String>,
    revision: Option<String>,
    pattern: Option<String>,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    self::action(
        &state.authorize_window(window.label(), &root)?,
        &action,
        remote.as_deref(),
        revision.as_deref(),
        pattern.as_deref(),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn optional_lfs_roundtrip_uses_only_local_repository_configuration_and_remote() {
        let repo = super::super::git_test_repo::TestRepo::new();
        if !super::super::git::run_text(repo.path(), &["lfs", "version"])
            .unwrap()
            .0
        {
            return;
        }
        let remote = super::super::git_test_repo::TestRepo::new();
        remote.git(&["config", "--local", "receive.denyCurrentBranch", "ignore"]);
        repo.git(&["remote", "add", "origin", remote.path()]);
        assert!(super::super::git::run_text(
            repo.path(),
            &["config", "--local", "--get", "filter.lfs.process"]
        )
        .unwrap()
        .1
        .is_empty());
        action(&repo.root, "initialize", None, None, None).unwrap();
        action(&repo.root, "track", None, None, Some("*.bin")).unwrap();
        repo.write("large.bin", "local LFS roundtrip data\n");
        repo.commit("LFS file");
        assert!(repo
            .git(&["show", "HEAD:large.bin"])
            .starts_with("version https://git-lfs.github.com/spec/v1"));
        // The test destination is another disposable local fixture, never a user's remote.
        action(&repo.root, "push", Some("origin"), None, None).unwrap();
        repo.git(&["push", "origin", "main"]);
        action(&repo.root, "fetch", Some("origin"), None, None).unwrap();
        std::fs::remove_file(repo.root.join("large.bin")).unwrap();
        repo.git(&[
            "-c",
            "filter.lfs.smudge=",
            "-c",
            "filter.lfs.required=false",
            "-c",
            "filter.lfs.process=",
            "checkout",
            "--",
            "large.bin",
        ]);
        assert!(std::fs::read_to_string(repo.root.join("large.bin"))
            .unwrap()
            .starts_with("version https://"));
        action(&repo.root, "checkout", None, None, None).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("large.bin")).unwrap(),
            "local LFS roundtrip data\n"
        );
        action(&repo.root, "pull", Some("origin"), None, None).unwrap();
        action(&repo.root, "prune", Some("origin"), None, None).unwrap();
        assert!(repo
            .git(&["config", "--local", "--get-regexp", "^lfs\\."])
            .lines()
            .all(|line| !line.starts_with("lfs.pruneremotetocheck")));
        action(&repo.root, "untrack", None, None, Some("*.bin")).unwrap();
        assert!(info(&repo.root, None).unwrap().patterns.is_empty());
    }
    #[test]
    fn recognizes_root_patterns_without_unbounded_file_reads() {
        let repo = super::super::git_test_repo::TestRepo::new();
        if !super::super::git::run_text(repo.path(), &["lfs", "version"])
            .unwrap()
            .0
        {
            return;
        }
        repo.write(".gitattributes", "*.png filter=lfs diff=lfs merge=lfs -text\n\"assets/my file.bin\" filter=lfs diff=lfs merge=lfs -text\n");
        let data = info(&repo.root, None).unwrap();
        assert!(data.available);
        assert_eq!(data.patterns, ["*.png", "assets/my file.bin"]);
        assert!(action(&repo.root, "track", None, None, Some("--bad")).is_err());
    }
}
