#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
compile_error!("GitGT desktop supports macOS, Windows and Linux.");
mod commands;
mod editor_session;
mod error;
mod error_log;
mod hosted;
mod native_menu;
mod paths;
mod preferences;
mod proc;
mod runtime_memory;
mod settings_transfer;
mod shell_windows;
mod state;
mod text;
mod update_coordinator;
#[cfg(any(target_os = "windows", test))]
mod update_temp_cleanup;
mod window_activation;
mod window_cursor;
use serde_json::{json, Value};
use tauri::Manager;

fn config() -> Value {
    serde_json::from_str(include_str!("../../app.config.json")).expect("validated app.config.json")
}

fn development_build(product: &Value, identifier: &str) -> bool {
    product["identifier"].as_str() != Some(identifier)
}

fn updates_ready(product: &Value, identifier: &str) -> bool {
    cfg!(any(target_os = "macos", target_os = "windows"))
        && !cfg!(debug_assertions)
        && !development_build(product, identifier)
        && product["updates"]["enabled"] == true
}

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> Value {
    let config = config();
    let identifier = &app.config().identifier;
    json!({"name": app.config().product_name, "version": app.package_info().version.to_string(),
        "preferencesPath": app.path().app_config_dir().ok().map(|path| path.join("preferences.json").to_string_lossy().into_owned()),
        "platform": std::env::consts::OS, "architecture": std::env::consts::ARCH,
        "debug": cfg!(debug_assertions) || development_build(&config, identifier),
        "updatesReady": updates_ready(&config, identifier) })
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) -> bool {
    if editor_session::ready_to_restart(&app) {
        app.restart()
    }
    false
}

fn close_all_app_windows(app: &tauri::AppHandle) {
    let windows = app.webview_windows();
    for window in windows.values() {
        let _ = window.close();
    }
}

#[tauri::command]
fn shell_quit_application(app: tauri::AppHandle) {
    close_all_app_windows(&app);
}

fn repository_url(config: &Value, destination: Option<&str>) -> Result<String, String> {
    let (repository, suffix) = match destination {
        Some("aora") => (config["aoraRepository"].as_str(), ""),
        None | Some("project" | "issues") => (
            config["repository"]
                .as_str()
                .filter(|value| !value.is_empty())
                .or_else(|| config["repositoryPlaceholder"].as_str()),
            if destination == Some("issues") {
                "/issues"
            } else {
                ""
            },
        ),
        _ => return Err("Invalid repository destination".into()),
    };
    let repository = repository.ok_or("Repository is not configured")?;
    if repository.is_empty()
        || !repository
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"/._-".contains(&c))
    {
        return Err("Invalid repository".into());
    }
    Ok(format!("https://github.com/{repository}{suffix}"))
}

#[test]
fn repository_links_use_only_configured_destinations() {
    let settings = json!({"repository":"owner/repo","aoraRepository":"sam70361/aora-bot"});
    for (destination, path) in [
        (None, "owner/repo"),
        (Some("project"), "owner/repo"),
        (Some("issues"), "owner/repo/issues"),
        (Some("aora"), "sam70361/aora-bot"),
    ] {
        assert_eq!(
            repository_url(&settings, destination).unwrap(),
            format!("https://github.com/{path}")
        );
    }
    assert!(repository_url(&settings, Some("https://example.org")).is_err());
    assert!(repository_url(&json!({"aoraRepository":"repo;cmd"}), Some("aora")).is_err());
}

#[tauri::command]
fn open_repository(destination: Option<String>) -> Result<(), String> {
    let url = repository_url(&config(), destination.as_deref())?;
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut c = std::process::Command::new("open");
        c.arg(&url);
        c
    };
    #[cfg(target_os = "linux")]
    let mut command = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&url);
        c
    };
    #[cfg(target_os = "windows")]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new("cmd");
        c.creation_flags(0x08000000).args(["/C", "start", "", &url]);
        c
    };
    let status = command
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Could not open repository".into())
    }
}

fn initialize_tls() {
    // The updater initializes ring only on an update request. Other native HTTPS consumers
    // must also work before the updater runs (including Dev and updates-disabled configurations).
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
}

fn main() {
    if let Some(code) = commands::git_graph_actions::editor_helper()
        .or_else(commands::git_environment::credential_askpass)
    {
        std::process::exit(code);
    }
    initialize_tls();
    tauri::Builder::default()
        .manage(editor_session::EditorSession::default())
        .manage(commands::git_editor::selection::Selections::default())
        .manage(state::AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let _ = window_activation::activate(app, "main");
        }))
        .setup(|app| {
            if let Err(error) = error_log::initialize_error_log(app.handle()) {
                eprintln!("Could not initialize the local error log: {error}");
            }
            commands::git_command_history::initialize(app.handle());
            commands::git_merge_preview::sweep(app.handle());
            app.set_menu(native_menu::build(
                app.handle(),
                &native_menu::MenuLabels::default(),
                false,
            )?)?;
            if let Err(error) = native_menu::initialize_dock_menu(app.handle()) {
                eprintln!("GitGT Dock menu setup failed: {error}");
            }
            if updates_ready(&config(), &app.config().identifier) {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                #[cfg(target_os = "windows")]
                update_temp_cleanup::schedule(app.package_info().name.clone());
            }
            if let Some(window) = app.get_webview_window("main") {
                window_cursor::install(app.handle(), window.label());
                window.show()?;
                let _ = window.set_focus();
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            let action = event.id().as_ref();
            #[cfg(target_os = "macos")]
            if native_menu::status_menu::handle_event(app, action) {
                return;
            }
            #[cfg(target_os = "macos")]
            if action == "dock:new-window" {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = shell_windows::shell_new_window(app, None, None).await {
                        eprintln!("Could not open a new Dock window: {error}");
                    }
                });
                return;
            }
            #[cfg(target_os = "macos")]
            if matches!(
                action,
                "dock:fullscreen" | "dock:restart" | "dock:edit-file" | "dock:manual-diff"
            ) {
                if let Some(window) = window_activation::preferred_window(app) {
                    let label = window.label().to_owned();
                    let _ = window_activation::activate(app, &label);
                    let shell_action = action.replacen("dock:", "shell:", 1);
                    window_activation::emit_to_window(&window, "shell-menu", shell_action);
                }
                return;
            }
            #[cfg(target_os = "macos")]
            if let Some(project) = native_menu::dock_project_action(action) {
                let root = project.root;
                if let Some(window) = project
                    .window_label
                    .as_deref()
                    .and_then(|label| app.get_webview_window(label))
                {
                    let label = window.label().to_owned();
                    let _ = window_activation::activate(app, &label);
                    return;
                }
                if let Some(window) = window_activation::preferred_window(app) {
                    let label = window.label().to_owned();
                    let _ = window_activation::activate(app, &label);
                    window_activation::emit_to_window(&window, "shell-open-recent", root);
                } else {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(error) =
                            shell_windows::shell_new_window(app, Some(root), None).await
                        {
                            eprintln!("Could not open Dock recent repository: {error}");
                        }
                    });
                }
                return;
            }
            if action == "shell:quit" {
                close_all_app_windows(app);
            } else if let Some(window) = app
                .webview_windows()
                .values()
                .find(|window| window.is_focused().unwrap_or(false))
            {
                window_activation::emit_to_window(window, "shell-menu", event.id().as_ref());
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            hosted::hosted_request,
            hosted::hosted_cancel,
            preferences::load_hosted,
            preferences::save_hosted,
            preferences::hosted_local_links,
            commands::ai::ai_detect,
            commands::ai::ai_models,
            commands::ai::ai_secret_set,
            commands::ai::ai_context,
            commands::ai::ai_history,
            commands::ai::ai_record_behavior,
            commands::ai::ai_compact,
            commands::ai::ai_clear,
            commands::ai::ai_cancel,
            commands::ai::ai_run,
            commands::ai::ai_apply_patch,
            commands::git_conflicts::git_apply_ai_conflict,
            update_coordinator::shell_update_claim,
            update_coordinator::shell_update_release,
            update_coordinator::shell_update_publish,
            update_coordinator::shell_update_route_action,
            update_coordinator::shell_update_begin_install,
            update_coordinator::shell_update_install_ready,
            update_coordinator::shell_update_confirm_install,
            update_coordinator::shell_update_cancel_install,
            update_coordinator::shell_update_fail_install,
            error_log::ensure_error_log,
            error_log::append_error_log,
            error_log::reveal_error_log,
            commands::git_file_history::git_file_history,
            commands::git_command_history::git_command_history,
            commands::git_command_history::git_clear_command_history,
            commands::git_mark_resolved::git_mark_resolved,
            commands::git_flow::git_flow_info,
            commands::git_flow::git_flow_initialize,
            commands::git_flow::git_flow_start,
            commands::git_flow::git_flow_finish,
            commands::git_flow::git_flow_clear_plan,
            commands::git_lfs::git_lfs_info,
            commands::git_lfs::git_lfs_action,
            commands::git_quick_look::git_quick_look,
            runtime_memory::app_memory_usage,
            preferences::load_preferences,
            preferences::reveal_preferences,
            preferences::save_preferences,
            preferences::patch_preferences,
            preferences::shell_move_repository,
            preferences::shell_merge_workspace,
            preferences::shell_sync_tabs,
            preferences::shell_remove_repository,
            shell_windows::shell_new_window,
            shell_windows::default_clone_directory,
            shell_windows::shell_hide_application,
            #[cfg(target_os = "macos")]
            shell_windows::shell_paste,
            editor_session::editor_claim,
            editor_session::editor_release,
            restart_app,
            shell_quit_application,
            open_repository,
            native_menu::sync_native_menu,
            native_menu::sync_dock_recent_projects,
            settings_transfer::import_settings_file,
            settings_transfer::export_settings_file,
            preferences::backup_preferences,
            settings_transfer::import_settings_url,
            commands::blame::git_blame,
            commands::git::git_status,
            commands::git::git_diff,
            commands::git::git_diff_full,
            commands::git_compare_text::git_compare_text,
            commands::git::git_stage,
            commands::git::git_unstage,
            commands::git::git_discard,
            commands::git::git_remove_files,
            commands::git::git_ignore_files,
            commands::git::git_discard_changes,
            commands::git::git_discard_snapshot,
            commands::git::git_commit,
            commands::git_signing::git_signing_config,
            commands::git_signing::git_signing_keys,
            commands::git_signing::git_set_signing_config,
            commands::git::git_undo_commit,
            commands::git::git_stash,
            commands::git::git_stash_pop,
            commands::git::git_stash_action,
            commands::git::git_stash_count,
            commands::git::git_reset_all,
            commands::git::git_pull,
            commands::git::git_push,
            commands::git::git_fetch,
            commands::git::git_commit_detail,
            commands::git::git_commit_file_diff,
            commands::git::git_working_tree_diff,
            commands::git::git_branches,
            commands::git::git_checkout,
            commands::git::git_branch_create,
            commands::git::git_unmerged,
            commands::git::git_continue,
            commands::git::git_abort,
            commands::git::git_skip,
            commands::git::git_conflict_reset,
            commands::git_actions::git_actions,
            commands::git_actions::git_save_actions,
            commands::git_actions::git_action_environments,
            commands::git_actions::git_save_action_environment_variables,
            commands::git_actions::git_action_environments_export,
            commands::git_actions::git_action_environment_revisions,
            commands::git_actions::git_import_action_environments,
            commands::git_config::git_project_preferences,
            commands::git_config::git_set_project_preferences,
            commands::git_config::git_preferences,
            commands::git_config::git_set_preferences,
            commands::git_config::git_remotes,
            commands::git_remote::git_remote_details,
            commands::git_remote::git_push_targets,
            commands::git_remote::git_test_remote,
            commands::git_config::git_set_remote,
            commands::git_config::git_remove_remote,
            commands::git_config::git_set_identity,
            commands::git_environment::git_global_options,
            commands::git_transfer::git_export_preferences,
            commands::git_transfer::git_import_preferences,
            commands::git_images::git_image_comparison,
            commands::git_images::git_avatar_url,
            commands::git_nested::git_nested_list,
            commands::git_nested::git_nested_action,
            commands::git_environment::git_global_identity,
            commands::git_environment::git_set_global_option,
            commands::git_environment::git_global_configuration,
            commands::git_environment::git_edit_global_entry,
            commands::git_environment::git_authentication,
            commands::git_environment::git_save_credential,
            commands::git_environment::git_test_credential,
            commands::git_environment::git_set_ssh_paths,
            commands::git_environment::git_ssh_accounts,
            commands::git_environment::git_ssh_info,
            commands::git_graph::git_cancel_read,
            commands::git_archive::git_export_archive,
            commands::git_graph::git_graph_page,
            commands::git_code_search::git_code_search,
            commands::git_graph::git_graph_locate,
            commands::git_graph::git_branch_tip,
            commands::git_graph::git_graph_detail,
            commands::git_graph::git_graph_files,
            commands::git_comparison::git_comparison_files,
            commands::git_comparison::git_comparison_history,
            commands::git_comparison::git_comparison_commits,
            commands::git_comparison::git_comparison_diff,
            commands::git_comparison::git_comparison_image,
            commands::git_graph::git_graph_diff,
            commands::git_graph::git_graph_blame,
            commands::git_graph::line_history::git_line_history,
            commands::git_graph_actions::git_checkout_branches,
            commands::git_graph_actions::git_checkout_targets,
            commands::git_graph_actions::git_return_preview,
            commands::git_graph_actions::git_reset_return,
            commands::git_graph_actions::git_history_action,
            commands::git_rescue::git_rescue_page,
            commands::git_graph_actions::git_rebase_plan,
            commands::git_graph_actions::git_rebase_message,
            commands::git_graph_actions::git_execute_rebase,
            commands::git_history::git_commit_history,
            commands::git_lines::git_apply_lines,
            commands::git_recovery::git_repair_preview,
            commands::git_recovery::git_repair_apply,
            commands::git_repair::git_diagnose,
            commands::git_repair::git_remove_stale_locks,
            commands::git_repositories::git_open_repository,
            commands::git_repositories::git_close_repository,
            commands::git_repositories::git_choose_directory,
            commands::git_repositories::git_choose_file,
            commands::git_repositories::git_clone_repository,
            commands::git_repositories::git_clone_branches,
            commands::git_repositories::git_cancel_clone,
            commands::git_repositories::git_init_repository,
            commands::git_repositories::git_scan_repositories,
            commands::git_repositories::git_worktree_list,
            commands::git_repositories::git_worktree_candidates,
            commands::git_repositories::git_worktree_lock,
            commands::git_repositories::git_worktree_maintain,
            commands::git_repositories::git_worktree_create,
            commands::git_repositories::git_worktree_remove,
            commands::git_repositories::git_resolve_conflict,
            commands::git_conflicts::git_conflict_preview,
            commands::git_conflicts::stages::git_conflict_stages,
            commands::git_tags::git_tag_page,
            commands::git_tags::git_create_tag,
            commands::git_tags::git_delete_tags,
            commands::git_tags::git_tag_sync_preview,
            commands::git_tags::git_tag_sync_execute,
            commands::git_tags::git_tag_action,
            commands::git_ui::git_repository_refs,
            commands::git_branch_page::git_branch_page,
            commands::git_tracking::git_tracking_commits,
            commands::git_upstream::git_upstream_preview,
            commands::git_upstream::git_set_upstream,
            commands::git_ui::git_pull_selection,
            commands::git_ui::git_push_selection,
            commands::git_ui::git_delete_selection,
            commands::git_ui::git_stash_list,
            commands::git_ui::git_stash_clear,
            commands::git_cleanup::git_cleanup_preview,
            commands::git_cleanup::git_cleanup_execute,
            commands::git_ui::git_identity,
            commands::git_ui::git_last_message,
            commands::git_ui::git_force_push,
            commands::git_ui::git_fetch_branch,
            commands::git_ui::git_pull_branch,
            commands::git_ui::git_rename_branch,
            commands::git_ui::git_delete_branch,
            commands::git_ui::git_integrate_branch,
            commands::git_merge_preview::git_merge_preview,
            commands::project_tools::project_open_directory,
            commands::project_tools::git_reveal_file,
            commands::project_tools::git_file_exists,
            commands::project_tools::git_open_directory,
            commands::project_tools::git_open_terminal,
            commands::project_tools::project_open_terminal,
            commands::project_tools::git_open_remote,
            commands::project_tools::git_prepare_config,
            commands::git_ignore_config::git_global_ignore,
            commands::git_ignore_config::git_choose_global_ignore,
            commands::git_ignore_config::git_clear_global_ignore,
            commands::project_tools::git_open_config,
            commands::git_file_open::git_open_with,
            commands::git_editor::git_editor_choose,
            commands::git_editor::selection::git_editor_select,
            commands::git_editor::selection::git_editor_finish_selection,
            commands::git_editor::selection::git_editor_open_selected,
            commands::git_editor::selection::git_editor_save_selected,
            commands::git_editor::selection::git_editor_reveal,
            commands::git_editor::git_editor_open_config,
            commands::git_editor::git_editor_save_config,
            commands::git_editor::git_editor_read,
            commands::git_editor::git_editor_save,
            commands::tasks::task_run,
            commands::tasks::task_stop,
        ])
        .build(tauri::generate_context!())
        .expect("application startup failed")
        .run(|app, event| match event {
            tauri::RunEvent::Ready => {
                let _ = window_activation::activate(app, "main");
                window_cursor::install(app, "main");
                #[cfg(target_os = "macos")]
                let _ = app.show();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                    if std::env::var_os("GITGT_DIAGNOSTICS").is_some() {
                        eprintln!(
                            "GitGT ready: visible={:?}, minimized={:?}, size={:?}",
                            window.is_visible(),
                            window.is_minimized(),
                            window.inner_size()
                        );
                    }
                } else if std::env::var_os("GITGT_DIAGNOSTICS").is_some() {
                    eprintln!(
                        "GitGT ready: main window absent; configured windows={:?}",
                        app.config()
                            .app
                            .windows
                            .iter()
                            .map(|window| (&window.label, window.create, window.visible))
                            .collect::<Vec<_>>()
                    );
                }
            }
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }),
                ..
            } => {
                if let Some(path) = paths.into_iter().next() {
                    commands::git_editor::selection::dropped(app, label, path);
                }
            }
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Focused(focused),
                ..
            } => {
                if let Some(window) = app.get_webview_window(&label) {
                    window_activation::focus_changed(&window, focused);
                }
            }
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Destroyed,
                ..
            } => {
                app.state::<editor_session::EditorSession>().release(&label);
                app.state::<commands::git_editor::selection::Selections>()
                    .forget(&label);
                update_coordinator::window_destroyed(app, &label);
                hosted::cancel_owner(Some(&label));
                commands::ai::cancel_owner(Some(&label));
                app.state::<state::AppState>()
                    .quick_look
                    .close(Some(&label));
                window_activation::forget_window(&label);
                #[cfg(target_os = "macos")]
                native_menu::forget_dock_window(&label);
                app.state::<state::AppState>().release_window(&label);
                if app.webview_windows().is_empty() {
                    app.exit(0);
                } else {
                    #[cfg(target_os = "macos")]
                    native_menu::status_menu::refresh(app);
                }
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => {
                let _ = window_activation::activate(app, "main");
            }
            tauri::RunEvent::Exit => {
                commands::git_merge_preview::shutdown(app);
                hosted::cancel_owner(None);
                commands::ai::cancel_owner(None);
                app.state::<state::AppState>().cleanup_external_files();
                app.state::<state::AppState>().quick_look.close(None);
                app.state::<state::AppState>().kill_all_tasks();
                commands::git_command_history::flush_on_exit();
            }
            _ => {}
        });
}

#[cfg(test)]
mod tls_tests {
    #[test]
    fn configured_https_client_builds_without_an_update_request() {
        super::initialize_tls();
        assert!(reqwest::Client::builder().build().is_ok());
        super::initialize_tls();
        assert!(rustls::crypto::CryptoProvider::get_default().is_some());
    }
}
