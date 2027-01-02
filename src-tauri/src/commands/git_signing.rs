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
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SigningKey {
    pub id: String,
    pub fingerprint: String,
    pub user: String,
    pub algorithm: String,
    pub created: i64,
    pub expires: i64,
    pub usable: bool,
}
pub(super) fn gpg_program(configured: &str) -> String {
    if !configured.trim().is_empty() {
        return configured.trim().into();
    }
    let executable = if cfg!(windows) { "gpg.exe" } else { "gpg" };
    let candidates = std::env::var_os("PATH")
        .map(|paths| {
            std::env::split_paths(&paths)
                .take(128)
                .map(|path| path.join(executable))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    #[cfg(any(target_os = "macos", windows))]
    let mut candidates = candidates;
    #[cfg(target_os = "macos")]
    candidates.extend(
        [
            "/opt/homebrew/bin/gpg",
            "/usr/local/bin/gpg",
            "/opt/local/bin/gpg",
        ]
        .map(std::path::PathBuf::from),
    );
    #[cfg(windows)]
    for name in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(root) = std::env::var_os(name) {
            candidates.push(std::path::PathBuf::from(root).join("GnuPG/bin/gpg.exe"));
        }
    }
    for path in candidates {
        if !path.is_file() {
            continue;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if path
                .metadata()
                .map(|info| info.permissions().mode() & 0o111 == 0)
                .unwrap_or(true)
            {
                continue;
            }
        }
        {
            return path.to_string_lossy().into_owned();
        }
    }
    executable.into()
}
fn decode_uid(value: &str) -> String {
    let input = value.as_bytes();
    let mut bytes = Vec::new();
    let mut at = 0;
    while at < input.len() {
        if input.get(at..at + 2) == Some(b"\\x") && at + 4 <= input.len() {
            if let Ok(hex) = std::str::from_utf8(&input[at + 2..at + 4]) {
                if let Ok(byte) = u8::from_str_radix(hex, 16) {
                    bytes.push(byte);
                    at += 4;
                    continue;
                }
            }
        }
        bytes.push(input[at]);
        at += 1;
    }
    String::from_utf8_lossy(&bytes).chars().take(1024).collect()
}
fn parse_keys(text: &str, now: i64) -> Vec<SigningKey> {
    let mut keys = Vec::new();
    let mut current: Option<SigningKey> = None;
    for line in text.lines() {
        let fields: Vec<_> = line.split(':').collect();
        if fields.len() < 10 {
            continue;
        }
        match fields[0] {
            "sec" => {
                if let Some(key) = current.take() {
                    keys.push(key);
                }
                if keys.len() >= 200 {
                    break;
                }
                let expires: i64 = fields[6].parse().unwrap_or(0);
                current = Some(SigningKey {
                    id: fields[4].into(),
                    fingerprint: String::new(),
                    user: String::new(),
                    algorithm: match fields[3] {
                        "1" | "2" | "3" => "RSA",
                        "17" => "DSA",
                        "19" => "ECDSA",
                        "22" => "EdDSA",
                        _ => "OpenPGP",
                    }
                    .into(),
                    created: fields[5].parse().unwrap_or(0),
                    expires,
                    usable: !["r", "e", "d", "i"].contains(&fields[1])
                        && (expires == 0 || expires > now)
                        && fields
                            .get(11)
                            .is_some_and(|flags| flags.to_lowercase().contains('s')),
                });
            }
            "fpr" => {
                if let Some(key) = &mut current {
                    if key.fingerprint.is_empty() {
                        key.fingerprint = fields[9].into();
                    }
                }
            }
            "uid" => {
                if let Some(key) = &mut current {
                    if key.user.is_empty() {
                        key.user = decode_uid(fields[9]);
                    }
                }
            }
            _ => {}
        }
    }
    if let Some(key) = current {
        if keys.len() < 200 {
            keys.push(key);
        }
    }
    keys
}
#[tauri::command(async)]
pub fn git_signing_keys(
    state: State<'_, AppState>,
    window: Window,
    root: Option<String>,
    request_id: String,
) -> AppResult<Vec<SigningKey>> {
    let root = root
        .map(|value| {
            state
                .authorize_window(window.label(), &value)
                .map(|path| path.to_string_lossy().into_owned())
        })
        .transpose()?;
    let guard = read_job(&state, &window, root.as_deref().unwrap_or(""), &request_id)?;
    let program = config_cancel(
        root.as_deref(),
        "gpg.program",
        false,
        Some(&guard.job.cancel),
    )?;
    if program.trim().is_empty() {
        let home = std::env::var_os("GNUPGHOME")
            .map(std::path::PathBuf::from)
            .or_else(|| {
                if cfg!(windows) {
                    std::env::var_os("APPDATA")
                        .map(|path| std::path::PathBuf::from(path).join("gnupg"))
                } else {
                    std::env::var_os("HOME")
                        .map(|path| std::path::PathBuf::from(path).join(".gnupg"))
                }
            });
        if home.is_some_and(|path| !path.exists()) {
            return Ok(Vec::new());
        }
    }
    let program = gpg_program(&program);
    let args = strings(&[
        "--batch",
        "--with-colons",
        "--fingerprint",
        "--list-secret-keys",
    ]);
    let mut command = proc::command(&program);
    command.args(&args);
    let output = run_command(
        &mut command,
        root.as_deref().unwrap_or(""),
        &args,
        512 * 1024,
        Some(&guard.job.cancel),
        None,
    )?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    Ok(parse_keys(&String::from_utf8_lossy(&output), now))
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
/// Validate explicit signing and resolve its program without changing commit policy.
pub(super) fn configure_command(
    command: &mut std::process::Command,
    root: &str,
    sign: bool,
) -> AppResult<()> {
    if sign {
        let config = read(Some(root), None)?;
        if !config.ready {
            return Err(AppError::c("git.signingNotConfigured"));
        }
        if config.format == "openpgp" && config.program.is_empty() {
            command.args(["-c", &format!("gpg.program={}", gpg_program(""))]);
        }
    }
    Ok(())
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
    fn key_metadata_decodes_names_and_rejects_revoked_expired_or_non_signing_keys() {
        let data = "sec:u:255:22:ABCD:100:0:::::scSC:\nfpr:::::::::FINGERPRINT:\nuid:u::::::::Demo\\x3a User:\nsec:e:2048:1:EXPIRED:100:200:::::sc:\nfpr:::::::::EXPIRED-FPR:\n";
        let keys = parse_keys(data, 300);
        assert_eq!(keys.len(), 2);
        assert!(keys[0].usable);
        assert_eq!(keys[0].user, "Demo: User");
        assert_eq!(keys[0].fingerprint, "FINGERPRINT");
        assert_eq!(keys[0].algorithm, "EdDSA");
        assert!(!keys[1].usable);
        assert_eq!(decode_uid("\\x中"), "\\x中");
    }
    #[cfg(unix)]
    #[test]
    #[ignore = "requires an installed GnuPG executable; run explicit local acceptance"]
    fn openpgp_commit_and_key_metadata_use_only_an_isolated_keyring() {
        use std::os::unix::fs::PermissionsExt;
        let repo = TestRepo::new();
        let home = std::path::PathBuf::from("/tmp").join(format!(
            "gitgt-gpg-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&home).unwrap();
        std::fs::set_permissions(&home, std::fs::Permissions::from_mode(0o700)).unwrap();
        struct Agent(std::path::PathBuf);
        impl Drop for Agent {
            fn drop(&mut self) {
                let _ = proc::command("gpgconf")
                    .args(["--homedir", self.0.to_str().unwrap(), "--kill", "all"])
                    .output();
                let _ = std::fs::remove_dir_all(&self.0);
            }
        }
        let _agent = Agent(home.clone());
        let args = strings(&[
            "--homedir",
            home.to_str().unwrap(),
            "--batch",
            "--pinentry-mode",
            "loopback",
            "--passphrase",
            "",
            "--quick-generate-key",
            "GitGT Demo <demo@example.invalid>",
            "ed25519",
            "sign",
            "0",
        ]);
        let mut command = proc::command("gpg");
        command.args(&args);
        run_command(&mut command, repo.path(), &args, 64 * 1024, None, None).unwrap();
        let args = strings(&[
            "--homedir",
            home.to_str().unwrap(),
            "--batch",
            "--with-colons",
            "--fingerprint",
            "--list-secret-keys",
        ]);
        let mut command = proc::command("gpg");
        command.args(&args);
        let output = run_command(&mut command, repo.path(), &args, 64 * 1024, None, None).unwrap();
        let keys = parse_keys(&String::from_utf8_lossy(&output), 1);
        assert_eq!(keys.len(), 1);
        assert!(keys[0].usable && keys[0].user.contains("GitGT Demo"));
        let program = repo.root.join(".git/demo-gpg.sh");
        let quoted_home = home.to_str().unwrap().replace('\'', "'\"'\"'");
        std::fs::write(
            &program,
            format!("#!/bin/sh\nexec gpg --homedir '{quoted_home}' \"$@\"\n"),
        )
        .unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o700)).unwrap();
        write(
            Some(repo.path()),
            "openpgp",
            &keys[0].fingerprint,
            program.to_str().unwrap(),
            false,
        )
        .unwrap();
        repo.write("demo", "signed content");
        repo.git(&["add", "demo"]);
        commit_with_options(
            &repo.root,
            "Signed Demo",
            &GitCommitOptions {
                sign: true,
                ..Default::default()
            },
        )
        .unwrap();
        assert!(repo
            .git(&["cat-file", "commit", "HEAD"])
            .contains("gpgsig "));
        repo.git(&["verify-commit", "HEAD"]);
        let head = repo.git(&["rev-parse", "HEAD"]);
        write(
            Some(repo.path()),
            "openpgp",
            "0000000000000000",
            program.to_str().unwrap(),
            false,
        )
        .unwrap();
        repo.write("demo", "must remain staged");
        repo.git(&["add", "demo"]);
        let index = repo.git(&["write-tree"]);
        assert!(commit_with_options(
            &repo.root,
            "Signing must fail",
            &GitCommitOptions {
                sign: true,
                ..Default::default()
            }
        )
        .is_err());
        assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
        assert_eq!(repo.git(&["write-tree"]), index);
    }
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
