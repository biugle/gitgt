use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
    sync::Mutex,
};
use tauri::{Emitter, Manager};
pub(crate) fn max_bytes() -> u64 {
    crate::config()["preferences"]["maxBytes"]
        .as_u64()
        .expect("validated preference size limit")
}
static WRITE_LOCK: Mutex<()> = Mutex::new(());

fn load(path: &Path) -> Result<Value, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(json!({})),
        Err(error) => return Err(error.to_string()),
    };
    let mut bytes = Vec::new();
    file.take(max_bytes() + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    parse(&bytes)
}

fn parse(bytes: &[u8]) -> Result<Value, String> {
    if bytes.len() as u64 > max_bytes() {
        return Err("Preferences exceed the size limit".into());
    }
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    let value: Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    if !value.is_object() {
        return Err("Preferences must be an object".into());
    }
    Ok(value)
}

fn validated_bytes(value: &Value) -> Result<Vec<u8>, String> {
    if !value.is_object() {
        return Err("Preferences must be an object".into());
    }
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max_bytes() {
        return Err("Preferences exceed the size limit".into());
    }
    Ok(bytes)
}

pub(crate) fn save(path: &Path, value: &Value) -> Result<(), String> {
    let bytes = validated_bytes(value)?;
    let parent = path.parent().ok_or("Preferences directory is missing")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let suffix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let temporary = parent.join(format!(
        ".{}-{}-{suffix}.tmp",
        path.file_name()
            .ok_or("Missing file name")?
            .to_string_lossy(),
        std::process::id()
    ));
    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|e| e.to_string())?;
        file.write_all(&bytes)
            .and_then(|_| file.sync_all())
            .map_err(|e| e.to_string())?;
        drop(file);
        fs::rename(&temporary, path).map_err(|e| e.to_string())?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[tauri::command]
pub fn load_preferences(app: tauri::AppHandle) -> Result<Value, String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    load(
        &app.path()
            .app_config_dir()
            .map_err(|e| e.to_string())?
            .join("preferences.json"),
    )
}

#[tauri::command]
pub fn save_preferences(app: tauri::AppHandle, preferences: Value) -> Result<(), String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    save(
        &app.path()
            .app_config_dir()
            .map_err(|e| e.to_string())?
            .join("preferences.json"),
        &preferences,
    )?;
    notify_saved(&app, &preferences)
}

pub(crate) fn editor_value(text: &str) -> crate::error::AppResult<Value> {
    use crate::error::AppError;
    let too_large = || AppError::p("editor.tooLarge", [("maxBytes", max_bytes().to_string())]);
    if text.len() as u64 > max_bytes() {
        return Err(too_large());
    }
    let value = parse(text.as_bytes()).map_err(|_| AppError::c("editor.invalidConfig"))?;
    validated_bytes(&value).map_err(|_| too_large())?;
    Ok(value)
}

/// Keep version checks, exact text and file mode in the editor's writer. Ordinary
/// preferences and raw edits share validation, serialization and notifications.
pub(crate) fn save_edited<T>(
    app: &tauri::AppHandle,
    text: &str,
    write: impl FnOnce() -> crate::error::AppResult<T>,
) -> crate::error::AppResult<T> {
    use crate::error::AppError;
    let value = editor_value(text)?;
    let _guard = WRITE_LOCK.lock().map_err(|_| AppError::c("git.readBusy"))?;
    let saved = write()?;
    notify_saved(app, &value).map_err(AppError::new)?;
    Ok(saved)
}

fn notify_saved(app: &tauri::AppHandle, preferences: &Value) -> Result<(), String> {
    if preferences["ai"]["enabled"] != true {
        crate::commands::ai::cancel_owner(None);
    }
    app.emit("shell-preferences-changed", preferences)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn patch_preferences(app: tauri::AppHandle, patch: Value) -> Result<Value, String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let fields = patch
        .as_object()
        .ok_or("Preferences patch must be an object")?;
    let mut value = load(&path)?;
    let target = value
        .as_object_mut()
        .ok_or("Preferences must be an object")?;
    for (key, field) in fields {
        target.insert(key.clone(), field.clone());
    }
    save(&path, &value)?;
    if value["ai"]["enabled"] != true {
        crate::commands::ai::cancel_owner(None);
    }
    app.emit("shell-preferences-changed", &patch)
        .map_err(|e| e.to_string())?;
    Ok(value)
}

fn move_repository(
    value: &mut Value,
    root: &str,
    group_id: &str,
    before_root: Option<&str>,
) -> Result<Value, String> {
    if root.is_empty()
        || root.len() > 4096
        || root.chars().any(char::is_control)
        || group_id.is_empty()
        || group_id.len() > 100
        || group_id.chars().any(char::is_control)
    {
        return Err("Invalid workspace move".into());
    }
    let workspace = value.get_mut("workspace").ok_or("Workspace is missing")?;
    if !workspace["groups"]
        .as_array()
        .ok_or("Groups are missing")?
        .iter()
        .any(|group| group["id"].as_str() == Some(group_id))
    {
        return Err("Group no longer exists".into());
    }
    let mut found = false;
    for field in ["tabs", "recent"] {
        if let Some(items) = workspace[field].as_array_mut() {
            for item in items
                .iter_mut()
                .filter(|item| item["root"].as_str() == Some(root))
            {
                item["groupId"] = json!(group_id);
                found = true;
            }
            if field == "tabs" {
                if let Some(index) = items
                    .iter()
                    .position(|item| item["root"].as_str() == Some(root))
                {
                    let item = items.remove(index);
                    let to = before_root
                        .and_then(|before| {
                            items.iter().position(|item| {
                                item["root"].as_str() == Some(before)
                                    && item["groupId"].as_str() == Some(group_id)
                            })
                        })
                        .unwrap_or(items.len());
                    items.insert(to, item);
                }
            }
        }
    }
    if !found {
        return Err("Project no longer exists in the workspace".into());
    }
    Ok(workspace.clone())
}
#[tauri::command]
pub fn shell_move_repository(
    app: tauri::AppHandle,
    root: String,
    group_id: String,
    before_root: Option<String>,
) -> Result<Value, String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let mut value = load(&path)?;
    let workspace = move_repository(&mut value, &root, &group_id, before_root.as_deref())?;
    save(&path, &value)?;
    app.emit("shell-preferences-changed", json!({"workspace": workspace}))
        .map_err(|e| e.to_string())?;
    Ok(workspace)
}

fn merge_workspace(
    current: &mut Value,
    before: &Value,
    after: &Value,
    open_roots: &[String],
) -> Result<(), String> {
    if !before.is_object() || !after.is_object() {
        return Err("Invalid workspace".into());
    }
    if !current.is_object() {
        *current = json!({});
    }
    for (field, key, limit) in [
        ("groups", "id", 32),
        ("tabs", "root", 64),
        ("recent", "root", 100),
    ] {
        let old = before[field].as_array().ok_or("Invalid workspace list")?;
        let new = after[field].as_array().ok_or("Invalid workspace list")?;
        if new.len() > limit || old.len() > limit {
            return Err("Workspace exceeds its limit".into());
        }
        if !current[field].is_array() {
            current[field] = json!([]);
        }
        let target = current[field].as_array_mut().unwrap();
        target.retain(|item| {
            let identity = item[key].as_str();
            let removed = old.iter().any(|r| r[key].as_str() == identity)
                && !new.iter().any(|r| r[key].as_str() == identity);
            !removed
                || field == "tabs"
                    && identity.is_some_and(|root| open_roots.iter().any(|open| open == root))
        });
        for item in new {
            let identity = item[key]
                .as_str()
                .filter(|value| {
                    !value.is_empty() && value.len() <= 4096 && !value.chars().any(char::is_control)
                })
                .ok_or("Invalid workspace identity")?;
            let old_item = old.iter().find(|r| r[key].as_str() == Some(identity));
            if old_item == Some(item) {
                continue;
            }
            if let Some(existing) = target
                .iter_mut()
                .find(|r| r[key].as_str() == Some(identity))
            {
                let fields = item.as_object().ok_or("Invalid workspace item")?;
                for (name, value) in fields {
                    if old_item.and_then(|old| old.get(name)) != Some(value) {
                        existing[name] = value.clone();
                    }
                }
            } else if old_item.is_none() || field == "groups" {
                // A late rename or pin from another window must not recreate a removed
                // project. An explicit new open has no matching entry in the baseline.
                target.push(item.clone());
            }
        }
        if field == "recent" {
            target.sort_by_key(|item| std::cmp::Reverse(item["openedAt"].as_u64().unwrap_or(0)));
            target.truncate(limit);
        } else if old.iter().map(|item| &item[key]).collect::<Vec<_>>()
            != new.iter().map(|item| &item[key]).collect::<Vec<_>>()
        {
            target.sort_by_key(|item| {
                new.iter()
                    .position(|new| new[key] == item[key])
                    .unwrap_or(new.len())
            });
        }
        if target.len() > limit {
            return Err("Workspace exceeds its limit".into());
        }
    }
    if before["activeGroupId"] != after["activeGroupId"] {
        current["activeGroupId"] = after["activeGroupId"].clone();
    }
    let ids: Vec<_> = current["groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|g| g["id"].as_str().map(String::from))
        .collect();
    for field in ["tabs", "recent"] {
        for item in current[field].as_array_mut().unwrap() {
            if !item["groupId"]
                .as_str()
                .is_some_and(|id| ids.iter().any(|known| known == id))
            {
                item["groupId"] = json!("default");
            }
        }
    }
    Ok(())
}
#[tauri::command]
pub fn shell_merge_workspace(
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::state::AppState>,
    window: tauri::Window,
    before: Value,
    after: Value,
) -> Result<Value, String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let mut value = load(&path)?;
    let tabs: Vec<String> = after["tabs"]
        .as_array()
        .ok_or("Invalid workspace tabs")?
        .iter()
        .map(|tab| {
            tab["root"]
                .as_str()
                .map(String::from)
                .ok_or("Invalid project path")
        })
        .collect::<Result<_, _>>()?;
    state
        .sync_tabs(window.label(), &tabs)
        .map_err(|e| e.to_string())?;
    let roots: Vec<String> = state
        .open_roots()
        .iter()
        .chain(state.tab_roots().iter())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    merge_workspace(&mut value["workspace"], &before, &after, &roots)?;
    save(&path, &value)?;
    app.emit(
        "shell-preferences-changed",
        json!({"workspace": value["workspace"]}),
    )
    .map_err(|e| e.to_string())?;
    Ok(value["workspace"].clone())
}
#[tauri::command]
pub fn shell_sync_tabs(
    state: tauri::State<'_, crate::state::AppState>,
    window: tauri::Window,
    roots: Vec<String>,
) -> Result<(), String> {
    state
        .sync_tabs(window.label(), &roots)
        .map_err(|e| e.to_string())
}

fn forget_records(value: &mut Value, matches: impl Fn(&str) -> bool) -> bool {
    let mut found = false;
    if let Some(workspace) = value.get_mut("workspace") {
        for field in ["tabs", "recent"] {
            if let Some(rows) = workspace.get_mut(field).and_then(Value::as_array_mut) {
                let before = rows.len();
                rows.retain(|row| !row["root"].as_str().is_some_and(&matches));
                found |= before != rows.len();
            }
        }
    }
    if let Some(views) = value
        .get_mut("gitRepositoryViews")
        .and_then(Value::as_object_mut)
    {
        views.retain(|key, _| !matches(key));
    }
    found
}

fn remove_repository_record(value: &mut Value, root: &str) -> Result<(), String> {
    if !forget_records(value, |key| key == root) {
        return Err("Project no longer exists in the workspace".into());
    }
    Ok(())
}

fn forget_worktree_records(value: &mut Value, root: &Path) {
    // The directory is already gone. Compare native components, including Windows
    // verbatim prefixes, without probing unrelated project directories.
    forget_records(value, |key| {
        let other = Path::new(key);
        crate::paths::is_inside(root, other) && crate::paths::is_inside(other, root)
    });
}

/// Finish the confirmed Git operation even if its initiating WebView has closed.
pub(crate) fn forget_removed_worktree(app: &tauri::AppHandle, root: &str) -> Result<(), String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let mut value = load(&path)?;
    forget_worktree_records(&mut value, Path::new(root));
    let mut patch = json!({});
    for key in ["workspace", "gitRepositoryViews"] {
        if let Some(field) = value.get(key) {
            patch[key] = field.clone();
        }
    }
    // A disk error must not leave other windows rendering a deleted repository.
    let saved = save(&path, &value);
    let notified = app.emit("shell-preferences-changed", patch);
    saved?;
    notified.map_err(|error| error.to_string())
}

fn delete_project_folder(root: &Path, home: &Path) -> Result<(), String> {
    if !root.is_absolute() || root.parent().is_none() || root == home || home.starts_with(root) {
        return Err("This directory cannot be deleted as a project".into());
    }
    if fs::symlink_metadata(root).is_ok_and(|metadata| metadata.file_type().is_symlink()) {
        return Err("The project directory is a symlink".into());
    }
    let canonical = crate::paths::canon(root).map_err(|error| error.to_string())?;
    if canonical != root {
        return Err("Project path changed; reopen it before deleting".into());
    }
    crate::commands::git::require_work_repo(&canonical.to_string_lossy())
        .map_err(|e| e.to_string())?;
    let trees = crate::commands::git_repositories::worktree_list(&canonical.to_string_lossy())
        .map_err(|e| e.to_string())?;
    if trees.len() != 1 || !trees[0].is_main {
        return Err("Remove linked worktrees through Worktree before deleting this project".into());
    }
    let mut folders = vec![(canonical.clone(), 0usize)];
    let mut count = 0usize;
    while let Some((folder, depth)) = folders.pop() {
        if depth > 128 {
            return Err("Project directory nesting exceeds the deletion limit".into());
        }
        for entry in fs::read_dir(&folder).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            count += 1;
            if count > 200_000 {
                return Err(
                    "Project contains too many files for in-app deletion; open its folder instead"
                        .into(),
                );
            }
            if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
                folders.push((entry.path(), depth + 1));
            }
        }
    }
    fs::remove_dir_all(&canonical).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn shell_remove_repository(
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::state::AppState>,
    root: String,
    delete_files: bool,
) -> Result<Value, String> {
    let _git = crate::state::begin_git_write().map_err(|e| e.to_string())?;
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let mut value = load(&path)?;
    remove_repository_record(&mut value, &root)?;
    if delete_files {
        delete_project_folder(
            Path::new(&root),
            &app.path().home_dir().map_err(|e| e.to_string())?,
        )?;
    }
    save(&path, &value)?;
    state.forget_repository(Path::new(&root));
    app.emit(
        "shell-preferences-changed",
        json!({"workspace":value["workspace"],"gitRepositoryViews":value["gitRepositoryViews"]}),
    )
    .map_err(|e| e.to_string())?;
    Ok(value["workspace"].clone())
}

fn backup_filename(development: bool, overwrite: bool, now: u64) -> String {
    let stem = if development {
        "gitgt-dev-settings"
    } else {
        "gitgt-settings"
    };
    if overwrite {
        format!("{stem}.json")
    } else {
        format!("{stem}-{now}.json")
    }
}

/// A bounded atomic backup in the explicitly configured folder. No arbitrary output path is accepted.
#[tauri::command(async)]
pub fn backup_preferences(app: tauri::AppHandle) -> Result<bool, String> {
    let _guard = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("preferences.json");
    let mut value = load(&path)?;
    if value["configBackupEnabled"].as_bool() != Some(true) {
        return Ok(false);
    }
    let interval = match value["configBackupInterval"].as_str() {
        Some("daily") => 1,
        Some("threeDays") => 3,
        Some("monthly") => 30,
        _ => 7,
    };
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as u64;
    if now.saturating_sub(value["configBackupLastAt"].as_u64().unwrap_or(0)) < interval * 86_400_000
    {
        return Ok(false);
    }
    let folder = value["configBackupFolder"]
        .as_str()
        .filter(|s| !s.is_empty() && s.len() <= 4096 && !s.chars().any(char::is_control))
        .ok_or("Choose a backup folder first")?;
    let folder = Path::new(folder);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err("Backup folder is unavailable; choose it again".into());
    }
    let folder = crate::paths::canon(folder).map_err(|e| e.to_string())?;
    let product = crate::config();
    let filename = backup_filename(
        crate::development_build(&product, &app.config().identifier),
        value["configBackupMode"].as_str() == Some("overwrite"),
        now,
    );
    let target = folder.join(filename);
    if fs::symlink_metadata(&target).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err("Backup file cannot be a symlink".into());
    }
    let git = crate::commands::git_transfer::git_export_preferences().map_err(|e| e.to_string())?;
    let document = json!({"format":"gitgt.preferences", "product":product["identifier"], "exportedAt":now, "preferences":value, "gitPreferences":git});
    save(&target, &document)?;
    value["configBackupLastAt"] = json!(now);
    save(&path, &value)?;
    app.emit(
        "shell-preferences-changed",
        json!({"configBackupLastAt":now}),
    )
    .map_err(|e| e.to_string())?;
    Ok(true)
}

pub(crate) fn read_external(path: &Path) -> Result<Value, String> {
    if !path.is_file() {
        return Err("Settings file is missing".into());
    }
    load(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backups_in_the_same_folder_are_isolated_even_at_the_same_timestamp() {
        let product = crate::config();
        let production_id = product["identifier"].as_str().unwrap();
        let dev_id = product["development"]["identifier"].as_str().unwrap();
        assert!(!crate::development_build(&product, production_id));
        assert!(crate::development_build(&product, dev_id));
        for (overwrite, suffix) in [(true, ".json"), (false, "-123.json")] {
            assert_eq!(
                backup_filename(false, overwrite, 123),
                format!("gitgt-settings{suffix}")
            );
            assert_eq!(
                backup_filename(true, overwrite, 123),
                format!("gitgt-dev-settings{suffix}")
            );
        }
    }

    #[test]
    fn late_metadata_edits_cannot_restore_deleted_worktrees_but_new_opens_can() {
        let empty = json!({"groups":[],"tabs":[],"recent":[]});
        for field in ["tabs", "recent"] {
            let mut before = empty.clone();
            before[field] = json!([{"root":"/wt"}]);
            let mut after = before.clone();
            after[field][0]["pinned"] = json!(true);
            let mut current = empty.clone();
            merge_workspace(&mut current, &before, &after, &[]).unwrap();
            assert_eq!(current[field], json!([]));
            merge_workspace(&mut current, &empty, &after, &[]).unwrap();
            assert_eq!(current[field][0]["root"], "/wt");
        }
    }

    #[test]
    fn worktree_cleanup_is_idempotent_and_preserves_unrelated_and_future_fields() {
        for field in ["tabs", "recent"] {
            let mut value = json!({"workspace":{field:[{"root":"/wt"},{"root":"/wt2"},{"root":"/wt"}]},"gitRepositoryViews":{"/wt":{},"/wt2":{"tree":true}},"future":7});
            for _ in 0..2 {
                forget_worktree_records(&mut value, Path::new("/wt"));
                assert_eq!(value["workspace"][field], json!([{"root":"/wt2"}]));
                assert_eq!(value["gitRepositoryViews"], json!({"/wt2":{"tree":true}}));
                assert_eq!(value["future"], 7);
            }
        }
    }
    #[test]
    fn removing_project_only_changes_its_records_and_view_preferences() {
        let mut value = json!({"future":42,"gitRepositoryViews":{"/a":{"tree":true},"/b":{"tree":false}},"workspace":{"groups":[{"id":"default"}],"tabs":[{"root":"/a"},{"root":"/b"}],"recent":[{"root":"/a"},{"root":"/b"}]}});
        remove_repository_record(&mut value, "/a").unwrap();
        assert_eq!(value["workspace"]["tabs"], json!([{"root":"/b"}]));
        assert_eq!(value["workspace"]["recent"], json!([{"root":"/b"}]));
        assert_eq!(value["gitRepositoryViews"], json!({"/b":{"tree":false}}));
        assert_eq!(value["future"], 42);
        assert!(remove_repository_record(&mut value, "/missing").is_err());
    }
    #[test]
    fn deletion_refuses_protected_directories_and_preserves_external_symlink_target() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("file.txt", "base\n");
        repo.commit("base");
        assert!(delete_project_folder(&repo.root, &repo.root).is_err());
        assert!(delete_project_folder(repo.root.parent().unwrap(), &repo.root).is_err());
        #[cfg(unix)]
        {
            let external = crate::commands::git_test_repo::TestRepo::new();
            external.write("keep.txt", "keep\n");
            std::os::unix::fs::symlink(&external.root, repo.root.join("outside")).unwrap();
            let link = external.root.join("linked-project");
            std::os::unix::fs::symlink(&repo.root, &link).unwrap();
            assert!(delete_project_folder(&link, &external.root).is_err());
            delete_project_folder(&repo.root, &external.root).unwrap();
            assert!(external.root.join("keep.txt").exists());
        }
    }
    #[test]
    fn moving_one_project_preserves_other_window_metadata() {
        let mut value = json!({"future": 42, "workspace":{"groups":[{"id":"default"},{"id":"team"}], "tabs":[{"root":"/a","groupId":"default"},{"root":"/b","groupId":"default","pinned":true}],"recent":[{"root":"/a","groupId":"default","openedAt":17}]}});
        move_repository(&mut value, "/a", "team", None).unwrap();
        assert_eq!(value["workspace"]["tabs"][1]["root"], "/a");
        assert_eq!(value["workspace"]["tabs"][0]["pinned"], true);
        assert_eq!(value["workspace"]["recent"][0]["openedAt"], 17);
        assert_eq!(value["future"], 42);
        assert!(move_repository(&mut value, "/a", "gone", None).is_err());
    }
    #[test]
    fn preferences_are_atomic_bounded_and_keep_future_fields() {
        let dir = std::env::temp_dir().join(format!("gitgt-preferences-{}", std::process::id()));
        let path = dir.join("preferences.json");
        let _ = fs::remove_dir_all(&dir);
        assert_eq!(load(&path).unwrap(), json!({}));
        let value = json!({"theme":"dark", "future":{"retain":true}});
        save(&path, &value).unwrap();
        save(&path, &json!({"theme":"light"})).unwrap();
        save(&path, &value).unwrap();
        assert_eq!(load(&path).unwrap(), value);
        assert!(save(&path, &json!({"huge":"x".repeat(max_bytes() as usize)})).is_err());
        assert_eq!(load(&path).unwrap(), value);
        fs::write(&path, format!("\u{feff}{value}\r\n")).unwrap();
        assert_eq!(load(&path).unwrap(), value);
        fs::write(&path, "broken").unwrap();
        assert!(load(&path).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn bounded_preferences_reject_adversarial_raw_value_nesting() {
        let mut nested = "1".to_owned();
        let mut payload = String::new();
        for _ in 0..256 {
            let text = format!("{}{}{}", "[".repeat(120), nested, "]".repeat(120))
                .replace('\\', "\\u005c")
                .replace('"', "\\u0022");
            let candidate = format!(r#"{{"$serde_json::private::RawValue":"{text}"}}"#);
            if candidate.len() as u64 > max_bytes() {
                break;
            }
            payload = candidate.clone();
            nested = candidate;
        }
        assert!(!payload.is_empty());
        assert!(payload.len() as u64 <= max_bytes());

        let dir = std::env::temp_dir().join(format!("gitgt-json-depth-{}", std::process::id()));
        let path = dir.join("preferences.json");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(&path, payload).unwrap();
        let result = load(&path);
        fs::remove_dir_all(dir).unwrap();
        assert!(result.is_err());
    }
}

#[tauri::command(async)]
pub fn reveal_preferences(app: tauri::AppHandle) -> Result<(), String> {
    let folder = app.path().app_config_dir().map_err(|e| e.to_string())?;
    crate::commands::project_tools::open_directory(&folder).map_err(|e| e.to_string())
}

mod hosted;

#[tauri::command(async)]
pub fn load_hosted(app: tauri::AppHandle) -> Result<hosted::Groups, String> {
    let _guard = WRITE_LOCK.lock().map_err(|_| "busy")?;
    hosted::read(&hosted::path(&app)?)
}

#[tauri::command(async)]
pub fn save_hosted(app: tauri::AppHandle, state: hosted::Groups) -> Result<hosted::Groups, String> {
    change_hosted(&app, || Ok(state))
}

pub(crate) fn change_hosted(
    app: &tauri::AppHandle,
    prepare: impl FnOnce() -> Result<hosted::Groups, String>,
) -> Result<hosted::Groups, String> {
    // Reserve only hosted writes while the OS confirms a credential removal.
    // Reads and unrelated preference saves must stay available during prompts.
    static HOSTED_WRITE: Mutex<()> = Mutex::new(());
    let _hosted = HOSTED_WRITE.try_lock().map_err(|_| "busy")?;
    let state = prepare()?;
    let _guard = WRITE_LOCK.lock().map_err(|_| "busy")?;
    let state = hosted::update(&hosted::path(app)?, state)?;
    app.emit("hosted-changed", &state).map_err(|_| "failed")?;
    Ok(state)
}

#[tauri::command(async)]
pub fn hosted_local_links(
    app: tauri::AppHandle,
    host: String,
    repos: Vec<hosted::Project>,
    provider: Option<String>,
) -> Result<std::collections::HashMap<String, Vec<String>>, String> {
    let preferences = load_preferences(app)?;
    if provider.as_deref() == Some("gitea") {
        let instance = crate::hosted::account_origin(
            "gitea",
            &host,
            "",
            crate::hosted::Source::Git,
            None,
            false,
            None,
        )?;
        hosted::instance_links(&preferences["workspace"], &instance, &repos)
    } else {
        hosted::local_links(&preferences["workspace"], &host, &repos)
    }
}
