//! Explicit signing configuration. Keys remain in the user's Git/SSH environment.
use super::{
    git_environment::config_cancel,
    git_graph::{read_job, run_command, strings},
};
use crate::{
    error::{AppError, AppResult},
    proc,
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicBool;
use tauri::{AppHandle, Emitter, State, Window};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SigningConfig {
    pub format: String,
    pub key: String,
    pub program: String,
    pub ready: bool,
}
fn program_key(format: &str) -> &str {
    if format == "ssh" {
        "gpg.ssh.program"
    } else {
        "gpg.program"
    }
}
pub(super) fn read(root: Option<&str>, cancel: Option<&AtomicBool>) -> AppResult<SigningConfig> {
    let format = config_cancel(root, "gpg.format", false, cancel)?;
    let format = if format.is_empty() {
        "openpgp".to_owned()
    } else {
        format
    };
    let key = config_cancel(root, "user.signingkey", false, cancel)?;
    let program = config_cancel(root, program_key(&format), false, cancel)?;
    let ready = ["openpgp", "ssh"].contains(&format.as_str()) && !key.trim().is_empty();
    Ok(SigningConfig {
        format,
        key,
        program,
        ready,
    })
}
#[tauri::command(async)]
pub fn git_signing_config(
    state: State<'_, AppState>,
    window: Window,
    root: Option<String>,
    request_id: String,
) -> AppResult<SigningConfig> {
    let root = root
        .map(|root| {
            state
                .authorize_window(window.label(), &root)
                .map(|p| p.to_string_lossy().into_owned())
        })
        .transpose()?;
    let guard = read_job(&state, &window, root.as_deref().unwrap_or(""), &request_id)?;
    read(root.as_deref(), Some(&guard.job.cancel))
}
pub(super) fn write(
    root: Option<&str>,
    format: &str,
    key: &str,
    program: &str,
    use_global: bool,
) -> AppResult<SigningConfig> {
    if !["openpgp", "ssh"].contains(&format)
        || key.len() > 2048
        || program.len() > 4096
        || key.chars().chain(program.chars()).any(char::is_control)
        || (use_global && root.is_none())
    {
        return Err(AppError::c("git.invalidSigningConfig"));
    }
    let scope = if root.is_some() {
        "--local"
    } else {
        "--global"
    };
    let entries = if use_global {
        vec![
            ("gpg.format", ""),
            ("user.signingkey", ""),
            ("gpg.program", ""),
            ("gpg.ssh.program", ""),
        ]
    } else {
        vec![
            ("gpg.format", format),
            ("user.signingkey", key.trim()),
            (program_key(format), program.trim()),
        ]
    };
    for (name, value) in entries {
        let args = if value.is_empty() {
            strings(&["config", scope, "--unset-all", "--", name])
        } else {
            strings(&["config", scope, "--replace-all", "--", name, value])
        };
        let mut command = proc::command("git");
        if let Some(root) = root {
            command.args(["-C", root]);
        }
        command.args(&args);
        match run_command(
            &mut command,
            root.unwrap_or(""),
            &args,
            64 * 1024,
            None,
            None,
        ) {
            Err(error)
                if value.is_empty()
                    && error.params.get("exitCode").is_some_and(|code| code == "5") => {}
            result => {
                result?;
            }
        }
    }
    read(root, None)
}
#[tauri::command(async)]
pub fn git_set_signing_config(
    app: AppHandle,
    state: State<'_, AppState>,
    window: Window,
    root: Option<String>,
    format: String,
    key: String,
    program: String,
    use_global: bool,
) -> AppResult<SigningConfig> {
    let _write = crate::state::begin_git_write()?;
    let root = root
        .map(|root| {
            state
                .authorize_window(window.label(), &root)
                .map(|p| p.to_string_lossy().into_owned())
        })
        .transpose()?;
    let result = write(root.as_deref(), &format, &key, &program, use_global)?;
    let _ = app.emit("git:config-changed", ());
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::super::{
        git::commit_with_options, git_test_repo::TestRepo, git_ui::GitCommitOptions,
    };
    use super::*;
    #[test]
    fn ssh_signing_is_explicit_verifiable_and_never_falls_back() {
        let repo = TestRepo::new();
        let key = repo.root.join(".git/test-signing-key");
        let output = proc::command("ssh-keygen")
            .args(["-q", "-t", "ed25519", "-N", "", "-f"])
            .arg(&key)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        let config = write(Some(repo.path()), "ssh", key.to_str().unwrap(), "", false).unwrap();
        assert!(config.ready);
        repo.write("a", "signed");
        repo.git(&["add", "a"]);
        let before = repo.git(&["config", "--local", "--list"]);
        commit_with_options(
            &repo.root,
            "Signed commit",
            &GitCommitOptions {
                sign: true,
                sign_off: true,
                ..Default::default()
            },
        )
        .unwrap();
        let public_key = std::fs::read_to_string(key.with_extension("pub")).unwrap();
        let allowed = repo.root.join(".git/allowed-signers");
        std::fs::write(&allowed, format!("tests@example.invalid {public_key}")).unwrap();
        repo.git(&[
            "-c",
            &format!("gpg.ssh.allowedSignersFile={}", allowed.display()),
            "verify-commit",
            "HEAD",
        ]);
        assert!(repo
            .git(&["cat-file", "commit", "HEAD"])
            .contains("gpgsig -----BEGIN SSH SIGNATURE-----"));
        assert!(repo
            .git(&["log", "-1", "--format=%B"])
            .contains("Signed-off-by: GitGT tests <tests@example.invalid>"));
        assert_eq!(repo.git(&["config", "--local", "--list"]), before);
        repo.write("a", "next");
        repo.git(&["add", "a"]);
        repo.git(&[
            "config",
            "gpg.ssh.program",
            "gitgt-nonexistent-signing-tool",
        ]);
        let head = repo.git(&["rev-parse", "HEAD"]);
        let index = repo.git(&["write-tree"]);
        assert!(commit_with_options(
            &repo.root,
            "Must fail",
            &GitCommitOptions {
                sign: true,
                ..Default::default()
            }
        )
        .is_err());
        assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
        assert_eq!(repo.git(&["write-tree"]), index);
        repo.git(&["config", "commit.gpgsign", "true"]);
        commit_with_options(
            &repo.root,
            "Explicit unsigned",
            &GitCommitOptions::default(),
        )
        .unwrap();
        assert!(!repo
            .git(&["cat-file", "commit", "HEAD"])
            .contains("gpgsig "));
    }
    #[test]
    fn missing_and_invalid_signing_configuration_never_commits() {
        let repo = TestRepo::new();
        write(Some(repo.path()), "ssh", "", "", false).unwrap();
        assert!(!read(Some(repo.path()), None).unwrap().ready);
        repo.write("a", "new");
        repo.git(&["add", "a"]);
        assert!(commit_with_options(
            &repo.root,
            "Unsigned forbidden",
            &GitCommitOptions {
                sign: true,
                ..Default::default()
            }
        )
        .is_err());
        for (format, key, program) in [
            ("invalid", "key", ""),
            ("ssh", "key\nvalue", ""),
            ("openpgp", "key", "tool\0"),
        ] {
            let before = repo.git(&["config", "--local", "--list"]);
            assert!(write(Some(repo.path()), format, key, program, false).is_err());
            assert_eq!(repo.git(&["config", "--local", "--list"]), before);
        }
    }
}
