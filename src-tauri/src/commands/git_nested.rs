use super::{
    git,
    git_graph::{bounded, read_job, strings},
    git_repositories::validate_clone_url,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, path::Path, sync::atomic::AtomicBool};
use tauri::{State, Window};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NestedEntry {
    path: String,
    url: String,
    branch: String,
    initialized: bool,
}
#[derive(Serialize)]
pub struct NestedList {
    entries: Vec<NestedEntry>,
    available: bool,
}
fn path(root: &Path, relative: &str) -> AppResult<std::path::PathBuf> {
    if relative.is_empty()
        || relative.len() > 4096
        || relative.starts_with('-')
        || relative.contains(['\0', '\n', '\r', '\\'])
        || relative
            .split('/')
            .any(|p| p.is_empty() || p == "." || p == ".." || p.eq_ignore_ascii_case(".git"))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let absolute = crate::state::resolve_in_root(root, relative)?;
    crate::state::assert_inside(root, &absolute)?;
    if std::fs::symlink_metadata(&absolute).is_ok_and(|metadata| metadata.file_type().is_symlink())
    {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    Ok(absolute)
}
fn read_config(root: &str, args: &[&str], cancel: Option<&AtomicBool>) -> AppResult<String> {
    match bounded(root, &strings(args), 64 * 1024, cancel) {
        Ok(bytes) => Ok(String::from_utf8_lossy(&bytes).into_owned()),
        Err(error) if error.params.get("exitCode").is_some_and(|code| code == "1") => {
            Ok(String::new())
        }
        Err(error) => Err(error),
    }
}
fn entries(root: &Path, kind: &str, cancel: Option<&AtomicBool>) -> AppResult<NestedList> {
    let text = root.to_string_lossy();
    let mut result = BTreeMap::new();
    if kind == "submodule" {
        let modules = root.join(".gitmodules");
        if !modules.exists() {
            return Ok(NestedList {
                entries: vec![],
                available: true,
            });
        }
        crate::state::assert_inside(root, &modules)?;
        let data = read_config(
            &text,
            &[
                "config",
                "--file",
                ".gitmodules",
                "--null",
                "--get-regexp",
                "^submodule\\..*\\.path$",
            ],
            cancel,
        )?;
        for record in data.split('\0') {
            let Some((key, rel)) = record.split_once('\n') else {
                continue;
            };
            let absolute = path(root, rel)?;
            if key.len() > 512 {
                return Err(AppError::c("git.outputLimit"));
            }
            let url = read_config(
                &text,
                &[
                    "config",
                    "--file",
                    ".gitmodules",
                    "--get",
                    &format!("{}.url", key.trim_end_matches(".path")),
                ],
                cancel,
            )?
            .trim()
            .to_owned();
            let branch = read_config(
                &text,
                &[
                    "config",
                    "--file",
                    ".gitmodules",
                    "--get",
                    &format!("{}.branch", key.trim_end_matches(".path")),
                ],
                cancel,
            )?
            .trim()
            .to_owned();
            result.insert(
                rel.to_owned(),
                NestedEntry {
                    path: rel.into(),
                    url,
                    branch,
                    initialized: absolute.join(".git").exists(),
                },
            );
            if result.len() > 64 {
                return Err(AppError::c("git.outputLimit"));
            }
        }
        return Ok(NestedList {
            entries: result.into_values().collect(),
            available: true,
        });
    }
    if kind != "subtree" {
        return Err(AppError::c("git.invalidQuery"));
    }
    let (_, help) = git::run_text_with_timeout(&text, &["subtree", "-h"])?;
    let available = help.contains("--prefix");
    let data = read_config(
        &text,
        &[
            "config",
            "--local",
            "--null",
            "--get-regexp",
            "^gitgt\\.subtree\\..*\\.path$",
        ],
        cancel,
    )?;
    for record in data.split('\0') {
        let Some((key, rel)) = record.split_once('\n') else {
            continue;
        };
        path(root, rel)?;
        let prefix = key.trim_end_matches(".path");
        let url = read_config(
            &text,
            &["config", "--local", "--get", &format!("{prefix}.url")],
            cancel,
        )?
        .trim()
        .to_owned();
        let branch = read_config(
            &text,
            &["config", "--local", "--get", &format!("{prefix}.branch")],
            cancel,
        )?
        .trim()
        .to_owned();
        result.insert(
            rel.to_owned(),
            NestedEntry {
                path: rel.into(),
                url,
                branch,
                initialized: true,
            },
        );
    }
    let data = read_config(
        &text,
        &[
            "log",
            "--all",
            "-n",
            "200",
            "--format=%B",
            "--grep=git-subtree-dir:",
        ],
        cancel,
    )
    .unwrap_or_default();
    for line in data.lines() {
        if let Some(rel) = line.strip_prefix("git-subtree-dir: ") {
            if path(root, rel).is_ok() {
                result.entry(rel.into()).or_insert(NestedEntry {
                    path: rel.into(),
                    url: String::new(),
                    branch: String::new(),
                    initialized: true,
                });
            }
        }
    }
    if result.len() > 64 {
        return Err(AppError::c("git.outputLimit"));
    }
    Ok(NestedList {
        entries: result.into_values().collect(),
        available,
    })
}
#[tauri::command(async)]
pub fn git_nested_list(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    kind: String,
) -> AppResult<NestedList> {
    let root = state.authorize_window(window.label(), &root)?;
    let guard = read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    entries(&root, &kind, Some(&guard.job.cancel))
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NestedRequest {
    kind: String,
    action: String,
    path: String,
    url: String,
    branch: String,
    expected_head: String,
    expected_url: Option<String>,
}
fn run(root: &str, args: &[&str]) -> AppResult<String> {
    let (ok, text) = git::run_with_timeout(root, args, git::NET_TIMEOUT)?;
    if ok {
        Ok(text)
    } else {
        Err(AppError::new(text))
    }
}
fn mutate(root: &Path, request: &NestedRequest) -> AppResult<String> {
    let text = root.to_string_lossy();
    let absolute = path(root, &request.path)?;
    let status = git::read_status(root)?;
    if status.head != request.expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    if status.operation.is_some() {
        return Err(AppError::c("git.operationInProgress"));
    }
    if !status.changes.is_empty()
        || !status.staged.is_empty()
        || !status.conflicts.is_empty()
        || !status.untracked.is_empty()
    {
        return Err(AppError::c("git.branchDirty"));
    }
    let list = entries(root, &request.kind, None)?;
    let registered = list.entries.iter().find(|entry| entry.path == request.path);
    if request.action != "add" && request.action != "configure" && registered.is_none() {
        return Err(AppError::c("git.graphChanged"));
    }
    if let Some(expected) = &request.expected_url {
        if registered.is_none_or(|entry| &entry.url != expected) {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    if request.kind == "submodule" {
        match request.action.as_str() {
            "add" => {
                validate_clone_url(&request.url)?;
                if absolute.exists() {
                    return Err(AppError::c("git.destinationExists"));
                }
                let mut args = vec!["submodule", "add"];
                if !request.branch.is_empty() {
                    super::git_ui::validate_name(&text, &request.branch)?;
                    args.extend(["-b", &request.branch]);
                }
                args.extend(["--", &request.url, &request.path]);
                run(&text, &args)
            }
            "update" | "init" => run(
                &text,
                &["submodule", "update", "--init", "--", &request.path],
            ),
            "sync" => run(&text, &["submodule", "sync", "--", &request.path]),
            "remove" => {
                if absolute.join(".git").exists() {
                    let child = git::read_status(&absolute)?;
                    if child.operation.is_some()
                        || !child.changes.is_empty()
                        || !child.staged.is_empty()
                        || !child.untracked.is_empty()
                        || !child.conflicts.is_empty()
                    {
                        return Err(AppError::c("git.branchDirty"));
                    }
                }
                run(&text, &["submodule", "deinit", "--", &request.path])?;
                run(&text, &["rm", "--", &request.path])
            }
            _ => Err(AppError::c("git.invalidQuery")),
        }
    } else if request.kind == "subtree" {
        if !list.available {
            return Err(AppError::c("git.subtreeUnavailable"));
        }
        if request.action == "remove" {
            let output = run(&text, &["rm", "-r", "--", &request.path])?;
            use sha2::{Digest, Sha256};
            let prefix = format!(
                "gitgt.subtree.{:x}",
                Sha256::digest(request.path.as_bytes())
            );
            let _ = git::run_text_with_timeout(
                &text,
                &["config", "--local", "--remove-section", &prefix],
            )?;
            return Ok(output);
        }
        if request.action == "split" {
            super::git_ui::validate_name(&text, &request.branch)?;
            return run(
                &text,
                &[
                    "subtree",
                    "split",
                    "--prefix",
                    &request.path,
                    "-b",
                    &request.branch,
                ],
            );
        }
        if !["add", "pull", "push", "configure"].contains(&request.action.as_str()) {
            return Err(AppError::c("git.invalidQuery"));
        }
        validate_clone_url(&request.url)?;
        super::git_ui::validate_name(&text, &request.branch)?;
        let output = if request.action == "configure" {
            String::new()
        } else {
            let mut args = vec![
                "subtree",
                request.action.as_str(),
                "--prefix",
                &request.path,
                &request.url,
                &request.branch,
            ];
            if request.action != "push" {
                args.push("--squash")
            }
            run(&text, &args)?
        };
        use sha2::{Digest, Sha256};
        let prefix = format!(
            "gitgt.subtree.{:x}",
            Sha256::digest(request.path.as_bytes())
        );
        for (key, value) in [
            ("path", request.path.as_str()),
            ("url", request.url.as_str()),
            ("branch", request.branch.as_str()),
        ] {
            run(
                &text,
                &["config", "--local", &format!("{prefix}.{key}"), value],
            )?;
        }
        Ok(output)
    } else {
        Err(AppError::c("git.invalidQuery"))
    }
}
#[tauri::command(async)]
pub fn git_nested_action(
    state: State<'_, AppState>,
    root: String,
    request: NestedRequest,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    mutate(&state.authorize(&root)?, &request)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn submodule_list_update_and_clean_removal_use_registered_paths() {
        let child = super::super::git_test_repo::TestRepo::new();
        child.write("file", "one");
        child.commit("child");
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "one");
        repo.commit("parent");
        repo.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            child.path(),
            "module",
        ]);
        let head = repo.commit("register submodule");
        let list = entries(&repo.root, "submodule", None).unwrap();
        assert_eq!(list.entries.len(), 1);
        assert!(list.entries[0].initialized);
        let request = NestedRequest {
            kind: "submodule".into(),
            action: "update".into(),
            path: "module".into(),
            url: child.path().into(),
            branch: String::new(),
            expected_head: head,
            expected_url: Some(child.path().into()),
        };
        mutate(&repo.root, &request).unwrap();
        std::fs::write(repo.root.join("module/new-file"), "preserve").unwrap();
        let request = NestedRequest {
            action: "remove".into(),
            ..request
        };
        assert!(mutate(&repo.root, &request).is_err());
        assert!(repo.root.join("module/new-file").exists());
        std::fs::remove_file(repo.root.join("module/new-file")).unwrap();
        mutate(&repo.root, &request).unwrap();
        assert!(!repo.root.join("module").exists());
    }
    #[test]
    fn subtree_add_pull_split_push_and_removal_are_local_only() {
        let child = super::super::git_test_repo::TestRepo::new();
        child.write("child", "one");
        child.commit("child");
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("parent", "one");
        let head = repo.commit("parent");
        assert!(
            entries(&repo.root, "subtree", None).unwrap().available,
            "This regression requires installed Git subtree"
        );
        let request = NestedRequest {
            kind: "subtree".into(),
            action: "add".into(),
            path: "vendor/child".into(),
            url: child.path().into(),
            branch: "main".into(),
            expected_head: head,
            expected_url: None,
        };
        mutate(&repo.root, &request).unwrap();
        assert!(repo.root.join("vendor/child/child").is_file());
        child.write("child", "two");
        child.commit("upstream");
        let request = NestedRequest {
            action: "pull".into(),
            expected_head: repo.git(&["rev-parse", "HEAD"]).trim().into(),
            expected_url: Some(child.path().into()),
            ..request
        };
        mutate(&repo.root, &request).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("vendor/child/child")).unwrap(),
            "two"
        );
        let request = NestedRequest {
            action: "split".into(),
            branch: "split-test".into(),
            expected_head: repo.git(&["rev-parse", "HEAD"]).trim().into(),
            ..request
        };
        mutate(&repo.root, &request).unwrap();
        assert!(!repo
            .git(&["rev-parse", "refs/heads/split-test"])
            .trim()
            .is_empty());
        let remote = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-subtree-{}.git", uuid::Uuid::new_v4()));
        let (ok, output) =
            git::run_text(repo.path(), &["init", "--bare", remote.to_str().unwrap()]).unwrap();
        assert!(ok, "{output}");
        let request = NestedRequest {
            action: "push".into(),
            url: remote.to_string_lossy().into_owned(),
            branch: "acceptance".into(),
            ..request
        };
        mutate(&repo.root, &request).unwrap();
        let request = NestedRequest {
            action: "remove".into(),
            expected_url: Some(request.url.clone()),
            ..request
        };
        mutate(&repo.root, &request).unwrap();
        assert!(!repo.root.join("vendor/child").exists());
        std::fs::remove_dir_all(remote).unwrap();
    }
    #[test]
    fn rejects_unregistered_unsafe_paths_and_stale_heads_before_writes() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "one");
        let head = repo.commit("initial");
        let request = NestedRequest {
            kind: "submodule".into(),
            action: "remove".into(),
            path: "missing".into(),
            url: String::new(),
            branch: String::new(),
            expected_head: head.clone(),
            expected_url: None,
        };
        assert!(mutate(&repo.root, &request).is_err());
        for value in ["../outside", "/outside", ".git/config", "x/../y", "-option"] {
            assert!(path(&repo.root, value).is_err());
        }
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), head);
        assert!(entries(&repo.root, "submodule", None)
            .unwrap()
            .entries
            .is_empty());
    }
}
