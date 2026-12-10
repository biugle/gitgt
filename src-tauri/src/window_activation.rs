//! Explicit foreground activation after the native runtime has created a window.
use tauri::Manager;

static LAST_ACTIVE_WINDOW: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
pub fn remember_window(label: &str) {
    if let Ok(mut last) = LAST_ACTIVE_WINDOW.lock() {
        *last = Some(label.to_owned());
    }
}
pub fn forget_window(label: &str) {
    if let Ok(mut last) = LAST_ACTIVE_WINDOW.lock() {
        if last.as_deref() == Some(label) {
            *last = None;
        }
    }
}

pub fn preferred_window(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    let previous = LAST_ACTIVE_WINDOW.lock().ok().and_then(|last| last.clone());
    let windows = app.webview_windows();
    previous
        .and_then(|last| app.get_webview_window(&last))
        .or_else(|| app.get_webview_window("main"))
        .or_else(|| {
            windows
                .values()
                .find(|window| window.is_focused().unwrap_or(false))
                .cloned()
        })
        .or_else(|| windows.into_values().next())
}

pub fn window_for_project(app: &tauri::AppHandle, root: &str) -> Option<tauri::WebviewWindow> {
    let preferred = preferred_window(app);
    let owner = app
        .state::<crate::state::AppState>()
        .tab_owner(root, preferred.as_ref().map(|window| window.label()));
    owner
        .and_then(|label| app.get_webview_window(&label))
        .or(preferred)
}

pub fn activate(app: &tauri::AppHandle, label: &str) -> tauri::Result<()> {
    let window = if label == "main" {
        // Finder can send both single-instance and Reopen events. Keep the same target
        // across those events, including before the queued focus operation completes.
        preferred_window(app)
    } else {
        app.get_webview_window(label)
    };
    // The main window can close while independent repository windows remain open.
    // Dock reopen and a second launch must still bring a surviving window forward.
    let window = window.ok_or(tauri::Error::WindowNotFound)?;
    remember_window(window.label());
    app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        {
            use objc2::MainThreadMarker;
            use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};

            // NSApplication must first be initialized by Tauri/Tao. Callers invoke this only
            // after window creation, never before Builder::build or the Ready event.
            if let Some(main_thread) = MainThreadMarker::new() {
                let application = NSApplication::sharedApplication(main_thread);
                if !application.setActivationPolicy(NSApplicationActivationPolicy::Regular) {
                    eprintln!("GitGT could not enable foreground application activation");
                }
                // Available on the minimum supported macOS 12.0. The newer activate API
                // requires macOS 14, so keep the compatible AppKit entry point here.
                #[allow(deprecated)]
                application.activateIgnoringOtherApps(true);
            }
        }
        for (operation, result) in [
            ("unminimize", window.unminimize()),
            ("show", window.show()),
            ("focus", window.set_focus()),
        ] {
            if let Err(error) = result {
                eprintln!(
                    "GitGT window {} {operation} failed: {error}",
                    window.label()
                );
            }
        }
    })
}
