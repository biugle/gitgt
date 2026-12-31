use crate::{
    error::{AppError, AppResult},
    paths, proc,
    state::AppState,
};
use reqwest::Url;
use std::path::{Path, PathBuf};
use tauri::State;
pub(super) fn existing_file(root: &Path, rel: &str) -> AppResult<PathBuf> {
    if rel.is_empty() || rel.len() > 4096 || rel.contains('\0') {
        return Err(AppError::c("git.invalidQuery"));
    }
    let path = crate::state::resolve_in_root(root, rel)?;
    crate::state::assert_inside(root, &path)?;
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| AppError::io(&path, error))?;
    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    Ok(path)
}
#[tauri::command(async)]
pub fn git_file_exists(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
    rel: String,
    request_id: String,
) -> AppResult<bool> {
    let root = state.authorize_window(window.label(), &root)?;
    let guard =
        super::git_graph::register_read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    let result = match existing_file(&root, &rel) {
        Ok(_) => Ok(true),
        Err(error) if error.code == "io.notFound" || error.code == "fs.symlinkUnsupported" => {
            Ok(false)
        }
        Err(error) => Err(error),
    };
    if guard.job.cancel.load(std::sync::atomic::Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    result
}

#[tauri::command(async)]
pub fn project_open_directory(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
) -> AppResult<()> {
    let root = state.authorize_project_window(window.label(), &root)?;
    open_directory(&root)
}
#[tauri::command(async)]
pub fn git_reveal_file(state: State<'_, AppState>, root: String, rel: String) -> AppResult<()> {
    let root = state.authorize(&root)?;
    let path = existing_file(&root, &rel)?;
    if path.is_file() {
        #[cfg(target_os = "macos")]
        {
            if !proc::command("open")
                .arg("-R")
                .arg(&path)
                .status()?
                .success()
            {
                return Err(AppError::c("fs.revealStatus"));
            }
            return Ok(());
        }
    }
    let mut directory = if path.is_dir() {
        path.as_path()
    } else {
        path.parent().unwrap_or(&root)
    };
    while !directory.is_dir() && directory != root {
        directory = directory.parent().unwrap_or(&root);
    }
    open_directory(directory)
}
pub(crate) fn open_directory(root: &Path) -> AppResult<()> {
    #[cfg(target_os = "macos")]
    let status = proc::command("open").arg(root).status();
    #[cfg(windows)]
    let status = proc::command("explorer").arg(root).status();
    let status = status?;
    if !cfg!(windows) && !status.success() {
        return Err(AppError::c("fs.revealStatus"));
    }
    Ok(())
}
fn git_directory(root: &Path) -> AppResult<PathBuf> {
    let (ok, text) = super::git::run_text_with_timeout(
        &root.to_string_lossy(),
        &["rev-parse", "--absolute-git-dir"],
    )?;
    if !ok {
        return Err(AppError::new(text));
    }
    let path = paths::canon(&PathBuf::from(text.trim()))?;
    if !path.is_dir() {
        return Err(AppError::c("git.notRepo"));
    }
    Ok(path)
}
#[tauri::command(async)]
pub fn git_open_directory(state: State<'_, AppState>, root: String) -> AppResult<()> {
    open_directory(&git_directory(&state.authorize(&root)?)?)
}
#[tauri::command(async)]
pub fn git_open_terminal(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
) -> AppResult<()> {
    let root = state.authorize_project_window(window.label(), &root)?;
    #[cfg(windows)]
    {
        // Prefer Git for Windows' native Git Bash, including non-default installations found on PATH.
        let mut candidates = Vec::new();
        if let Ok(output) = proc::command("where.exe").arg("git.exe").output() {
            for path in String::from_utf8_lossy(&output.stdout).lines() {
                let git = PathBuf::from(path.trim());
                for parent in git.ancestors().skip(1).take(3) {
                    candidates.push(parent.join("git-bash.exe"));
                }
            }
        }
        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Some(base) = std::env::var_os(key) {
                candidates.push(PathBuf::from(base).join("Git/git-bash.exe"));
            }
        }
        if let Some(program) = candidates.into_iter().find(|path| path.is_file()) {
            proc::command(program)
                .current_dir(&root)
                .arg(format!("--cd={}", root.to_string_lossy()))
                .spawn()?;
            return Ok(());
        }
    }
    open_terminal(&root)
}
#[tauri::command(async)]
pub fn project_open_terminal(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
) -> AppResult<()> {
    let root = state.authorize_project_window(window.label(), &root)?;
    open_terminal(&root)
}
#[cfg(target_os = "macos")]
pub(crate) fn open_terminal(root: &Path) -> AppResult<()> {
    let status = proc::command("open")
        .args(["-a", "Terminal"])
        .arg(root)
        .status()?;
    if !status.success() {
        return Err(AppError::c("fs.revealStatus"));
    }
    Ok(())
}
#[cfg(windows)]
fn open_terminal(root: &Path) -> AppResult<()> {
    use std::os::windows::process::CommandExt;
    match proc::command("wt").arg("-d").arg(root).spawn() {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            std::process::Command::new("cmd.exe")
                .current_dir(root)
                .arg("/K")
                .creation_flags(0x0000_0010)
                .spawn()?;
            Ok(())
        }
        Err(error) => Err(error.into()),
    }
}
#[cfg(all(unix, not(target_os = "macos")))]
fn open_terminal(root: &Path) -> AppResult<()> {
    for (program, option) in [
        ("gnome-terminal", "--working-directory"),
        ("konsole", "--workdir"),
        ("xfce4-terminal", "--working-directory"),
    ] {
        match proc::command(program).arg(option).arg(root).spawn() {
            Ok(_) => return Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
    }
    proc::command("x-terminal-emulator")
        .current_dir(root)
        .spawn()?;
    Ok(())
}
pub(crate) fn remote_web_url(raw: &str) -> AppResult<Url> {
    let raw = raw.trim();
    let candidate = if raw.contains("://") {
        raw.to_owned()
    } else if let Some((host, path)) = raw.split_once(':') {
        if matches!(host, "javascript" | "data" | "file" | "ext" | "mailto")
            || host.len() <= 1
            || host.contains(['/', '\\'])
        {
            return Err(AppError::c("git.remoteNotWeb"));
        }
        format!(
            "https://{}/{}",
            host.split('@').next_back().unwrap_or(host),
            path.trim_start_matches('/')
        )
    } else {
        return Err(AppError::c("git.remoteNotWeb"));
    };
    let mut url = Url::parse(&candidate).map_err(|_| AppError::c("git.remoteNotWeb"))?;
    if url.scheme() == "ssh" {
        let host = url
            .host_str()
            .ok_or_else(|| AppError::c("git.remoteNotWeb"))?;
        let host = if host.contains(':') && !host.starts_with('[') {
            format!("[{host}]")
        } else {
            host.to_owned()
        };
        url = Url::parse(&format!("https://{host}{}", url.path()))
            .map_err(|_| AppError::c("git.remoteNotWeb"))?;
    }
    if !matches!(url.scheme(), "https" | "http") || url.host_str().is_none() {
        return Err(AppError::c("git.remoteNotWeb"));
    }
    let _ = url.set_username("");
    let _ = url.set_password(None);
    url.set_query(None);
    url.set_fragment(None);
    let path = url
        .path()
        .trim_end_matches('/')
        .trim_end_matches(".git")
        .to_owned();
    url.set_path(&path);
    Ok(url)
}
fn selected_remote_web_url(root: &str, name: Option<String>) -> AppResult<Url> {
    let name = if let Some(name) = name {
        super::git_config::check_remote(root, &name)?;
        name
    } else {
        // Preserve the default for older callers without an explicit selection.
        let names = super::git_config::remote_names(root, None)?;
        names
            .iter()
            .find(|name| *name == "origin")
            .or_else(|| names.first())
            .ok_or_else(|| AppError::c("git.noRemote"))?
            .clone()
    };
    let selected = super::git_config::read_remote(root, name, None)?
        .ok_or_else(|| AppError::c("git.unknownRemote"))?;
    remote_web_url(&selected.url)
}

#[tauri::command(async)]
pub fn git_open_remote(
    state: State<'_, AppState>,
    root: String,
    name: Option<String>,
) -> AppResult<()> {
    let root = state.authorize(&root)?;
    let root = root.to_string_lossy();
    let url = selected_remote_web_url(&root, name)?;
    open_web_url(&url)
}

pub(crate) fn open_web_url(url: &Url) -> AppResult<()> {
    #[cfg(target_os = "macos")]
    let status = proc::command("open").arg(url.as_str()).status();
    #[cfg(windows)]
    let status = proc::command("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url.as_str()])
        .status();
    if !status?.success() {
        return Err(AppError::c("fs.revealStatus"));
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_prepare_config(
    state: State<'_, AppState>,
    root: Option<String>,
    scope: String,
) -> AppResult<String> {
    let path = if scope == "global" {
        super::git_config::global_path()?
    } else if scope == "global-ignore" {
        super::git_ignore_config::configured_path()?
    } else {
        let root = root.ok_or_else(|| AppError::c("git.configUnavailable"))?;
        let root = state.authorize(&root)?;
        if scope == "ignore" {
            let path = root.join(".gitignore");
            crate::state::assert_inside(&root, &path)?;
            if std::fs::symlink_metadata(&path).is_ok_and(|meta| meta.file_type().is_symlink()) {
                return Err(AppError::c("fs.symlinkUnsupported"));
            }
            path
        } else if scope == "local" {
            let (ok, text) = super::git::run_text_with_timeout(
                &root.to_string_lossy(),
                &["rev-parse", "--git-path", "config"],
            )?;
            if !ok {
                return Err(AppError::new(text));
            }
            let path = PathBuf::from(text.trim());
            if path.is_absolute() {
                path
            } else {
                root.join(path)
            }
        } else {
            return Err(AppError::c("git.configUnavailable"));
        }
    };
    if !path.exists() {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)?;
    }
    let path = paths::canon(&path)?;
    if !std::fs::metadata(&path)?.is_file() {
        return Err(AppError::c("git.configUnavailable"));
    }
    state.grant_config(path.clone());
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn git_open_config(state: State<'_, AppState>, path: String) -> AppResult<()> {
    let canonical = paths::canon(Path::new(&path))?;
    if !state.is_granted_config(&canonical) || !canonical.is_file() {
        return Err(AppError::c("workspace.notAuthorized"));
    }
    super::git_file_open::open_text(&canonical)
}

#[cfg(test)]
mod tests {
    #[test]
    fn inactive_tab_tools_keep_window_authorization_without_a_git_view() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let state = crate::state::AppState::default();
        let root = repo.root.to_string_lossy().into_owned();
        state
            .sync_tabs("owner", std::slice::from_ref(&root))
            .unwrap();
        state.register_root("owner", &repo.root).unwrap();
        state.unregister_root("owner", &root);
        assert!(state.authorize_project_window("owner", &root).is_ok());
        assert!(state.authorize(&root).is_err());
        assert!(state.authorize_project_window("other", &root).is_err());
        state.sync_tabs("owner", &[]).unwrap();
        assert!(state.authorize_project_window("owner", &root).is_err());
    }
    #[test]
    fn local_file_actions_reject_missing_files_and_outside_paths() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file.txt", "local");
        assert!(super::existing_file(&repo.root, "file.txt").is_ok());
        std::fs::remove_file(repo.root.join("file.txt")).unwrap();
        assert_eq!(
            super::existing_file(&repo.root, "file.txt")
                .unwrap_err()
                .code,
            "io.notFound"
        );
        assert!(super::existing_file(&repo.root, "../outside").is_err());
    }
    #[test]
    fn git_folder_resolves_linked_worktrees() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        let linked = repo.root.join("linked");
        repo.git(&["worktree", "add", "-b", "linked", linked.to_str().unwrap()]);
        let resolved = super::git_directory(&linked).unwrap();
        assert!(resolved.is_dir());
        assert_ne!(resolved, linked.join(".git"));
        assert!(resolved.ends_with("worktrees/linked"));
    }
    #[test]
    fn viewing_a_remote_opens_only_its_current_fetch_address() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let resolve = |name: Option<&str>| {
            super::selected_remote_web_url(repo.path(), name.map(str::to_owned))
        };
        assert_eq!(resolve(None).unwrap_err().code, "git.noRemote");
        repo.git(&[
            "remote",
            "add",
            "group/team",
            "git@example.org:team/web.git",
        ]);
        repo.git(&[
            "remote",
            "set-url",
            "--push",
            "group/team",
            "ssh://git@example.net/write.git",
        ]);
        assert_eq!(
            resolve(None).unwrap().as_str(),
            "https://example.org/team/web"
        );
        repo.git(&["remote", "add", "origin", "https://example.com/main.git"]);
        assert_eq!(resolve(None).unwrap().as_str(), "https://example.com/main");
        assert_eq!(
            resolve(Some("group/team")).unwrap().as_str(),
            "https://example.org/team/web"
        );
        repo.git(&["remote", "remove", "group/team"]);
        assert_eq!(
            resolve(Some("group/team")).unwrap_err().code,
            "git.unknownRemote"
        );
        assert_eq!(
            resolve(Some("--push")).unwrap_err().code,
            "git.invalidRemote"
        );
    }

    use super::remote_web_url;
    #[test]
    fn remote_web_urls_convert_ssh_and_remove_credentials() {
        for (raw, expected) in [
            (
                "git@github.com:owner/repo.git",
                "https://github.com/owner/repo",
            ),
            (
                "ssh://git@git.example.com:2222/group/repo.git",
                "https://git.example.com/group/repo",
            ),
            (
                "https://token:secret@example.com/repo.git?auth=token#part",
                "https://example.com/repo",
            ),
            (
                "http://git.example.com/team/repo.git/",
                "http://git.example.com/team/repo",
            ),
        ] {
            assert_eq!(remote_web_url(raw).unwrap().as_str(), expected);
        }
        for raw in [
            "/tmp/repo.git",
            "C:\\repo.git",
            "file:///tmp/repo",
            "ext::danger",
            "javascript:alert(1)",
            "ftp://example.com/repo",
        ] {
            assert!(remote_web_url(raw).is_err(), "{raw}");
        }
    }
}
