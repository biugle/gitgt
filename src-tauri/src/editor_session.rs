use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Default)]
pub struct EditorSession(Mutex<Option<String>>);

impl EditorSession {
    fn claim(&self, label: &str) -> Result<(), String> {
        let mut owner = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(current) = owner.as_ref() {
            return Err(current.clone());
        }
        *owner = Some(label.to_owned());
        Ok(())
    }

    pub fn owns(&self, label: &str) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).as_deref() == Some(label)
    }

    pub fn release(&self, label: &str) {
        let mut owner = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if owner.as_deref() == Some(label) {
            *owner = None;
        }
    }
}

fn focus(app: &AppHandle, owner: &str) {
    if let Some(window) = app.get_webview_window(owner) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn editor_claim(window: WebviewWindow, app: AppHandle) -> bool {
    let editor = app.state::<EditorSession>();
    let state = app.state::<crate::state::AppState>();
    match editor.claim(window.label()) {
        Ok(()) if state.updates.is_installing() => {
            editor.release(window.label());
            false
        }
        Ok(()) => true,
        Err(owner) => {
            focus(&app, &owner);
            false
        }
    }
}

#[tauri::command]
pub fn editor_release(window: WebviewWindow, app: AppHandle) {
    app.state::<crate::commands::git_editor::selection::Selections>()
        .release(window.label());
    app.state::<EditorSession>().release(window.label());
}

pub fn ready_to_restart(app: &AppHandle) -> bool {
    let state = app.state::<EditorSession>();
    let owner = state.0.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some(owner) = owner {
        focus(app, &owner);
        return false;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_one_window_can_edit_and_release_its_session() {
        let session = EditorSession::default();
        assert!(session.claim("main").is_ok());
        for label in ["main", "second"] {
            assert_eq!(session.claim(label), Err("main".to_string()));
        }
        session.release("second");
        assert!(session.claim("second").is_err());
        session.release("main");
        assert!(session.claim("second").is_ok());
    }
}
