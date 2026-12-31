//! Global SSH diagnostics. Do not evaluate a configured command or infer a key from the agent.
use super::{
    proc, ssh_paths, ssh_words, strings, AppResult, AtomicBool, HashMap, Ordering, Serialize,
};
use crate::commands::git_graph::stream;
use std::{ffi::OsStr, io::Read, path::Path, sync::Arc};

fn display_path(path: &Path) -> Option<String> {
    let value = path.to_str()?;
    (path.is_absolute() && value.len() <= 4096 && !value.chars().any(char::is_control))
        .then(|| value.to_owned())
}

pub(super) fn agent_socket() -> Option<String> {
    display_path(Path::new(&std::env::var_os("SSH_AUTH_SOCK")?))
}

fn executable(path: &Path) -> Option<String> {
    let name = display_path(path)?;
    let metadata = path.metadata().ok()?;
    if !metadata.is_file() {
        return None;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o111 == 0 {
            return None;
        }
    }
    Some(name)
}

fn locate(program: &str, path: Option<&OsStr>) -> Option<String> {
    let name = if cfg!(windows) { "ssh.exe" } else { "ssh" };
    if program != "ssh" && program != name {
        let file = Path::new(program);
        return (file.file_name()? == name).then(|| executable(file))?;
    }
    for dir in std::env::split_paths(path?).take(128) {
        // A relative entry would depend on the repository's working directory.
        if !dir.is_absolute() {
            return None;
        }
        if let Some(found) = executable(&dir.join(name)) {
            return Some(found);
        }
    }
    None
}

pub(super) fn client(
    global: &str,
    command: Option<&OsStr>,
    program: Option<&OsStr>,
    path: Option<&OsStr>,
) -> (bool, Option<String>) {
    // Git consults GIT_SSH_COMMAND, core.sshCommand, then the literal GIT_SSH executable.
    let command_path = |raw: &str| {
        if raw.is_empty() || raw.chars().any(char::is_control) {
            return None;
        }
        if ssh_paths(raw).is_some() {
            return locate("ssh", path);
        }
        if raw
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "/._-:".contains(c))
        {
            return locate(raw, path);
        }
        None
    };
    if let Some(value) = command {
        (true, value.to_str().and_then(command_path))
    } else if !global.is_empty() {
        (false, command_path(global))
    } else if let Some(value) = program {
        (true, value.to_str().and_then(|value| locate(value, path)))
    } else {
        (false, locate("ssh", path))
    }
}

pub(super) struct Config {
    pub exists: Option<bool>,
    pub text: String,
    pub dynamic: bool,
}

fn directive(line: &str) -> (&str, &str) {
    let line = line.trim_start();
    let (name, value) = line.split_once([' ', '\t', '=']).unwrap_or((line, ""));
    (name, value.trim_start_matches([' ', '\t', '=']))
}

pub(super) fn config(path: &Path) -> Config {
    const MAX: u64 = 64 * 1024;
    let mut result = Config {
        exists: None,
        text: String::new(),
        dynamic: true,
    };
    if !path.is_absolute() {
        return result;
    }
    let metadata = match path.metadata() {
        Ok(meta) => meta,
        Err(error) => {
            if error.kind() == std::io::ErrorKind::NotFound {
                result.exists = Some(false);
            }
            return result;
        }
    };
    result.exists = Some(metadata.is_file());
    if metadata.is_file() && metadata.len() <= MAX {
        let mut text = String::new();
        if std::fs::File::open(path)
            .and_then(|file| file.take(MAX + 1).read_to_string(&mut text))
            .is_ok_and(|n| n <= MAX as usize)
        {
            // Even ssh -G can run Match exec or load such a rule via Include.
            result.dynamic = text.lines().any(|line| {
                let (key, _) = directive(line);
                key.eq_ignore_ascii_case("match") || key.eq_ignore_ascii_case("include")
            });
            result.text = text;
        }
    }
    result
}

pub(super) fn host_names(line: &str) -> Option<Vec<String>> {
    let (key, value) = directive(line);
    if !key.eq_ignore_ascii_case("host") {
        return None;
    }
    Some(
        value
            .split_whitespace()
            .take_while(|name| !name.starts_with('#'))
            .filter(|name| {
                !name.starts_with(['!', '-']) && !name.contains(['*', '?']) && name.len() <= 255
            })
            .take(32)
            .map(String::from)
            .collect(),
    )
}

// Preserve literal entries without guessing the outcome of a condition or
// reading another file. A dynamic directive ends the current literal block.
pub(super) fn static_hosts(config: &str) -> Vec<HashMap<String, String>> {
    let mut hosts = std::collections::BTreeMap::new();
    let mut current = Vec::new();
    for line in config.lines() {
        if let Some(names) = host_names(line) {
            current.clear();
            for name in names.into_iter().take(16 - hosts.len()) {
                hosts.insert(name.clone(), HashMap::from([("host".into(), name.clone())]));
                current.push(name);
            }
            continue;
        }
        let (key, raw) = directive(line);
        if key.eq_ignore_ascii_case("match") || key.eq_ignore_ascii_case("include") {
            current.clear();
            continue;
        }
        let key = key.to_ascii_lowercase();
        if !matches!(key.as_str(), "hostname" | "user" | "port" | "identityfile") {
            continue;
        }
        let Some(value) = ssh_words(raw).and_then(|fields| fields.into_iter().next()) else {
            continue;
        };
        for name in &current {
            if let Some(host) = hosts.get_mut(name) {
                host.entry(key.clone()).or_insert_with(|| value.clone());
            }
        }
    }
    hosts.into_values().collect()
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum AgentStatus {
    Loaded,
    Empty,
    Unavailable,
    Unknown,
}

fn agent_result(output: AppResult<Vec<u8>>, no_identities: bool) -> (AgentStatus, Vec<String>) {
    use AgentStatus::*;
    match output {
        Ok(bytes) if bytes.len() <= 64 * 1024 => {
            let keys: Vec<_> = String::from_utf8_lossy(&bytes)
                .lines()
                .filter(|line| !line.trim().is_empty())
                .take(64)
                .map(String::from)
                .collect();
            (if keys.is_empty() { Unknown } else { Loaded }, keys)
        }
        Err(error) => {
            let status = match error.params.get("exitCode").map(String::as_str) {
                Some("2") => Unavailable,
                Some("1") if no_identities => Empty,
                _ => Unknown,
            };
            (status, Vec::new())
        }
        _ => (Unknown, Vec::new()),
    }
}

pub(super) fn agent(cancel: &AtomicBool) -> (AgentStatus, Vec<String>) {
    let args = strings(&["-l"]);
    // OpenSSH prints the empty-agent marker to stdout and exits 1. Other exit-1
    // errors are ambiguous. Keep just this bit when the runner discards failed stdout.
    let empty = Arc::new(AtomicBool::new(false));
    let marker = Arc::clone(&empty);
    let result = stream(
        proc::command("ssh-add").args(&args),
        "",
        &args,
        Some(cancel),
        None,
        5,
        Arc::new(AtomicBool::new(false)),
        move |mut reader| {
            let mut bytes = Vec::new();
            (&mut reader).take(64 * 1024 + 1).read_to_end(&mut bytes)?;
            std::io::copy(&mut reader, &mut std::io::sink())?;
            marker.store(
                bytes.trim_ascii() == b"The agent has no identities.",
                Ordering::Relaxed,
            );
            Ok(bytes)
        },
    );
    agent_result(result, empty.load(Ordering::Relaxed))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{commands::git_test_repo::TestRepo, error::AppError};

    #[test]
    fn global_client_respects_git_precedence_and_never_runs_an_override() {
        let repo = TestRepo::new();
        let name = if cfg!(windows) { "ssh.exe" } else { "ssh" };
        repo.write(name, "fixture");
        let bin = repo.root.join(name);
        let search = Some(repo.root.as_os_str());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(client("", None, None, search), (false, None));
            std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o700)).unwrap();
        }
        let path = display_path(&bin);
        assert!(path.is_some());
        assert_eq!(client("", None, None, search), (false, path.clone()));
        assert_eq!(
            client("", None, Some(bin.as_os_str()), None),
            (true, path.clone())
        );
        let wrapper = Some(OsStr::new("custom-client"));
        assert_eq!(client("ssh -i key", None, wrapper, search), (false, path));
        for raw in [
            "ssh -o ProxyCommand=secret",
            "custom",
            "ssh ; other",
            "ssh $FLAGS",
        ] {
            assert_eq!(client(raw, None, None, search), (false, None));
            assert_eq!(
                client("ssh", Some(OsStr::new(raw)), None, search),
                (true, None)
            );
        }
        assert_eq!(client("", None, wrapper, search), (true, None));
        assert_eq!(client("", None, None, None), (false, None));
        assert!(display_path(Path::new("relative")).is_none());
        assert!(display_path(&repo.root.join("socket\ninvalid")).is_none());
    }

    #[test]
    fn config_checks_preserve_static_hosts_without_following_dynamic_rules() {
        let repo = TestRepo::new();
        let file = repo.root.join("config");
        assert_eq!(config(&file).exists, Some(false));
        assert_eq!(config(&repo.root).exists, Some(false));
        assert!(config(Path::new("relative")).exists.is_none());
        repo.write("config", "Host work\n# Match exec ignored\n");
        assert!(!config(&file).dynamic);
        for rule in [
            "Match exec \"custom command\"",
            "INCLUDE=another",
            "  match\tall",
        ] {
            repo.write("config", &format!(
                "Host work * !other # comment\nHostName=example.org\nUser git\nIdentityFile \"key file\"\n{rule}\nUser secret\nHost test\nPort 2222\n"
            ));
            let snapshot = config(&file);
            assert_eq!(snapshot.exists, Some(true));
            assert!(snapshot.dynamic);
            let hosts = static_hosts(&snapshot.text);
            assert_eq!(hosts.len(), 2);
            assert_eq!(hosts[0]["port"], "2222");
            assert_eq!(hosts[1]["host"], "work");
            assert_eq!(hosts[1]["hostname"], "example.org");
            assert_eq!(hosts[1]["user"], "git");
            assert_eq!(hosts[1]["identityfile"], "key file");
        }
        repo.write("config", &"x".repeat(64 * 1024 + 1));
        assert!(config(&file).text.is_empty());
    }

    #[test]
    fn agent_distinguishes_empty_unreachable_and_failed_without_inventing_keys() {
        use AgentStatus::*;
        for (code, marker, status) in [
            (1, true, Empty),
            (1, false, Unknown),
            (2, false, Unavailable),
            (255, false, Unknown),
        ] {
            let error = AppError::git("", &[], Some(code), "never forward stderr");
            assert_eq!(agent_result(Err(error), marker), (status, Vec::new()));
        }
        let (status, keys) =
            agent_result(Ok(b"256 SHA256:abc local (ED25519)\n".repeat(100)), false);
        assert_eq!(status, Loaded);
        assert_eq!(keys.len(), 64);
        assert_eq!(
            agent_result(Ok(vec![0; 65537]), false),
            (Unknown, Vec::new())
        );
    }
}
