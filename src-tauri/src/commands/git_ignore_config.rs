//! Explicit global ignore selection. The path is machine-local and never exported.
use crate::{
    error::{AppError, AppResult},
    paths, proc,
    state::AppState,
};
use std::{
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

fn config_args(file: Option<&Path>) -> Vec<String> {
    let mut args = vec!["config".into()];
    if let Some(file) = file {
        args.extend(["--file".into(), file.to_string_lossy().into_owned()]);
    } else {
        args.push("--global".into());
    }
    args
}
fn read_path(file: Option<&Path>) -> AppResult<String> {
    let mut args = config_args(file);
    args.extend(super::git_graph::strings(&[
        "--includes",
        "--path",
        "--get",
        "--default",
        "",
        "core.excludesFile",
    ]));
    let mut command = proc::command("git");
    command.args(&args);
    let bytes = super::git_graph::run_command(
        &mut command,
        "",
        &args,
        8192,
        Some(&AtomicBool::new(false)),
        None,
    )?;
    Ok(String::from_utf8_lossy(&bytes)
        .trim_end_matches(['\r', '\n'])
        .to_owned())
}
fn set_path(path: &Path, file: Option<&Path>) -> AppResult<String> {
    let path = paths::canon(path)?;
    if !path.is_file() || path.to_string_lossy().len() > 4096 {
        return Err(AppError::c("git.configUnavailable"));
    }
    write_value(&path.to_string_lossy(), file)
}
fn write_value(value: &str, file: Option<&Path>) -> AppResult<String> {
    let mut args = config_args(file);
    args.extend([
        "--replace-all".into(),
        "core.excludesFile".into(),
        value.into(),
    ]);
    let mut command = proc::command("git");
    command.args(&args);
    super::git_graph::run_mutation_timeout(&mut command, "", &args, None, 20)?;
    read_path(file)
}
#[tauri::command(async)]
pub fn git_global_ignore() -> AppResult<String> {
    read_path(None)
}
#[tauri::command(async)]
pub fn git_clear_global_ignore(app: AppHandle, state: State<'_, AppState>) -> AppResult<String> {
    let _write = state.begin_git_write()?;
    let value = write_value("", None)?;
    let _ = app.emit("git:config-changed", ());
    Ok(value)
}

#[tauri::command(async)]
pub fn git_choose_global_ignore(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
) -> AppResult<Option<String>> {
    if title.len() > 512 || title.contains('\0') {
        return Err(AppError::c("git.invalidQuery"));
    }
    let Some(file) = app.dialog().file().set_title(&title).blocking_pick_file() else {
        return Ok(None);
    };
    let path = file
        .into_path()
        .map_err(|error| AppError::new(error.to_string()))?;
    let _write = state.begin_git_write()?;
    let configured = set_path(&path, None)?;
    state.grant_config(paths::canon(&path)?);
    let _ = app.emit("git:config-changed", ());
    Ok(Some(configured))
}
pub(super) fn configured_path() -> AppResult<PathBuf> {
    let path = read_path(None)?;
    if path.is_empty() {
        return Err(AppError::c("git.configUnavailable"));
    }
    paths::canon(Path::new(&path)).map_err(Into::into)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn explicit_selection_preserves_other_config_and_does_not_create_an_ignore_file() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let config = repo.root.join("isolated-global");
        std::fs::write(&config, "[alias]\n custom = status -sb\n").unwrap();
        assert_eq!(read_path(Some(&config)).unwrap(), "");
        let ignore = repo.root.join("global ignore.txt");
        assert!(set_path(&ignore, Some(&config)).is_err());
        repo.write("global ignore.txt", "*.private\n");
        assert_eq!(
            set_path(&ignore, Some(&config)).unwrap(),
            ignore.to_string_lossy()
        );
        assert!(std::fs::read_to_string(&config)
            .unwrap()
            .contains("custom = status -sb"));
        assert_eq!(std::fs::read_to_string(ignore).unwrap(), "*.private\n");
        assert_eq!(write_value("", Some(&config)).unwrap(), "");
        assert!(repo.root.join("global ignore.txt").is_file());
        assert!(std::fs::read_to_string(&config)
            .unwrap()
            .contains("custom = status -sb"));
    }
}
