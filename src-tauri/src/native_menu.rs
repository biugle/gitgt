//! Menus expose the same Git and repository actions as the visible workspace.
use std::collections::BTreeMap;
use tauri::image::Image;
use tauri::menu::{AboutMetadata, IconMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
#[derive(serde::Deserialize, Default)]
pub struct MenuLabels {
    #[serde(flatten)]
    values: BTreeMap<String, String>,
}
impl MenuLabels {
    fn text<'a>(&'a self, key: &str, fallback: &'a str) -> &'a str {
        self.values.get(key).map(String::as_str).unwrap_or(fallback)
    }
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
fn command_history_icon() -> Image<'static> {
    const SIZE: usize = 16;
    let mut pixels = vec![0; SIZE * SIZE * 4];
    for y in 1..15 {
        for x in 1..15 {
            let dx = x as i32 - 8;
            let dy = y as i32 - 8;
            if dx * dx + dy * dy <= 49 {
                let offset = (y * SIZE + x) * 4;
                pixels[offset..offset + 4].copy_from_slice(&[47, 129, 247, 255]);
            }
        }
    }
    for (row, length) in [(5, 6), (8, 8), (11, 5)] {
        for x in 5..5 + length {
            let offset = (row * SIZE + x) * 4;
            pixels[offset..offset + 4].copy_from_slice(&[255, 255, 255, 255]);
        }
    }
    Image::new_owned(pixels, SIZE as u32, SIZE as u32)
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
            &PredefinedMenuItem::cut(app, Some(labels.text("cut", "Cut")))?,
            &PredefinedMenuItem::copy(app, Some(labels.text("copy", "Copy")))?,
            &PredefinedMenuItem::paste(app, Some(labels.text("paste", "Paste")))?,
            &PredefinedMenuItem::select_all(app, Some(labels.text("select_all", "Select All")))?,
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
                "git:commit",
                "commit",
                "Commit",
                git_enabled,
                None,
            )?,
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
                "git:stash",
                "stash",
                "Stash",
                git_enabled,
                None,
            )?,
            &action(
                app,
                labels,
                "git:reset",
                "reset",
                "Reset",
                git_enabled,
                None,
            )?,
            &action(app, labels, "git:tag", "tag", "Tag", git_enabled, None)?,
            &action(
                app,
                labels,
                "shell:worktree",
                "worktree",
                "Worktree",
                git_enabled,
                None,
            )?,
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
                "git:undo",
                "undo_commit",
                "Undo last commit",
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
                "git:recover",
                "recover",
                "Restore original branch tip",
                git_enabled,
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &IconMenuItem::with_id(
                app,
                "git:command-history",
                labels.text("command_history", "Command history"),
                git_enabled,
                Some(command_history_icon()),
                None::<&str>,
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
    if labels.values.len() > 64
        || labels.values.values().any(|value| {
            value.trim().is_empty()
                || value.chars().count() > 120
                || value.chars().any(char::is_control)
        })
    {
        return Err("Invalid native menu label".into());
    }
    let enabled = enabled.unwrap_or_default();
    if enabled.len() > 32
        || enabled
            .keys()
            .any(|key| (!key.starts_with("git:") && key != "shell:worktree") || key.len() > 64)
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
