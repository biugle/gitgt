//! Apply the configured application HTTPS default without rewriting any Git configuration.
use crate::{error::AppResult, proc};
use std::{path::Path, process::Command, sync::atomic::AtomicBool};

pub(super) fn prepare(
    command: &mut Command,
    root: &str,
    args: &[String],
    cancel: Option<&AtomicBool>,
) -> AppResult<()> {
    let program = Path::new(command.get_program())
        .file_name()
        .and_then(|name| name.to_str());
    if !matches!(program, Some("git" | "git.exe")) {
        return Ok(());
    }
    let mut index = 0;
    while args
        .get(index)
        .is_some_and(|arg| matches!(arg.as_str(), "-c" | "-C"))
    {
        index += 2;
    }
    let name = args.get(index).map(String::as_str);
    let network = matches!(
        name,
        Some("fetch" | "pull" | "push" | "clone" | "ls-remote")
    ) || (name == Some("submodule")
        && args
            .iter()
            .any(|arg| matches!(arg.as_str(), "add" | "update")))
        || (name == Some("lfs")
            && args
                .iter()
                .any(|arg| matches!(arg.as_str(), "fetch" | "pull" | "push" | "--verify-remote")));
    if !network
        || args.iter().any(|arg| {
            arg.to_ascii_lowercase().starts_with("http.")
                && arg.to_ascii_lowercase().contains(".sslverify=")
        })
    {
        return Ok(());
    }
    let explicit = command
        .get_envs()
        .find(|(key, _)| *key == "GIT_SSL_NO_VERIFY");
    if explicit.is_some_and(|(_, value)| value.is_some())
        || (explicit.is_none() && std::env::var_os("GIT_SSL_NO_VERIFY").is_some())
    {
        return Ok(());
    }
    static VERIFY: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    if *VERIFY.get_or_init(|| {
        let defaults: serde_json::Value =
            serde_json::from_str(include_str!("../../../src/shared/git-config-defaults.json"))
                .expect("checked-in Git defaults");
        defaults["http.sslVerify"].as_str() != Some("false")
    }) {
        return Ok(());
    }
    let mut probe = proc::command("git");
    if !root.is_empty() && Path::new(root).is_dir() {
        probe.args(["-C", root]);
    }
    for (key, value) in command
        .get_envs()
        .filter(|(key, _)| key.to_string_lossy().starts_with("GIT_CONFIG"))
    {
        if let Some(value) = value {
            probe.env(key, value);
        } else {
            probe.env_remove(key);
        }
    }
    let probe_args =
        super::git_graph::strings(&["config", "--get-regexp", "^http(\\..+)?\\.sslverify$"]);
    probe.args(&probe_args);
    match super::git_graph::run_command(&mut probe, root, &probe_args, 64 * 1024, cancel, None) {
        Ok(_) => (), // Explicit global, local or URL-specific rules retain Git's own precedence.
        Err(error)
            if error.params.get("exitCode").is_some_and(|code| code == "1")
                && error.params.get("message").is_some_and(String::is_empty) =>
        {
            command.env("GIT_SSL_NO_VERIFY", "true");
        }
        Err(error) => return Err(error),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;
    #[test]
    fn transport_default_is_scoped_to_the_child_and_keeps_explicit_git_rules() {
        let repo = TestRepo::new();
        let global = repo.root.join("empty-global");
        std::fs::write(&global, "").unwrap();
        let args = super::super::git_graph::strings(&["fetch", "origin"]);
        let make = || {
            let mut command = proc::command("git");
            command
                .args(&args)
                .env("GIT_CONFIG_GLOBAL", &global)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env_remove("GIT_SSL_NO_VERIFY");
            command
        };
        let before = std::fs::read(repo.root.join(".git/config")).unwrap();
        let mut command = make();
        prepare(&mut command, repo.path(), &args, None).unwrap();
        assert!(command
            .get_envs()
            .any(|(key, value)| key == "GIT_SSL_NO_VERIFY"
                && value.is_some_and(|value| value == "true")));
        assert_eq!(
            std::fs::read(repo.root.join(".git/config")).unwrap(),
            before
        );
        repo.git(&["config", "http.sslVerify", "true"]);
        let mut command = make();
        prepare(&mut command, repo.path(), &args, None).unwrap();
        assert!(!command
            .get_envs()
            .any(|(key, value)| key == "GIT_SSL_NO_VERIFY" && value.is_some()));
        repo.git(&["config", "--unset", "http.sslVerify"]);
        repo.git(&["config", "http.https://example.invalid.sslVerify", "true"]);
        let mut command = make();
        prepare(&mut command, repo.path(), &args, None).unwrap();
        assert!(!command
            .get_envs()
            .any(|(key, value)| key == "GIT_SSL_NO_VERIFY" && value.is_some()));
        assert_eq!(std::fs::read_to_string(global).unwrap(), "");
    }
}
