use crate::{
    error::{AppError, AppResult},
    paths,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    path::{Path, PathBuf},
};
use tauri::Manager;

static LOCK: parking_lot::Mutex<()> = parking_lot::Mutex::new(());
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitAction {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub show_output: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trigger: Option<GitActionTrigger>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GitActionTrigger {
    pub enabled: bool,
    pub conditions: Vec<String>,
    pub projects: Vec<String>,
    pub branches: Vec<String>,
    pub prompt_timeout_seconds: u16,
    pub auto_run: bool,
}
impl Default for GitActionTrigger {
    fn default() -> Self {
        Self {
            enabled: false,
            conditions: Vec::new(),
            projects: Vec::new(),
            branches: Vec::new(),
            prompt_timeout_seconds: 10,
            auto_run: false,
        }
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActions {
    pub revision: String,
    pub actions: Vec<GitAction>,
    pub show_output: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredGitActions {
    #[serde(default)]
    show_output: bool,
    actions: Vec<GitAction>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentVariable {
    pub name: String,
    pub value: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentScope {
    pub revision: String,
    pub variables: Vec<GitActionEnvironmentVariable>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironments {
    pub project: GitActionEnvironmentScope,
    pub global: GitActionEnvironmentScope,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentProject {
    pub project_key: String,
    pub variables: Vec<GitActionEnvironmentVariable>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentTransfer {
    pub global: Vec<GitActionEnvironmentVariable>,
    pub projects: Vec<GitActionEnvironmentProject>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentProjectRevision {
    pub project_key: String,
    pub revision: String,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionEnvironmentRevisions {
    pub global_revision: String,
    pub projects: Vec<GitActionEnvironmentProjectRevision>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Limits {
    actions: usize,
    name_bytes: usize,
    command_bytes: usize,
    config_bytes: u64,
    environment_variables: usize,
    environment_projects: usize,
    environment_name_bytes: usize,
    environment_value_bytes: usize,
    environment_config_bytes: u64,
    trigger_conditions_per_action: usize,
    trigger_branches: usize,
    trigger_branch_bytes: usize,
    trigger_combinations: usize,
    trigger_prompt_seconds_min: u16,
    trigger_prompt_seconds_max: u16,
    action_timeout_seconds: u64,
}
#[derive(Deserialize)]
struct Preset {
    id: String,
    name: String,
    macos: String,
    windows: String,
    #[serde(default)]
    legacy: std::collections::BTreeMap<String, Vec<String>>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Defaults {
    limits: Limits,
    trigger_conditions: Vec<String>,
    defaults: Vec<Preset>,
}
fn defaults() -> &'static Defaults {
    static DATA: std::sync::OnceLock<Defaults> = std::sync::OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!(
            "../../../src/features/git/lib/gitActionDefaults.json"
        ))
        .expect("bundled Git action defaults")
    })
}
pub(super) fn action_timeout_seconds() -> u64 {
    defaults().limits.action_timeout_seconds
}
fn preset_command<'a>(preset: &'a Preset, platform: &str) -> &'a str {
    match platform {
        "windows" => &preset.windows,
        "macos" => &preset.macos,
        _ => &preset.macos,
    }
}
fn path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| AppError::new(error.to_string()))?
        .join("git-actions.json"))
}
fn global_environment_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| AppError::new(error.to_string()))?
        .join("git-action-environment-global.json"))
}
fn project_environment_identity(root: &Path) -> AppResult<(String, PathBuf, PathBuf)> {
    let canonical = paths::canon(root).map_err(|error| AppError::io(root, error))?;
    let main_root = super::git_repositories::main_worktree_path(&canonical)?;
    let name = main_root.file_name().unwrap_or_default().to_string_lossy();
    if name.is_empty() {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }
    let digest = Sha256::digest(name.to_lowercase().as_bytes());
    Ok((format!("name-{digest:x}"), canonical, main_root))
}
fn valid_project_environment_key(key: &str) -> bool {
    let digest = key.strip_prefix("name-").unwrap_or(key);
    digest.len() == 64
        && digest
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}
fn project_environment_path_for_key(app: &tauri::AppHandle, key: &str) -> AppResult<PathBuf> {
    if !valid_project_environment_key(key) {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| AppError::new(error.to_string()))?
        .join(format!("git-action-environment-{key}.json")))
}
fn project_environment_path(app: &tauri::AppHandle, root: &Path) -> AppResult<PathBuf> {
    let (key, canonical_root, main_root) = project_environment_identity(root)?;
    let path = project_environment_path_for_key(app, &key)?;
    if environment_file_exists(&path)? {
        return Ok(path);
    }

    // Keep earlier path-keyed local files readable, preferring the main worktree for linked worktrees.
    let mut legacy_keys = HashSet::new();
    for candidate in [main_root, canonical_root] {
        let Ok(canonical) = paths::canon(&candidate) else {
            continue;
        };
        let digest = format!(
            "{:x}",
            Sha256::digest(canonical.to_string_lossy().as_bytes())
        );
        if !legacy_keys.insert(digest.clone()) {
            continue;
        }
        let legacy_path = project_environment_path_for_key(app, &digest)?;
        if environment_file_exists(&legacy_path)? {
            return Ok(legacy_path);
        }
    }
    Ok(path)
}
fn environment_file_exists(path: &Path) -> AppResult<bool> {
    match std::fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(AppError::io(path, error)),
    }
}
fn project_environment_files(app: &tauri::AppHandle) -> AppResult<Vec<(String, PathBuf)>> {
    const PREFIX: &str = "git-action-environment-";
    const SUFFIX: &str = ".json";
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| AppError::new(error.to_string()))?;
    let entries = match std::fs::read_dir(&directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(error) => return Err(AppError::io(&directory, error)),
    };
    let mut files = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| AppError::io(&directory, error))?;
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        let Some(key) = name
            .strip_prefix(PREFIX)
            .and_then(|name| name.strip_suffix(SUFFIX))
        else {
            continue;
        };
        if valid_project_environment_key(key) {
            files.push((key.to_owned(), entry.path()));
            if files.len() > defaults().limits.environment_projects {
                return Err(AppError::c("git.actionEnvironmentLimit"));
            }
        }
    }
    files.sort_by(|left, right| left.0.cmp(&right.0));
    Ok(files)
}
fn read_config_bytes(path: &Path, limit: u64) -> AppResult<Vec<u8>> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => Err(AppError::c("fs.symlinkUnsupported")),
        Ok(meta) if !meta.is_file() => Err(AppError::c("git.invalidQuery")),
        Ok(meta) if meta.len() > limit => Err(AppError::c("git.outputLimit")),
        Ok(_) => {
            use std::io::Read;
            let mut bytes = Vec::new();
            std::fs::File::open(path)?
                .take(limit + 1)
                .read_to_end(&mut bytes)?;
            if bytes.len() as u64 > limit {
                return Err(AppError::c("git.outputLimit"));
            }
            Ok(bytes)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(error) => Err(AppError::io(path, error)),
    }
}
fn revision(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn validate(actions: &[GitAction]) -> AppResult<()> {
    let limits = &defaults().limits;
    let mut ids = std::collections::HashSet::new();
    let mut trigger_combinations = HashSet::new();
    if actions.len() > limits.actions {
        return Err(AppError::c("git.outputLimit"));
    }
    for action in actions {
        if action.id.is_empty()
            || action.id.len() > 64
            || !action
                .id
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
            || !ids.insert(&action.id)
            || action.name.trim().is_empty()
            || action.command.trim().is_empty()
            || action.command.contains('\0')
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        if action.name.len() > limits.name_bytes || action.command.len() > limits.command_bytes {
            return Err(AppError::c("git.outputLimit"));
        }
        if action.title_color.as_deref().is_some_and(|color| {
            !matches!(
                color,
                "default" | "accent" | "success" | "warning" | "danger"
            )
        }) {
            return Err(AppError::c("git.invalidQuery"));
        }
        if let Some(trigger) = &action.trigger {
            if trigger.conditions.len() > limits.trigger_conditions_per_action
                || trigger.projects.len() > limits.environment_projects
                || trigger.branches.len() > limits.trigger_branches
                || trigger.prompt_timeout_seconds < limits.trigger_prompt_seconds_min
                || trigger.prompt_timeout_seconds > limits.trigger_prompt_seconds_max
            {
                return Err(AppError::c("git.invalidQuery"));
            }
            let mut conditions = HashSet::new();
            if trigger.conditions.iter().any(|condition| {
                !defaults()
                    .trigger_conditions
                    .iter()
                    .any(|allowed| allowed == condition)
                    || !conditions.insert(condition.as_str())
            }) {
                return Err(AppError::c("git.invalidQuery"));
            }
            let mut projects = HashSet::new();
            if trigger.projects.iter().any(|project| {
                !project.starts_with("name-")
                    || !valid_project_environment_key(project)
                    || !projects.insert(project.as_str())
            }) {
                return Err(AppError::c("git.invalidQuery"));
            }
            let mut branches = HashSet::new();
            if trigger.branches.iter().any(|branch| {
                !valid_trigger_branch(branch, limits.trigger_branch_bytes)
                    || !branches.insert(branch.as_str())
            }) {
                return Err(AppError::c("git.invalidQuery"));
            }
            let combinations = trigger
                .conditions
                .len()
                .saturating_mul(trigger.projects.len())
                .saturating_mul(trigger.branches.len());
            if combinations > limits.trigger_combinations
                || (trigger.enabled
                    && (trigger.conditions.is_empty()
                        || trigger.projects.is_empty()
                        || trigger.branches.is_empty()))
            {
                return Err(AppError::c("git.invalidQuery"));
            }
            if trigger.enabled {
                for project in &trigger.projects {
                    for condition in &trigger.conditions {
                        for branch in &trigger.branches {
                            if !trigger_combinations.insert((
                                project.as_str(),
                                condition.as_str(),
                                branch.as_str(),
                            )) {
                                return Err(AppError::c("git.invalidQuery"));
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(())
}
fn valid_trigger_branch(branch: &str, max_bytes: usize) -> bool {
    !branch.is_empty()
        && branch.len() <= max_bytes
        && branch.trim() == branch
        && !branch
            .chars()
            .any(|character| character.is_control() || character == ' ')
        && !branch
            .chars()
            .any(|character| "~^:?*[\\".contains(character))
}
fn read(path: &Path) -> AppResult<GitActions> {
    let bytes = read_config_bytes(path, defaults().limits.config_bytes)?;
    let (mut actions, show_output) = if bytes.is_empty() {
        (
            defaults()
                .defaults
                .iter()
                .map(|preset| GitAction {
                    id: preset.id.clone(),
                    name: preset.name.clone(),
                    command: preset_command(
                        preset,
                        if cfg!(windows) { "windows" } else { "macos" },
                    )
                    .into(),
                    title_color: None,
                    show_output: None,
                    trigger: None,
                })
                .collect(),
            false,
        )
    } else {
        let stored: serde_json::Value =
            serde_json::from_slice(&bytes).map_err(|error| AppError::new(error.to_string()))?;
        if stored.is_array() {
            (
                serde_json::from_value(stored).map_err(|error| AppError::new(error.to_string()))?,
                false,
            )
        } else {
            let config: StoredGitActions =
                serde_json::from_value(stored).map_err(|error| AppError::new(error.to_string()))?;
            (config.actions, config.show_output)
        }
    };
    for action in &mut actions {
        if let Some(preset) = defaults()
            .defaults
            .iter()
            .find(|preset| preset.id == action.id || preset.name == action.name)
        {
            if preset.legacy.values().flatten().any(|command| {
                command.replace("\r\n", "\n").trim() == action.command.replace("\r\n", "\n").trim()
            }) {
                action.command =
                    preset_command(preset, if cfg!(windows) { "windows" } else { "macos" }).into();
            }
        }
    }
    validate(&actions)?;
    Ok(GitActions {
        revision: revision(&bytes),
        actions,
        show_output,
    })
}
fn save(
    path: &Path,
    actions: &[GitAction],
    show_output: bool,
    revision: &str,
) -> AppResult<GitActions> {
    validate(actions)?;
    if read(path)?.revision != revision {
        return Err(AppError::c("git.graphChanged"));
    }
    let bytes = serde_json::to_vec(&serde_json::json!({
        "actions": actions,
        "showOutput": show_output,
    }))
    .map_err(|error| AppError::new(error.to_string()))?;
    if bytes.len() as u64 > defaults().limits.config_bytes {
        return Err(AppError::c("git.outputLimit"));
    }
    paths::write_atomic(path, &bytes)?;
    read(path)
}
fn validate_environment_variables(variables: &[GitActionEnvironmentVariable]) -> AppResult<()> {
    let limits = &defaults().limits;
    if variables.len() > limits.environment_variables {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    let mut names = HashSet::new();
    for variable in variables {
        let mut chars = variable.name.bytes();
        let valid_start = chars
            .next()
            .is_some_and(|byte| byte.is_ascii_alphabetic() || byte == b'_');
        if !valid_start
            || !chars.all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
            || variable.name.len() > limits.environment_name_bytes
            || variable.value.len() > limits.environment_value_bytes
            || variable.value.contains('\0')
            || variable.name.eq_ignore_ascii_case("GITGT_TASK_SCRIPT")
            || !names.insert(variable.name.to_ascii_lowercase())
        {
            return Err(AppError::c("git.actionEnvironmentInvalid"));
        }
    }
    Ok(())
}
fn read_environment(path: &Path) -> AppResult<GitActionEnvironmentScope> {
    let bytes = read_config_bytes(path, defaults().limits.environment_config_bytes)?;
    let variables: Vec<GitActionEnvironmentVariable> = if bytes.is_empty() {
        vec![]
    } else {
        serde_json::from_slice(&bytes).map_err(|_| AppError::c("git.actionEnvironmentInvalid"))?
    };
    validate_environment_variables(&variables)?;
    Ok(GitActionEnvironmentScope {
        revision: revision(&bytes),
        variables,
    })
}
fn validate_scope_pair(
    project: &[GitActionEnvironmentVariable],
    global: &[GitActionEnvironmentVariable],
) -> AppResult<()> {
    for project_variable in project {
        if global.iter().any(|global_variable| {
            global_variable
                .name
                .eq_ignore_ascii_case(&project_variable.name)
                && global_variable.name != project_variable.name
        }) {
            return Err(AppError::c("git.actionEnvironmentInvalid"));
        }
    }
    Ok(())
}
fn validate_environment_transfer(transfer: &GitActionEnvironmentTransfer) -> AppResult<()> {
    validate_environment_variables(&transfer.global)?;
    if transfer.projects.len() > defaults().limits.environment_projects {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    let mut project_keys = HashSet::new();
    for project in &transfer.projects {
        if !valid_project_environment_key(&project.project_key)
            || !project_keys.insert(project.project_key.as_str())
        {
            return Err(AppError::c("git.actionEnvironmentInvalid"));
        }
        validate_environment_variables(&project.variables)?;
        validate_scope_pair(&project.variables, &transfer.global)?;
    }
    Ok(())
}
fn validate_environment_revisions(revisions: &GitActionEnvironmentRevisions) -> AppResult<()> {
    if revisions.global_revision.len() != 64
        || !revisions
            .global_revision
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        || revisions.projects.len() > defaults().limits.environment_projects
    {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }
    let mut project_keys = HashSet::new();
    for project in &revisions.projects {
        if !valid_project_environment_key(&project.project_key)
            || project.revision.len() != 64
            || !project
                .revision
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
            || !project_keys.insert(project.project_key.as_str())
        {
            return Err(AppError::c("git.actionEnvironmentInvalid"));
        }
    }
    Ok(())
}
fn read_environments(app: &tauri::AppHandle, root: &Path) -> AppResult<GitActionEnvironments> {
    let global = read_environment(&global_environment_path(app)?)?;
    let project = read_environment(&project_environment_path(app, root)?)?;
    validate_scope_pair(&project.variables, &global.variables)?;
    Ok(GitActionEnvironments { project, global })
}
fn save_environment(
    path: &Path,
    variables: &[GitActionEnvironmentVariable],
    expected_revision: &str,
) -> AppResult<()> {
    validate_environment_variables(variables)?;
    if read_environment(path)?.revision != expected_revision {
        return Err(AppError::c("git.actionEnvironmentChanged"));
    }
    let bytes =
        serde_json::to_vec(variables).map_err(|_| AppError::c("git.actionEnvironmentInvalid"))?;
    if bytes.len() as u64 > defaults().limits.environment_config_bytes {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    paths::write_atomic(path, &bytes)?;
    Ok(())
}
pub fn effective_environment(
    app: &tauri::AppHandle,
    root: &Path,
) -> AppResult<BTreeMap<String, String>> {
    let _lock = LOCK.lock();
    let environments = read_environments(app, root)?;
    let mut merged = BTreeMap::new();
    for variable in environments.global.variables {
        merged.insert(variable.name, variable.value);
    }
    for variable in environments.project.variables {
        merged.insert(variable.name, variable.value);
    }
    Ok(merged)
}
#[tauri::command(async)]
pub fn git_actions(app: tauri::AppHandle) -> AppResult<GitActions> {
    let _lock = LOCK.lock();
    read(&path(&app)?)
}
#[tauri::command(async)]
pub fn git_save_actions(
    app: tauri::AppHandle,
    actions: Vec<GitAction>,
    show_output: bool,
    revision: String,
) -> AppResult<GitActions> {
    let _lock = LOCK.lock();
    save(&path(&app)?, &actions, show_output, &revision)
}
#[tauri::command(async)]
pub fn git_action_environments(
    app: tauri::AppHandle,
    window: tauri::Window,
    state: tauri::State<'_, crate::state::AppState>,
    root: String,
) -> AppResult<GitActionEnvironments> {
    let root_path = state.authorize_window(window.label(), &root)?;
    super::git::require_work_repo(&root_path.to_string_lossy())?;
    let _lock = LOCK.lock();
    read_environments(&app, &root_path)
}
/// Names and scopes are sufficient for assistant context; values never cross this boundary.
pub(super) fn ai_environment_names(
    app: &tauri::AppHandle,
    root: &Path,
) -> AppResult<(String, Vec<String>, Vec<String>)> {
    let _lock = LOCK.lock();
    let (project_key, _, _) = project_environment_identity(root)?;
    let environments = read_environments(app, root)?;
    Ok((
        project_key,
        environments
            .global
            .variables
            .into_iter()
            .map(|variable| variable.name)
            .collect(),
        environments
            .project
            .variables
            .into_iter()
            .map(|variable| variable.name)
            .collect(),
    ))
}
#[tauri::command(async)]
pub fn git_action_environments_export(
    app: tauri::AppHandle,
) -> AppResult<GitActionEnvironmentTransfer> {
    let _lock = LOCK.lock();
    let global = read_environment(&global_environment_path(&app)?)?;
    let mut transfer = GitActionEnvironmentTransfer {
        global: global.variables,
        projects: Vec::new(),
    };
    for (project_key, path) in project_environment_files(&app)? {
        let environment = read_environment(&path)?;
        validate_scope_pair(&environment.variables, &transfer.global)?;
        transfer.projects.push(GitActionEnvironmentProject {
            project_key,
            variables: environment.variables,
        });
        if serde_json::to_vec(&transfer)
            .map_err(|_| AppError::c("git.actionEnvironmentInvalid"))?
            .len() as u64
            > crate::preferences::max_bytes()
        {
            return Err(AppError::c("git.actionEnvironmentLimit"));
        }
    }
    if serde_json::to_vec(&transfer)
        .map_err(|_| AppError::c("git.actionEnvironmentInvalid"))?
        .len() as u64
        > crate::preferences::max_bytes()
    {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    Ok(transfer)
}
#[tauri::command(async)]
pub fn git_action_environment_revisions(
    app: tauri::AppHandle,
    project_keys: Vec<String>,
) -> AppResult<GitActionEnvironmentRevisions> {
    if project_keys.len() > defaults().limits.environment_projects {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    let mut seen = HashSet::new();
    if project_keys
        .iter()
        .any(|key| !valid_project_environment_key(key) || !seen.insert(key.as_str()))
    {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }
    let _lock = LOCK.lock();
    let global_revision = read_environment(&global_environment_path(&app)?)?.revision;
    let projects = project_keys
        .iter()
        .map(|project_key| {
            Ok(GitActionEnvironmentProjectRevision {
                project_key: project_key.clone(),
                revision: read_environment(&project_environment_path_for_key(&app, project_key)?)?
                    .revision,
            })
        })
        .collect::<AppResult<Vec<_>>>()?;
    Ok(GitActionEnvironmentRevisions {
        global_revision,
        projects,
    })
}
#[tauri::command(async)]
pub fn git_import_action_environments(
    app: tauri::AppHandle,
    transfer: GitActionEnvironmentTransfer,
    revisions: GitActionEnvironmentRevisions,
) -> AppResult<GitActionEnvironmentRevisions> {
    validate_environment_transfer(&transfer)?;
    validate_environment_revisions(&revisions)?;
    let expected_projects: BTreeMap<_, _> = revisions
        .projects
        .iter()
        .map(|project| (project.project_key.as_str(), project.revision.as_str()))
        .collect();
    if expected_projects.len() != transfer.projects.len()
        || transfer
            .projects
            .iter()
            .any(|project| !expected_projects.contains_key(project.project_key.as_str()))
    {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }

    let _lock = LOCK.lock();
    let global_path = global_environment_path(&app)?;
    let current_global = read_environment(&global_path)?;
    if current_global.revision != revisions.global_revision {
        return Err(AppError::c("git.actionEnvironmentChanged"));
    }
    let mut all_projects = BTreeMap::new();
    for (project_key, path) in project_environment_files(&app)? {
        all_projects.insert(project_key, read_environment(&path)?.variables);
    }
    for project in &transfer.projects {
        let path = project_environment_path_for_key(&app, &project.project_key)?;
        let current = read_environment(&path)?;
        if Some(current.revision.as_str())
            != expected_projects.get(project.project_key.as_str()).copied()
        {
            return Err(AppError::c("git.actionEnvironmentChanged"));
        }
        all_projects.insert(project.project_key.clone(), project.variables.clone());
    }
    if all_projects.len() > defaults().limits.environment_projects {
        return Err(AppError::c("git.actionEnvironmentLimit"));
    }
    for variables in all_projects.values() {
        validate_scope_pair(variables, &transfer.global)?;
    }

    save_environment(&global_path, &transfer.global, &revisions.global_revision)?;
    for project in &transfer.projects {
        let revision = expected_projects
            .get(project.project_key.as_str())
            .copied()
            .ok_or_else(|| AppError::c("git.actionEnvironmentInvalid"))?;
        save_environment(
            &project_environment_path_for_key(&app, &project.project_key)?,
            &project.variables,
            revision,
        )?;
    }
    let global_revision = read_environment(&global_path)?.revision;
    let projects = transfer
        .projects
        .iter()
        .map(|project| {
            Ok(GitActionEnvironmentProjectRevision {
                project_key: project.project_key.clone(),
                revision: read_environment(&project_environment_path_for_key(
                    &app,
                    &project.project_key,
                )?)?
                .revision,
            })
        })
        .collect::<AppResult<Vec<_>>>()?;
    Ok(GitActionEnvironmentRevisions {
        global_revision,
        projects,
    })
}
#[tauri::command(async)]
pub fn git_save_action_environment_variables(
    app: tauri::AppHandle,
    window: tauri::Window,
    state: tauri::State<'_, crate::state::AppState>,
    root: String,
    scope: String,
    variables: Vec<GitActionEnvironmentVariable>,
    revision: String,
) -> AppResult<GitActionEnvironments> {
    let root_path = state.authorize_window(window.label(), &root)?;
    super::git::require_work_repo(&root_path.to_string_lossy())?;
    if !matches!(scope.as_str(), "project" | "global") {
        return Err(AppError::c("git.actionEnvironmentInvalid"));
    }
    validate_environment_variables(&variables)?;
    let _lock = LOCK.lock();
    let current = read_environments(&app, &root_path)?;
    let (path, expected_revision) = if scope == "project" {
        let path = project_environment_path(&app, &root_path)?;
        (path, current.project.revision)
    } else {
        let path = global_environment_path(&app)?;
        (path, current.global.revision)
    };
    if expected_revision != revision {
        return Err(AppError::c("git.actionEnvironmentChanged"));
    }
    let (project, global) = if scope == "project" {
        (&variables[..], &current.global.variables[..])
    } else {
        (&current.project.variables[..], &variables[..])
    };
    validate_scope_pair(project, global)?;
    save_environment(&path, &variables, &revision)?;
    read_environments(&app, &root_path)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn presets_select_platform_scripts_without_overriding_saved_edits() {
        let preset = Preset {
            id: "example".into(),
            name: "Example".into(),
            windows: "windows script".into(),
            macos: "mac script".into(),
            legacy: Default::default(),
        };
        assert_eq!(preset_command(&preset, "windows"), "windows script");
        assert_eq!(preset_command(&preset, "macos"), "mac script");
        let repo = super::super::git_test_repo::TestRepo::new();
        let file = repo.root.join("actions.json");
        let mut config = read(&file).unwrap();
        config.actions[0].name = "My reset".into();
        config.actions[0].command = "echo user script".into();
        save(&file, &config.actions, config.show_output, &config.revision).unwrap();
        let saved = read(&file).unwrap();
        assert_eq!(saved.actions[0].name, "My reset");
        assert_eq!(saved.actions[0].command, "echo user script");
    }
    #[test]
    fn legacy_presets_migrate_old_ids_and_line_endings_without_touching_custom_commands() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let file = repo.root.join("actions.json");
        let preset = defaults()
            .defaults
            .iter()
            .find(|preset| preset.id == "async-tags")
            .unwrap();
        let legacy = preset.legacy["macos"][0].replace("\n", "\r\n") + "\r\n";
        let actions = vec![
            GitAction {
                id: "legacy-generated-id".into(),
                name: preset.name.clone(),
                command: legacy.clone(),
                title_color: None,
                show_output: None,
                trigger: None,
            },
            GitAction {
                id: "custom-generated-id".into(),
                name: "My tags".into(),
                command: legacy.clone(),
                title_color: None,
                show_output: None,
                trigger: None,
            },
            GitAction {
                id: preset.id.clone(),
                name: preset.name.clone(),
                command: format!("{legacy}echo customized\r\n"),
                title_color: None,
                show_output: None,
                trigger: None,
            },
        ];
        std::fs::write(&file, serde_json::to_vec(&actions).unwrap()).unwrap();
        let config = read(&file).unwrap();
        let platform = if cfg!(windows) { "windows" } else { "macos" };
        assert_eq!(config.actions[0].command, preset_command(preset, platform));
        assert_eq!(config.actions[0].id, "legacy-generated-id");
        assert_eq!(config.actions[1].command, legacy);
        assert!(config.actions[2].command.ends_with("echo customized\r\n"));
        assert_eq!(
            std::fs::read(&file).unwrap(),
            serde_json::to_vec(&actions).unwrap()
        );
    }
    #[test]
    fn actions_preserve_multiline_scripts_and_reject_stale_or_large_writes() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let file = repo.root.join("actions.json");
        let mut config = read(&file).unwrap();
        assert_eq!(config.actions.len(), 3);
        config.actions[0].name = "My action".into();
        config.actions[0].command = "echo first\necho second\n".into();
        let saved = save(&file, &config.actions, true, &config.revision).unwrap();
        assert!(saved.show_output);
        assert_eq!(saved.actions[0].command, "echo first\necho second\n");
        assert!(save(&file, &config.actions, true, &config.revision).is_err());
        config.actions[0].command = "x".repeat(defaults().limits.command_bytes + 1);
        assert!(save(&file, &config.actions, true, &saved.revision).is_err());
        assert!(save(&file, &[], false, &saved.revision)
            .unwrap()
            .actions
            .is_empty());
    }

    #[test]
    fn action_triggers_accept_the_new_events_and_keep_the_three_event_limit() {
        let project = format!("name-{}", "a".repeat(64));
        let mut action = GitAction {
            id: "triggered".into(),
            name: "Triggered".into(),
            command: "echo triggered".into(),
            title_color: None,
            show_output: None,
            trigger: Some(GitActionTrigger {
                enabled: true,
                conditions: vec!["COMMIT".into(), "CHECKOUT".into(), "STASH".into()],
                projects: vec![project],
                branches: vec!["main".into()],
                prompt_timeout_seconds: 10,
                auto_run: false,
            }),
        };
        assert!(validate(&[action.clone()]).is_ok());
        action
            .trigger
            .as_mut()
            .unwrap()
            .conditions
            .push("CHERRY_PICK".into());
        assert!(validate(&[action]).is_err());
    }
}
