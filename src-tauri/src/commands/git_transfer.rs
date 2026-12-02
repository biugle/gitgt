//! A portable preference subset. Identity, authentication, executables and security overrides
//! are deliberately absent. The shared allowlist is rechecked at the native boundary.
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
    let Some(rule) = spec().get(key) else {
        return false;
    };
    if let Some(options) = rule.as_array() {
        return options.iter().any(|item| item.as_str() == Some(value));
    }
    value.parse::<u64>().ok().is_some_and(|n| {
        n.to_string() == value
            && n >= rule["min"].as_u64().unwrap_or(0)
            && n <= rule["max"].as_u64().unwrap_or(0)
    })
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
    if preferences.len() > spec().as_object().unwrap().len()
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
            "user.email",
            "user.signingkey",
            "core.sshCommand",
            "credential.helper",
            "alias.x",
            "http.sslVerify",
            "include.path",
        ] {
            assert!(apply(&path, &BTreeMap::from([(key.into(), "false".into())])).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), original);
        }
        assert!(!valid("http.postBuffer", "999999999999"));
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
