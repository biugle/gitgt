use crate::commands::git;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
#[tauri::command]
pub fn default_clone_directory(app: tauri::AppHandle) -> Result<String, String> {
    Ok(app
        .path()
        .home_dir()
        .map_err(|error| error.to_string())?
        .to_string_lossy()
        .into_owned())
}

#[tauri::command]
pub async fn shell_new_window(
    app: tauri::AppHandle,
    root: Option<String>,
    group_id: Option<String>,
) -> Result<(), String> {
    let state = app.state::<crate::state::AppState>();
    let _creation = state.updates.reserve_window_creation()?;
    let label = format!("repo-{}", uuid::Uuid::new_v4());
    let mut url = tauri::Url::parse("http://localhost/index.html").map_err(|e| e.to_string())?;
    match (root, group_id) {
        (Some(root), None) => {
            let canonical =
                crate::paths::canon(std::path::Path::new(&root)).map_err(|e| e.to_string())?;
            git::require_work_repo(&canonical.to_string_lossy()).map_err(|e| e.to_string())?;
            url.query_pairs_mut()
                .append_pair("repository", &canonical.to_string_lossy());
        }
        (None, Some(group))
            if !group.is_empty() && group.len() <= 100 && !group.chars().any(char::is_control) =>
        {
            url.query_pairs_mut().append_pair("group", &group);
        }
        (None, None) => {
            url.query_pairs_mut().append_pair("blank", "1");
        }
        _ => return Err("Choose one repository or group".into()),
    }
    let relative = format!("index.html?{}", url.query().unwrap_or_default());
    let config = crate::config();
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(relative.into()))
        .title(app.config().product_name.as_deref().unwrap_or("GitGT"))
        .inner_size(
            config["window"]["width"].as_f64().unwrap_or(1440.0),
            config["window"]["height"].as_f64().unwrap_or(900.0),
        )
        .min_inner_size(
            config["window"]["minWidth"].as_f64().unwrap_or(900.0),
            config["window"]["minHeight"].as_f64().unwrap_or(600.0),
        )
        .visible(false);
    #[cfg(target_os = "macos")]
    {
        builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true);
    }
    #[cfg(target_os = "linux")]
    {
        builder = builder.decorations(false);
    }
    #[cfg(target_os = "windows")]
    {
        builder = builder.decorations(false).transparent(true);
    }
    builder.build().map_err(|e| e.to_string())?;
    crate::window_cursor::install(&app, &label);
    crate::window_activation::activate(&app, &label).map_err(|e| e.to_string())?;
    Ok(())
}

/// Dispatch the same action as Edit > Paste without exposing clipboard contents over IPC.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn shell_paste(window: tauri::Window) -> Result<(), String> {
    use objc2::{sel, MainThreadMarker};
    use objc2_app_kit::NSWindow;

    let _main = MainThreadMarker::new().ok_or("Paste requires the main thread")?;
    let pointer = window.ns_window().map_err(|e| e.to_string())?;
    // SAFETY: Tauri supplies the live NSWindow for this synchronous main-thread call.
    let native = unsafe { &*pointer.cast::<NSWindow>() };
    if native.isKeyWindow() {
        if let Some(responder) = native.firstResponder() {
            // SAFETY: paste: is the standard single-sender action with a nil sender.
            if unsafe { responder.tryToPerform_with(sel!(paste:), None) } {
                return Ok(());
            }
        }
    }
    Err("Paste unavailable".into())
}

#[tauri::command]
pub fn shell_hide_application(app: tauri::AppHandle, window: tauri::Window) -> Result<(), String> {
    crate::window_activation::remember_window(window.label());
    #[cfg(target_os = "macos")]
    app.hide().map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    {
        for window in app.webview_windows().values() {
            window.hide().map_err(|e| e.to_string())?;
        }
    }
    crate::window_activation::application_hidden(&app).map_err(|e| e.to_string())
}
