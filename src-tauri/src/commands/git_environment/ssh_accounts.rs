//! Read-only SSH identity discovery. A greeting can identify a login, never API access.
use super::{
    checked_ssh_path, credential_discovery, home, proc, run_command_timeout, ssh_paths,
    ssh_scope_value, ssh_words, strings, AppError, AppResult, AtomicBool, Duration, Instant,
    Ordering, Serialize, SshPaths,
};
use crate::commands::git_command_history::strip_ansi;
use std::{io::Read, path::Path};

#[derive(Serialize)]
pub struct SshAccount {
    provider: &'static str,
    host: &'static str,
    login: String,
}

fn login(provider: &str, output: &str) -> Option<String> {
    let line = strip_ansi(output);
    let line = line.trim();
    if line.len() > 512 || line.chars().any(char::is_control) {
        return None;
    }
    let name = match provider {
        "github" => line.strip_prefix("Hi ")?.strip_suffix(
            "! You've successfully authenticated, but GitHub does not provide shell access.",
        )?,
        "gitee" => {
            let user = line.strip_prefix("Hi ")?.strip_suffix(
                "! You've successfully authenticated, but GITEE.COM does not provide shell access.",
            )?;
            match user.rsplit_once("(@") {
                Some((_, handle)) => handle.strip_suffix(')')?,
                None => user,
            }
        }
        "gitlab" => {
            let user = line
                .strip_prefix("Welcome to GitLab, ")?
                .strip_suffix('!')?;
            user.strip_prefix('@').unwrap_or(user)
        }
        _ => return None,
    };
    // A GitHub deploy key greets owner/repo, not a user.
    (!name.is_empty()
        && name.len() <= 128
        && name.bytes().any(|b| b.is_ascii_alphanumeric())
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b)))
    .then(|| name.to_owned())
}

fn config(paths: &SshPaths, ssh_dir: &Path) -> Option<String> {
    let file = if paths.config_path.is_empty() {
        ssh_dir.join("config")
    } else {
        checked_ssh_path(&paths.config_path).ok()?.into()
    };
    if !file.exists() && paths.config_path.is_empty() {
        return Some(String::new());
    }
    let meta = file.metadata().ok()?;
    if !meta.is_file() || meta.len() > 64 * 1024 {
        return None;
    }
    let mut text = String::new();
    std::fs::File::open(file)
        .ok()?
        .take(64 * 1024 + 1)
        .read_to_string(&mut text)
        .ok()?;
    (text.len() <= 64 * 1024).then_some(text)
}

// Only extract explicit IdentityFile selections. Neither ssh -G nor ssh -T may
// evaluate Match exec, Include, ProxyCommand or aliases as part of discovery.
fn keys(host: &str, config: &str, selected: &str) -> Vec<String> {
    if !selected.is_empty() {
        return vec![selected.into()];
    }
    let mut direct = true;
    let mut target = None;
    let mut identities = Vec::new();
    let mut found = Vec::new();
    let mut default = true;
    for line in config.lines().chain(["Host end"]) {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((option, value)) = line.split_once([' ', '\t', '=']) else {
            continue;
        };
        let value = value.trim_start_matches([' ', '\t', '=']);
        match option.to_ascii_lowercase().as_str() {
            "host" | "match" => {
                if target.unwrap_or(direct) && !identities.is_empty() {
                    default &= !direct;
                    for key in identities.drain(..) {
                        if found.len() < 3 && !found.contains(&key) {
                            found.push(key);
                        }
                    }
                }
                if direct && target == Some(false) {
                    default = false;
                }
                identities.clear();
                direct = option.eq_ignore_ascii_case("host")
                    && value
                        .split_whitespace()
                        .any(|name| name == "*" || name.eq_ignore_ascii_case(host));
                target = None;
            }
            "hostname" if target.is_none() => {
                target = Some(
                    value
                        .split_whitespace()
                        .next()
                        .is_some_and(|v| v.eq_ignore_ascii_case(host)),
                );
            }
            "identityfile" if identities.len() < 3 => {
                if let Some(key) = ssh_words(value).and_then(|words| words.into_iter().next()) {
                    identities.push(key);
                }
            }
            "proxyjump" | "proxycommand" | "hostkeyalias" => target = Some(false),
            "port" if value != "22" => target = Some(false),
            _ => (),
        }
    }
    if default {
        found.insert(0, String::new());
    }
    found
}

fn probe_args(host: &str, key: &str) -> Option<Vec<String>> {
    let mut args = strings(&[
        "-F",
        "none",
        "-T",
        "-q",
        "-a",
        "-x",
        "-n",
        "-oBatchMode=yes",
        "-oStrictHostKeyChecking=yes",
        "-oUpdateHostKeys=no",
        "-oPreferredAuthentications=publickey",
        "-oConnectTimeout=4",
        "-oClearAllForwardings=yes",
        "-oPermitLocalCommand=no",
    ]);
    if !key.is_empty() {
        let key = checked_ssh_path(key).ok()?;
        args.extend(["-i".into(), key, "-oIdentitiesOnly=yes".into()]);
    }
    args.extend(["--".into(), format!("git@{host}")]);
    Some(args)
}

fn probe(host: &'static str, keys: Vec<String>, cancel: &AtomicBool) -> Vec<SshAccount> {
    let provider = match host {
        "github.com" => "github",
        "gitlab.com" => "gitlab",
        "gitee.com" => "gitee",
        _ => return Vec::new(),
    };
    let mut accounts = Vec::<SshAccount>::new();
    // OpenSSH also matches hashed entries. Never prompt to trust new hosts.
    let check = strings(&["-F", host]);
    if keys.is_empty()
        || cancel.load(Ordering::Relaxed)
        || run_command_timeout(
            proc::command("ssh-keygen").args(&check),
            "",
            &check,
            64 * 1024,
            Some(cancel),
            None,
            2,
        )
        .is_err()
    {
        return accounts;
    }
    let deadline = Instant::now() + Duration::from_secs(8);
    for key in keys {
        let remaining = deadline.saturating_duration_since(Instant::now()).as_secs();
        if remaining == 0 || cancel.load(Ordering::Relaxed) {
            break;
        }
        let Some(args) = probe_args(host, &key) else {
            continue;
        };
        let mut command = proc::command("ssh");
        command.args(&args).env("SSH_ASKPASS_REQUIRE", "never");
        let greeting = match run_command_timeout(
            &mut command,
            "",
            &args,
            4096,
            Some(cancel),
            None,
            remaining.min(6),
        ) {
            Ok(bytes) => String::from_utf8_lossy(&bytes).into_owned(),
            // GitHub authenticates successfully but denies a shell with exit 1.
            Err(error) if error.params.get("exitCode").is_some_and(|n| n == "1") => {
                error.params.get("message").cloned().unwrap_or_default()
            }
            Err(_) => continue,
        };
        if let Some(login) = login(provider, &greeting) {
            if !accounts
                .iter()
                .any(|a| a.login.eq_ignore_ascii_case(&login))
            {
                accounts.push(SshAccount {
                    provider,
                    host,
                    login,
                });
            }
        }
    }
    accounts
}

pub(super) fn discover(cancel: &AtomicBool) -> AppResult<Vec<SshAccount>> {
    let command = if let Ok(command) = std::env::var("GIT_SSH_COMMAND") {
        command
    } else if std::env::var_os("GIT_SSH").is_some() {
        return Ok(Vec::new());
    } else {
        ssh_scope_value(None, "global", Some(cancel))?
    };
    let Some(paths) = ssh_paths(&command) else {
        return Ok(Vec::new());
    };
    let ssh_dir = home()?.join(".ssh");
    if !ssh_dir.join("known_hosts").is_file() {
        return Ok(Vec::new());
    }
    let Some(config) = config(&paths, &ssh_dir) else {
        return Ok(Vec::new());
    };
    let accounts = std::thread::scope(|scope| {
        let probes = credential_discovery()
            .known_hosts
            .iter()
            .take(3)
            .filter_map(|url| url.strip_prefix("https://")?.strip_suffix('/'))
            .map(|host| {
                let keys = keys(host, &config, &paths.key_path);
                scope.spawn(move || probe(host, keys, cancel))
            })
            .collect::<Vec<_>>();
        probes
            .into_iter()
            .flat_map(|job| job.join().unwrap_or_default())
            .collect()
    });
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(accounts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_accepts_the_matching_platforms_complete_account_greeting() {
        let fixtures = [
            ("github", "Hi user-1! You've successfully authenticated, but GitHub does not provide shell access.\n", "user-1"),
            ("gitlab", "Welcome to GitLab, @alice.dev!\r\n", "alice.dev"),
            ("gitlab", "Welcome to GitLab, bob!", "bob"),
            ("gitee", "Hi \x1b[01;32m开发者(@test_user)\x1b[0m! You've \x1b[32msuccessfully\x1b[0m authenticated, but GITEE.COM does not provide shell access.\n", "test_user"),
        ];
        for (provider, greeting, expected) in fixtures {
            for site in ["github", "gitlab", "gitee", "other"] {
                assert_eq!(
                    login(site, greeting).as_deref(),
                    (site == provider).then_some(expected)
                );
            }
            for invalid in [
                "",
                "org/repo",
                "alice\nwarning",
                "a@b",
                "-.",
                "a b",
                "<script>",
            ] {
                assert_eq!(login(provider, &greeting.replace(expected, invalid)), None);
            }
            assert_eq!(
                login(provider, &format!("Permission denied\n{greeting}")),
                None
            );
        }
    }

    #[test]
    fn extracts_only_explicit_keys_for_the_matching_service_and_honors_the_global_selection() {
        let config = r#"
            Host git-work
                HostName github.com
                IdentityFile "~/Work Key"
            Host other
                HostName notgithub.com
                IdentityFile ~/other
            Host git-home
                IdentityFile ~/home
                Hostname GitHub.COM
            Host duplicate
                HostName github.com
                IdentityFile ~/home
            Host gitee.com
                IdentityFile ~/gitee
            Host skip
                HostName github.com
                ProxyCommand ignored
                IdentityFile ~/skip
        "#;
        assert_eq!(keys("github.com", config, ""), ["", "~/Work Key", "~/home"]);
        assert_eq!(keys("gitee.com", config, ""), ["~/gitee"]);
        assert_eq!(keys("gitlab.com", config, ""), [""]);
        assert_eq!(keys("github.com", config, "~/selected"), ["~/selected"]);
        assert!(keys("github.com", "Host github.com\n Hostname other.example", "").is_empty());
    }

    #[test]
    fn probes_do_not_delegate_host_resolution_or_commands_to_user_or_repository_configuration() {
        for host in ["github.com", "gitlab.com", "gitee.com"] {
            let args = probe_args(host, "").unwrap();
            assert_eq!(&args[..2], ["-F", "none"]);
            assert_eq!(args.last().unwrap(), &format!("git@{host}"));
            for option in [
                "-T",
                "-n",
                "-a",
                "-x",
                "-oBatchMode=yes",
                "-oStrictHostKeyChecking=yes",
                "-oUpdateHostKeys=no",
                "-oClearAllForwardings=yes",
                "-oPermitLocalCommand=no",
                "-oPreferredAuthentications=publickey",
            ] {
                assert!(args.iter().any(|arg| arg == option));
            }
            assert!(probe_args(host, "-oProxyCommand=invalid").is_none());
            assert!(probe(host, vec![String::new()], &AtomicBool::new(true)).is_empty());
        }
        assert!(probe(
            "git.unknown.example",
            vec![String::new()],
            &AtomicBool::new(false)
        )
        .is_empty());
    }
}
