//! Export one committed tree. The save panel is the only source of a destination path.
use super::{
    git_command_history,
    git_graph::{limits, local_bounded, local_git, read_job, stream, strings, valid_sha},
    git_repositories::common_git_directory,
};
use crate::{
    error::{AppError, AppResult},
    paths,
    state::AppState,
};
use std::{
    fs::{self, OpenOptions},
    io::{self, Read},
    path::{Component, Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::SystemTime,
};
use tauri::{Manager, Window};
use tauri_plugin_dialog::DialogExt;

// Disk output only. Never buffer an archive in memory or pass its contents through IPC.
pub(crate) const ZIP_LIMIT: u64 = 1024 * 1024 * 1024;

fn check_cancel(cancel: &AtomicBool) -> AppResult<()> {
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(())
}

fn archive_name(root: &Path, sha: &str, cancel: &AtomicBool) -> AppResult<String> {
    valid_sha(sha)?;
    let commit = local_bounded(
        &root.to_string_lossy(),
        &[
            "--no-replace-objects",
            "rev-parse",
            "--verify",
            &format!("{sha}^{{commit}}"),
        ],
        128,
        cancel,
    )?;
    if !String::from_utf8_lossy(&commit)
        .trim()
        .eq_ignore_ascii_case(sha)
    {
        return Err(AppError::c("git.invalidSha"));
    }
    let name: String = root
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .chars()
        .take(48)
        .map(|c| {
            if c.is_alphanumeric() || "-_".contains(c) {
                c
            } else {
                '-'
            }
        })
        .collect();
    let name = name.trim_matches('-');
    Ok(format!(
        "{}-{}",
        if name.is_empty() { "source" } else { name },
        &sha[..12]
    ))
}

fn unsafe_path() -> AppError {
    AppError::c("git.archivePath")
}

fn destination(root: &Path, path: &Path) -> AppResult<PathBuf> {
    let target = validated_destination(path)?;
    if paths::is_inside(
        &common_git_directory(root)?,
        target.parent().ok_or_else(unsafe_path)?,
    ) {
        return Err(unsafe_path());
    }
    Ok(target)
}

pub(crate) fn validated_destination(path: &Path) -> AppResult<PathBuf> {
    let file = path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(unsafe_path)?;
    if !path.is_absolute()
        || paths::invalid_name_reason(file).is_some()
        || !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("zip"))
        || path.components().any(|part| {
            part == Component::ParentDir || part.as_os_str().eq_ignore_ascii_case(".git")
        })
    {
        return Err(unsafe_path());
    }
    let parent = paths::canon(path.parent().ok_or_else(unsafe_path)?)?;
    if parent
        .components()
        .any(|p| p.as_os_str().eq_ignore_ascii_case(".git"))
    {
        return Err(unsafe_path());
    }
    Ok(parent.join(file))
}

// Recheck the index and HEAD even when a tracked file is currently absent or staged for removal.
fn snapshot(root: &Path, path: &Path, cancel: &AtomicBool) -> AppResult<Option<(u64, SystemTime)>> {
    if let Some(rel) = paths::rel_in(root, path) {
        // A submodule or a nested working tree has an independent index.
        if path
            .ancestors()
            .skip(1)
            .take_while(|dir| *dir != root)
            .any(|dir| dir.join(".git").symlink_metadata().is_ok())
        {
            return Err(unsafe_path());
        }
        let tracked = local_bounded(
            &root.to_string_lossy(),
            &[
                "ls-files",
                "-z",
                "--cached",
                "--with-tree=HEAD",
                "--",
                &format!(":(literal,icase){rel}"),
            ],
            limits().normal.output_bytes,
            cancel,
        )?;
        if !tracked.is_empty() {
            return Err(unsafe_path());
        }
    }
    disk_snapshot(path)
}

pub(crate) fn disk_snapshot(path: &Path) -> AppResult<Option<(u64, SystemTime)>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() => {
            #[cfg(unix)]
            {
                use std::os::unix::fs::MetadataExt;
                if meta.nlink() != 1 {
                    return Err(unsafe_path());
                }
            }
            #[cfg(windows)]
            {
                use std::os::windows::fs::MetadataExt;
                if meta.file_attributes() & 0x400 != 0 {
                    return Err(unsafe_path());
                }
            }
            Ok(Some((meta.len(), meta.modified()?)))
        }
        Ok(_) => Err(unsafe_path()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(AppError::io(path, e)),
    }
}

// Git archive converts selected blobs for the working tree. Disable external filter
// drivers for this invocation only, including Git LFS downloads and custom smudges.
fn disable_filters(
    root: &str,
    command: &mut std::process::Command,
    cancel: &AtomicBool,
) -> AppResult<()> {
    let keys = match local_bounded(
        root,
        &[
            "config",
            "--null",
            "--name-only",
            "--get-regexp",
            r"^filter\..*\.(smudge|process|required)$",
        ],
        limits().stderr_bytes,
        cancel,
    ) {
        Ok(bytes) => bytes,
        Err(error) if error.params.get("exitCode").is_some_and(|code| code == "1") => return Ok(()),
        Err(error) => return Err(error),
    };
    for key in std::str::from_utf8(&keys)
        .map_err(|_| AppError::c("git.invalidQuery"))?
        .split_terminator('\0')
    {
        if key.contains('=') || key.chars().any(char::is_control) {
            return Err(AppError::c("git.invalidQuery"));
        }
        let value = if key.ends_with(".required") {
            "false"
        } else {
            ""
        };
        command.arg("-c").arg(format!("{key}={value}"));
    }
    Ok(())
}

pub(crate) struct PendingZip(PathBuf);
impl Drop for PendingZip {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

impl PendingZip {
    pub(crate) fn create(target: &Path) -> AppResult<(Self, fs::File)> {
        let tmp = target.with_file_name(format!(".gitgt-{}.tmp", uuid::Uuid::new_v4()));
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let file = options.open(&tmp).map_err(|e| AppError::io(target, e))?;
        Ok((Self(tmp), file))
    }

    pub(crate) fn publish(self, target: &Path, replace: bool) -> AppResult<()> {
        if replace {
            // The native save panel already confirmed replacing this file.
            paths::rename_retry(&self.0, target)
        } else {
            // Publish without overwriting a file created between the save panel and completion.
            fs::hard_link(&self.0, target)
        }
        .map_err(|e| AppError::io(target, e))
    }
}

fn export(
    root: &Path,
    sha: &str,
    prefix: &str,
    selected: &Path,
    cancel: &AtomicBool,
    limit: u64,
) -> AppResult<()> {
    check_cancel(cancel)?;
    let target = destination(root, selected)?;
    let before = snapshot(root, &target, cancel)?;
    let (tmp, mut file) = PendingZip::create(&target)?;
    let root_text = root.to_string_lossy();
    let args = strings(&[
        "--no-replace-objects",
        "-c",
        &format!("core.bigFileThreshold={}", limits().normal.output_bytes),
        "archive",
        "--format=zip",
        &format!("--prefix={prefix}/"),
        sha,
        "--",
    ]);
    let mut command = local_git(&root_text);
    let stop = Arc::new(AtomicBool::new(false));
    let done = stop.clone();
    // The shared runner normally records stdout. ZIP bytes can include private source data.
    let _private = git_command_history::suppress();
    disable_filters(&root_text, &mut command, cancel)?;
    command.args(&args);
    let complete = stream(
        &mut command,
        &root_text,
        &args,
        Some(cancel),
        None,
        limits().operation_timeout_seconds,
        stop,
        move |mut stdout| {
            let result = (|| {
                io::copy(&mut stdout.by_ref().take(limit), &mut file)?;
                if stdout.read(&mut [0])? != 0 {
                    return Ok(false);
                }
                file.sync_all()?;
                Ok(true)
            })();
            if !matches!(result, Ok(true)) {
                done.store(true, Ordering::Relaxed);
            }
            result
        },
    )?;
    if !complete {
        return Err(AppError::c("git.archiveLimit"));
    }
    let _write = crate::state::begin_git_write()?;
    check_cancel(cancel)?;
    if destination(root, selected)? != target || snapshot(root, &target, cancel)? != before {
        return Err(unsafe_path());
    }
    check_cancel(cancel)?;
    tmp.publish(&target, before.is_some())
}

#[tauri::command]
pub async fn git_export_archive(
    window: Window,
    root: String,
    request_id: String,
    sha: String,
    title: String,
) -> AppResult<bool> {
    if title.is_empty() || title.len() > 240 || title.chars().any(char::is_control) {
        return Err(AppError::c("git.invalidQuery"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        static ACTIVE: parking_lot::Mutex<()> = parking_lot::Mutex::new(());
        let _active = ACTIVE
            .try_lock()
            .ok_or_else(|| AppError::c("git.readBusy"))?;
        let state = window.state::<AppState>();
        let root = state.authorize_window(window.label(), &root)?;
        let guard = read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
        let cancel = &guard.job.cancel;
        let name = archive_name(&root, &sha, cancel)?;
        let mut dialog = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title(title)
            .set_file_name(format!("{name}.zip"))
            .add_filter("ZIP", &["zip"]);
        if let Ok(downloads) = window.path().download_dir() {
            dialog = dialog.set_directory(downloads);
        }
        check_cancel(cancel)?;
        let Some(selected) = dialog.blocking_save_file() else {
            return Ok(false);
        };
        let path = selected.into_path().map_err(|_| unsafe_path())?;
        export(&root, &sha, &name, &path, cancel, ZIP_LIMIT).map_err(|error| {
            if error.code.starts_with("io.") {
                AppError::p(
                    "git.archiveWrite",
                    [(
                        "error",
                        error.params.get("error").cloned().unwrap_or_default(),
                    )],
                )
            } else {
                error
            }
        })?;
        Ok(true)
    })
    .await
    .map_err(|_| AppError::c("git.readFailed"))?
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;

    #[test]
    fn archive_exports_the_pinned_tree_with_attributes_and_no_external_filters() {
        let repo = TestRepo::new();
        repo.write("old.txt", "committed text");
        repo.write("hidden.txt", "do not export");
        repo.write(
            ".gitattributes",
            "hidden.txt export-ignore\nold.txt filter=external\n",
        );
        let old = repo.commit("first");
        repo.git(&["mv", "old.txt", "new.txt"]);
        let head = repo.commit("rename");
        repo.write("new.txt", "staged");
        repo.git(&["add", "new.txt"]);
        repo.write("new.txt", "unstaged");
        let before = repo.git(&["status", "--porcelain"]);
        repo.git(&["config", "filter.external.smudge", "false"]);
        repo.git(&["config", "filter.external.required", "true"]);
        let cancel = AtomicBool::new(false);
        let name = archive_name(&repo.root, &old, &cancel).unwrap();
        assert!(name.ends_with(&old[..12]));
        let zip = repo.root.join("source.ZIP");
        export(&repo.root, &old, &name, &zip, &cancel, ZIP_LIMIT).unwrap();
        let bytes = fs::read(&zip).unwrap();
        assert!(bytes.starts_with(b"PK\x03\x04"));
        assert!(bytes.ends_with(old.as_bytes()));
        let contains = |s: &str| bytes.windows(s.len()).any(|w| w == s.as_bytes());
        assert!(contains(&format!("{name}/old.txt")));
        assert!(!contains("new.txt") && !contains("hidden.txt"));
        fs::remove_file(zip).unwrap();
        assert_eq!(repo.git(&["status", "--porcelain"]), before);
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), head);
        assert_eq!(
            fs::read_to_string(repo.root.join("new.txt")).unwrap(),
            "unstaged"
        );
    }

    #[test]
    fn archive_protects_index_metadata_and_previous_output_on_failure_or_cancel() {
        let repo = TestRepo::new();
        repo.write("tracked.zip", "tracked");
        let sha = repo.commit("base");
        repo.git(&["rm", "--cached", "tracked.zip"]);
        repo.write("staged.zip", "staged");
        repo.git(&["add", "staged.zip"]);
        let cancel = AtomicBool::new(false);
        let name = archive_name(&repo.root, &sha, &cancel).unwrap();
        let blob = repo.git(&["rev-parse", "HEAD:tracked.zip"]);
        for invalid in ["HEAD", &sha[..12], &"a".repeat(40), blob.trim()] {
            assert!(archive_name(&repo.root, invalid, &cancel).is_err());
        }
        for path in ["tracked.zip", "staged.zip", ".git/bad.zip", "wrong.txt"] {
            let failure = export(
                &repo.root,
                &sha,
                &name,
                &repo.root.join(path),
                &cancel,
                ZIP_LIMIT,
            )
            .unwrap_err();
            assert_eq!(failure.code, "git.archivePath");
        }
        let zip = repo.root.join("old.zip");
        fs::write(&zip, "original").unwrap();
        #[cfg(unix)]
        {
            let link = repo.root.join("link.zip");
            std::os::unix::fs::symlink(&zip, &link).unwrap();
            assert!(export(&repo.root, &sha, &name, &link, &cancel, ZIP_LIMIT).is_err());
        }
        assert_eq!(
            export(&repo.root, &sha, &name, &zip, &cancel, 1)
                .unwrap_err()
                .code,
            "git.archiveLimit"
        );
        cancel.store(true, Ordering::Relaxed);
        assert_eq!(
            export(&repo.root, &sha, &name, &zip, &cancel, ZIP_LIMIT)
                .unwrap_err()
                .code,
            "git.readCancelled"
        );
        assert_eq!(fs::read_to_string(&zip).unwrap(), "original");
        assert!(!fs::read_dir(&repo.root).unwrap().any(|f| f
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with(".gitgt-")));
        cancel.store(false, Ordering::Relaxed);
        export(&repo.root, &sha, &name, &zip, &cancel, ZIP_LIMIT).unwrap();
        assert!(fs::read(zip).unwrap().ends_with(sha.as_bytes()));
    }
}
