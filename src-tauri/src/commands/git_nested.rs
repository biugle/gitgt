use super::{
    git,
    git_graph::{
        bounded, limits, read_job, record, run_command_timeout, seconds_left, stream, strings,
    },
    git_removal::{self, Removal},
    git_repositories::validate_clone_url,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    io::{BufReader, Read},
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use tauri::{State, Window};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NestedEntry {
    #[serde(skip)]
    section: String,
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
const MAX_NESTED_PATH_BYTES: usize = 4096;

fn path(root: &Path, relative: &str) -> AppResult<std::path::PathBuf> {
    if relative.is_empty()
        || relative.len() > MAX_NESTED_PATH_BYTES
        || relative.starts_with('-')
        || relative.contains(['\0', '\n', '\r', '\\'])
        || relative
            .split('/')
            .any(|p| p.is_empty() || p == "." || p == ".." || p.eq_ignore_ascii_case(".git"))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    checked_directory(root, relative)
}
fn checked_directory(root: &Path, relative: &str) -> AppResult<std::path::PathBuf> {
    let absolute = crate::state::resolve_in_root(root, relative)?;
    crate::state::assert_inside(root, &absolute)?;
    if std::fs::symlink_metadata(&absolute).is_ok_and(|metadata| metadata.file_type().is_symlink())
    {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    Ok(absolute)
}
fn module_has_changes(directory: &Path, deadline: Instant) -> AppResult<bool> {
    let args = strings(&[
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=normal",
        "--no-renames",
    ]);
    let directory = directory.to_string_lossy();
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    stream(
        git::git_cmd(&directory).args(&args),
        &directory,
        &args,
        None,
        None,
        seconds_left(deadline)?,
        enough,
        move |mut stdout| {
            let changed = stdout.read(&mut [0])? != 0;
            done.store(changed, Ordering::Relaxed);
            Ok(changed)
        },
    )
}

pub(super) fn check_worktrees(root: &str) -> AppResult<()> {
    let deadline = Instant::now() + Duration::from_secs(limits().read_timeout_seconds);
    let list = |args: &[&str]| {
        let args = strings(args);
        run_command_timeout(
            git::git_cmd(root).args(&args),
            root,
            &args,
            64 * 1024,
            None,
            None,
            seconds_left(deadline)?,
        )
    };
    let status = list(&["submodule", "status", "--recursive"])?;
    if status.is_empty() {
        return Ok(());
    }
    let mut paths: Vec<String> = String::from_utf8_lossy(&status)
        .lines()
        .filter(|line| line.starts_with('-'))
        .filter_map(|line| line.split_once(' ').map(|(_, path)| path.to_owned()))
        .collect();
    if paths.is_empty() {
        // Git emits paths as data. Probe each module directly so shell pipelines and a
        // parent's untracked-file settings cannot decide whether a commit is safe.
        let names = list(&[
            "submodule",
            "foreach",
            "--quiet",
            "--recursive",
            r#"printf '%s\0' "$displaypath""#,
        ])?;
        let names =
            std::str::from_utf8(&names).map_err(|_| AppError::c("git.worktreeCheckFailed"))?;
        if !names.ends_with('\0') {
            return Err(AppError::c("git.worktreeCheckFailed"));
        }
        for relative in names.split_terminator('\0') {
            if relative.is_empty() {
                return Err(AppError::c("git.worktreeCheckFailed"));
            }
            let directory = checked_directory(Path::new(root), relative)?;
            if !directory.join(".git").try_exists()? || module_has_changes(&directory, deadline)? {
                paths.push(relative.to_owned());
            }
        }
    }
    if !paths.is_empty() {
        return Err(AppError::p(
            "git.submoduleChanges",
            [("paths", paths.join(", "))],
        ));
    }
    Ok(())
}

fn read_config(
    root: &str,
    args: &[&str],
    cap: usize,
    cancel: Option<&AtomicBool>,
) -> AppResult<String> {
    match bounded(root, &strings(args), cap, cancel) {
        Ok(bytes) => Ok(String::from_utf8_lossy(&bytes).into_owned()),
        Err(error) if error.params.get("exitCode").is_some_and(|code| code == "1") => {
            Ok(String::new())
        }
        Err(error) => Err(error),
    }
}
// A historical trailer can outlive its subtree. An ignored file can even
// keep its directory on disk. Match the candidates against the index once.
fn tracked_subtrees(
    root: &str,
    mut candidates: BTreeSet<String>,
    cancel: Option<&AtomicBool>,
) -> AppResult<Vec<String>> {
    if candidates.is_empty() {
        return Ok(Vec::new());
    }
    let mut args = strings(&["--literal-pathspecs", "ls-files", "-z", "--"]);
    let paths = candidates.iter().collect::<Vec<_>>();
    if git::path_argument_count(&paths) == paths.len() {
        args.extend(candidates.iter().cloned());
    }
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    stream(
        git::git_cmd(root).args(&args),
        root,
        &args,
        cancel,
        None,
        limits().read_timeout_seconds,
        enough,
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut found = Vec::new();
            // Keep only the longest permitted prefix and its separating slash.
            while let Some(entry) = record(&mut reader, 0, MAX_NESTED_PATH_BYTES + 1)? {
                for (index, _) in entry.iter().enumerate().filter(|(_, byte)| **byte == b'/') {
                    if let Ok(parent) = std::str::from_utf8(&entry[..index]) {
                        if let Some(name) = candidates.take(parent) {
                            found.push(name);
                        }
                    }
                }
                if candidates.is_empty() {
                    done.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok(found)
        },
    )
}

fn entries(root: &Path, kind: &str, cancel: Option<&AtomicBool>) -> AppResult<NestedList> {
    let check_cancelled = || {
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            Err(AppError::c("git.readCancelled"))
        } else {
            Ok(())
        }
    };
    check_cancelled()?;
    let text = root.to_string_lossy();
    let submodule = kind == "submodule";
    let args: &[&str] = match kind {
        "submodule" => {
            let modules = root.join(".gitmodules");
            if !modules.exists() {
                return Ok(NestedList {
                    entries: vec![],
                    available: true,
                });
            }
            crate::state::assert_inside(root, &modules)?;
            &[
                "config",
                "--file",
                ".gitmodules",
                "--null",
                "--get-regexp",
                r"^submodule\..*\.(path|url|branch)$",
            ]
        }
        "subtree" => &[
            "config",
            "--local",
            "--null",
            "--get-regexp",
            r"^gitgt\.subtree\..*\.(path|url|branch)$",
        ],
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    // Read all three keys from one bounded snapshot. Keep the final URL/branch
    // as git config --get does, including sections whose name ends in ".path".
    let data = read_config(&text, args, limits().structured_bytes, cancel)?;
    let mut options = BTreeMap::new();
    let mut paths = BTreeMap::new();
    let mut path_bytes = 0;
    for record in data.split_terminator('\0') {
        let Some((key, value)) = record.split_once('\n') else {
            continue;
        };
        let Some((section, field)) = key.rsplit_once('.') else {
            continue;
        };
        if value.len() > 64 * 1024 {
            return Err(AppError::c("git.outputLimit"));
        }
        match field {
            "path" => {
                path_bytes += record.len() + 1;
                if path_bytes > 64 * 1024 || (submodule && key.len() > 512) {
                    return Err(AppError::c("git.outputLimit"));
                }
                paths.insert(value, section);
                if paths.len() > 64 {
                    return Err(AppError::c("git.outputLimit"));
                }
            }
            "url" | "branch" => {
                options.insert((section, field), value.trim());
            }
            _ => {}
        }
    }
    let mut result = BTreeMap::new();
    for (rel, section) in paths {
        check_cancelled()?;
        let absolute = path(root, rel)?;
        let get = |field| {
            options
                .get(&(section, field))
                .copied()
                .unwrap_or_default()
                .to_owned()
        };
        result.insert(
            rel.to_owned(),
            NestedEntry {
                section: section.into(),
                path: rel.into(),
                url: get("url"),
                branch: get("branch"),
                initialized: !submodule || absolute.join(".git").exists(),
            },
        );
    }
    if submodule {
        return Ok(NestedList {
            entries: result.into_values().collect(),
            available: true,
        });
    }
    let (_, help) = git::run_text_cancel(&text, &["subtree", "-h"], cancel)?;
    let available = help.contains("--prefix");
    let history = read_config(
        &text,
        &[
            "log",
            "--all",
            "-n",
            "200",
            "--format=%B",
            "--grep=git-subtree-dir:",
        ],
        64 * 1024,
        cancel,
    );
    let history = match history {
        Err(error) if error.code == "git.readCancelled" => return Err(error),
        other => other.unwrap_or_default(),
    };
    let mut candidates = BTreeSet::new();
    for rel in history
        .lines()
        .filter_map(|line| line.strip_prefix("git-subtree-dir: "))
    {
        check_cancelled()?;
        if !result.contains_key(rel) && path(root, rel).is_ok_and(|dir| dir.is_dir()) {
            candidates.insert(rel.to_owned());
        }
    }
    for rel in tracked_subtrees(&text, candidates, cancel)? {
        result.insert(
            rel.clone(),
            NestedEntry {
                section: String::new(),
                path: rel,
                url: String::new(),
                branch: String::new(),
                initialized: true,
            },
        );
        if result.len() > 64 {
            return Err(AppError::c("git.outputLimit"));
        }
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

// Some Git versions cannot remove a section whose quoted name contains ']'.
// Let Git edit exact keys only when the original registration survived git rm.
fn finish_submodule_removal(root: &Path, entry: &NestedEntry) -> AppResult<()> {
    if !entry.section.contains(']') {
        return Ok(());
    }
    let text = root.to_string_lossy();
    let list = entries(root, "submodule", None)?;
    if !list
        .entries
        .iter()
        .any(|e| e.section == entry.section && e.path == entry.path && e.url == entry.url)
    {
        return Ok(());
    }
    run(&text, &["diff", "--quiet", "--", ".gitmodules"])?;
    run(&text, &["diff", "--cached", "--quiet", "--", ".gitmodules"])?;
    for source in [&["--file", ".gitmodules"][..], &["--local"][..]] {
        let mut args = vec!["config"];
        args.extend_from_slice(source);
        let keys = read_config(
            &text,
            &[args.as_slice(), &["--null", "--name-only", "--list"]].concat(),
            limits().structured_bytes,
            None,
        )?;
        let mut fields = BTreeSet::new();
        for key in keys.split_terminator('\0') {
            if key
                .rsplit_once('.')
                .is_some_and(|(name, _)| name == entry.section)
            {
                fields.insert(key);
                if fields.len() > 64 {
                    return Err(AppError::c("git.outputLimit"));
                }
            }
        }
        for key in fields {
            run(&text, &[args.as_slice(), &["--unset-all", key]].concat())?;
        }
    }
    run(&text, &["add", "--", ".gitmodules"])?;
    Ok(())
}

fn mutate(root: &Path, request: &NestedRequest) -> AppResult<String> {
    let text = root.to_string_lossy();
    let absolute = path(root, &request.path)?;
    let status = git::read_status(root)?;
    if status.head != request.expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    status.require_clean_worktree()?;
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
                let mut args = vec!["--literal-pathspecs", "submodule", "add"];
                if !request.branch.is_empty() {
                    super::git_ui::validate_name(&text, &request.branch)?;
                    args.extend(["-b", &request.branch]);
                }
                args.extend(["--", &request.url, &request.path]);
                run(&text, &args)
            }
            "update" | "init" => run(
                &text,
                &[
                    "--literal-pathspecs",
                    "submodule",
                    "update",
                    "--init",
                    "--",
                    &request.path,
                ],
            ),
            "sync" => run(
                &text,
                &[
                    "--literal-pathspecs",
                    "submodule",
                    "sync",
                    "--",
                    &request.path,
                ],
            ),
            "remove" => {
                git_removal::protect(&absolute, Removal::Directory)?;
                run(
                    &text,
                    &[
                        "--literal-pathspecs",
                        "submodule",
                        "deinit",
                        "--",
                        &request.path,
                    ],
                )?;
                let output = run(&text, &["--literal-pathspecs", "rm", "--", &request.path])?;
                finish_submodule_removal(
                    root,
                    registered.ok_or_else(|| AppError::c("git.graphChanged"))?,
                )?;
                Ok(output)
            }
            _ => Err(AppError::c("git.invalidQuery")),
        }
    } else if request.kind == "subtree" {
        if !list.available {
            return Err(AppError::c("git.subtreeUnavailable"));
        }
        let section = registered
            .map(|entry| entry.section.as_str())
            .filter(|name| !name.is_empty());
        if request.action == "remove" {
            git_removal::protect(root, Removal::TrackedSubtree(&request.path))?;
            let output = run(
                &text,
                &["--literal-pathspecs", "rm", "-r", "--", &request.path],
            )?;
            // A discovered subtree has no registration. Existing installations
            // may use a different section name. Leave unrelated settings intact.
            if let Some(prefix) = section {
                for field in ["url", "branch", "path"] {
                    let args = strings(&[
                        "config",
                        "--local",
                        "--unset-all",
                        &format!("{prefix}.{field}"),
                    ]);
                    if let Err(error) = bounded(&text, &args, limits().structured_bytes, None) {
                        // git config --unset-all exits 5 for an absent key.
                        if !error.params.get("exitCode").is_some_and(|code| code == "5") {
                            return Err(error);
                        }
                    }
                }
            }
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
        let prefix = section.map(str::to_owned).unwrap_or_else(|| {
            format!(
                "gitgt.subtree.{:x}",
                Sha256::digest(request.path.as_bytes())
            )
        });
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
    fn submodule_keys_keep_their_full_section_and_final_value() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write(
            ".gitmodules",
            r#"[submodule "vendor"]
    path = vendor-one
    url = first
[submodule "vendor.path"]
    url = replaced
    branch = next
    path = vendor-two
    url = final
"#,
        );
        let list = entries(&repo.root, "submodule", None).unwrap();
        assert_eq!(list.entries.len(), 2);
        assert_eq!(list.entries[0].url, "first");
        assert_eq!(list.entries[1].url, "final");
        assert_eq!(list.entries[1].branch, "next");
        let stopped = AtomicBool::new(true);
        assert_eq!(
            entries(&repo.root, "submodule", Some(&stopped))
                .err()
                .unwrap()
                .code,
            "git.readCancelled"
        );
    }

    #[test]
    fn submodule_list_update_and_clean_removal_use_registered_paths() {
        let child = super::super::git_test_repo::TestRepo::new();
        child.write("file", "one");
        child.write(".gitignore", "local.data\n");
        child.commit("child");
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "one");
        repo.commit("parent");
        for name in ["module1", "module[1]"] {
            repo.git(&[
                "-c",
                "protocol.file.allow=always",
                "--literal-pathspecs",
                "submodule",
                "add",
                "--",
                child.path(),
                name,
            ]);
        }
        let head = repo.commit("register submodule");
        let list = entries(&repo.root, "submodule", None).unwrap();
        assert_eq!(list.entries.len(), 2);
        assert!(list.entries.iter().all(|entry| entry.initialized));
        let selected = list
            .entries
            .iter()
            .find(|entry| entry.path == "module[1]")
            .unwrap();
        // The panel sends the URL as registered by Git, including its separator spelling.
        assert!(!selected.url.is_empty());
        assert_eq!(
            selected.url,
            repo.git(&[
                "config",
                "--file",
                ".gitmodules",
                "--get",
                "submodule.module[1].url"
            ])
            .trim()
        );
        assert_eq!(
            repo.git(&["-C", "module[1]", "rev-parse", "HEAD"]),
            child.git(&["rev-parse", "HEAD"])
        );
        let request = NestedRequest {
            kind: "submodule".into(),
            action: "update".into(),
            path: selected.path.clone(),
            url: selected.url.clone(),
            branch: String::new(),
            expected_head: head,
            expected_url: Some("changed-after-list".into()),
        };
        assert_eq!(
            mutate(&repo.root, &request).unwrap_err().code,
            "git.graphChanged"
        );
        let request = NestedRequest {
            expected_url: Some(selected.url.clone()),
            ..request
        };
        mutate(&repo.root, &request).unwrap();
        let request = NestedRequest {
            action: "sync".into(),
            ..request
        };
        repo.git(&["config", "submodule.module1.url", "sibling-local"]);
        repo.git(&["config", "submodule.module[1].url", "old-local"]);
        mutate(&repo.root, &request).unwrap();
        assert_eq!(
            repo.git(&["config", "--get", "submodule.module[1].url"])
                .trim(),
            selected.url
        );
        assert_eq!(
            repo.git(&["config", "--get", "submodule.module1.url"])
                .trim(),
            "sibling-local"
        );
        std::fs::write(repo.root.join("module[1]/new-file"), "preserve").unwrap();
        let request = NestedRequest {
            action: "remove".into(),
            ..request
        };
        assert!(mutate(&repo.root, &request).is_err());
        assert!(repo.root.join("module[1]/new-file").exists());
        std::fs::remove_file(repo.root.join("module[1]/new-file")).unwrap();
        repo.write("module1/local.data", "sibling");
        mutate(&repo.root, &request).unwrap();
        assert!(!repo.root.join("module[1]").exists());
        assert!(repo.root.join("module1/file").is_file());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("module1/local.data")).unwrap(),
            "sibling"
        );
        let remaining = entries(&repo.root, "submodule", None).unwrap().entries;
        assert_eq!(remaining.len(), 1);
        assert!(remaining[0].initialized && remaining[0].path == "module1");
        repo.git(&["diff", "--quiet", "--", ".gitmodules"]);
        let local = repo.git(&[
            "config",
            "--local",
            "--name-only",
            "--get-regexp",
            "^submodule",
        ]);
        assert!(local.contains("submodule.module1.url"));
        assert!(!local.contains("submodule.module[1]."));
    }
    #[test]
    fn nested_removals_keep_ignored_files_in_direct_and_descendant_modules() {
        use super::super::git_test_repo::TestRepo;
        let leaf = TestRepo::new();
        leaf.write(".gitignore", "private.local\n");
        leaf.commit("ignore local files");
        let vendor = TestRepo::new();
        vendor.write(".gitignore", "private.local\n");
        vendor.commit("vendor");
        vendor.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            "--",
            leaf.path(),
            "leaf",
        ]);
        vendor.commit("include nested module");
        let repo = TestRepo::new();
        repo.write("main", "parent");
        repo.commit("parent");
        repo.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            "--",
            vendor.path(),
            "lib/vendor",
        ]);
        repo.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "update",
            "--init",
            "--recursive",
        ]);
        let head = repo.commit("register module");
        repo.git(&["config", "gitgt.subtree.sample.path", "lib"]);
        let modules = std::fs::read(repo.root.join(".gitmodules")).unwrap();
        for prefix in ["lib/vendor", "lib/vendor/leaf"] {
            let local = repo.root.join(prefix).join("private.local");
            std::fs::write(&local, "preserve").unwrap();
            assert!(repo
                .git(&["status", "--porcelain", "--ignore-submodules=none"])
                .is_empty());
            for (kind, target) in [("submodule", "lib/vendor"), ("subtree", "lib")] {
                let request = NestedRequest {
                    kind: kind.into(),
                    action: "remove".into(),
                    path: target.into(),
                    url: String::new(),
                    branch: String::new(),
                    expected_head: head.clone(),
                    expected_url: None,
                };
                let error = mutate(&repo.root, &request).unwrap_err();
                assert_eq!(error.code, "git.removalLocalFiles");
                assert!(crate::paths::same_path(
                    std::path::Path::new(&error.params["path"]),
                    local.parent().unwrap()
                ));
                assert_eq!(std::fs::read_to_string(&local).unwrap(), "preserve");
                assert_eq!(
                    std::fs::read(repo.root.join(".gitmodules")).unwrap(),
                    modules
                );
                assert!(repo.root.join("lib/vendor/.git").is_file());
                assert!(repo.git(&["diff", "--cached", "--name-only"]).is_empty());
            }
            std::fs::remove_file(local).unwrap();
        }
    }

    #[test]
    fn historical_subtrees_require_tracked_files_and_removal_preserves_ignored_siblings() {
        for configured in [false, true] {
            let repo = super::super::git_test_repo::TestRepo::new();
            repo.write(".gitignore", "*.local\n");
            for name in ["vendor1", "vendor[1]", "vendor"] {
                std::fs::create_dir(repo.root.join(name)).unwrap();
                repo.write(&format!("{name}/cache.local"), "private");
            }
            repo.write("vendor1/file", "sibling");
            repo.write("vendor[1]/file", "selected");
            let head = repo.commit("subtrees\n\ngit-subtree-dir: vendor\ngit-subtree-dir: vendor1\ngit-subtree-dir: vendor[1]\n");
            if configured {
                repo.git(&["config", "gitgt.subtree.legacy.path", "vendor[1]"]);
                repo.git(&["config", "gitgt.subtree.legacy.custom", "preserve"]);
            }
            let listed = || {
                entries(&repo.root, "subtree", None)
                    .unwrap()
                    .entries
                    .into_iter()
                    .map(|e| e.path)
                    .collect::<Vec<_>>()
            };
            assert_eq!(listed(), ["vendor1", "vendor[1]"]);
            let request = NestedRequest {
                kind: "subtree".into(),
                action: "remove".into(),
                path: "vendor[1]".into(),
                url: String::new(),
                branch: String::new(),
                expected_head: head,
                expected_url: Some(String::new()),
            };
            mutate(&repo.root, &request).unwrap();
            assert_eq!(listed(), ["vendor1"]);
            if configured {
                assert_eq!(
                    repo.git(&["config", "--get", "gitgt.subtree.legacy.custom"])
                        .trim(),
                    "preserve"
                );
            }
            assert!(repo.root.join("vendor1/file").exists());
            assert!(!repo.root.join("vendor[1]/file").exists());
            for name in ["vendor1", "vendor[1]", "vendor"] {
                assert_eq!(
                    std::fs::read_to_string(repo.root.join(name).join("cache.local")).unwrap(),
                    "private"
                );
            }
        }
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
        assert!(entries(&repo.root, "subtree", None)
            .unwrap()
            .entries
            .is_empty());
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
