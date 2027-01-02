//! Only an OS picker or a native drop supplies a path. A window keeps one pending
//! drop, one prepared file and one active selection. Repeated drops cannot retarget an open editor.
use super::*;
use parking_lot::Mutex;
use std::collections::HashMap;
use tauri::AppHandle;

#[derive(Default)]
pub struct Selections {
    pending: Mutex<HashMap<String, (String, PathBuf)>>,
    prepared: Mutex<HashMap<String, (String, Target)>>,
    active: Mutex<HashMap<String, (String, Target)>>,
}

impl Selections {
    fn offer(&self, label: &str, path: PathBuf) -> String {
        let ticket = uuid::Uuid::new_v4().to_string();
        self.pending
            .lock()
            .insert(label.into(), (ticket.clone(), path));
        ticket
    }

    fn take(&self, label: &str, ticket: &str) -> AppResult<PathBuf> {
        let mut pending = self.pending.lock();
        if pending.get(label).is_none_or(|(id, _)| id != ticket) {
            return Err(invalid());
        }
        Ok(pending.remove(label).unwrap().1)
    }

    fn prepare(&self, label: &str, target: Target, history_file: Option<HistoryFile>) -> Selection {
        let selected = Selection {
            id: uuid::Uuid::new_v4().to_string(),
            path: target.path.to_string_lossy().into_owned(),
            scope: target.config,
            history_file,
        };
        self.prepared
            .lock()
            .insert(label.into(), (selected.id.clone(), target));
        selected
    }

    fn finish(&self, label: &str, id: &str, activate: bool) -> AppResult<()> {
        let mut prepared = self.prepared.lock();
        if prepared.get(label).is_none_or(|(key, _)| key != id) {
            return if activate { Err(invalid()) } else { Ok(()) };
        }
        let mut active = self.active.lock();
        if activate && active.contains_key(label) {
            return Err(AppError::c("git.readBusy"));
        }
        let candidate = prepared.remove(label).unwrap();
        if activate {
            active.insert(label.into(), candidate);
        }
        Ok(())
    }

    fn readable(&self, label: &str, id: &str) -> AppResult<Target> {
        if let Some((_, target)) = self.prepared.lock().get(label).filter(|(key, _)| key == id) {
            return Ok(target.clone());
        }
        self.resolve(label, id)
    }

    fn resolve(&self, label: &str, id: &str) -> AppResult<Target> {
        self.active
            .lock()
            .get(label)
            .filter(|(key, _)| key == id)
            .map(|(_, target)| target.clone())
            .ok_or_else(invalid)
    }

    pub fn release(&self, label: &str) {
        self.active.lock().remove(label);
    }

    pub fn forget(&self, label: &str) {
        self.release(label);
        self.prepared.lock().remove(label);
        self.pending.lock().remove(label);
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    pub id: String,
    pub path: String,
    pub scope: Option<EditorConfig>,
    pub history_file: Option<HistoryFile>,
}

#[derive(Serialize, Clone)]
pub struct HistoryFile {
    root: PathBuf,
    path: String,
}

pub fn dropped(app: &AppHandle, label: String, path: PathBuf) {
    let app = app.clone();
    let ticket = app.state::<Selections>().offer(&label, path.clone());
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(metadata) = std::fs::symlink_metadata(&path) else {
            return;
        };
        if paths::is_link(&metadata) {
            return;
        }
        let payload = if metadata.is_dir() {
            // Only the root of a worktree is an import. git_open_repository revalidates it.
            if !path.join(".git").exists() {
                return;
            }
            serde_json::json!({"repository": path})
        } else if metadata.is_file() {
            serde_json::json!({"ticket":ticket})
        } else {
            return;
        };
        let selections = app.state::<Selections>();
        if selections
            .pending
            .lock()
            .get(&label)
            .is_some_and(|(latest, _)| *latest == ticket)
        {
            let _ = app.emit_to(label.as_str(), "shell-file-drop", payload);
        }
    });
}

fn selected_target(
    path: &Path,
    preferences: &Path,
    log: &Path,
    global: Option<&Path>,
) -> AppResult<Target> {
    if !path.is_absolute()
        || path
            .components()
            .any(|c| c == std::path::Component::ParentDir)
        || path
            .to_str()
            .is_none_or(|s| s.len() > 4096 || s.chars().any(char::is_control))
    {
        return Err(invalid());
    }
    let metadata = std::fs::symlink_metadata(path)?;
    if !paths::plain_file(&metadata) {
        return Err(invalid());
    }
    let path = paths::canon(path)?;
    let scope = if paths::same_path(&path, preferences) {
        Some(EditorConfig::Preferences)
    } else if paths::same_path(&path, log) {
        Some(EditorConfig::ErrorLog)
    } else if path.parent().is_some_and(file::metadata_directory)
        && path
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("config"))
    {
        Some(EditorConfig::Local)
    } else if global.is_some_and(|global| paths::same_path(&path, global))
        || path
            .file_name()
            .is_some_and(|c| c.eq_ignore_ascii_case(".gitconfig"))
    {
        Some(EditorConfig::Global)
    } else {
        None
    };
    let target = Target {
        path,
        config: scope,
        worktree: None,
    };
    target.validate()?;
    Ok(target)
}

#[tauri::command(async)]
pub fn git_editor_select(window: Window, ticket: Option<String>) -> AppResult<Option<Selection>> {
    let selections = window.state::<Selections>();
    static PICKER: Mutex<()> = Mutex::new(());
    let _picker = PICKER
        .try_lock()
        .ok_or_else(|| AppError::c("git.readBusy"))?;
    let path = if let Some(id) = ticket {
        selections.take(window.label(), &id)?
    } else {
        let Some(chosen) = window
            .dialog()
            .file()
            .set_parent(&window)
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        chosen.into_path().map_err(|_| invalid())?
    };
    let target = selected_target(
        &path,
        &window
            .path()
            .app_config_dir()
            .map_err(|_| invalid())?
            .join("preferences.json"),
        &error_log::log_path(window.app_handle()).map_err(|_| invalid())?,
        super::super::git_config::global_path().ok().as_deref(),
    )?;
    let history_file = window
        .state::<AppState>()
        .owning_root(window.label(), &target.path)
        .and_then(|root| {
            let path = paths::rel_in(&root, &target.path)?;
            // A parent repository cannot supply line history for a nested worktree.
            Target::project_file(&window, root.clone(), &path)
                .ok()?
                .validate()
                .ok()?;
            Some(HistoryFile { root, path })
        });
    Ok(Some(selections.prepare(
        window.label(),
        target,
        history_file,
    )))
}

#[tauri::command]
pub fn git_editor_finish_selection(window: Window, id: String, activate: bool) -> AppResult<()> {
    if activate
        && !window
            .state::<crate::editor_session::EditorSession>()
            .owns(window.label())
    {
        return Err(invalid());
    }
    window
        .state::<Selections>()
        .finish(window.label(), &id, activate)
}

#[tauri::command(async)]
pub fn git_editor_open_selected(
    window: Window,
    state: State<'_, AppState>,
    id: String,
    request_id: String,
) -> AppResult<EditorDocument> {
    let guard = register_read_job(&state, &window, "", &request_id)?;
    window
        .state::<Selections>()
        .readable(window.label(), &id)?
        .read(&guard.job.cancel)
}

#[tauri::command(async)]
pub fn git_editor_save_selected(
    window: Window,
    state: State<'_, AppState>,
    id: String,
    version: String,
    text: String,
    raw_log: Option<bool>,
) -> AppResult<EditorMetadata> {
    let target = window.state::<Selections>().resolve(window.label(), &id)?;
    let path = target.path.clone();
    let saved = save_target(
        &state,
        &window,
        target,
        &version,
        &text,
        raw_log.unwrap_or(false),
    )?;
    for root in state
        .open_roots()
        .iter()
        .filter(|root| paths::is_inside(root, &path))
    {
        let _ = window.app_handle().emit("gitgt:repository-changed", root);
    }
    Ok(saved)
}

#[tauri::command(async)]
pub fn git_editor_reveal(
    window: Window,
    state: State<'_, AppState>,
    id: Option<String>,
    scope: Option<EditorConfig>,
    root: Option<String>,
) -> AppResult<()> {
    let target = match (id, scope) {
        (Some(id), None) => window.state::<Selections>().resolve(window.label(), &id)?,
        (None, Some(scope)) => Target::config(&state, &window, scope, root.as_deref(), None)?,
        _ => return Err(invalid()),
    };
    target
        .validate()?
        .ok_or_else(|| AppError::c("editor.missing"))?;
    error_log::reveal_selected(&target.path).map_err(AppError::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;

    #[test]
    fn only_the_owning_window_can_use_a_live_os_selection() {
        let files = Selections::default();
        let repo = TestRepo::new();
        repo.write("one.txt", "one");
        repo.write("two.txt", "two");
        let one = repo.root.join("one.txt");
        let two = repo.root.join("two.txt");
        let offer = files.offer("first", one.clone());
        let second = files.offer("first", two.clone());
        assert!(files.take("first", &offer).is_err());
        assert!(files.take("other", &second).is_err());
        assert_eq!(files.take("first", &second).unwrap(), two);
        assert!(files.take("first", &second).is_err());

        let selected = files.prepare(
            "first",
            Target::worktree(repo.root.clone(), "one.txt").unwrap(),
            None,
        );
        assert!(files.resolve("first", &selected.id).is_err());
        assert!(files.readable("other", &selected.id).is_err());
        files.finish("first", &selected.id, true).unwrap();
        let candidate = files.prepare(
            "first",
            Target::worktree(repo.root.clone(), "two.txt").unwrap(),
            None,
        );
        assert!(files.finish("first", &candidate.id, true).is_err());
        assert_eq!(files.readable("first", &candidate.id).unwrap().path, two);
        files.finish("first", &candidate.id, false).unwrap();
        assert!(files.readable("first", &candidate.id).is_err());
        for id in [&selected.id, &one.to_string_lossy().into_owned()] {
            assert!(files.resolve("other", id).is_err());
        }
        assert!(files.resolve("first", &second).is_err());
        assert_eq!(files.resolve("first", &selected.id).unwrap().path, one);
        files.forget("first");
        assert!(files.resolve("first", &selected.id).is_err());
    }

    #[test]
    fn picker_and_drop_share_disk_validation_and_protected_config_routing() {
        let repo = TestRepo::new();
        let prefs = repo.root.join("preferences.json");
        let log = repo.root.join("error.log");
        let global = repo.root.join("user-git-settings");
        let resolve =
            |name: &str| selected_target(&repo.root.join(name), &prefs, &log, Some(&global));
        for (name, scope) in [
            ("preferences.json", Some(EditorConfig::Preferences)),
            ("error.log", Some(EditorConfig::ErrorLog)),
            ("user-git-settings", Some(EditorConfig::Global)),
            (".env", None),
        ] {
            repo.write(name, "example\n");
            assert_eq!(resolve(name).unwrap().config, scope);
        }
        assert_eq!(
            resolve(".git/config").unwrap().config,
            Some(EditorConfig::Local)
        );
        for suffix in ["bare.git", "metadata"] {
            std::fs::create_dir_all(repo.root.join(suffix).join("objects")).unwrap();
            std::fs::create_dir_all(repo.root.join(suffix).join("refs")).unwrap();
            repo.write(&format!("{suffix}/HEAD"), "ref: refs/heads/main");
            repo.write(&format!("{suffix}/config"), "[core]\n");
            repo.write(&format!("{suffix}/refs/branch"), "secret metadata");
            assert_eq!(
                resolve(&format!("{suffix}/config")).unwrap().config,
                Some(EditorConfig::Local)
            );
            assert!(resolve(&format!("{suffix}/HEAD")).is_err());
            assert!(resolve(&format!("{suffix}/refs/branch")).is_err());
        }
        assert!(resolve(".git/HEAD").is_err());
        assert!(resolve("missing").is_err());
        for text in ["-----BEGIN OPENSSH PRIVATE KEY-----", "bin\0ary"] {
            repo.write("unsupported", text);
            let target = resolve("unsupported").unwrap();
            assert!(target.read(&AtomicBool::new(false)).is_err());
        }
    }
}
