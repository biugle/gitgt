//! One native macOS status item, driven by saved preferences and workspace events.
use super::{
    dock_open_projects, dock_project_from_row, DockOpenedProject, DockRecentProject, MenuLabels,
};
use crate::{
    commands::project_tools,
    error::{AppError, AppResult},
    state::AppState,
    window_activation,
};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{cell::RefCell, collections::HashSet, path::Path, sync::mpsc};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{TrayIcon, TrayIconBuilder},
    AppHandle, Manager,
};

const STATUS_ID: &str = "gitgt-menu-bar";
const ICON_SIZE: u32 = 36;
const ICONS: &[(&str, &[u8])] = &[
    ("logo", include_bytes!("../../icons/menu-bar/logo.png")),
    ("dog", include_bytes!("../../icons/menu-bar/dog.png")),
    ("cat", include_bytes!("../../icons/menu-bar/cat.png")),
    ("rabbit", include_bytes!("../../icons/menu-bar/rabbit.png")),
    ("tiger", include_bytes!("../../icons/menu-bar/tiger.png")),
    ("snake", include_bytes!("../../icons/menu-bar/snake.png")),
    ("dragon", include_bytes!("../../icons/menu-bar/dragon.png")),
    ("chick", include_bytes!("../../icons/menu-bar/chick.png")),
    ("duck", include_bytes!("../../icons/menu-bar/duck.png")),
    ("pig", include_bytes!("../../icons/menu-bar/pig.png")),
];

fn icon_asset(id: &str) -> (&'static str, &'static [u8]) {
    ICONS
        .iter()
        .find(|(key, _)| *key == id)
        .copied()
        .unwrap_or(ICONS[0])
}

fn icon_image(bytes: &[u8]) -> tauri::Result<Image<'static>> {
    let invalid = || std::io::Error::other("Invalid menu bar template icon");
    let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
        .read_info()
        .map_err(std::io::Error::other)?;
    let length = (ICON_SIZE * ICON_SIZE * 4) as usize;
    if reader.output_buffer_size() != Some(length) {
        return Err(invalid().into());
    }
    let mut rgba = vec![0; length];
    let info = reader
        .next_frame(&mut rgba)
        .map_err(std::io::Error::other)?;
    if (info.width, info.height, info.color_type, info.bit_depth)
        != (
            ICON_SIZE,
            ICON_SIZE,
            png::ColorType::Rgba,
            png::BitDepth::Eight,
        )
    {
        return Err(invalid().into());
    }
    if rgba
        .chunks_exact(4)
        .any(|pixel| pixel[3] != 0 && (pixel[0] != pixel[1] || pixel[1] != pixel[2]))
    {
        return Err(invalid().into());
    }
    Ok(Image::new_owned(rgba, ICON_SIZE, ICON_SIZE))
}

fn workspace_projects(
    preferences: &Value,
    opened: &[DockOpenedProject],
    preferred_window: Option<&str>,
) -> Vec<DockRecentProject> {
    let mut projects = Vec::new();
    let mut seen = HashSet::new();
    let mut insert = |project: DockRecentProject| {
        if seen.insert(project.root.clone()) {
            projects.push(project);
        }
    };
    // A project active in several windows is represented once. Focused / last-active
    // ownership wins; then use the other active windows in reverse activation order.
    let mut active: Vec<_> = opened.iter().rev().collect();
    active.sort_by_key(|entry| Some(entry.window_label.as_str()) != preferred_window);
    for entry in active {
        insert(entry.project.clone());
    }

    let workspace = &preferences["workspace"];
    let mut recent: Vec<_> = workspace["recent"]
        .as_array()
        .into_iter()
        .flatten()
        .take(100)
        .collect();
    recent.sort_by_key(|row| std::cmp::Reverse(row["openedAt"].as_u64().unwrap_or(0)));
    let tabs: Vec<_> = workspace["tabs"]
        .as_array()
        .into_iter()
        .flatten()
        .take(64)
        .filter_map(dock_project_from_row)
        .collect();
    let tab_roots: HashSet<_> = tabs.iter().map(|project| project.root.as_str()).collect();
    // Open tabs come before closed recents, with recency retained inside each section.
    for row in &recent {
        if let Some(project) = dock_project_from_row(row) {
            if tab_roots.contains(project.root.as_str()) {
                insert(project);
            }
        }
    }
    for project in &tabs {
        insert(project.clone());
    }
    for row in recent {
        if let Some(project) = dock_project_from_row(row) {
            insert(project);
        }
    }
    projects
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Snapshot {
    icon: &'static str,
    labels: MenuLabels,
    projects: Vec<DockRecentProject>,
    ai: bool,
}

struct Installed {
    tray: TrayIcon,
    snapshot: Snapshot,
}

thread_local! {
    static INSTALLED: RefCell<Option<Installed>> = const { RefCell::new(None) };
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ProjectAction {
    Open,
    Terminal,
    Folder,
    Ai,
}

impl ProjectAction {
    fn id(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Terminal => "terminal",
            Self::Folder => "folder",
            Self::Ai => "ai",
        }
    }
    fn from_id(id: &str) -> Option<Self> {
        [Self::Open, Self::Terminal, Self::Folder, Self::Ai]
            .into_iter()
            .find(|action| action.id() == id)
    }
    fn label(self, labels: &MenuLabels) -> &str {
        match self {
            Self::Open => labels.text("open_project", "Open project"),
            Self::Terminal => labels.text("open_terminal", "Open project terminal"),
            Self::Folder => labels.text("open_folder", "Open project folder"),
            Self::Ai => labels.text("open_ai", "Open project AI Agent"),
        }
    }
}

fn project_key(root: &str) -> String {
    format!("{:x}", Sha256::digest(root.as_bytes()))
}

fn project_menu(
    app: &AppHandle,
    snapshot: &Snapshot,
    action: ProjectAction,
) -> tauri::Result<Submenu<tauri::Wry>> {
    let submenu = Submenu::with_id(
        app,
        format!("status:submenu:{}", action.id()),
        action.label(&snapshot.labels),
        !snapshot.projects.is_empty(),
    )?;
    for project in &snapshot.projects {
        let same_name = snapshot
            .projects
            .iter()
            .any(|other| other.root != project.root && other.name == project.name);
        let title = if same_name {
            format!("{} · {}", project.name, project.root)
        } else {
            project.name.clone()
        };
        // Muda treats ampersands as mnemonics. Keep the untruncated name and
        // distinguish projects with the same name by their actual paths.
        let row = MenuItem::with_id(
            app,
            format!(
                "status:project:{}:{}",
                action.id(),
                project_key(&project.root)
            ),
            title.replace('&', "&&"),
            true,
            None::<&str>,
        )?;
        submenu.append(&row)?;
    }
    Ok(submenu)
}

fn make_menu(app: &AppHandle, snapshot: &Snapshot) -> tauri::Result<Menu<tauri::Wry>> {
    let labels = &snapshot.labels;
    let item = |id, key, fallback| super::action(app, labels, id, key, fallback, true, None);
    let menu = Menu::with_items(
        app,
        &[
            &item("status:show", "show", "Show GitGT")?,
            &item("status:new-window", "new_window", "New Window")?,
            &item("status:clone", "clone", "Clone repository…")?,
            &item("status:open", "open_local", "Open local repository…")?,
            &PredefinedMenuItem::separator(app)?,
            &project_menu(app, snapshot, ProjectAction::Open)?,
            &project_menu(app, snapshot, ProjectAction::Terminal)?,
            &project_menu(app, snapshot, ProjectAction::Folder)?,
            &PredefinedMenuItem::separator(app)?,
            &item("status:edit-file", "edit_file", "Edit file")?,
            &item(
                "status:manual-diff",
                "manual_diff",
                "Manual text comparison",
            )?,
            &PredefinedMenuItem::separator(app)?,
            &item("status:settings", "settings", "Settings…")?,
            &item("status:restart", "restart", "Restart")?,
            &item("status:fullscreen", "fullscreen", "Enter/Exit Full Screen")?,
            &item("status:update", "update", "Check for Updates…")?,
            &PredefinedMenuItem::separator(app)?,
            &item("status:quit", "quit", "Quit GitGT")?,
        ],
    )?;
    if snapshot.ai {
        menu.insert(&project_menu(app, snapshot, ProjectAction::Ai)?, 8)?;
    }
    Ok(menu)
}

fn remove(app: &AppHandle) {
    INSTALLED.with(|current| {
        if current.borrow_mut().take().is_some() {
            drop(app.remove_tray_by_id(STATUS_ID));
        }
    });
}

fn sync_on_main(
    app: &AppHandle,
    preferences: &Value,
    labels: Option<MenuLabels>,
) -> Result<(), String> {
    if preferences["menuBarEnabled"] != true {
        remove(app);
        return Ok(());
    }

    let labels = labels.or_else(|| {
        INSTALLED.with(|current| {
            current
                .borrow()
                .as_ref()
                .map(|installed| installed.snapshot.labels.clone())
        })
    });
    let Some(labels) = labels else { return Ok(()) };
    let (icon, bytes) = icon_asset(preferences["menuBarIcon"].as_str().unwrap_or("logo"));
    let preferred = window_activation::preferred_window(app);
    let preferred_label = preferred.as_ref().map(|window| window.label());
    let snapshot = Snapshot {
        projects: workspace_projects(preferences, &dock_open_projects()?, preferred_label),
        labels,
        icon,
        ai: crate::commands::ai::status_available(&preferences["ai"]),
    };
    INSTALLED
        .with(|current| -> tauri::Result<()> {
            let mut current = current.borrow_mut();
            if let Some(installed) = current.as_mut() {
                if installed.snapshot.icon != snapshot.icon {
                    let image = icon_image(bytes)?;
                    installed
                        .tray
                        .set_icon_with_as_template(Some(image), true)?;
                    installed.snapshot.icon = snapshot.icon;
                }
                if installed.snapshot.projects != snapshot.projects
                    || installed.snapshot.labels != snapshot.labels
                    || installed.snapshot.ai != snapshot.ai
                {
                    installed.tray.set_menu(Some(make_menu(app, &snapshot)?))?;
                    installed.snapshot = snapshot;
                }
            } else {
                let menu = make_menu(app, &snapshot)?;
                let image = icon_image(bytes)?;
                let tray = TrayIconBuilder::with_id(STATUS_ID)
                    .icon(image)
                    .icon_as_template(true)
                    .tooltip(app.package_info().name.clone())
                    .menu(&menu)
                    .show_menu_on_left_click(true)
                    .build(app)?;
                *current = Some(Installed { tray, snapshot });
            }
            Ok(())
        })
        .map_err(|error| error.to_string())
}

pub(crate) fn sync(
    app: &AppHandle,
    preferences: Value,
    labels: Option<MenuLabels>,
) -> Result<(), String> {
    let (sender, receiver) = mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let result = sync_on_main(&handle, &preferences, labels);
        let _ = sender.send(result);
    })
    .map_err(|error| error.to_string())?;
    receiver.recv().map_err(|error| error.to_string())?
}

pub(crate) fn refresh(app: &AppHandle) {
    let labels = INSTALLED.with(|current| {
        current
            .borrow()
            .as_ref()
            .map(|installed| installed.snapshot.labels.clone())
    });
    if let Some(labels) = labels {
        if let Ok(preferences) = crate::preferences::load_preferences(app.clone()) {
            if let Err(error) = sync_on_main(app, &preferences, Some(labels)) {
                eprintln!("Could not refresh the menu bar: {error}");
            }
        }
    }
}

fn report_error(app: &AppHandle, error: AppError) {
    if let Some(window) = window_activation::preferred_window(app) {
        let _ = window_activation::activate(app, window.label());
        window_activation::emit_to_window(
            &window,
            "shell-menu",
            serde_json::json!({ "error": error }),
        );
    }
}

fn dispatch_project(app: &AppHandle, action: ProjectAction, project: DockRecentProject) {
    let root = project.root;
    if matches!(action, ProjectAction::Open | ProjectAction::Ai) {
        let active = dock_open_projects().unwrap_or_default();
        let known = crate::preferences::load_preferences(app.clone()).is_ok_and(|prefs| {
            (action != ProjectAction::Ai || crate::commands::ai::status_available(&prefs["ai"]))
                && workspace_projects(&prefs, &active, None)
                    .iter()
                    .any(|project| project.root == root)
        });
        if !known {
            report_error(app, AppError::c("workspace.notAuthorized"));
            return;
        }
        let preferred = window_activation::preferred_window(app);
        let event = if action == ProjectAction::Ai {
            "shell-open-ai"
        } else {
            "shell-open-recent"
        };
        let active_window = active
            .iter()
            .find(|entry| {
                entry.project.root == root
                    && preferred
                        .as_ref()
                        .is_some_and(|window| window.label() == entry.window_label)
            })
            .or_else(|| active.iter().rev().find(|entry| entry.project.root == root));
        if let Some(window) =
            active_window.and_then(|entry| app.get_webview_window(&entry.window_label))
        {
            let _ = window_activation::activate(app, window.label());
            // The owning window can be showing Settings or Welcome even
            // while it has a current project. Use the existing open route.
            window_activation::emit_to_window(&window, event, root);
        } else {
            let owners = app.state::<AppState>().project_tab_windows(&root);
            let window = preferred
                .as_ref()
                .filter(|window| owners.iter().any(|owner| owner == window.label()))
                .cloned()
                .or_else(|| {
                    owners
                        .iter()
                        .find_map(|owner| app.get_webview_window(owner))
                })
                .or(preferred);
            if let Some(window) = window {
                let _ = window_activation::activate(app, window.label());
                window_activation::emit_to_window(&window, event, root);
            }
        }
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Only a user-selected, still-known native menu entry can invoke these tools.
        // Recheck the bounded workspace on invocation, outside the UI thread.
        let result: AppResult<()> = (|| {
            let preferences =
                crate::preferences::load_preferences(app.clone()).map_err(AppError::new)?;
            let opened = dock_open_projects().map_err(AppError::new)?;
            if !workspace_projects(&preferences, &opened, None)
                .iter()
                .any(|project| project.root == root)
            {
                return Err(AppError::c("workspace.notAuthorized"));
            }
            let path = crate::paths::canon(Path::new(&root))
                .map_err(|error| AppError::io(Path::new(&root), error))?;
            if !path.is_dir() {
                return Err(AppError::c("fs.notAFolder"));
            }
            match action {
                ProjectAction::Terminal => project_tools::open_terminal(&path),
                ProjectAction::Folder => project_tools::open_directory(&path),
                ProjectAction::Open | ProjectAction::Ai => unreachable!(),
            }
        })();
        if let Err(error) = result {
            report_error(&app, error);
        }
    });
}

pub(crate) fn handle_event(app: &AppHandle, id: &str) -> bool {
    if !id.starts_with("status:") {
        return false;
    }
    if app.state::<AppState>().updates.is_installing() {
        return true;
    }
    if !INSTALLED.with(|current| current.borrow().is_some()) {
        return true;
    }
    if let Some(value) = id.strip_prefix("status:project:") {
        if let Some((kind, key)) = value.split_once(':') {
            if let Some(action) = ProjectAction::from_id(kind) {
                let entry = INSTALLED.with(|current| {
                    current
                        .borrow()
                        .as_ref()?
                        .snapshot
                        .projects
                        .iter()
                        .find(|project| project_key(&project.root) == key)
                        .cloned()
                });
                if let Some(entry) = entry {
                    dispatch_project(app, action, entry);
                }
            }
        }
        return true;
    }
    match id {
        "status:show" => {
            let _ = window_activation::activate(app, "main");
        }
        "status:new-window" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) =
                    crate::shell_windows::shell_new_window(app.clone(), None, None).await
                {
                    report_error(&app, AppError::new(error));
                }
            });
        }
        "status:settings" | "status:update" | "status:clone" | "status:open" | "status:restart"
        | "status:fullscreen" | "status:edit-file" | "status:manual-diff" => {
            if let Some(window) = window_activation::preferred_window(app) {
                let _ = window_activation::activate(app, window.label());
                window_activation::emit_to_window(
                    &window,
                    "shell-menu",
                    id.replacen("status:", "shell:", 1),
                );
            }
        }
        "status:quit" => crate::close_all_app_windows(app),
        _ => {}
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn all_project_menus_share_deduplicated_open_then_recent_order() {
        let preferences = json!({"workspace":{"tabs":[{"root":"/old"},{"root":"/active"},{"root":"/tab-only"}],
            "recent":[{"root":"/new","openedAt":30},{"root":"/old","openedAt":10},{"root":"/active","openedAt":20},{"root":"/new","openedAt":5},{"root":"relative"}]}});
        let make = |label: &str, root: &str| DockOpenedProject {
            window_label: label.into(),
            project: DockRecentProject {
                root: root.into(),
                name: root.into(),
            },
        };
        let entries = workspace_projects(
            &preferences,
            &[
                make("first", "/active"),
                make("second", "/active"),
                make("third", "/other"),
            ],
            Some("first"),
        );
        assert_eq!(
            entries
                .iter()
                .map(|project| project.root.as_str())
                .collect::<Vec<_>>(),
            ["/active", "/other", "/old", "/tab-only", "/new"]
        );
    }

    #[test]
    fn all_icon_presets_share_the_registry_and_have_valid_template_images() {
        let registry: Value =
            serde_json::from_str(include_str!("../../../src/shared/menu-bar-icons.json")).unwrap();
        let ids = registry
            .as_array()
            .unwrap()
            .iter()
            .map(|value| value["id"].as_str().unwrap())
            .collect::<Vec<_>>();
        assert_eq!(ids, ICONS.iter().map(|(id, _)| *id).collect::<Vec<_>>());
        for (_, bytes) in ICONS {
            let image = icon_image(bytes).unwrap();
            assert_eq!((image.width(), image.height()), (36, 36));
        }
        assert_eq!(icon_asset("future-icon").0, "logo");
    }
}
