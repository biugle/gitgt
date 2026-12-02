//! Adapt Git preview preferences to the shell's forward-compatible preference document.
use tauri::AppHandle;
pub struct GitSettings {
    pub lightweight_mode: bool,
    pub git_diff_preview_bytes: u64,
    pub git_diff_preview_lines: u64,
    pub commit_message_templates: Vec<String>,
}
pub fn read_settings(app: &AppHandle) -> GitSettings {
    let data = crate::preferences::load_preferences(app.clone()).unwrap_or_default();
    let defaults = super::git::preview_defaults();
    let git = data.get("git").unwrap_or(&data);
    GitSettings {
        lightweight_mode: data
            .get("lightweightMode")
            .and_then(|value| value.as_bool())
            .unwrap_or(false),
        git_diff_preview_bytes: git
            .get("gitDiffPreviewBytes")
            .and_then(|value| value.as_u64())
            .unwrap_or(defaults.defaults.bytes as u64),
        git_diff_preview_lines: git
            .get("gitDiffPreviewLines")
            .and_then(|value| value.as_u64())
            .unwrap_or(defaults.defaults.lines as u64),
        commit_message_templates: super::git_history::normalize_templates(
            git.get("commitMessageTemplates")
                .and_then(|value| serde_json::from_value(value.clone()).ok())
                .unwrap_or_default(),
        ),
    }
}
