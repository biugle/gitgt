use serde_json::Value;
use tauri_plugin_dialog::DialogExt;

fn checked_url(value: &str) -> Result<reqwest::Url, String> {
    if value.len() > 2048 {
        return Err("URL is too long".into());
    }
    let url = reqwest::Url::parse(value).map_err(|e| e.to_string())?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.host_str().is_none()
    {
        return Err("Use a credential-free HTTPS URL".into());
    }
    Ok(url)
}
fn checked_title(title: &str) -> Result<(), String> {
    if title.is_empty() || title.len() > 240 {
        return Err("Invalid dialog title".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn import_settings_file(
    app: tauri::AppHandle,
    title: String,
) -> Result<Option<Value>, String> {
    checked_title(&title)?;
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title(title)
            .add_filter("JSON", &["json"])
            .blocking_pick_file();
        selected
            .map(|file| {
                crate::preferences::read_external(&file.into_path().map_err(|e| e.to_string())?)
            })
            .transpose()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn export_settings_file(
    app: tauri::AppHandle,
    document: Value,
    title: String,
) -> Result<bool, String> {
    checked_title(&title)?;
    if !document.is_object()
        || serde_json::to_vec(&document)
            .map_err(|e| e.to_string())?
            .len() as u64
            > crate::preferences::max_bytes()
    {
        return Err("Settings file is too large or invalid".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let file_name = format!("{}-settings.json", app.config().identifier);
        let selected = app
            .dialog()
            .file()
            .set_title(title)
            .set_file_name(file_name)
            .add_filter("JSON", &["json"])
            .blocking_save_file();
        if let Some(file) = selected {
            crate::preferences::save(&file.into_path().map_err(|e| e.to_string())?, &document)?;
            return Ok(true);
        }
        Ok(false)
    })
    .await
    .map_err(|e| e.to_string())?
}

// Keep signed download links and their query parameters out of diagnostics.
fn transfer_error(error: reqwest::Error) -> String {
    error.without_url().to_string()
}

#[tauri::command]
pub async fn import_settings_url(url: String) -> Result<Value, String> {
    let url = checked_url(&url)?;
    let client = reqwest::Client::builder()
        .https_only(true)
        .referer(false)
        .redirect(reqwest::redirect::Policy::limited(3))
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(transfer_error)?
        .error_for_status()
        .map_err(transfer_error)?;
    let limit = crate::preferences::max_bytes();
    if response.content_length().is_some_and(|size| size > limit) {
        return Err("Settings file is too large".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(transfer_error)? {
        if bytes.len() as u64 + chunk.len() as u64 > limit {
            return Err("Settings file is too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let value: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    if !value.is_object() {
        return Err("Settings must be an object".into());
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transfer_errors_do_not_disclose_download_links() {
        crate::initialize_tls();
        for raw in [
            "https://example.org/private.json?key=hidden",
            "https://example.org/hidden",
        ] {
            let url = checked_url(raw).unwrap();
            let error = reqwest::Client::new()
                .get(url.clone())
                .header("bad header", "invalid")
                .build()
                .unwrap_err()
                .with_url(url);
            assert!(error.to_string().contains("hidden"));
            let message = transfer_error(error);
            assert!(!message.contains("hidden"));
            assert!(!message.is_empty());
        }
    }

    #[test]
    fn imported_urls_require_https_without_credentials() {
        assert!(checked_url("https://example.org/settings.json").is_ok());
        for value in [
            "http://example.org/settings.json",
            "file:///tmp/settings.json",
            "https://user:pass@example.org/settings.json",
            "not-a-url",
        ] {
            assert!(checked_url(value).is_err());
        }
    }
}
