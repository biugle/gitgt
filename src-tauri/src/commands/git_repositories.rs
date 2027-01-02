//! Explicit repository acquisition and worktree lifecycle; scan never follows symlinks.
use super::{
    git,
    git_graph::{bounded, strings},
    git_removal::{self, Removal},
};
use crate::{
    error::{AppError, AppResult},
    paths,
    state::{AppState, WorktreeReservation},
};
use serde::Serialize;
use std::{
    collections::VecDeque,
    io::Read,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, State, Window};
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryInfo {
    pub root: String,
    pub name: String,
    pub is_worktree: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_root: Option<String>,
}
fn worktree_timestamp_from_millis(unix_millis: u128) -> String {
    let unix_seconds = (unix_millis / 1_000) as i64;
    let days = unix_seconds.div_euclid(86_400);
    let seconds_of_day = unix_seconds.rem_euclid(86_400);

    // Convert days since the Unix epoch to a Gregorian calendar date.
    let shifted_days = days + 719_468;
    let era = shifted_days.div_euclid(146_097);
    let day_of_era = shifted_days - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_prime + 2) / 5 + 1;
    let month = month_prime + if month_prime < 10 { 3 } else { -9 };
    let year = year + if month <= 2 { 1 } else { 0 };
    let hour = seconds_of_day / 3_600;
    let minute = seconds_of_day % 3_600 / 60;
    let second = seconds_of_day % 60;
    let millis = unix_millis % 1_000;

    format!("{year:04}{month:02}{day:02}{hour:02}{minute:02}{second:02}{millis:03}")
}
fn worktree_timestamp() -> String {
    let unix_millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    worktree_timestamp_from_millis(unix_millis)
}
fn repository_info(path: &Path) -> AppResult<RepositoryInfo> {
    let canonical = paths::canon(path).map_err(|e| AppError::io(path, e))?;
    if !canonical.is_dir() {
        return Err(AppError::c("fs.notAFolder"));
    }
    let root = canonical.to_string_lossy().into_owned();
    git::require_work_repo(&root)?;
    let (ok, toplevel) = git::run_text_with_timeout(&root, &["rev-parse", "--show-toplevel"])?;
    if !ok || toplevel.trim().is_empty() {
        return Err(AppError::c("git.worktreeCheckFailed"));
    }
    let canonical = paths::canon(Path::new(toplevel.trim()))?;
    let is_worktree = canonical.join(".git").is_file()
        && git::run_text_with_timeout(
            &canonical.to_string_lossy(),
            &["rev-parse", "--git-dir", "--git-common-dir"],
        )
        .ok()
        .is_some_and(|(ok, text)| {
            let rows: Vec<_> = text.lines().collect();
            ok && rows.len() == 2 && rows[0] != rows[1]
        });
    let parent_root = if is_worktree {
        Some(
            main_worktree_path(&canonical)?
                .to_string_lossy()
                .into_owned(),
        )
    } else {
        None
    };
    Ok(RepositoryInfo {
        root: canonical.to_string_lossy().into_owned(),
        name: canonical
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        is_worktree,
        parent_root,
    })
}
#[tauri::command(async)]
pub fn git_open_repository(
    window: Window,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<RepositoryInfo> {
    let info = repository_info(Path::new(&path))?;
    state.register_root(window.label(), Path::new(&info.root))?;
    Ok(info)
}
#[tauri::command]
pub fn git_close_repository(window: Window, state: State<'_, AppState>, root: String) {
    state.unregister_root(window.label(), &root);
}
#[tauri::command(async)]
pub fn git_choose_directory(app: AppHandle, title: Option<String>) -> AppResult<Option<String>> {
    let picker = app
        .dialog()
        .file()
        .set_title(title.as_deref().unwrap_or("Choose a repository directory"));
    picker
        .blocking_pick_folder()
        .map(|file| {
            file.into_path()
                .map(|path| path.to_string_lossy().into_owned())
                .map_err(|e| AppError::new(e.to_string()))
        })
        .transpose()
}
#[tauri::command(async)]
pub fn git_choose_file(app: AppHandle, title: Option<String>) -> AppResult<Option<String>> {
    let picker = app.dialog().file().set_title(
        title
            .as_deref()
            .unwrap_or("Choose a Git configuration file"),
    );
    picker
        .blocking_pick_file()
        .map(|file| {
            file.into_path()
                .map(|path| path.to_string_lossy().into_owned())
                .map_err(|e| AppError::new(e.to_string()))
        })
        .transpose()
}
fn valid_name(name: &str) -> AppResult<()> {
    if name.trim().is_empty()
        || name.len() > 128
        || name.starts_with('-')
        || name == "."
        || name == ".."
        || name.contains(['/', '\\', '\0', '\n', '\r'])
        || paths::invalid_name_reason(name).is_some()
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(())
}
fn valid_worktree_name(name: &str) -> AppResult<()> {
    valid_name(name)?;
    let stem = name
        .split('.')
        .next()
        .unwrap_or(name)
        .trim_end()
        .to_ascii_uppercase();
    let reserved = matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
    ) || ((stem.starts_with("COM") || stem.starts_with("LPT"))
        && stem.len() == 4
        && matches!(stem.as_bytes()[3], b'1'..=b'9'));
    if name.len() > 100
        || name.trim() != name
        || name.chars().any(char::is_control)
        || name.contains([':', '*', '?', '"', '<', '>', '|'])
        || name.ends_with('.')
        || name.ends_with(' ')
        || reserved
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(())
}
fn default_worktree_branch(root: &str, timestamp: &str) -> String {
    let current = git::attached_branch(root, None).ok().flatten();
    let candidate = current.map(|branch| format!("{branch}_{timestamp}"));
    if let Some(branch) = candidate.filter(|branch| {
        branch.len() <= 200
            && git::run_text_with_timeout(root, &["check-ref-format", "--branch", branch])
                .is_ok_and(|(ok, _)| ok)
    }) {
        branch
    } else {
        format!("worktree_{timestamp}")
    }
}
fn new_destination(raw: &str) -> AppResult<PathBuf> {
    plan_destination(raw, false)
}
fn plan_destination(raw: &str, allow_missing_parent: bool) -> AppResult<PathBuf> {
    let path = Path::new(raw);
    if !path.is_absolute() || raw.len() > 4096 || raw.contains(['\0', '\r', '\n']) {
        return Err(AppError::c("path.invalidEmpty"));
    }
    valid_name(
        path.file_name()
            .and_then(|value| value.to_str())
            .ok_or_else(|| AppError::c("path.invalidEmpty"))?,
    )?;
    let parent = path
        .parent()
        .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
    let parent = if allow_missing_parent {
        if path
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        let mut existing = parent;
        let mut missing = Vec::new();
        while !existing.exists() {
            if missing.len() >= 32 {
                return Err(AppError::c("git.invalidQuery"));
            }
            let name = existing
                .file_name()
                .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
            valid_name(
                name.to_str()
                    .ok_or_else(|| AppError::c("git.invalidQuery"))?,
            )?;
            missing.push(name.to_owned());
            existing = existing
                .parent()
                .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
        }
        let mut canonical = paths::canon(existing)?;
        if !canonical.is_dir() {
            return Err(AppError::c("fs.notAFolder"));
        }
        for name in missing.iter().rev() {
            canonical.push(name);
        }
        canonical
    } else {
        paths::canon(parent)?
    };
    let target = parent.join(path.file_name().unwrap_or_default());
    if std::fs::symlink_metadata(&target).is_ok() {
        return Err(AppError::new(
            "The destination already exists. Choose a new directory.",
        ));
    }
    Ok(target)
}
fn worktree_destination(root: &Path, path: &Path) -> AppResult<PathBuf> {
    if !path.is_absolute()
        || path
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let parent = path
        .parent()
        .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
    let mut existing = parent;
    let mut missing = Vec::new();
    while !existing.exists() {
        missing.push(
            existing
                .file_name()
                .ok_or_else(|| AppError::c("path.invalidEmpty"))?
                .to_os_string(),
        );
        existing = existing
            .parent()
            .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
        if missing.len() > 32 {
            return Err(AppError::c("git.invalidQuery"));
        }
    }
    let mut canonical = paths::canon(existing)?;
    for name in missing.iter().rev() {
        canonical.push(name);
    }
    if paths::is_inside(&common_git_directory(root)?, &canonical) {
        return Err(AppError::c("git.invalidQuery"));
    }
    std::fs::create_dir_all(&canonical)?;
    new_destination(
        &canonical
            .join(
                path.file_name()
                    .ok_or_else(|| AppError::c("path.invalidEmpty"))?,
            )
            .to_string_lossy(),
    )
}
pub(super) fn validate_clone_url(url: &str) -> AppResult<()> {
    if url.is_empty()
        || url.len() > 4096
        || url.starts_with('-')
        || url.contains(['\0', '\r', '\n'])
        || url.starts_with("ext::")
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    if url.contains("://")
        && !["https://", "http://", "ssh://", "git://", "file://"]
            .iter()
            .any(|prefix| url.starts_with(prefix))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_clone_repository(
    window: Window,
    state: State<'_, AppState>,
    url: String,
    destination: String,
    branch: Option<String>,
    recurse_submodules: Option<bool>,
    request_id: String,
) -> AppResult<RepositoryInfo> {
    let job = super::git_graph::read_job(&state, &window, "", &request_id)?;
    let _write = crate::state::begin_git_write()?;
    clone_repository(
        &url,
        &destination,
        branch,
        recurse_submodules.unwrap_or(false),
        &job.job.cancel,
    )
}
fn clone_repository(
    url: &str,
    destination: &str,
    branch: Option<String>,
    recurse_submodules: bool,
    cancel: &std::sync::atomic::AtomicBool,
) -> AppResult<RepositoryInfo> {
    if cancel.load(std::sync::atomic::Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    let url = url.trim();
    validate_clone_url(url)?;
    let target = plan_destination(destination, true)?;
    let parent = target
        .parent()
        .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
    let mut args = strings(&["-c", "protocol.ext.allow=never", "clone", "--quiet"]);
    if let Some(branch) = branch.filter(|branch| !branch.is_empty()) {
        if branch.starts_with('-') || branch.contains(['\0', '\r', '\n']) || branch.len() > 1024 {
            return Err(AppError::c("git.invalidQuery"));
        }
        args.extend(["--branch".into(), branch]);
    }
    if recurse_submodules {
        args.push("--recurse-submodules".into());
    }
    args.extend([
        "--".into(),
        url.into(),
        target.to_string_lossy().into_owned(),
    ]);
    if cancel.load(std::sync::atomic::Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    // Planning and source validation never create folders. Only an explicit Clone request
    // reaches this step, after validating every argument and checking cancellation again.
    std::fs::create_dir_all(parent)?;
    if new_destination(&target.to_string_lossy())? != target {
        return Err(AppError::c("git.graphChanged"));
    }
    let mut command = git::git_cmd(&parent.to_string_lossy());
    command.args(&args);
    super::git_graph::run_mutation_timeout(
        &mut command,
        &parent.to_string_lossy(),
        &args,
        Some(cancel),
        180,
    )?;
    repository_info(&target)
}
#[tauri::command(async)]
pub fn git_clone_branches(
    window: Window,
    state: State<'_, AppState>,
    url: String,
    request_id: Option<String>,
) -> AppResult<Vec<String>> {
    validate_clone_url(url.trim())?;
    let request_id = request_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let job = super::git_graph::read_job(&state, &window, "", &request_id)?;
    let args = strings(&[
        "-c",
        "protocol.ext.allow=never",
        "ls-remote",
        "--heads",
        "--",
        url.trim(),
    ]);
    let mut command = crate::proc::command("git");
    command
        .args(&args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C");
    let data = super::git_graph::run_command_timeout(
        &mut command,
        "",
        &args,
        512 * 1024,
        Some(&job.job.cancel),
        None,
        60,
    )?;
    let mut branches: Vec<String> = String::from_utf8_lossy(&data)
        .lines()
        .filter_map(|line| {
            line.split_once('\t')
                .and_then(|(_, name)| name.strip_prefix("refs/heads/"))
                .map(str::to_owned)
        })
        .take(2000)
        .collect();
    branches.sort();
    Ok(branches)
}
#[tauri::command]
pub fn git_cancel_clone(window: Window, state: State<'_, AppState>, request_id: String) {
    super::git_graph::git_cancel_read(state, window, request_id);
}
#[tauri::command(async)]
pub fn git_init_repository(path: String, branch: Option<String>) -> AppResult<RepositoryInfo> {
    let _write = crate::state::begin_git_write()?;
    let target = Path::new(&path);
    let root = if target.exists() {
        let path = paths::canon(target)?;
        if !path.is_dir() || path.join(".git").exists() {
            return Err(AppError::c("git.invalidQuery"));
        }
        path
    } else {
        let path = new_destination(&path)?;
        std::fs::create_dir(&path)?;
        path
    };
    let mut args = strings(&["init"]);
    if let Some(branch) = branch.filter(|branch| !branch.is_empty()) {
        let (ok, text) = git::run_text_with_timeout(
            &root.to_string_lossy(),
            &["check-ref-format", "--branch", &branch],
        )?;
        if !ok {
            return Err(AppError::new(text));
        }
        args.extend(["--initial-branch".into(), branch]);
    }
    bounded(&root.to_string_lossy(), &args, 64 * 1024, None)?;
    repository_info(&root)
}
#[tauri::command(async)]
pub fn git_scan_repositories(path: String) -> AppResult<Vec<RepositoryInfo>> {
    let root = paths::canon(Path::new(&path))?;
    if !root.is_dir() {
        return Err(AppError::c("fs.notAFolder"));
    }
    let mut queue = VecDeque::from([(root, 0usize)]);
    let mut found = Vec::new();
    let mut visited = 0usize;
    while let Some((directory, depth)) = queue.pop_front() {
        visited += 1;
        if visited > 10000 || found.len() >= 1000 {
            break;
        }
        if directory.join(".git").exists() {
            if std::fs::symlink_metadata(directory.join(".git"))
                .is_ok_and(|meta| meta.file_type().is_symlink())
            {
                continue;
            }
            if let Ok(info) = repository_info(&directory) {
                found.push(info);
            }
            continue;
        }
        if depth >= 4 {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.take(2000).flatten() {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if !kind.is_dir() || kind.is_symlink() {
                continue;
            }
            let name = entry.file_name();
            if matches!(
                name.to_str(),
                Some(".git" | "node_modules" | "target" | "dist" | ".cache")
            ) {
                continue;
            }
            if queue.len() < 10000 {
                queue.push_back((entry.path(), depth + 1));
            }
        }
    }
    found.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(found)
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitWorktree {
    pub path: String,
    pub name: String,
    pub head: String,
    pub branch: String,
    pub is_main: bool,
    pub locked: bool,
    pub prunable: bool,
}
pub(crate) fn worktree_list(root: &str) -> AppResult<Vec<GitWorktree>> {
    let data = bounded(
        root,
        &strings(&["worktree", "list", "--porcelain", "-z"]),
        256 * 1024,
        None,
    )?;
    let mut list = Vec::new();
    let mut current: Option<GitWorktree> = None;
    for raw in data.split(|byte| *byte == 0) {
        let text = String::from_utf8_lossy(raw);
        if let Some(path) = text.strip_prefix("worktree ") {
            if let Some(item) = current.take() {
                list.push(item);
            }
            current = Some(GitWorktree {
                path: path.into(),
                name: Path::new(path)
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                head: String::new(),
                branch: String::new(),
                is_main: list.is_empty(),
                locked: false,
                prunable: false,
            });
        } else if let Some(item) = current.as_mut() {
            if let Some(head) = text.strip_prefix("HEAD ") {
                item.head = head.into();
            } else if let Some(branch) = text.strip_prefix("branch ") {
                item.branch = branch.trim_start_matches("refs/heads/").into();
            } else if text.starts_with("locked") {
                item.locked = true;
            } else if text.starts_with("prunable") {
                item.prunable = true;
            }
        }
    }
    if let Some(item) = current {
        list.push(item);
    }
    if list.len() > 256 {
        return Err(AppError::c("git.outputLimit"));
    }
    Ok(list)
}
pub(crate) fn main_worktree_path(root: &Path) -> AppResult<PathBuf> {
    let canonical = paths::canon(root).map_err(|error| AppError::io(root, error))?;
    let worktree = worktree_list(&canonical.to_string_lossy())?
        .into_iter()
        .find(|worktree| worktree.is_main)
        .ok_or_else(|| AppError::c("git.actionEnvironmentInvalid"))?;
    let path = PathBuf::from(worktree.path);
    let path = if path.is_absolute() {
        path
    } else {
        canonical.join(path)
    };
    Ok(paths::canon(&path).unwrap_or(path))
}
pub(super) fn common_git_directory(root: &Path) -> AppResult<PathBuf> {
    let (ok, directory) =
        git::run_text_with_timeout(&root.to_string_lossy(), &["rev-parse", "--git-common-dir"])?;
    if !ok {
        return Err(AppError::new(directory));
    }
    let directory = PathBuf::from(directory.trim());
    Ok(paths::canon(&if directory.is_absolute() {
        directory
    } else {
        root.join(directory)
    })?)
}
fn validate_worktree_directory(root: &Path, target: &Path, expected_head: &str) -> AppResult<()> {
    let metadata = std::fs::symlink_metadata(target).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AppError::c("git.worktreeStale")
        } else {
            AppError::io(target, error)
        }
    })?;
    if metadata.file_type().is_symlink()
        || !metadata.is_dir()
        || common_git_directory(root)? != common_git_directory(target)?
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let (ok, head) = git::run_text_with_timeout(&target.to_string_lossy(), &["rev-parse", "HEAD"])?;
    if !ok || head.trim() != expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_worktree_list(state: State<'_, AppState>, root: String) -> AppResult<Vec<GitWorktree>> {
    let root = state.authorize(&root)?;
    worktree_list(&root.to_string_lossy())
}
#[path = "git_worktree_cleanup.rs"]
mod cleanup;
pub use cleanup::*;

#[tauri::command(async)]
pub fn git_worktree_maintain(
    state: State<'_, AppState>,
    root: String,
    path: String,
) -> AppResult<Vec<GitWorktree>> {
    let _write = state.begin_git_write()?;
    let root = state.authorize(&root)?;
    maintain_worktree(&state, &root, &path)
}
fn maintain_worktree(state: &AppState, root: &Path, path: &str) -> AppResult<Vec<GitWorktree>> {
    let name = root.to_string_lossy();
    let list = worktree_list(&name)?;
    let item = list
        .iter()
        .find(|item| paths::same_path(Path::new(&item.path), Path::new(path)))
        .ok_or_else(|| AppError::c("git.graphChanged"))?;
    if item.is_main {
        return Err(AppError::c("git.worktreeMain"));
    }
    if item.locked {
        return Err(AppError::c("git.worktreeLocked"));
    }
    let _prunable_worktrees = list
        .iter()
        .filter(|item| item.prunable)
        .map(|item| {
            state.reserve_worktree_removal(Path::new(&item.path), WorktreeReservation::Maintenance)
        })
        .collect::<AppResult<Vec<_>>>()?;
    if Path::new(&path).is_dir() {
        bounded(
            &name,
            &strings(&["worktree", "repair", path]),
            64 * 1024,
            None,
        )?;
    }
    bounded(
        &name,
        &strings(&["worktree", "prune", "--expire", "now"]),
        64 * 1024,
        None,
    )?;
    worktree_list(&name)
}
#[tauri::command(async)]
pub fn git_worktree_create(
    state: State<'_, AppState>,
    root: String,
    name: Option<String>,
    branch: Option<String>,
    base: Option<String>,
    destination: Option<String>,
    create_new_branch: Option<bool>,
) -> AppResult<GitWorktree> {
    let _write = state.begin_git_write()?;
    let root = state.authorize(&root)?;
    create_worktree_mode(&root, name, branch, base, destination, create_new_branch)
}
#[cfg(test)]
pub(super) fn create_worktree(
    root: &Path,
    name: Option<String>,
    branch: Option<String>,
    base: Option<String>,
    destination: Option<String>,
) -> AppResult<GitWorktree> {
    create_worktree_mode(root, name, branch, base, destination, None)
}
fn create_worktree_mode(
    root: &Path,
    name: Option<String>,
    branch: Option<String>,
    base: Option<String>,
    destination: Option<String>,
    create_new_branch: Option<bool>,
) -> AppResult<GitWorktree> {
    let root_string = root.to_string_lossy();
    git::require_work_repo(&root_string)?;
    let timestamp = worktree_timestamp();
    let name = name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| {
            let source = root.file_name().unwrap_or_default().to_string_lossy();
            let mut prefix = String::new();
            for character in source.chars().take(40) {
                let character = if character.is_control() || "<>:\"/\\|?*".contains(character) {
                    '_'
                } else {
                    character
                };
                if prefix.len() + character.len_utf8() > 63 {
                    break;
                }
                prefix.push(character);
            }
            let prefix = prefix.trim_matches(|character| character == '.' || character == ' ');
            let prefix = if prefix.is_empty() || prefix.starts_with('-') {
                "repository"
            } else {
                prefix
            };
            format!("{prefix}_{timestamp}")
        });
    valid_worktree_name(&name)?;
    let branch = branch
        .filter(|branch| !branch.is_empty())
        .unwrap_or_else(|| default_worktree_branch(&root_string, &timestamp));
    let (ok, text) =
        git::run_text_with_timeout(&root_string, &["check-ref-format", "--branch", &branch])?;
    if !ok {
        return Err(AppError::new(text));
    }
    let exists = git::run_text_with_timeout(
        &root_string,
        &["show-ref", "--verify", &format!("refs/heads/{branch}")],
    )?
    .0;
    if create_new_branch == Some(true) && exists {
        return Err(AppError::c("git.branchExists"));
    }
    if create_new_branch == Some(false) && !exists {
        return Err(AppError::c("git.graphChanged"));
    }
    if exists && super::git_ui::branch_is_checked_out(&root_string, &branch)? {
        return Err(AppError::c("git.branchInUse"));
    }
    // Existing branches keep their own tip; the start point is only relevant to a new branch.
    let resolved = if exists {
        branch.clone()
    } else {
        let base = base
            .filter(|base| !base.is_empty())
            .unwrap_or_else(|| "HEAD".into());
        if base.starts_with('-') || base.len() > 1024 || base.contains(['\0', '\r', '\n']) {
            return Err(AppError::c("git.invalidQuery"));
        }
        let resolved = bounded(
            &root_string,
            &strings(&["rev-parse", "--verify", &format!("{base}^{{commit}}")]),
            1024,
            None,
        )?;
        let resolved = String::from_utf8_lossy(&resolved).trim().to_owned();
        super::git_graph::valid_sha(&resolved)?;
        resolved
    };
    let target = if let Some(destination) = destination.filter(|path| !path.is_empty()) {
        worktree_destination(root, Path::new(&destination))?
    } else {
        worktree_destination(
            root,
            &root
                .parent()
                .ok_or_else(|| AppError::c("path.invalidEmpty"))?
                .join(".gitgt-worktrees")
                .join(root.file_name().unwrap_or_default())
                .join(&name),
        )?
    };
    if paths::is_inside(&common_git_directory(root)?, &target) {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut args = strings(&["worktree", "add"]);
    if !exists {
        args.extend(["-b".into(), branch.clone()]);
    }
    args.push(target.to_string_lossy().into_owned());
    args.push(resolved);
    bounded(&root_string, &args, 64 * 1024, None)?;
    worktree_list(&root_string)?
        .into_iter()
        .find(|item| paths::canon(Path::new(&item.path)).ok().as_deref() == Some(target.as_path()))
        .ok_or_else(|| AppError::c("git.graphChanged"))
}
#[tauri::command(async)]
pub fn git_worktree_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    path: String,
    expected_head: String,
    force: Option<bool>,
    merged: Option<cleanup::MergeCheck>,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    let root = state.authorize(&root)?;
    if let Some(check) = merged {
        remove_checked(&state, &root, &path, &expected_head, false, Some(&check))?;
    } else {
        remove_worktree(&state, &root, &path, &expected_head, force.unwrap_or(false))?;
    }
    crate::preferences::forget_removed_worktree(&app, &path).map_err(AppError::new)
}
pub(super) fn remove_worktree(
    state: &AppState,
    root: &Path,
    path: &str,
    expected_head: &str,
    force: bool,
) -> AppResult<()> {
    remove_checked(state, root, path, expected_head, force, None)
}
fn remove_checked(
    state: &AppState,
    root: &Path,
    path: &str,
    expected_head: &str,
    force: bool,
    merged: Option<&cleanup::MergeCheck>,
) -> AppResult<()> {
    let root_string = root.to_string_lossy();
    let requested = Path::new(path);
    if !requested.is_absolute() {
        return Err(AppError::c("git.invalidQuery"));
    }
    let canonical = match paths::canon(requested) {
        Ok(path) => path,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => requested.to_path_buf(),
        Err(error) => return Err(error.into()),
    };
    let list = worktree_list(&root_string)?;
    let item = list
        .iter()
        .find(|item| paths::same_path(Path::new(&item.path), &canonical))
        .ok_or_else(|| AppError::c("git.graphChanged"))?;
    if item.is_main {
        return Err(AppError::c("git.worktreeMain"));
    }
    if item.locked {
        return Err(AppError::c("git.worktreeLocked"));
    }
    if item.head != expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    if item.prunable {
        return Err(AppError::c("git.worktreeStale"));
    }
    let _removal = state.reserve_worktree_removal(
        &canonical,
        if merged.is_some() {
            WorktreeReservation::Maintenance
        } else {
            WorktreeReservation::ConfirmedRemoval
        },
    )?;
    validate_worktree_directory(root, requested, expected_head)?;
    if !force {
        git_removal::protect(&canonical, Removal::Directory)?;
    }
    let mut args = strings(&["worktree", "remove"]);
    if force {
        args.push("--force".into());
    }
    args.extend(["--".into(), canonical.to_string_lossy().into_owned()]);
    // Git cannot reliably remove its own process working directory on every OS.
    let main = list
        .iter()
        .find(|tree| tree.is_main)
        .ok_or_else(|| AppError::c("git.worktreeMain"))?;
    let cwd = if paths::is_inside(&canonical, root) {
        main.path.as_str()
    } else {
        root_string.as_ref()
    };
    if let Some(check) = merged {
        let fresh = worktree_list(&root_string)?;
        let target = fresh
            .iter()
            .find(|row| row.path == item.path && row.head == expected_head)
            .ok_or_else(|| AppError::c("git.cleanupChanged"))?;
        cleanup::verify(&fresh, target, check, root)?;
    }
    bounded(cwd, &args, 64 * 1024, None)?;
    state.forget_repository(&canonical);
    Ok(())
}
fn merge_both(text: &str) -> AppResult<String> {
    let mut output = String::new();
    let mut ours = String::new();
    let mut theirs = String::new();
    let mut phase = 0u8;
    let mut resolved = 0usize;
    for line in text.split_inclusive('\n') {
        if phase == 0 && line.starts_with("<<<<<<<") {
            phase = 1;
            ours.clear();
            theirs.clear();
        } else if phase == 1 && line.starts_with("|||||||") {
            phase = 2;
        } else if matches!(phase, 1 | 2) && line.starts_with("=======") {
            phase = 3;
        } else if phase == 3 && line.starts_with(">>>>>>>") {
            output.push_str(&ours);
            output.push_str(&theirs);
            phase = 0;
            resolved += 1;
        } else {
            match phase {
                0 => output.push_str(line),
                1 => ours.push_str(line),
                2 => {}
                3 => theirs.push_str(line),
                _ => {}
            }
        }
    }
    if phase != 0
        || resolved == 0
        || output.lines().any(|line| {
            line.starts_with("<<<<<<<")
                || line.starts_with("=======")
                || line.starts_with(">>>>>>>")
        })
    {
        return Err(AppError::new("This conflict has no complete text markers. Choose ours or theirs, or resolve it manually."));
    }
    Ok(output)
}
#[tauri::command(async)]
pub fn git_resolve_conflict(
    state: State<'_, AppState>,
    root: String,
    rel: String,
    strategy: String,
    region: Option<super::git_conflicts::Selection>,
    snapshot: Option<String>,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    let root = state.authorize(&root)?;
    if let Some(expected) = snapshot {
        git::check_snapshot(&root, std::slice::from_ref(&rel), &expected)?;
    }
    resolve_conflict_region(&root, &rel, &strategy, region.as_ref())
}
#[cfg(test)]
pub(super) fn resolve_conflict(root: &Path, rel: &str, strategy: &str) -> AppResult<()> {
    resolve_conflict_region(root, rel, strategy, None)
}
pub(super) fn resolve_conflict_region(
    root: &Path,
    rel: &str,
    strategy: &str,
    region: Option<&super::git_conflicts::Selection>,
) -> AppResult<()> {
    let target = crate::state::resolve_in_root(root, rel)?;
    crate::state::assert_inside(root, &target)?;
    if rel.is_empty() || rel.starts_with(".git/") || rel == ".git" {
        return Err(AppError::c("git.invalidQuery"));
    }
    if std::fs::symlink_metadata(&target).is_ok_and(|meta| meta.file_type().is_symlink()) {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    let root_string = root.to_string_lossy();
    let status = git::read_status(root)?;
    if !status.conflicts.iter().any(|file| file.path == rel) {
        return Err(AppError::c("git.graphChanged"));
    }
    if !matches!(strategy, "ours" | "theirs" | "both") {
        return Err(AppError::c("git.invalidQuery"));
    }
    let entries = bounded(
        &root_string,
        &strings(&[
            "--literal-pathspecs",
            "ls-files",
            "--unmerged",
            "-z",
            "--",
            rel,
        ]),
        64 * 1024,
        None,
    )?;
    let mut modes = [None, None, None];
    for entry in entries
        .split(|byte| *byte == 0)
        .filter(|entry| !entry.is_empty())
    {
        let entry = std::str::from_utf8(entry).map_err(|_| AppError::c("git.invalidQuery"))?;
        let (metadata, path) = entry
            .split_once('\t')
            .ok_or_else(|| AppError::c("git.invalidQuery"))?;
        let metadata: Vec<_> = metadata.split_whitespace().collect();
        if path != rel || metadata.len() != 3 {
            return Err(AppError::c("git.invalidQuery"));
        }
        // Index types remain authoritative even when the user replaced the worktree symlink.
        if metadata[0] == "120000" {
            return Err(AppError::c("fs.symlinkUnsupported"));
        }
        if !matches!(metadata[0], "100644" | "100755") {
            return Err(AppError::c("git.invalidQuery"));
        }
        let stage = match metadata[2] {
            "1" => 0,
            "2" => 1,
            "3" => 2,
            _ => return Err(AppError::c("git.invalidQuery")),
        };
        modes[stage] = Some(metadata[0]);
    }
    // A region selects text only. Whole-file side choices also select that side's mode.
    let selected_mode = match (region, strategy) {
        (None, "ours") => modes[1],
        (None, "theirs") => modes[2],
        _ => None,
    };
    if let Some(complete) = super::git_conflicts::resolve_text(&target, strategy, region)? {
        if !complete {
            return Ok(());
        }
    } else {
        if region.is_some() {
            return Err(AppError::c("git.graphChanged"));
        }
        match strategy {
            "ours" | "theirs" => {
                let stage = if strategy == "ours" { "2" } else { "3" };
                if modes[if strategy == "ours" { 1 } else { 2 }].is_some() {
                    if let Some(parent) = target.parent() {
                        crate::state::assert_inside(root, parent)?;
                        std::fs::create_dir_all(parent)?;
                        crate::state::assert_inside(root, parent)?;
                    }
                    // Git writes the selected blob directly and applies its executable mode. Rust
                    // retains only bounded command output, including for large binary conflicts.
                    let args = strings(&[
                        "--literal-pathspecs",
                        "checkout-index",
                        &format!("--stage={stage}"),
                        "--force",
                        "--",
                        rel,
                    ]);
                    let mut command = git::git_cmd(&root_string);
                    command.args(&args);
                    super::git_graph::run_command_timeout(
                        &mut command,
                        &root_string,
                        &args,
                        64 * 1024,
                        None,
                        None,
                        super::git_graph::limits().operation_timeout_seconds,
                    )?;
                } else if target.exists() {
                    std::fs::remove_file(&target)?;
                }
            }
            "both" => {
                let mut bytes = Vec::new();
                std::fs::File::open(&target)?
                    .take(1024 * 1024 + 1)
                    .read_to_end(&mut bytes)?;
                if bytes.contains(&0) {
                    return Err(AppError::c("git.conflictBothBinary"));
                }
                if bytes.len() > 1024 * 1024 {
                    return Err(AppError::c("git.outputLimit"));
                }
                let text = std::str::from_utf8(&bytes)
                    .map_err(|_| AppError::c("git.conflictBothBinary"))?;
                paths::write_atomic(&target, merge_both(text)?.as_bytes())?;
            }
            _ => unreachable!(),
        }
    }
    #[cfg(unix)]
    if let Some(mode) = selected_mode.filter(|_| target.is_file()) {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = std::fs::metadata(&target)?.permissions();
        permissions
            .set_mode((permissions.mode() & !0o111) | if mode == "100755" { 0o111 } else { 0 });
        std::fs::set_permissions(&target, permissions)?;
    }
    bounded(
        &root_string,
        &strings(&["--literal-pathspecs", "add", "-A", "--", rel]),
        64 * 1024,
        None,
    )?;
    if let Some(mode) = selected_mode.filter(|_| target.is_file()) {
        bounded(
            &root_string,
            &strings(&[
                "--literal-pathspecs",
                "update-index",
                if mode == "100755" {
                    "--chmod=+x"
                } else {
                    "--chmod=-x"
                },
                "--",
                rel,
            ]),
            64 * 1024,
            None,
        )?;
    }
    if git::read_status(root)?
        .conflicts
        .iter()
        .any(|file| file.path == rel)
    {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn worktree_timestamps_follow_millisecond_format() {
        assert_eq!(
            worktree_timestamp_from_millis(1_709_210_096_789),
            "20240229123456789"
        );
        assert_eq!(worktree_timestamp_from_millis(0), "19700101000000000");
    }
    #[test]
    fn default_worktree_name_and_branch_share_an_underscore_timestamp() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        repo.commit("base");
        let root = repo.root.to_string_lossy().into_owned();
        let current_branch =
            git::run_text_with_timeout(&root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
                .unwrap()
                .1
                .trim()
                .to_owned();

        repo.git(&["tag", &current_branch]);
        let tree = create_worktree_mode(&repo.root, None, None, None, None, None).unwrap();
        let suffix = tree.name.rsplit('_').next().unwrap_or_default();
        assert_eq!(suffix.len(), 17);
        assert!(suffix.bytes().all(|byte| byte.is_ascii_digit()));
        assert_eq!(tree.branch, format!("{current_branch}_{suffix}"));
        assert!(Path::new(&tree.path).ends_with(&tree.name));
        repo.git(&["worktree", "remove", &tree.path]);
    }
    #[test]
    fn worktree_names_reject_nonportable_path_components() {
        for name in [
            "../bad", "bad/name", "bad:name", "bad.", "bad ", "CON", "Lpt1.txt",
        ] {
            assert!(valid_worktree_name(name).is_err(), "accepted {name:?}");
        }
        assert!(valid_worktree_name("feature_20261214123456789").is_ok());
        assert!(valid_worktree_name("修复_20261214123456789").is_ok());
    }
    #[test]
    fn detached_worktree_branch_default_uses_the_generic_timestamp_name() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        repo.commit("base");
        repo.git(&["checkout", "--detach"]);

        let root = repo.root.to_string_lossy().into_owned();
        assert_eq!(
            default_worktree_branch(&root, "20261214123456789"),
            "worktree_20261214123456789"
        );
    }
    #[test]
    fn working_repository_open_reports_broken_configuration_without_echoing_it() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let nested = repo.root.join("subdirectory");
        std::fs::create_dir(&nested).unwrap();
        assert_eq!(repository_info(&nested).unwrap().root, repo.path());
        repo.write(".git/config", "[incomplete\n");
        let Err(error) = repository_info(&nested) else {
            panic!("invalid Git configuration must not grant a repository");
        };
        assert_eq!(error.code, "git.worktreeCheckFailed");
        assert!(error.params.is_empty());
    }
    #[test]
    fn explicit_worktree_modes_keep_branch_tips_and_refuse_implicit_reuse_or_force() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file", "base\n");
        repo.commit("base");
        let first = repo.git(&["rev-parse", "HEAD"]).trim().to_owned();
        repo.git(&["branch", "existing"]);
        repo.write("file", "next\n");
        repo.commit("next");
        let destination = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-mode-{}", uuid::Uuid::new_v4()));
        assert!(create_worktree_mode(
            &repo.root,
            Some("mode".into()),
            Some("existing".into()),
            Some("HEAD".into()),
            Some(destination.to_string_lossy().into_owned()),
            Some(true)
        )
        .is_err());
        assert!(!destination.exists());
        let tree = create_worktree_mode(
            &repo.root,
            Some("mode".into()),
            Some("existing".into()),
            Some("ignored-invalid-base".into()),
            Some(destination.to_string_lossy().into_owned()),
            Some(false),
        )
        .unwrap();
        assert_eq!(tree.head, first);
        assert_eq!(tree.branch, "existing");
        let blocked = destination.with_extension("second");
        assert!(create_worktree_mode(
            &repo.root,
            Some("mode2".into()),
            Some("existing".into()),
            None,
            Some(blocked.to_string_lossy().into_owned()),
            Some(false)
        )
        .is_err());
        assert!(!blocked.exists());
        repo.git(&["worktree", "remove", destination.to_str().unwrap()]);
        let created = create_worktree_mode(
            &repo.root,
            Some("mode".into()),
            Some("new-mode".into()),
            Some(first.clone()),
            Some(destination.to_string_lossy().into_owned()),
            Some(true),
        )
        .unwrap();
        assert_eq!(created.head, first);
        repo.git(&["worktree", "remove", destination.to_str().unwrap()]);
        assert!(create_worktree_mode(
            &repo.root,
            Some("mode".into()),
            Some("missing-mode".into()),
            None,
            Some(destination.to_string_lossy().into_owned()),
            Some(false)
        )
        .is_err());
        assert!(!destination.exists());
    }
    #[test]
    fn ordinary_worktree_removal_protects_ignored_files_until_moved_or_explicitly_forced() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write(".gitignore", "*.local\ncache/\n");
        let head = repo.commit("ignored local settings");
        let state = AppState::default();
        for (index, file) in ["config.local", "cache/data", "cache/a/b"]
            .iter()
            .enumerate()
        {
            let linked = repo.root.join(format!("work {index}"));
            let path = linked.to_str().unwrap();
            repo.git(&["worktree", "add", "--detach", "--", path, "HEAD"]);
            let local = linked.join(file);
            std::fs::create_dir_all(local.parent().unwrap()).unwrap();
            std::fs::write(&local, "local data").unwrap();
            assert!(repo.git(&["-C", path, "status", "--porcelain"]).is_empty());
            let error = remove_worktree(&state, &repo.root, path, &head, false).unwrap_err();
            assert_eq!(error.code, "git.removalLocalFiles");
            assert_eq!(std::fs::read_to_string(&local).unwrap(), "local data");
            let force = index == 1;
            if !force {
                std::fs::remove_file(&local).unwrap();
            }
            remove_worktree(&state, &repo.root, path, &head, force).unwrap();
            assert!(!linked.exists());
            assert_eq!(worktree_list(repo.path()).unwrap().len(), 1);
        }
    }
    #[test]
    fn ordinary_worktree_removal_rechecks_files_hidden_by_index_flags() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let file = "local [1].txt";
        repo.write(file, "original\n");
        let head = repo.commit("initial");
        let state = AppState::default();
        for flag in ["--assume-unchanged", "--skip-worktree"] {
            let linked = repo.root.join("linked");
            let path = linked.to_str().unwrap();
            repo.git(&["worktree", "add", "--detach", "--", path, "HEAD"]);
            repo.git(&["-C", path, "update-index", flag, "--", file]);
            let local = linked.join(file);
            std::fs::write(&local, "edited locally\n").unwrap();
            let index = repo.git(&["-C", path, "ls-files", "-v"]);
            assert!(repo.git(&["-C", path, "status", "--porcelain"]).is_empty());
            let error = remove_worktree(&state, &repo.root, path, &head, false).unwrap_err();
            assert_eq!(error.code, "git.branchDirty");
            assert_eq!(std::fs::read_to_string(&local).unwrap(), "edited locally\n");
            assert_eq!(index, repo.git(&["-C", path, "ls-files", "-v"]));
            std::fs::write(&local, "original\n").unwrap();
            remove_worktree(&state, &repo.root, path, &head, false).unwrap();
            assert!(!linked.exists());
        }
    }

    #[test]
    fn confirmed_force_removal_releases_all_windows_but_preserves_main_locked_and_stale_guards() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("tracked.txt", "baseline\n");
        let head = repo.commit("baseline");
        let linked = repo.root.join("linked");
        repo.git(&["worktree", "add", "-b", "linked", linked.to_str().unwrap()]);
        std::fs::write(linked.join("tracked.txt"), "dirty\n").unwrap();
        std::fs::write(linked.join("new.txt"), "new\n").unwrap();
        let state = AppState::default();
        assert!(remove_worktree(&state, &repo.root, repo.path(), &head, true).is_err());
        assert!(
            remove_worktree(&state, &repo.root, linked.to_str().unwrap(), &head, false).is_err()
        );
        repo.git(&["worktree", "lock", linked.to_str().unwrap()]);
        assert!(
            remove_worktree(&state, &repo.root, linked.to_str().unwrap(), &head, true).is_err()
        );
        repo.git(&["worktree", "unlock", linked.to_str().unwrap()]);
        assert!(remove_worktree(
            &state,
            &repo.root,
            linked.to_str().unwrap(),
            &"0".repeat(40),
            true
        )
        .is_err());
        assert!(linked.join("new.txt").exists());
        state.register_root("test", &linked).unwrap();
        state
            .sync_tabs("test", &[linked.to_string_lossy().into_owned()])
            .unwrap();
        let read = std::sync::Arc::new(super::super::git_graph::GitReadJob {
            owner: "test".into(),
            root: linked.to_string_lossy().into_owned(),
            cancel: std::sync::atomic::AtomicBool::new(false),
        });
        state
            .git_reads
            .lock()
            .active
            .insert((read.owner.clone(), "linked-read".into()), read.clone());
        let canonical = std::fs::canonicalize(&linked).unwrap();
        state.register_root("other-window", &canonical).unwrap();
        state
            .sync_tabs("other-window", &[canonical.to_string_lossy().into_owned()])
            .unwrap();
        // Dirty ordinary removal fails without losing either window or cancelling its reads.
        assert!(
            remove_worktree(&state, &repo.root, linked.to_str().unwrap(), &head, false).is_err()
        );
        assert!(state
            .authorize_window("test", linked.to_str().unwrap())
            .is_ok());
        assert!(state
            .authorize_window("other-window", linked.to_str().unwrap())
            .is_ok());
        assert!(!read.cancel.load(std::sync::atomic::Ordering::Relaxed));
        let removal_read = std::sync::Arc::new(super::super::git_graph::GitReadJob {
            owner: "other-window".into(),
            root: canonical.to_string_lossy().into_owned(),
            cancel: std::sync::atomic::AtomicBool::new(false),
        });
        state.git_reads.lock().active.insert(
            (removal_read.owner.clone(), "removed-worktree-read".into()),
            removal_read.clone(),
        );
        remove_worktree(&state, &repo.root, linked.to_str().unwrap(), &head, true).unwrap();
        assert!(!linked.exists());
        assert_eq!(worktree_list(repo.path()).unwrap().len(), 1);
        assert!(state.open_roots().is_empty());
        assert!(state.tab_roots().is_empty());
        assert!(read.cancel.load(std::sync::atomic::Ordering::Relaxed));
        assert!(removal_read
            .cancel
            .load(std::sync::atomic::Ordering::Relaxed));
    }
    #[test]
    fn ordinary_removal_from_the_target_closes_its_tabs_but_protects_nested_projects() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("tracked.txt", "baseline\n");
        let head = repo.commit("baseline");
        let linked = repo.root.join("linked");
        repo.git(&["worktree", "add", "-b", "linked", linked.to_str().unwrap()]);
        let state = AppState::default();
        state.register_root("test", &linked).unwrap();
        state
            .sync_tabs("test", &[linked.to_string_lossy().into_owned()])
            .unwrap();

        let nested = linked.join("nested");
        std::fs::create_dir(&nested).unwrap();
        state
            .sync_tabs("peer", &[nested.to_string_lossy().into_owned()])
            .unwrap();
        for force in [false, true] {
            assert_eq!(
                remove_worktree(&state, &repo.root, linked.to_str().unwrap(), &head, force)
                    .unwrap_err()
                    .code,
                "git.worktreeStillOpen"
            );
        }
        state.sync_tabs("peer", &[]).unwrap();
        remove_worktree(&state, &linked, linked.to_str().unwrap(), &head, false).unwrap();
        assert!(!linked.exists());
        assert!(state.open_roots().is_empty());
        assert!(state.tab_roots().is_empty());
    }
    #[test]
    fn removal_reservation_blocks_new_views_and_logical_tabs_until_released() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("tracked.txt", "baseline\n");
        repo.commit("baseline");
        let linked = repo.root.join("linked");
        repo.git(&["worktree", "add", "-b", "linked", linked.to_str().unwrap()]);
        let state = AppState::default();
        let removal = state
            .reserve_worktree_removal(&linked, WorktreeReservation::ConfirmedRemoval)
            .unwrap();

        assert_eq!(
            state
                .register_root("racing-window", &linked)
                .unwrap_err()
                .code,
            "git.worktreeRemovalInProgress"
        );
        let nested = linked.join("nested");
        assert_eq!(
            state
                .sync_tabs("racing-window", &[nested.to_string_lossy().into_owned()])
                .unwrap_err()
                .code,
            "git.worktreeRemovalInProgress"
        );

        drop(removal);
        state.register_root("racing-window", &linked).unwrap();
        state
            .sync_tabs("racing-window", &[linked.to_string_lossy().into_owned()])
            .unwrap();
        let canonical = std::fs::canonicalize(&linked).unwrap();
        state.sync_tabs("racing-window", &[]).unwrap();
        state.unregister_root("racing-window", &canonical.to_string_lossy());
    }
    #[test]
    fn stale_worktree_removal_requires_repair_and_cleanup() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("tracked.txt", "baseline\n");
        let head = repo.commit("baseline");
        let linked = repo.root.join("stale");
        repo.git(&["worktree", "add", "-b", "stale", linked.to_str().unwrap()]);
        std::fs::remove_dir_all(&linked).unwrap();

        let error = remove_worktree(
            &AppState::default(),
            &repo.root,
            linked.to_str().unwrap(),
            &head,
            true,
        )
        .unwrap_err();
        assert_eq!(error.code, "git.worktreeStale");
        assert!(worktree_list(repo.path())
            .unwrap()
            .iter()
            .any(|item| item.prunable));
    }
    #[test]
    fn stale_worktree_cleanup_refuses_open_tabs_until_they_are_closed() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("tracked.txt", "baseline\n");
        repo.commit("baseline");
        let linked = repo.root.join("stale");
        repo.git(&["worktree", "add", "-b", "stale", linked.to_str().unwrap()]);
        std::fs::remove_dir_all(&linked).unwrap();
        let state = AppState::default();
        state
            .sync_tabs("other-window", &[linked.to_string_lossy().into_owned()])
            .unwrap();

        let error = maintain_worktree(&state, &repo.root, linked.to_str().unwrap())
            .err()
            .unwrap();
        assert_eq!(error.code, "git.worktreeStillOpen");
        assert!(worktree_list(repo.path())
            .unwrap()
            .iter()
            .any(|item| item.prunable));

        state.sync_tabs("other-window", &[]).unwrap();
        let remaining = maintain_worktree(&state, &repo.root, linked.to_str().unwrap()).unwrap();
        assert_eq!(remaining.len(), 1);
        assert!(!remaining.iter().any(|item| item.prunable));
    }
    #[test]
    fn worktree_destination_creates_default_parent_without_entering_git_storage() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let target = repo.root.join(".gitgt-worktrees/project/uuid-name");
        assert_eq!(worktree_destination(&repo.root, &target).unwrap(), target);
        assert!(target.parent().unwrap().is_dir());
        assert!(!target.exists());
        assert!(worktree_destination(&repo.root, &repo.root.join(".git/unsafe/child")).is_err());
        assert!(!repo.root.join(".git/unsafe").exists());
        assert!(worktree_destination(&repo.root, Path::new("../unsafe")).is_err());
    }
    fn write_large_binary(path: &Path, value: u8) {
        use std::io::Write;
        let mut file = std::fs::File::create(path).unwrap();
        file.write_all(&[0]).unwrap();
        let block = [value; 4096];
        for _ in 0..512 {
            file.write_all(&block).unwrap();
        }
        file.sync_all().unwrap();
    }
    #[test]
    fn conflict_checkout_streams_large_binary_sides_without_blob_limit() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let path = repo.root.join("large.bin");
        write_large_binary(&path, 0);
        repo.commit("binary baseline");
        repo.git(&["switch", "-c", "binary-other"]);
        write_large_binary(&path, 2);
        let theirs = repo.git(&["hash-object", "large.bin"]).trim().to_owned();
        repo.commit("binary other");
        repo.git(&["switch", "main"]);
        write_large_binary(&path, 1);
        let ours = repo.git(&["hash-object", "large.bin"]).trim().to_owned();
        repo.commit("binary ours");
        for (strategy, expected) in [("ours", ours), ("theirs", theirs)] {
            assert!(
                !git::run_text(repo.path(), &["merge", "binary-other"])
                    .unwrap()
                    .0
            );
            assert!(std::fs::metadata(&path).unwrap().len() > 1024 * 1024);
            assert_eq!(
                resolve_conflict(&repo.root, "large.bin", "both")
                    .unwrap_err()
                    .code,
                "git.conflictBothBinary"
            );
            resolve_conflict(&repo.root, "large.bin", strategy).unwrap();
            assert_eq!(repo.git(&["hash-object", "large.bin"]).trim(), expected);
            assert!(git::read_status(&repo.root).unwrap().conflicts.is_empty());
            repo.git(&["merge", "--abort"]);
        }
    }
    #[cfg(unix)]
    #[test]
    fn conflict_checkout_applies_the_selected_executable_mode() {
        use std::os::unix::fs::PermissionsExt;
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.git(&["config", "core.filemode", "true"]);
        let path = repo.root.join("script.sh");
        repo.write("script.sh", "base\n");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        repo.commit("mode baseline");
        repo.git(&["switch", "-c", "mode-other"]);
        repo.write("script.sh", "theirs\n");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        repo.commit("mode other");
        repo.git(&["switch", "main"]);
        repo.write("script.sh", "ours\n");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        repo.commit("mode ours");
        for (strategy, mode, executable) in [("ours", "100644", false), ("theirs", "100755", true)]
        {
            assert!(
                !git::run_text(repo.path(), &["merge", "mode-other"])
                    .unwrap()
                    .0
            );
            resolve_conflict(&repo.root, "script.sh", strategy).unwrap();
            assert_eq!(
                std::fs::metadata(&path).unwrap().permissions().mode() & 0o111 != 0,
                executable
            );
            assert!(repo
                .git(&["ls-files", "--stage", "script.sh"])
                .starts_with(mode));
            assert!(git::read_status(&repo.root).unwrap().conflicts.is_empty());
            repo.git(&["merge", "--abort"]);
        }
    }
    #[cfg(unix)]
    #[test]
    fn conflict_resolution_rejects_index_symlinks_without_mutating_files_or_index() {
        use std::os::unix::fs::symlink;
        let repo = super::super::git_test_repo::TestRepo::new();
        let outside = super::super::git_test_repo::TestRepo::new();
        for name in ["base", "ours", "theirs"] {
            outside.write(name, "outside sentinel\n");
        }
        let path = repo.root.join("link");
        symlink(outside.root.join("base"), &path).unwrap();
        repo.commit("symlink baseline");
        repo.git(&["switch", "-c", "symlink-other"]);
        std::fs::remove_file(&path).unwrap();
        symlink(outside.root.join("theirs"), &path).unwrap();
        repo.commit("symlink other");
        repo.git(&["switch", "main"]);
        std::fs::remove_file(&path).unwrap();
        symlink(outside.root.join("ours"), &path).unwrap();
        repo.commit("symlink ours");
        assert!(
            !git::run_text(repo.path(), &["merge", "symlink-other"])
                .unwrap()
                .0
        );
        assert!(repo
            .git(&["ls-files", "--unmerged", "link"])
            .contains("120000"));
        // The worktree alone cannot establish whether this is a supported text conflict.
        std::fs::remove_file(&path).unwrap();
        repo.write(
            "link",
            "<<<<<<< ours\nours\n=======\ntheirs\n>>>>>>> theirs\n",
        );
        assert_eq!(git::read_status(&repo.root).unwrap().conflicts.len(), 1);
        let index = std::fs::read(repo.root.join(".git/index")).unwrap();
        let contents = std::fs::read(&path).unwrap();
        for strategy in ["ours", "theirs", "both"] {
            assert_eq!(
                resolve_conflict(&repo.root, "link", strategy)
                    .unwrap_err()
                    .code,
                "fs.symlinkUnsupported"
            );
            assert_eq!(std::fs::read(repo.root.join(".git/index")).unwrap(), index);
            assert_eq!(std::fs::read(&path).unwrap(), contents);
            assert_eq!(git::read_status(&repo.root).unwrap().conflicts.len(), 1);
            for name in ["base", "ours", "theirs"] {
                assert_eq!(
                    std::fs::read_to_string(outside.root.join(name)).unwrap(),
                    "outside sentinel\n"
                );
            }
        }
    }
    #[test]
    fn conflict_both_rejects_non_utf8_without_losing_content() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let path = repo.root.join("non-utf8");
        std::fs::write(&path, b"\xffbase\n").unwrap();
        repo.commit("non-utf8 baseline");
        repo.git(&["switch", "-c", "non-utf8-other"]);
        std::fs::write(&path, b"\xfftheirs\n").unwrap();
        repo.commit("non-utf8 other");
        repo.git(&["switch", "main"]);
        std::fs::write(&path, b"\xffours\n").unwrap();
        repo.commit("non-utf8 ours");
        assert!(
            !git::run_text(repo.path(), &["merge", "non-utf8-other"])
                .unwrap()
                .0
        );
        let contents = std::fs::read(&path).unwrap();
        let index = std::fs::read(repo.root.join(".git/index")).unwrap();
        assert_eq!(
            resolve_conflict(&repo.root, "non-utf8", "both")
                .unwrap_err()
                .code,
            "git.conflictBothBinary"
        );
        assert_eq!(std::fs::read(&path).unwrap(), contents);
        assert_eq!(std::fs::read(repo.root.join(".git/index")).unwrap(), index);
        assert_eq!(git::read_status(&repo.root).unwrap().conflicts.len(), 1);
    }
    #[test]
    fn preserves_both_sides_and_removes_diff3_base() {
        assert_eq!(
            merge_both(
                "before\n<<<<<<< ours\na\n||||||| base\nold\n=======\nb\n>>>>>>> theirs\nafter\n"
            )
            .unwrap(),
            "before\na\nb\nafter\n"
        );
        assert!(merge_both("<<<<<<< ours\na\n=======\nb\n").is_err());
    }
    #[test]
    fn conflict_resolution_updates_the_real_index() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base\n");
        repo.commit("base");
        repo.git(&["switch", "-c", "other"]);
        repo.write("a", "theirs\n");
        repo.commit("other");
        repo.git(&["switch", "main"]);
        repo.write("a", "ours\n");
        repo.commit("ours");
        assert!(!git::run_text(repo.path(), &["merge", "other"]).unwrap().0);
        assert!(!git::read_status(&repo.root).unwrap().conflicts.is_empty());
        resolve_conflict(&repo.root, "a", "both").unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "ours\ntheirs\n"
        );
        assert!(git::read_status(&repo.root).unwrap().conflicts.is_empty());
        assert!(!git::read_status(&repo.root).unwrap().staged.is_empty());
        assert!(resolve_conflict(&repo.root, "a", "ours").is_err());
    }
    #[test]
    fn worktree_list_preserves_paths_with_spaces() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base\n");
        repo.commit("base");
        let linked = repo.root.join("linked space");
        repo.git(&["worktree", "add", "-b", "linked", linked.to_str().unwrap()]);
        let list = worktree_list(repo.path()).unwrap();
        assert_eq!(list.len(), 2);
        assert!(list[0].is_main);
        assert_eq!(
            crate::paths::canon(std::path::Path::new(&list[1].path)).unwrap(),
            crate::paths::canon(&linked).unwrap()
        );
        assert_eq!(list[1].branch, "linked");
        validate_worktree_directory(&repo.root, &linked, &list[1].head).unwrap();
        let unrelated = super::super::git_test_repo::TestRepo::new();
        unrelated.write("a", "base\n");
        unrelated.commit("base");
        assert!(validate_worktree_directory(&repo.root, &unrelated.root, &list[1].head).is_err());
    }
    #[test]
    fn rejects_unsafe_clone_protocol_and_names() {
        assert!(validate_clone_url("ext::sh -c dangerous").is_err());
        assert!(validate_clone_url("--upload-pack=bad").is_err());
        assert!(valid_name("../bad").is_err());
        assert!(valid_name("ok-name").is_ok());
    }

    #[test]
    fn clone_planning_and_cancelled_or_invalid_requests_do_not_create_directories() {
        let source = super::super::git_test_repo::TestRepo::new();
        source.write(".gitattributes", "*.md text eol=lf\n");
        source.write("README.md", "clone demo\n");
        source.commit("initial");
        let destination = source.root.join("clone-default/team/project");
        let parent = destination.parent().unwrap();
        let planned = plan_destination(destination.to_str().unwrap(), true).unwrap();
        assert!(!parent.exists());
        let cancelled = std::sync::atomic::AtomicBool::new(true);
        assert_eq!(
            clone_repository(
                source.path(),
                destination.to_str().unwrap(),
                None,
                false,
                &cancelled
            )
            .err()
            .unwrap()
            .code,
            "git.readCancelled"
        );
        let active = std::sync::atomic::AtomicBool::new(false);
        assert!(clone_repository(
            "ext::invalid",
            destination.to_str().unwrap(),
            None,
            false,
            &active
        )
        .is_err());
        assert!(clone_repository(
            source.path(),
            destination.to_str().unwrap(),
            Some("--invalid".into()),
            false,
            &active
        )
        .is_err());
        assert!(!parent.exists());
        let result = clone_repository(
            source.path(),
            destination.to_str().unwrap(),
            None,
            false,
            &active,
        )
        .unwrap();
        assert_eq!(result.root, planned.to_string_lossy());
        assert_eq!(
            std::fs::read_to_string(planned.join("README.md")).unwrap(),
            "clone demo\n"
        );
        assert!(clone_repository(
            source.path(),
            destination.to_str().unwrap(),
            None,
            false,
            &active
        )
        .is_err());
        assert_eq!(
            std::fs::read_to_string(planned.join("README.md")).unwrap(),
            "clone demo\n"
        );
    }
}
