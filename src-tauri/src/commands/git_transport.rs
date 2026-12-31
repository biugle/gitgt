//! Prepare Git child processes without rewriting any Git configuration.
use crate::{error::AppResult, proc};
use std::{path::Path, process::Command, sync::atomic::AtomicBool};

// Git for Windows starts submodule and subtree through an MSYS shell. Its
// startup globbing happens before Git can honor --literal-pathspecs.
#[cfg(any(windows, test))]
fn protect_nested_arguments(command: &mut Command, args: &[String]) {
    if !matches!(
        args.first().map(String::as_str),
        Some("submodule" | "subtree")
    ) || !args[1..].iter().any(|arg| arg.contains(['[', '?', '*']))
    {
        return;
    }
    let mut options = command
        .get_envs()
        .find(|(key, _)| key.eq_ignore_ascii_case("MSYS"))
        .map(|(_, value)| value.map(ToOwned::to_owned))
        .unwrap_or_else(|| std::env::var_os("MSYS"))
        .unwrap_or_default();
    if !options.is_empty() {
        options.push(" ");
    }
    options.push("noglob");
    command.env("MSYS", options);
}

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
    while let Some(arg) = args.get(index) {
        match arg.as_str() {
            "-c" | "-C" => index += 2,
            "--literal-pathspecs" => index += 1,
            _ => break,
        }
    }
    let name = args.get(index).map(String::as_str);
    #[cfg(windows)]
    protect_nested_arguments(command, args.get(index..).unwrap_or_default());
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
    fn nested_script_arguments_stay_literal_without_changing_other_git_processes() {
        use std::ffi::OsStr;
        for (args, protected) in [
            (&["submodule", "add", "--", "source", "module[1]"][..], true),
            (&["submodule", "update", "--", "module[1]"], true),
            (&["submodule", "deinit", "--", "module[1]"], true),
            (&["submodule", "sync", "--", "module[1]"], true),
            (&["subtree", "add", "--prefix=vendor[1]"], true),
            (&["submodule", "status", "--recursive"], false),
            (
                &["submodule", "foreach", "--quiet", "--recursive", "echo"],
                false,
            ),
            (&["submodule", "add", "--", "source", "module1"], false),
            (&["push", "remote[1]"], false),
            (&["add", "--", "module[1]"], false),
            (&[], false),
        ] {
            for initial in [None, Some("winsymlinks:native glob")] {
                let mut command = Command::new("git");
                if let Some(value) = initial {
                    command.env("MSYS", value);
                } else {
                    command.env_remove("MSYS");
                }
                protect_nested_arguments(&mut command, &super::super::git_graph::strings(args));
                let actual = command
                    .get_envs()
                    .find(|(key, _)| *key == "MSYS")
                    .unwrap()
                    .1;
                let expected = if protected {
                    Some(match initial {
                        Some(_) => "winsymlinks:native glob noglob",
                        None => "noglob",
                    })
                } else {
                    initial
                };
                assert_eq!(actual, expected.map(OsStr::new));
            }
        }
    }
    #[test]
    fn transport_default_is_scoped_to_the_child_and_keeps_explicit_git_rules() {
        let repo = TestRepo::new();
        let global = repo.root.join("empty-global");
        std::fs::write(&global, "").unwrap();
        let args = super::super::git_graph::strings(&["fetch", "origin"]);
        let make = |args: &[String]| {
            let mut command = proc::command("git");
            command
                .args(args)
                .env("GIT_CONFIG_GLOBAL", &global)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env_remove("GIT_SSL_NO_VERIFY");
            command
        };
        let before = std::fs::read(repo.root.join(".git/config")).unwrap();
        let nested = super::super::git_graph::strings(&[
            "--literal-pathspecs",
            "submodule",
            "update",
            "--init",
            "--",
            "vendor[1]",
        ]);
        for command_args in [&args, &nested] {
            let mut command = make(command_args);
            prepare(&mut command, repo.path(), command_args, None).unwrap();
            assert!(command
                .get_envs()
                .any(|(key, value)| key == "GIT_SSL_NO_VERIFY"
                    && value.is_some_and(|value| value == "true")));
        }
        assert_eq!(
            std::fs::read(repo.root.join(".git/config")).unwrap(),
            before
        );
        repo.git(&["config", "http.sslVerify", "true"]);
        let mut command = make(&args);
        prepare(&mut command, repo.path(), &args, None).unwrap();
        assert!(!command
            .get_envs()
            .any(|(key, value)| key == "GIT_SSL_NO_VERIFY" && value.is_some()));
        repo.git(&["config", "--unset", "http.sslVerify"]);
        repo.git(&["config", "http.https://example.invalid.sslVerify", "true"]);
        let mut command = make(&args);
        prepare(&mut command, repo.path(), &args, None).unwrap();
        assert!(!command
            .get_envs()
            .any(|(key, value)| key == "GIT_SSL_NO_VERIFY" && value.is_some()));
        assert_eq!(std::fs::read_to_string(global).unwrap(), "");
    }
}
