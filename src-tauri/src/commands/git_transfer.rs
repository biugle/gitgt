//! Portable Git preferences include identity, but never keys, credentials or executable paths.
//! The shared allowlist is rechecked at the native boundary.
use super::{
    git_config::global_path,
    git_environment::config_cancel,
    git_graph::{run_command, strings},
};
use crate::{
    error::{AppError, AppResult},
    proc,
};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Write},
    path::Path,
};
use tauri::{AppHandle, Emitter};

fn spec() -> &'static serde_json::Value {
    static SPEC: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    SPEC.get_or_init(|| {
        serde_json::from_str(include_str!(
            "../../../src/shared/git-config-preferences.json"
        ))
        .expect("checked-in config preference allowlist")
    })
}
pub(super) fn valid(key: &str, value: &str) -> bool {
    if portable_entry(key, value) {
        return true;
    }
    let Some(rule) = spec().get(key) else {
        return false;
    };
    if let Some(options) = rule.as_array() {
        return options.iter().any(|item| item.as_str() == Some(value));
    }
    if rule["text"].as_bool() == Some(true) {
        return value.len() <= rule["max"].as_u64().unwrap_or(0) as usize
            && !value.chars().any(char::is_control);
    }
    value.parse::<u64>().ok().is_some_and(|n| {
        n.to_string() == value
            && n >= rule["min"].as_u64().unwrap_or(0)
            && n <= rule["max"].as_u64().unwrap_or(0)
    })
}
fn portable_entry(key: &str, value: &str) -> bool {
    if value.len() > 4096 || value.chars().any(char::is_control) {
        return false;
    }
    if let Some(name) = key.strip_prefix("alias.") {
        return !name.is_empty()
            && name.len() <= 64
            && name.as_bytes()[0].is_ascii_alphanumeric()
            && name
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-'))
            && !value.trim().is_empty()
            && !value.trim_start().starts_with('!')
            && !value.split_whitespace().any(|part| {
                part.starts_with('/')
                    || part.starts_with("~/")
                    || part.as_bytes().get(1) == Some(&b':')
            })
            && !(value.contains("://") && value.contains('@'));
    }
    let valid_url = |value: &str| {
        reqwest::Url::parse(value).is_ok_and(|url| {
            matches!(url.scheme(), "https" | "http" | "git" | "ssh")
                && url.username().is_empty()
                && url.password().is_none()
                && url.query().is_none()
                && url.fragment().is_none()
        })
    };
    key.len() <= 1024
        && key
            .strip_prefix("url.")
            .and_then(|key| key.strip_suffix(".insteadof"))
            .is_some_and(|base| valid_url(base) && valid_url(value))
}
#[tauri::command(async)]
pub fn git_export_preferences() -> AppResult<BTreeMap<String, String>> {
    let defaults: BTreeMap<String, String> =
        serde_json::from_str(include_str!("../../../src/shared/git-config-defaults.json"))
            .map_err(|e| AppError::new(e.to_string()))?;
    let mut result = BTreeMap::new();
    for key in spec().as_object().unwrap().keys() {
        let raw = config_cancel(None, key, false, None)?;
        let raw = if raw.is_empty() {
            defaults.get(key).cloned().unwrap_or_default()
        } else {
            raw
        };
        let value = match raw.as_str() {
            "yes" | "on" => "true",
            "no" | "off" => "false",
            value => value,
        };
        if valid(key, value) {
            result.insert(key.clone(), value.to_owned());
        }
    }
    // Read only explicitly portable aliases/URL rewrites; do not export authentication or includes.
    let args = strings(&["config", "--global", "--includes", "--null", "--list"]);
    let mut command = proc::command("git");
    command.args(&args);
    match run_command(&mut command, "", &args, 512 * 1024, None, None) {
        Ok(bytes) => {
            let text = String::from_utf8_lossy(&bytes);
            let mut count = 0;
            for entry in text.split('\0') {
                if let Some((key, value)) = entry.split_once('\n') {
                    if portable_entry(key, value) {
                        if count >= 400 {
                            return Err(AppError::c("git.outputLimit"));
                        }
                        result.insert(key.to_owned(), value.to_owned());
                        count += 1;
                    }
                }
            }
        }
        Err(error)
            if error
                .params
                .get("exitCode")
                .is_some_and(|code| code == "128")
                && !global_path()?.exists() =>
        {
            ()
        }
        Err(error) => return Err(error),
    }
    Ok(result)
}
fn apply(path: &Path, preferences: &BTreeMap<String, String>) -> AppResult<()> {
    let resolved =
        if fs::symlink_metadata(path).is_ok_and(|metadata| metadata.file_type().is_symlink()) {
            Some(crate::paths::canon(path).map_err(|error| AppError::io(path, error))?)
        } else {
            None
        };
    let path = resolved.as_deref().unwrap_or(path);
    if preferences.len() > spec().as_object().unwrap().len() + 400
        || preferences.iter().any(|(key, value)| !valid(key, value))
    {
        return Err(AppError::c("git.invalidPreference"));
    }
    if preferences.is_empty() {
        return Ok(());
    }
    let mut bytes = Vec::new();
    match fs::File::open(path) {
        Ok(file) => {
            file.take(512 * 1024 + 1).read_to_end(&mut bytes)?;
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => (),
        Err(error) => return Err(AppError::io(path, error)),
    }
    if bytes.len() > 512 * 1024 {
        return Err(AppError::c("git.outputLimit"));
    }
    let parent = path
        .parent()
        .ok_or_else(|| AppError::c("git.configUnavailable"))?;
    fs::create_dir_all(parent)?;
    let lock = path.with_file_name(format!(
        "{}.lock",
        path.file_name().unwrap().to_string_lossy()
    ));
    // The same lock name Git uses prevents concurrent Git writers from losing edits.
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&lock)
        .map_err(|e| AppError::io(&lock, e))?;
    let result = (|| {
        file.write_all(&bytes)?;
        file.sync_all()?;
        if let Ok(metadata) = fs::metadata(path) {
            fs::set_permissions(&lock, metadata.permissions())?;
        }
        #[cfg(unix)]
        if !path.exists() {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&lock, fs::Permissions::from_mode(0o600))?;
        }
        drop(file);
        for (key, value) in preferences {
            let args = strings(&[
                "config",
                "--file",
                &lock.to_string_lossy(),
                "--replace-all",
                key,
                value,
            ]);
            let mut command = proc::command("git");
            command.args(&args);
            run_command(&mut command, "", &args, 16 * 1024, None, None)?;
        }
        // Windows FlushFileBuffers requires a writable handle. Close it before replacement.
        fs::OpenOptions::new().write(true).open(&lock)?.sync_all()?;
        crate::paths::rename_retry(&lock, path).map_err(|e| AppError::io(path, e))?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&lock);
    }
    result
}
#[tauri::command(async)]
pub fn git_import_preferences(
    app: AppHandle,
    preferences: BTreeMap<String, String>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    apply(&global_path()?, &preferences)?;
    app.emit("git:config-changed", ())
        .map_err(|e| AppError::new(e.to_string()))?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn import_is_atomic_and_excludes_sensitive_and_execution_settings() {
        let dir =
            std::env::temp_dir().join(format!("gitgt-config-transfer-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("config");
        let original =
            "[user]\nname = Keep\nemail = keep@example.test\n[alias]\nx = !secret-script\n";
        fs::write(&path, original).unwrap();
        for key in [
            "user.signingkey",
            "core.sshCommand",
            "credential.helper",
            "include.path",
        ] {
            assert!(apply(&path, &BTreeMap::from([(key.into(), "false".into())])).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), original);
        }
        assert!(!valid("http.postBuffer", "999999999999"));
        assert!(valid("alias.st", "status -sb"));
        assert!(valid(
            "url.https://example.invalid/.insteadof",
            "git://example.invalid/"
        ));
        assert!(!valid("alias.run", "!echo unsafe"));
        assert!(!valid(
            "url.https://user:secret@example.invalid/.insteadof",
            "git://example.invalid/"
        ));
        apply(
            &path,
            &BTreeMap::from([
                ("pull.rebase".into(), "true".into()),
                ("http.postBuffer".into(), "1048576".into()),
            ]),
        )
        .unwrap();
        let updated = fs::read_to_string(&path).unwrap();
        assert!(
            updated.contains("keep@example.test")
                && updated.contains("!secret-script")
                && updated.contains("rebase = true")
        );
        fs::write(path.with_file_name("config.lock"), "other writer").unwrap();
        assert!(apply(
            &path,
            &BTreeMap::from([("pull.rebase".into(), "false".into())])
        )
        .is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), updated);
        #[cfg(unix)]
        {
            fs::remove_file(path.with_file_name("config.lock")).unwrap();
            let link = dir.join("linked-config");
            std::os::unix::fs::symlink(&path, &link).unwrap();
            apply(
                &link,
                &BTreeMap::from([("pull.rebase".into(), "false".into())]),
            )
            .unwrap();
            assert!(fs::symlink_metadata(&link)
                .unwrap()
                .file_type()
                .is_symlink());
            assert!(fs::read_to_string(&path)
                .unwrap()
                .contains("rebase = false"));
        }
        fs::remove_dir_all(dir).unwrap();
    }
}
