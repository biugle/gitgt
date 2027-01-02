//! Menus expose the same Git and repository actions as the visible workspace.
#[cfg(any(target_os = "macos", test))]
use serde_json::Value;
use std::collections::BTreeMap;
#[cfg(any(target_os = "macos", test))]
use std::{collections::HashSet, path::Path};
#[cfg(target_os = "macos")]
use std::{collections::VecDeque, sync::Mutex};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
#[cfg(target_os = "macos")]
pub(crate) mod status_menu;

#[cfg(any(target_os = "macos", test))]
const MAX_DOCK_RECENTS: usize = 10;
#[cfg(any(target_os = "macos", test))]
const MAX_DOCK_OPEN: usize = 64;
#[cfg(target_os = "macos")]
const MAX_DOCK_ACTIONS: usize = (MAX_DOCK_OPEN + MAX_DOCK_RECENTS) * 2;

#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Debug, PartialEq, Eq)]
struct DockRecentProject {
    name: String,
    root: String,
}
#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Debug, PartialEq, Eq)]
struct DockOpenedProject {
    window_label: String,
    project: DockRecentProject,
}

#[cfg(target_os = "macos")]
#[derive(Clone, Debug)]
pub struct DockProjectAction {
    pub root: String,
    pub window_label: Option<String>,
}

fn valid_menu_text(value: &str, limit: usize) -> bool {
    !value.is_empty() && value.chars().count() <= limit && !value.chars().any(char::is_control)
}

#[cfg(any(target_os = "macos", test))]
fn dock_project_from_row(row: &Value) -> Option<DockRecentProject> {
    let root = row["root"]
        .as_str()
        .filter(|value| value.len() <= 4096 && !value.chars().any(char::is_control))
        .filter(|value| Path::new(value).is_absolute())?;
    let fallback = Path::new(root)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or(root);
    let name = row["name"]
        .as_str()
        .filter(|value| valid_menu_text(value, 4096))
        .unwrap_or(fallback);
    Some(DockRecentProject {
        name: name.to_owned(),
        root: root.to_owned(),
    })
}

#[cfg(any(target_os = "macos", test))]
fn dock_projects_from_preferences(
    preferences: &Value,
    opened_projects: &[DockOpenedProject],
) -> (Vec<DockOpenedProject>, Vec<DockRecentProject>) {
    let mut opened = Vec::with_capacity(MAX_DOCK_OPEN);
    let mut open_roots = HashSet::with_capacity(MAX_DOCK_OPEN);
    for project in opened_projects.iter().take(MAX_DOCK_OPEN) {
        if !valid_menu_text(&project.window_label, 128)
            || !Path::new(&project.project.root).is_absolute()
            || project.project.root.len() > 4096
            || project.project.root.chars().any(char::is_control)
        {
            continue;
        }
        if open_roots.insert(project.project.root.clone()) {
            opened.push(project.clone());
        }
    }

    let Some(recent) = preferences["workspace"]["recent"].as_array() else {
        return (opened, Vec::new());
    };
    let mut rows: Vec<_> = recent.iter().take(100).collect();
    rows.sort_by_key(|item| std::cmp::Reverse(item["openedAt"].as_u64().unwrap_or(0)));

    let mut projects = Vec::with_capacity(MAX_DOCK_RECENTS);
    let mut seen = HashSet::with_capacity(MAX_DOCK_RECENTS);
    for row in rows {
        let Some(project) = dock_project_from_row(row) else {
            continue;
        };
        if open_roots.contains(&project.root) || !seen.insert(project.root.clone()) {
            continue;
        }
        projects.push(project);
        if projects.len() == MAX_DOCK_RECENTS {
            break;
        }
    }
    (opened, projects)
}

#[cfg(any(target_os = "macos", test))]
fn dock_display_name(name: &str) -> String {
    const MAX_COLUMNS: usize = 36;
    let width = |value: char| if value.is_ascii() { 1 } else { 2 };
    if name.chars().map(width).sum::<usize>() <= MAX_COLUMNS {
        return name.to_owned();
    }
    let mut shown = String::new();
    let mut columns = 0;
    for value in name.chars() {
        let next = width(value);
        if columns + next > MAX_COLUMNS - 1 {
            break;
        }
        shown.push(value);
        columns += next;
    }
    shown.push('…');
    shown
}

#[cfg(any(target_os = "macos", test))]
fn dock_menu_title(name: &str) -> String {
    // Muda treats '&' as a mnemonic. Escape after shortening so it counts as one visible column.
    dock_display_name(name).replace('&', "&&")
}

#[cfg(target_os = "macos")]
static DOCK_RECENT_ACTIONS: Mutex<VecDeque<(String, DockProjectAction)>> =
    Mutex::new(VecDeque::new());
#[cfg(target_os = "macos")]
static DOCK_WINDOW_PROJECTS: Mutex<Vec<(String, DockRecentProject)>> = Mutex::new(Vec::new());

#[cfg(target_os = "macos")]
fn set_dock_window_project(
    window_label: &str,
    project: Option<DockRecentProject>,
) -> Result<(), String> {
    let mut projects = DOCK_WINDOW_PROJECTS
        .lock()
        .map_err(|error| error.to_string())?;
    let already_open = projects.iter().any(|(label, _)| label == window_label);
    projects.retain(|(label, _)| label != window_label);
    if let Some(project) = project {
        if projects.len() < MAX_DOCK_OPEN || already_open {
            projects.push((window_label.to_owned(), project));
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn dock_open_projects() -> Result<Vec<DockOpenedProject>, String> {
    Ok(DOCK_WINDOW_PROJECTS
        .lock()
        .map_err(|error| error.to_string())?
        .iter()
        .take(MAX_DOCK_OPEN)
        .map(|(window_label, project)| DockOpenedProject {
            window_label: window_label.clone(),
            project: project.clone(),
        })
        .collect())
}

#[cfg(target_os = "macos")]
pub fn forget_dock_window(window_label: &str) {
    if let Ok(mut projects) = DOCK_WINDOW_PROJECTS.lock() {
        projects.retain(|(label, _)| label != window_label);
    }
}

#[cfg(target_os = "macos")]
pub fn dock_project_action(action: &str) -> Option<DockProjectAction> {
    DOCK_RECENT_ACTIONS
        .lock()
        .ok()?
        .iter()
        .find(|(id, _)| id == action)
        .map(|(_, action)| action.clone())
}
#[derive(Clone, Debug, PartialEq, Eq, serde::Deserialize, Default)]
pub struct MenuLabels {
    #[serde(flatten)]
    values: BTreeMap<String, String>,
}
const MAX_NATIVE_MENU_LABELS: usize = 96;
impl MenuLabels {
    fn text<'a>(&'a self, key: &str, fallback: &'a str) -> &'a str {
        self.values.get(key).map(String::as_str).unwrap_or(fallback)
    }
}
fn valid_native_menu_labels(labels: &MenuLabels) -> bool {
    labels.values.len() <= MAX_NATIVE_MENU_LABELS
        && labels.values.values().all(|value| {
            !value.trim().is_empty()
                && value.chars().count() <= 120
                && !value.chars().any(char::is_control)
        })
}
fn action(
    app: &tauri::AppHandle,
    labels: &MenuLabels,
    id: &str,
    key: &str,
    fallback: &str,
    enabled: bool,
    shortcut: Option<&str>,
) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, labels.text(key, fallback), enabled, shortcut)
}
pub fn build(
    app: &tauri::AppHandle,
    labels: &MenuLabels,
    git_enabled: bool,
) -> tauri::Result<Menu<tauri::Wry>> {
    let name = app
        .config()
        .product_name
        .as_deref()
        .unwrap_or(&app.package_info().name);
    let file = Submenu::with_items(
        app,
        labels.text("file", "File"),
        true,
        &[
            &action(
                app,
                labels,
                "shell:welcome",
                "repositories",
                "Repositories",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:group-management",
                "manage_groups",
                "Manage groups",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:repositories",
                "open_repositories",
                "Open existing repository",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:open",
                "open_local",
                "Open local repository",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:clone",
                "clone",
                "Clone repository",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:init",
                "init",
                "Create local repository",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:scan",
                "scan",
                "Scan directory",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:group",
                "new_group",
                "New group",
                true,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "shell:edit-file",
                "edit_file",
                "Edit file",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:manual-diff",
                "manual_diff",
                "Manual text comparison",
                true,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "shell:settings",
                "settings",
                "Settings",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:restart",
                "restart",
                "Restart",
                true,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "shell:close-tab",
                "close_tab",
                "Close repository tab",
                git_enabled,
                None,
            )?,
        ],
    )?;
    let input = Submenu::with_items(
        app,
        labels.text("input", "Edit"),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(labels.text("undo", "Undo")))?,
            &PredefinedMenuItem::redo(app, Some(labels.text("redo", "Redo")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::select_all(app, Some(labels.text("select_all", "Select All")))?,
            &PredefinedMenuItem::cut(app, Some(labels.text("cut", "Cut")))?,
            &PredefinedMenuItem::copy(app, Some(labels.text("copy", "Copy")))?,
            &PredefinedMenuItem::paste(app, Some(labels.text("paste", "Paste")))?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        labels.text("view", "View"),
        true,
        &[
            &action(
                app,
                labels,
                "git:files",
                "files",
                "File status",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:history",
                "history",
                "History",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "shell:settings",
                "settings",
                "Settings",
                true,
                None,
            )?,
        ],
    )?;
    let git = Submenu::with_items(
        app,
        "Git",
        git_enabled,
        &[
            &action(
                app,
                labels,
                "git:refresh",
                "refresh",
                "Refresh",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:commit",
                "commit",
                "Commit",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(app, labels, "git:pull", "pull", "Pull", git_enabled, None)?,
            &action(app, labels, "git:push", "push", "Push", git_enabled, None)?,
            &action(
                app,
                labels,
                "git:fetch",
                "fetch",
                "Fetch",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:branch",
                "branch",
                "Branch",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:worktree",
                "worktree",
                "Worktree",
                git_enabled,
                None,
            )?,
            &action(app, labels, "git:tag", "tag", "Tag", git_enabled, None)?,
            &action(
                app,
                labels,
                "git:sync-tags",
                "sync_tags",
                "Sync tags",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:stash",
                "stash",
                "Stash",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:apply-stash",
                "apply_stash",
                "Apply previous stash",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:clear-stash",
                "clear_stash",
                "Clear all stashes",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:undo",
                "undo_commit",
                "Reset previous commit",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:reset",
                "reset",
                "Reset All",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:clear-tags",
                "clear_tags",
                "Clear all local tags",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:clear-branches",
                "clear_branches",
                "Delete other local branches",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:continue",
                "continue",
                "Continue current operation",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:skip",
                "skip",
                "Skip current commit",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:abort",
                "abort",
                "Abort current operation",
                git_enabled,
                None,
            )?,
            &Submenu::with_id_and_items(
                app,
                "git:conflicts",
                labels.text("conflicts", "Resolve conflicts"),
                false,
                &[
                    &action(
                        app,
                        labels,
                        "git:mark-resolved",
                        "mark_resolved",
                        "Mark resolved",
                        false,
                        None,
                    )?,
                    &action(
                        app,
                        labels,
                        "git:resolve-theirs",
                        "resolve_theirs",
                        "Use incoming side for all",
                        false,
                        None,
                    )?,
                    &action(
                        app,
                        labels,
                        "git:resolve-ours",
                        "resolve_ours",
                        "Use current side for all",
                        false,
                        None,
                    )?,
                    &action(
                        app,
                        labels,
                        "git:resolve-both",
                        "resolve_both",
                        "Keep both sides for all",
                        false,
                        None,
                    )?,
                ],
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:flow",
                "flow",
                "Git-flow",
                git_enabled,
                None,
            )?,
            &action(app, labels, "git:lfs", "lfs", "Git LFS", git_enabled, None)?,
            &action(
                app,
                labels,
                "git:repair",
                "repair",
                "Diagnosis and repair",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:rescue",
                "rescue",
                "Recover a commit",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:recover",
                "recover",
                "Restore original branch tip",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &action(
                app,
                labels,
                "git:command-history",
                "command_history",
                "Command history",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:git-settings",
                "git_settings",
                "Repository settings",
                git_enabled,
                None,
            )?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        labels.text("window", "Window"),
        true,
        &[
            &action(
                app,
                labels,
                "shell:new-window",
                "new_window",
                "New blank window",
                true,
                None,
            )?,
            &action(
                app,
                labels,
                "shell:hide",
                "hide_app",
                "Hide application",
                true,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::minimize(app, Some(labels.text("minimize", "Minimize")))?,
            &PredefinedMenuItem::fullscreen(app, Some(labels.text("fullscreen", "Fullscreen")))?,
            &action(
                app,
                labels,
                "shell:close-window",
                "close",
                "Close Window",
                true,
                None,
            )?,
        ],
    )?;
    let help = Submenu::with_items(
        app,
        labels.text("help", "Help"),
        true,
        &[
            &action(app, labels, "shell:about", "about", "About", true, None)?,
            &action(
                app,
                labels,
                "shell:update",
                "updates",
                "Check for updates",
                true,
                None,
            )?,
        ],
    )?;
    #[cfg(target_os = "macos")]
    {
        let application = Submenu::with_items(
            app,
            name,
            true,
            &[
                &PredefinedMenuItem::about(
                    app,
                    Some(labels.text("about", "About")),
                    Some(AboutMetadata {
                        name: Some(name.to_owned()),
                        version: Some(app.package_info().version.to_string()),
                        ..Default::default()
                    }),
                )?,
                &action(
                    app,
                    labels,
                    "shell:welcome",
                    "repositories",
                    "Home",
                    true,
                    None,
                )?,
                &action(
                    app,
                    labels,
                    "shell:restart",
                    "restart",
                    "Restart",
                    true,
                    None,
                )?,
                &action(
                    app,
                    labels,
                    "shell:settings",
                    "settings",
                    "Settings",
                    true,
                    None,
                )?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, Some(labels.text("hide", "Hide")))?,
                &PredefinedMenuItem::hide_others(
                    app,
                    Some(labels.text("hide_others", "Hide Others")),
                )?,
                &PredefinedMenuItem::separator(app)?,
                &action(
                    app,
                    labels,
                    "shell:quit",
                    "quit",
                    "Quit",
                    true,
                    Some("CmdOrCtrl+Q"),
                )?,
            ],
        )?;
        Menu::with_items(
            app,
            &[&application, &file, &input, &view, &git, &window, &help],
        )
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (name, AboutMetadata::default());
        Menu::with_items(app, &[&file, &input, &view, &git, &window, &help])
    }
}
#[tauri::command]
pub fn sync_native_menu(
    app: tauri::AppHandle,
    labels: MenuLabels,
    git_enabled: Option<bool>,
    enabled: Option<BTreeMap<String, bool>>,
) -> Result<(), String> {
    if !valid_native_menu_labels(&labels) {
        return Err("Invalid native menu label".into());
    }
    let enabled = enabled.unwrap_or_default();
    if enabled.len() > 32
        || enabled.keys().any(|key| {
            (!key.starts_with("git:")
                && !matches!(key.as_str(), "shell:worktree" | "shell:close-tab"))
                || key.len() > 64
        })
    {
        return Err("Invalid native menu state".into());
    }
    let menu = build(&app, &labels, git_enabled.unwrap_or(false)).map_err(|e| e.to_string())?;
    fn update(
        items: Vec<tauri::menu::MenuItemKind<tauri::Wry>>,
        enabled: &BTreeMap<String, bool>,
    ) -> tauri::Result<()> {
        for item in items {
            match item {
                tauri::menu::MenuItemKind::MenuItem(item) => {
                    if let Some(value) = enabled.get(item.id().as_ref()) {
                        item.set_enabled(*value)?;
                    }
                }
                tauri::menu::MenuItemKind::Submenu(item) => {
                    if let Some(value) = enabled.get(item.id().as_ref()) {
                        item.set_enabled(*value)?;
                    }
                    update(item.items()?, enabled)?;
                }
                _ => {}
            }
        }
        Ok(())
    }
    update(menu.items().map_err(|e| e.to_string())?, &enabled).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os = "macos")]
mod macos_dock {
    use super::{
        dock_menu_title, DockOpenedProject, DockProjectAction, DockRecentProject, MenuLabels,
        DOCK_RECENT_ACTIONS, MAX_DOCK_ACTIONS,
    };
    use objc2::{
        rc::Retained,
        runtime::{AnyClass, AnyObject, ClassBuilder, Sel},
        sel, MainThreadMarker,
    };
    use objc2_app_kit::{NSApplication, NSMenu};
    use objc2_foundation::NSString;
    use std::{cell::RefCell, sync::mpsc};

    thread_local! {
        static DOCK_MENU: RefCell<Option<muda::Submenu>> = const { RefCell::new(None) };
    }

    pub(super) struct Labels {
        pub opened_label: String,
        pub recent_label: String,
        pub new_window_label: String,
        pub fullscreen_label: String,
        pub restart_label: String,
        pub empty_label: String,
        pub file_tools: MenuLabels,
    }

    fn make_menu(
        labels: &Labels,
        opened: &[DockOpenedProject],
        recent: &[DockRecentProject],
    ) -> Result<(muda::Submenu, Vec<(String, DockProjectAction)>), String> {
        use muda::{ContextMenu, IsMenuItem, MenuItem, PredefinedMenuItem, Submenu};

        let mut actions = Vec::with_capacity(opened.len() + recent.len());
        let mut rows = Vec::with_capacity(opened.len() + recent.len());
        let mut tooltips = Vec::with_capacity(opened.len() + recent.len());
        let opened_rows = opened
            .iter()
            .map(|entry| {
                let id = format!("dock:project:{}", uuid::Uuid::new_v4());
                actions.push((
                    id.clone(),
                    DockProjectAction {
                        root: entry.project.root.clone(),
                        window_label: Some(entry.window_label.clone()),
                    },
                ));
                tooltips.push(entry.project.name.clone());
                MenuItem::with_id(id, dock_menu_title(&entry.project.name), true, None)
            })
            .collect::<Vec<_>>();
        let recent_rows = recent
            .iter()
            .map(|project| {
                let id = format!("dock:project:{}", uuid::Uuid::new_v4());
                actions.push((
                    id.clone(),
                    DockProjectAction {
                        root: project.root.clone(),
                        window_label: None,
                    },
                ));
                tooltips.push(project.name.clone());
                MenuItem::with_id(id, dock_menu_title(&project.name), true, None)
            })
            .collect::<Vec<_>>();
        rows.extend(opened_rows);
        rows.extend(recent_rows);

        let opened_heading = PredefinedMenuItem::section_header(&labels.opened_label);
        let recent_heading = PredefinedMenuItem::section_header(&labels.recent_label);
        let empty_item = MenuItem::with_id("dock:recent:empty", &labels.empty_label, false, None);
        let separator = PredefinedMenuItem::separator();
        let new_window = MenuItem::with_id("dock:new-window", &labels.new_window_label, true, None);
        let edit_file = MenuItem::with_id(
            "dock:edit-file",
            labels.file_tools.text("edit_file", "Edit file"),
            true,
            None,
        );
        let manual_diff = MenuItem::with_id(
            "dock:manual-diff",
            labels
                .file_tools
                .text("manual_diff", "Manual text comparison"),
            true,
            None,
        );
        let fullscreen = MenuItem::with_id("dock:fullscreen", &labels.fullscreen_label, true, None);
        let restart = MenuItem::with_id("dock:restart", &labels.restart_label, true, None);
        let mut items: Vec<&dyn IsMenuItem> = Vec::with_capacity(rows.len() + 9);
        let mut tooltip_rows = Vec::with_capacity(tooltips.len());
        let mut item_index = 0;
        let opened_count = opened.len().min(rows.len());
        if opened_count > 0 {
            items.push(&opened_heading);
            item_index += 1;
            for (index, row) in rows.iter().take(opened_count).enumerate() {
                items.push(row);
                tooltip_rows.push((item_index, tooltips[index].clone()));
                item_index += 1;
            }
        }
        items.push(&recent_heading);
        item_index += 1;
        if recent.is_empty() {
            items.push(&empty_item);
        } else {
            for (index, row) in rows.iter().skip(opened_count).enumerate() {
                items.push(row);
                tooltip_rows.push((item_index, tooltips[opened_count + index].clone()));
                item_index += 1;
            }
        }
        items.push(&separator);
        items.push(&new_window);
        items.push(&edit_file);
        items.push(&manual_diff);
        items.push(&fullscreen);
        items.push(&restart);

        // Returning this submenu's NSMenu directly flattens its rows into the Dock menu.
        let menu = Submenu::with_id_and_items("dock:flat", "Dock menu", true, &items)
            .map_err(|error| error.to_string())?;

        // NSMenuItem tooltips preserve each complete project name while its row stays short.
        let raw_menu = ContextMenu::ns_menu(&menu);
        // SAFETY: Muda owns this live NSMenu for at least as long as `menu` remains in DOCK_MENU.
        let native_menu = unsafe { &*(raw_menu.cast::<NSMenu>()) };
        for (index, name) in tooltip_rows {
            if let Some(item) = native_menu.itemAtIndex(index as _) {
                let tooltip = NSString::from_str(&name);
                item.setToolTip(Some(&tooltip));
            }
        }
        Ok((menu, actions))
    }

    fn replace_menu(
        labels: &Labels,
        opened: Vec<DockOpenedProject>,
        recent: Vec<DockRecentProject>,
    ) -> Result<(), String> {
        let (menu, actions) = make_menu(labels, &opened, &recent)?;
        {
            let mut recent_actions = DOCK_RECENT_ACTIONS
                .lock()
                .map_err(|error| error.to_string())?;
            for action in actions {
                recent_actions.retain(|(id, _)| id != &action.0);
                recent_actions.push_back(action);
            }
            while recent_actions.len() > MAX_DOCK_ACTIONS {
                recent_actions.pop_front();
            }
        }
        DOCK_MENU.with(|current| *current.borrow_mut() = Some(menu));
        Ok(())
    }

    unsafe extern "C-unwind" fn application_dock_menu(
        _this: &AnyObject,
        _selector: Sel,
        _application: &NSApplication,
    ) -> *mut NSMenu {
        DOCK_MENU.with(|current| {
            let current = current.borrow();
            let Some(menu) = current.as_ref() else {
                return std::ptr::null_mut();
            };
            let raw_menu = muda::ContextMenu::ns_menu(menu).cast::<NSMenu>();
            // SAFETY: Muda owns this live NSMenu. Retain it for the Objective-C return convention,
            // then autorelease the +1 so AppKit can retain it while presenting the Dock menu.
            let Some(retained) = (unsafe { Retained::retain(raw_menu) }) else {
                return std::ptr::null_mut();
            };
            Retained::autorelease_return(retained)
        })
    }

    fn install_delegate_method() -> Result<(), String> {
        let main_thread = MainThreadMarker::new()
            .ok_or_else(|| "Dock menu setup must run on the macOS main thread".to_owned())?;
        let application = NSApplication::sharedApplication(main_thread);
        let delegate = application
            .delegate()
            .ok_or_else(|| "The macOS application delegate is unavailable".to_owned())?;
        let delegate_object = unsafe {
            // SAFETY: ProtocolObject is repr(C) with its Objective-C object at offset zero.
            &*(Retained::as_ptr(&delegate).cast::<AnyObject>())
        };
        let current_class = delegate_object.class();
        let name = c"GitGTDockMenuApplicationDelegate";
        let dock_class = if let Some(class) = AnyClass::get(name) {
            class
        } else {
            let mut builder = ClassBuilder::new(name, current_class)
                .ok_or_else(|| "Could not create the macOS Dock menu delegate".to_owned())?;
            unsafe {
                builder.add_method(
                    sel!(applicationDockMenu:),
                    application_dock_menu as unsafe extern "C-unwind" fn(_, _, _) -> _,
                );
            }
            builder.register()
        };
        if !std::ptr::eq(current_class, dock_class) {
            if current_class.instance_size() != dock_class.instance_size() {
                return Err("The macOS Dock menu delegate layout changed unexpectedly".into());
            }
            // SAFETY: The subclass inherits the exact existing Tao delegate layout and adds no ivars.
            unsafe { AnyObject::set_class(delegate_object, dock_class) };
        }
        Ok(())
    }

    pub(super) fn initialize(
        labels: &Labels,
        opened: Vec<DockOpenedProject>,
        recent: Vec<DockRecentProject>,
    ) -> Result<(), String> {
        replace_menu(labels, opened, recent)?;
        install_delegate_method()
    }

    pub(super) fn sync(
        app: &tauri::AppHandle,
        labels: Labels,
        opened: Vec<DockOpenedProject>,
        recent: Vec<DockRecentProject>,
    ) -> Result<(), String> {
        let (sender, receiver) = mpsc::channel();
        app.run_on_main_thread(move || {
            let result = replace_menu(&labels, opened, recent);
            let _ = sender.send(result);
        })
        .map_err(|error| error.to_string())?;
        receiver.recv().map_err(|error| error.to_string())?
    }
}

pub fn initialize_dock_menu(app: &tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        macos_dock::initialize(
            &macos_dock::Labels {
                opened_label: "Opened".into(),
                recent_label: "Recently opened".into(),
                new_window_label: "New Window".into(),
                fullscreen_label: "Enter/Exit Full Screen".into(),
                restart_label: "Restart".into(),
                empty_label: "No recent repositories".into(),
                file_tools: MenuLabels::default(),
            },
            Vec::new(),
            Vec::new(),
        )
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(())
    }
}

#[tauri::command]
pub fn sync_dock_recent_projects(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    active_root: Option<String>,
    active_name: Option<String>,
    opened_label: String,
    recent_label: String,
    new_window_label: String,
    fullscreen_label: String,
    restart_label: String,
    empty_label: String,
    file_tool_labels: Option<MenuLabels>,
    menu_bar_labels: Option<MenuLabels>,
) -> Result<(), String> {
    if [
        &opened_label,
        &recent_label,
        &new_window_label,
        &fullscreen_label,
        &restart_label,
        &empty_label,
    ]
    .iter()
    .any(|label| !valid_menu_text(label, 120))
    {
        return Err("Invalid Dock menu label".into());
    }
    if [menu_bar_labels.as_ref(), file_tool_labels.as_ref()]
        .into_iter()
        .flatten()
        .any(|labels| !valid_native_menu_labels(labels))
    {
        return Err("Invalid menu bar label".into());
    }
    #[cfg(target_os = "macos")]
    {
        let project = if let Some(root) = active_root {
            if root.len() > 4096
                || root.chars().any(char::is_control)
                || !Path::new(&root).is_absolute()
            {
                return Err("Invalid Dock project path".into());
            }
            let fallback = Path::new(&root)
                .file_name()
                .and_then(|name| name.to_str())
                .filter(|name| !name.is_empty())
                .unwrap_or(&root);
            let name = active_name
                .as_deref()
                .filter(|name| valid_menu_text(name, 4096))
                .unwrap_or(fallback);
            Some(DockRecentProject {
                name: name.to_owned(),
                root,
            })
        } else {
            None
        };
        set_dock_window_project(window.label(), project)?;
        let opened_projects = dock_open_projects()?;
        let preferences = crate::preferences::load_preferences(app.clone())?;
        let (opened, recent) = dock_projects_from_preferences(&preferences, &opened_projects);
        let dock_result = macos_dock::sync(
            &app,
            macos_dock::Labels {
                opened_label,
                recent_label,
                new_window_label,
                fullscreen_label,
                restart_label,
                empty_label,
                file_tools: file_tool_labels.unwrap_or_default(),
            },
            opened,
            recent,
        );
        let status_result = status_menu::sync(&app, preferences, menu_bar_labels);
        dock_result.and(status_result)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (
            app,
            window,
            active_root,
            active_name,
            opened_label,
            recent_label,
            new_window_label,
            fullscreen_label,
            restart_label,
            empty_label,
            file_tool_labels,
            menu_bar_labels,
        );
        Ok(())
    }
}

#[cfg(test)]
mod native_menu_label_tests {
    use super::{valid_native_menu_labels, MenuLabels, MAX_NATIVE_MENU_LABELS};
    use std::collections::BTreeMap;

    #[test]
    fn accepts_the_combined_git_and_application_menu_label_set() {
        let labels = MenuLabels {
            values: (0..65)
                .map(|index| (format!("label-{index}"), format!("Label {index}")))
                .collect(),
        };
        assert!(valid_native_menu_labels(&labels));
    }

    #[test]
    fn keeps_the_label_count_and_text_bounds() {
        let too_many = MenuLabels {
            values: (0..=MAX_NATIVE_MENU_LABELS)
                .map(|index| (format!("label-{index}"), format!("Label {index}")))
                .collect(),
        };
        assert!(!valid_native_menu_labels(&too_many));

        for value in [" ".to_owned(), "a".repeat(121), "bad\nlabel".to_owned()] {
            let invalid = MenuLabels {
                values: BTreeMap::from([(String::from("label"), value)]),
            };
            assert!(!valid_native_menu_labels(&invalid));
        }
    }
}

#[cfg(test)]
mod dock_menu_tests {
    use super::{
        dock_display_name, dock_menu_title, dock_projects_from_preferences, DockOpenedProject,
        DockRecentProject, MAX_DOCK_OPEN, MAX_DOCK_RECENTS,
    };
    use serde_json::json;

    #[cfg(unix)]
    fn root(index: usize) -> String {
        format!("/projects/{index}")
    }

    #[cfg(target_os = "windows")]
    fn root(index: usize) -> String {
        format!(r"C:\projects\{index}")
    }

    #[test]
    fn dock_menu_separates_open_projects_and_shows_ten_newest_unique_recents() {
        let mut rows: Vec<_> = (0..15)
            .map(|index| {
                json!({
                    "root": root(index),
                    "name": format!("Project {index}"),
                    "openedAt": index as u64,
                })
            })
            .collect();
        rows.push(json!({"root": root(14), "name": "Duplicate", "openedAt": 99}));
        let opened_projects = [
            DockOpenedProject {
                window_label: "main".into(),
                project: DockRecentProject {
                    root: root(14),
                    name: "Open project".into(),
                },
            },
            DockOpenedProject {
                window_label: "repo-2".into(),
                project: DockRecentProject {
                    root: root(14),
                    name: "Duplicate open project".into(),
                },
            },
            DockOpenedProject {
                window_label: "repo-3".into(),
                project: DockRecentProject {
                    root: root(13),
                    name: "Another open project".into(),
                },
            },
        ];
        let (opened, projects) = dock_projects_from_preferences(
            &json!({
                "workspace": {
                    "tabs": [
                        {"root": root(1), "name": "Inactive tab"}
                    ],
                    "recent": rows
                }
            }),
            &opened_projects,
        );

        assert_eq!(opened.len(), 2);
        assert_eq!(opened[0].project.name, "Open project");
        assert_eq!(opened[0].window_label, "main");
        assert_eq!(opened[1].project.name, "Another open project");
        assert_eq!(projects.len(), MAX_DOCK_RECENTS);
        assert_eq!(projects[0].name, "Project 12");
        assert_eq!(projects[9].name, "Project 3");
        assert_eq!(
            projects
                .iter()
                .map(|item| &item.root)
                .collect::<std::collections::HashSet<_>>()
                .len(),
            MAX_DOCK_RECENTS
        );
    }

    #[test]
    fn dock_open_project_list_respects_the_workspace_tab_limit() {
        let opened_projects: Vec<_> = (0..MAX_DOCK_OPEN + 5)
            .map(|index| DockOpenedProject {
                window_label: format!("window-{index}"),
                project: DockRecentProject {
                    root: root(index),
                    name: format!("Project {index}"),
                },
            })
            .collect();
        let (opened, recent) = dock_projects_from_preferences(
            &json!({
                "workspace": { "tabs": [{"root": root(99), "name": "Inactive tab"}], "recent": [] }
            }),
            &opened_projects,
        );

        assert_eq!(opened.len(), MAX_DOCK_OPEN);
        assert!(recent.is_empty());
    }

    #[test]
    fn dock_titles_preserve_literal_ampersands_at_the_display_boundary() {
        for (name, encoded) in [
            ("GitGT", "GitGT"),
            ("R&D", "R&&D"),
            ("&A&&B&", "&&A&&&&B&&"),
            ("中文&示例", "中文&&示例"),
        ] {
            assert_eq!(dock_menu_title(name), encoded);
        }
        let prefix = "a".repeat(34);
        assert_eq!(
            dock_menu_title(&format!("{prefix}&b")),
            format!("{prefix}&&b")
        );
        assert_eq!(
            dock_menu_title(&format!("{prefix}&bc")),
            format!("{prefix}&&…")
        );
        assert_eq!(
            dock_menu_title(&format!("{prefix}b&c")),
            format!("{prefix}b…")
        );
    }

    #[test]
    fn dock_recent_names_truncate_by_display_width_but_keep_the_full_short_name() {
        assert_eq!(dock_display_name("GitGT demo"), "GitGT demo");
        let long = "项目名称非常长的测试仓库名称用于验证原生 Dock 菜单的宽度限制";
        let shown = dock_display_name(long);
        assert!(shown.ends_with('…'));
        assert!(shown.chars().count() < long.chars().count());
        assert!(
            shown
                .chars()
                .map(|value| if value.is_ascii() { 1 } else { 2 })
                .sum::<usize>()
                <= 36
        );
    }
}
