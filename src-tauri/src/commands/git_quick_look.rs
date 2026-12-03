//! Explicit macOS Quick Look; one owned system viewer and bounded historical blobs.
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
#[cfg(target_os = "macos")]
use parking_lot::Mutex;
#[cfg(target_os = "macos")]
use std::sync::{atomic::Ordering, Arc};
use std::{
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
};
use tauri::{State, Window};
const MAX_BYTES: usize = 8 * 1024 * 1024;
#[derive(Default)]
pub struct Viewer {
    #[cfg(target_os = "macos")]
    active: Mutex<Option<Active>>,
}
#[cfg(target_os = "macos")]
struct Active {
    id: String,
    owner: String,
    pid: u32,
    finished: Arc<AtomicBool>,
    temporary: Option<PathBuf>,
}
impl Viewer {
    #[cfg(not(target_os = "macos"))]
    pub fn close(&self, _owner: Option<&str>) {}
    #[cfg(target_os = "macos")]
    pub fn close(&self, owner: Option<&str>) {
        let mut active = self.active.lock();
        if active
            .as_ref()
            .is_some_and(|value| owner.is_none_or(|owner| value.owner == owner))
        {
            if let Some(value) = active.take() {
                if !value.finished.swap(true, Ordering::AcqRel) {
                    #[cfg(target_os = "macos")]
                    unsafe {
                        libc::kill(-(value.pid as i32), libc::SIGKILL);
                    }
                }
                // Exit can terminate the waiter before it runs; dispose owned files synchronously.
                if let Some(directory) = value.temporary {
                    let _ = std::fs::remove_dir_all(directory);
                }
            }
        }
    }
}
pub(super) fn prepare(
    root: &Path,
    rel: &str,
    revision: Option<&str>,
    staged: bool,
    cancel: &AtomicBool,
) -> AppResult<(PathBuf, Option<PathBuf>)> {
    if rel.is_empty() || rel.len() > 4096 || rel.contains('\0') {
        return Err(AppError::c("git.invalidQuery"));
    }
    let current = crate::state::resolve_in_root(root, rel)?;
    crate::state::assert_inside(root, &current)?;
    if revision.is_none() && !staged {
        let metadata = std::fs::symlink_metadata(&current)?;
        if !metadata.is_file() || metadata.file_type().is_symlink() {
            return Err(AppError::c("fs.symlinkUnsupported"));
        }
        if metadata.len() > MAX_BYTES as u64 {
            return Err(AppError::c("git.quickLookTooLarge"));
        }
        return Ok((current, None));
    }
    if let Some(revision) = revision {
        super::git_graph::valid_sha(revision)?;
    }
    let spec = if staged {
        format!(":0:{rel}")
    } else {
        format!("{}:{rel}", revision.unwrap())
    };
    let root_text = root.to_string_lossy();
    let size = super::git_graph::bounded(
        &root_text,
        &super::git_graph::strings(&["cat-file", "-s", &spec]),
        1024,
        Some(cancel),
    )?;
    if String::from_utf8_lossy(&size)
        .trim()
        .parse::<usize>()
        .map_err(|_| AppError::c("git.invalidQuery"))?
        > MAX_BYTES
    {
        return Err(AppError::c("git.quickLookTooLarge"));
    }
    let bytes = super::git_graph::bounded(
        &root_text,
        &super::git_graph::strings(&["cat-file", "blob", &spec]),
        MAX_BYTES,
        Some(cancel),
    )?;
    let directory = std::env::temp_dir().join(format!("gitgt-quicklook-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&directory)?;
    let path = directory.join(
        Path::new(rel)
            .file_name()
            .ok_or_else(|| AppError::c("git.invalidQuery"))?,
    );
    if let Err(error) = std::fs::write(&path, bytes) {
        let _ = std::fs::remove_dir_all(&directory);
        return Err(error.into());
    }
    Ok((path, Some(directory)))
}
#[tauri::command(async)]
pub fn git_quick_look(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    revision: Option<String>,
    staged: Option<bool>,
    request_id: String,
) -> AppResult<()> {
    let root = state.authorize_window(window.label(), &root)?;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (root, rel, revision, staged, request_id);
        Err(AppError::c("git.quickLookUnsupported"))
    }
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::process::CommandExt;
        let guard =
            super::git_graph::read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
        super::project_tools::existing_file(&root, &rel)?;
        let (path, temporary) = prepare(
            &root,
            &rel,
            revision.as_deref(),
            staged.unwrap_or(false),
            &guard.job.cancel,
        )?;
        if guard.job.cancel.load(Ordering::Relaxed) {
            if let Some(path) = temporary {
                let _ = std::fs::remove_dir_all(path);
            }
            return Err(AppError::c("git.readCancelled"));
        }
        // Serialize replacement through registration, so two requests cannot leave an unowned viewer.
        let mut active = state.quick_look.active.lock();
        if let Some(previous) = active.take() {
            if !previous.finished.swap(true, Ordering::AcqRel) {
                unsafe {
                    libc::kill(-(previous.pid as i32), libc::SIGKILL);
                }
            }
            if let Some(directory) = previous.temporary {
                let _ = std::fs::remove_dir_all(directory);
            }
        }
        let mut command = crate::proc::command("/usr/bin/qlmanage");
        command
            .args(["-p"])
            .arg(&path)
            .process_group(0)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        let mut child = match command.spawn() {
            Ok(value) => value,
            Err(error) => {
                if let Some(path) = temporary {
                    let _ = std::fs::remove_dir_all(path);
                }
                return Err(error.into());
            }
        };
        let id = uuid::Uuid::new_v4().to_string();
        let finished = Arc::new(AtomicBool::new(false));
        *active = Some(Active {
            id: id.clone(),
            owner: window.label().into(),
            pid: child.id(),
            finished: finished.clone(),
            temporary: temporary.clone(),
        });
        drop(active);
        let viewer = state.quick_look.clone();
        std::thread::spawn(move || {
            // A blocking wait owns the child; no polling or background preview WebView.
            let _ = child.wait();
            finished.store(true, Ordering::Release);
            let mut active = viewer.active.lock();
            if active.as_ref().is_some_and(|value| value.id == id) {
                active.take();
            }
            drop(active);
            if let Some(path) = temporary {
                let _ = std::fs::remove_dir_all(path);
            }
        });
        Ok(())
    }
}
#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    #[test]
    fn closing_the_owner_removes_temporary_data_before_application_exit() {
        let directory =
            std::env::temp_dir().join(format!("gitgt-quicklook-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        std::fs::write(directory.join("preview.txt"), b"owned preview").unwrap();
        let viewer = Viewer::default();
        *viewer.active.lock() = Some(Active {
            id: "test".into(),
            owner: "window-a".into(),
            pid: 0,
            finished: Arc::new(AtomicBool::new(true)),
            temporary: Some(directory.clone()),
        });
        viewer.close(Some("window-b"));
        assert!(directory.exists());
        viewer.close(Some("window-a"));
        assert!(!directory.exists());
        assert!(viewer.active.lock().is_none());
    }
    #[test]
    fn historical_preview_uses_the_selected_blob_and_removes_only_owned_temporary_data() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file.txt", "old\n");
        let sha = repo.commit("Old");
        repo.write("file.txt", "new\n");
        let (path, directory) = prepare(
            &repo.root,
            "file.txt",
            Some(&sha),
            false,
            &AtomicBool::new(false),
        )
        .unwrap();
        assert_eq!(std::fs::read_to_string(path).unwrap(), "old\n");
        std::fs::remove_dir_all(directory.unwrap()).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("file.txt")).unwrap(),
            "new\n"
        );
        assert!(prepare(
            &repo.root,
            "../outside",
            None,
            false,
            &AtomicBool::new(false)
        )
        .is_err());
    }
}
