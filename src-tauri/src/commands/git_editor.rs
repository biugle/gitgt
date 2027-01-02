//! Explicit, single-file worktree and configuration editing. No generic read/write IPC.
use super::git_graph::register_read_job;
use crate::{
    error::{AppError, AppResult},
    error_log, paths, preferences,
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{Emitter, Manager, State, Window};
use tauri_plugin_dialog::DialogExt;

mod file;
pub mod selection;
#[cfg(test)]
mod tests;
mod text;

#[derive(Debug, Serialize)]
pub struct EditorDocument {
    text: String,
    #[serde(flatten)]
    info: EditorMetadata,
}

#[derive(Debug, Serialize)]
pub struct EditorMetadata {
    version: String,
    encoding: &'static str,
    eol: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    path: Option<String>,
    #[serde(rename = "maxBytes")]
    max_bytes: usize,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum EditorConfig {
    Local,
    Ignore,
    Global,
    GlobalIgnore,
    Ssh,
    Preferences,
    ErrorLog,
}

#[derive(Clone)]
struct Target {
    path: PathBuf,
    worktree: Option<PathBuf>,
    config: Option<EditorConfig>,
}

fn invalid() -> AppError {
    AppError::c("editor.invalidPath")
}

fn check_cancel(cancel: &AtomicBool) -> AppResult<()> {
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(())
}

impl Target {
    fn worktree(root: PathBuf, rel: &str) -> AppResult<Self> {
        if rel.len() > 4096
            || rel.contains('\\')
            || rel.chars().any(char::is_control)
            || rel.split('/').any(|part| {
                paths::invalid_name_reason(part).is_some() || part.eq_ignore_ascii_case(".git")
            })
        {
            return Err(invalid());
        }
        Ok(Self {
            path: root.join(rel),
            worktree: Some(root),
            config: None,
        })
    }

    fn project_file(window: &Window, root: PathBuf, rel: &str) -> AppResult<Self> {
        let target = Self::worktree(root, rel)?;
        if let Some(name) = target.path.file_name() {
            let protected = if name.eq_ignore_ascii_case("preferences.json") {
                Some(
                    window
                        .path()
                        .app_config_dir()
                        .map_err(|_| invalid())?
                        .join("preferences.json"),
                )
            } else if name.eq_ignore_ascii_case(error_log::LOG_FILE) {
                Some(error_log::log_path(window.app_handle()).map_err(|_| invalid())?)
            } else {
                None
            };
            if protected.is_some_and(|path| paths::same_path(&target.path, &path)) {
                return Err(invalid());
            }
        }
        Ok(target)
    }

    fn config(
        state: &AppState,
        window: &Window,
        scope: EditorConfig,
        root: Option<&str>,
        cancel: Option<&AtomicBool>,
    ) -> AppResult<Self> {
        let root = if matches!(scope, EditorConfig::Local | EditorConfig::Ignore) {
            Some(state.authorize_window(window.label(), root.ok_or_else(invalid)?)?)
        } else {
            None
        };
        let app_dir = window.path().app_config_dir().map_err(|_| invalid())?;
        let log = error_log::log_path(window.app_handle()).map_err(|_| invalid())?;
        Self::resolved_config(scope, root, &app_dir, &log, cancel)
    }

    fn resolved_config(
        scope: EditorConfig,
        root: Option<PathBuf>,
        app_dir: &Path,
        log: &Path,
        cancel: Option<&AtomicBool>,
    ) -> AppResult<Self> {
        use EditorConfig::*;
        let preferences = app_dir.join("preferences.json");
        let path = match scope {
            Local | Ignore => {
                let root = root.ok_or_else(invalid)?;
                file::validate_project(&root)?;
                if scope == Ignore {
                    let mut target = Self::worktree(root, ".gitignore")?;
                    target.config = Some(scope);
                    return Ok(target);
                }
                super::git_repositories::common_git_directory(&root)?.join("config")
            }
            Global => super::git_config::global_path()?,
            GlobalIgnore => PathBuf::from(super::git_ignore_config::git_global_ignore()?),
            Ssh => super::git_environment::ssh_config_path(cancel)?,
            Preferences => preferences.clone(),
            ErrorLog => log.to_owned(),
        };
        if !path.is_absolute()
            || (scope != Preferences && paths::same_path(&path, &preferences))
            || (scope != ErrorLog && paths::same_path(&path, log))
            || (scope != Local
                && path
                    .components()
                    .any(|part| part.as_os_str().eq_ignore_ascii_case(".git")))
            || path
                .to_str()
                .is_none_or(|s| s.len() > 4096 || s.chars().any(char::is_control))
            || path
                .components()
                .any(|part| part == std::path::Component::ParentDir)
        {
            return Err(invalid());
        }
        Ok(Self {
            path,
            worktree: None,
            config: Some(scope),
        })
    }
}

fn chosen_relative(root: PathBuf, selected: &Path) -> AppResult<String> {
    selected.to_str().ok_or_else(invalid)?;
    let rel = paths::rel_in(&root, selected).ok_or_else(invalid)?;
    Target::worktree(root, &rel)?.validate()?;
    Ok(rel)
}

#[tauri::command(async)]
pub fn git_editor_choose(
    state: State<'_, AppState>,
    window: Window,
    root: String,
) -> AppResult<Option<String>> {
    static ACTIVE: parking_lot::Mutex<()> = parking_lot::Mutex::new(());
    let _active = ACTIVE
        .try_lock()
        .ok_or_else(|| AppError::c("git.readBusy"))?;
    let project = state.authorize_window(window.label(), &root)?;
    file::validate_project(&project)?;
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_directory(project)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|_| invalid())?;
    chosen_relative(state.authorize_window(window.label(), &root)?, &path).map(Some)
}

#[tauri::command(async)]
pub fn git_editor_read(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    inspect: bool,
    request_id: String,
) -> AppResult<Option<EditorDocument>> {
    let root = state.authorize_window(window.label(), &root)?;
    let guard = register_read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    let target = Target::project_file(&window, root, &rel)?;
    if inspect {
        target.inspect(&guard.job.cancel)?;
        Ok(None)
    } else {
        target.read(&guard.job.cancel).map(Some)
    }
}

#[tauri::command(async)]
pub fn git_editor_save(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    version: String,
    text: String,
) -> AppResult<EditorMetadata> {
    let _write = state.begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    Target::project_file(&window, root, &rel)?.save(&version, &text)
}

#[tauri::command(async)]
pub fn git_editor_open_config(
    state: State<'_, AppState>,
    window: Window,
    scope: EditorConfig,
    root: Option<String>,
    request_id: String,
) -> AppResult<EditorDocument> {
    let guard = register_read_job(&state, &window, root.as_deref().unwrap_or(""), &request_id)?;
    let cancel = &guard.job.cancel;
    let target = Target::config(&state, &window, scope, root.as_deref(), Some(cancel))?;
    target.read(cancel)
}

#[tauri::command(async)]
pub fn git_editor_save_config(
    state: State<'_, AppState>,
    window: Window,
    scope: EditorConfig,
    root: Option<String>,
    version: String,
    text: String,
    raw_log: Option<bool>,
) -> AppResult<EditorMetadata> {
    let target = Target::config(&state, &window, scope, root.as_deref(), None)?;
    save_target(
        &state,
        &window,
        target,
        &version,
        &text,
        raw_log.unwrap_or(false),
    )
}

fn save_target(
    state: &AppState,
    window: &Window,
    target: Target,
    version: &str,
    text: &str,
    raw_log: bool,
) -> AppResult<EditorMetadata> {
    let _write = (!matches!(
        target.config,
        Some(EditorConfig::Preferences | EditorConfig::ErrorLog)
    ))
    .then(|| state.begin_git_write())
    .transpose()?;
    if target.config == Some(EditorConfig::Preferences) {
        return preferences::save_edited(window.app_handle(), text, || target.save(version, text));
    }
    if target.config == Some(EditorConfig::ErrorLog) {
        return target.save_document(version, text, raw_log);
    }
    let saved = target.save(version, text)?;
    if target.config.is_some() {
        let _ = window.app_handle().emit("git:config-changed", ());
    }
    Ok(saved)
}
