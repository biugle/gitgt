//! Explicit OS file opening; historical/index content stays in bounded, owned temporary copies.
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use std::{path::Path, sync::atomic::Ordering};
use tauri::{AppHandle, State, Window};

pub(super) fn open_text(path: &Path) -> AppResult<()> {
    #[cfg(target_os = "macos")]
    let status = crate::proc::command("open")
        .args(["-t", "--"])
        .arg(path)
        .status()?;
    #[cfg(target_os = "linux")]
    {
        use gtk::gio::{self, prelude::AppInfoExt};
        // Always use the text handler, even for a worktree file marked executable.
        let editor = gio::AppInfo::default_for_type("text/plain", false)
            .ok_or_else(|| AppError::c("fs.revealStatus"))?;
        editor
            .launch(&[gio::File::for_path(path)], gio::AppLaunchContext::NONE)
            .map_err(|_| AppError::c("fs.revealStatus"))?;
        Ok(())
    }
    #[cfg(windows)]
    {
        windows::open_text(path)
    }
    #[cfg(target_os = "macos")]
    if !status.success() {
        return Err(AppError::c("fs.revealStatus"));
    }
    #[cfg(target_os = "macos")]
    Ok(())
}

#[tauri::command(async)]
pub fn git_open_with(
    app: AppHandle,
    window: Window,
    state: State<'_, AppState>,
    root: String,
    rel: String,
    revision: Option<String>,
    staged: bool,
    request_id: String,
    title: String,
) -> AppResult<()> {
    if title.len() > 512 || title.contains('\0') {
        return Err(AppError::c("git.invalidQuery"));
    }
    let root = state.authorize_window(window.label(), &root)?;
    let guard = super::git_graph::read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    let current = super::project_tools::existing_file(&root, &rel)?;
    let (path, temporary) = if revision.is_none() && !staged {
        (current, None)
    } else {
        super::git_quick_look::prepare(&root, &rel, revision.as_deref(), staged, &guard.job.cancel)
            .map_err(|error| {
                if error.code == "git.quickLookTooLarge" {
                    AppError::c("git.openWithTooLarge")
                } else {
                    error
                }
            })?
    };
    if let Some(directory) = &temporary {
        state.retain_external_file(directory.clone());
    }
    let result = (|| {
        if guard.job.cancel.load(Ordering::Relaxed) {
            return Err(AppError::c("git.readCancelled"));
        }
        if temporary.is_some() {
            let mut permissions = std::fs::metadata(&path)?.permissions();
            permissions.set_readonly(true);
            std::fs::set_permissions(&path, permissions)?;
        }
        #[cfg(target_os = "linux")]
        return choose_application(&app, &window, &path, &title);
        #[cfg(not(target_os = "linux"))]
        choose_application(&app, &path, &title)
    })();
    if let Some(directory) = temporary {
        if !matches!(result, Ok(true)) {
            state.release_external_file(&directory);
        }
    }
    result.map(|_| ())
}
pub(crate) fn remove_temporary(directory: &Path) -> std::io::Result<()> {
    // Windows cannot delete our read-only historical copies until their flag is cleared.
    #[cfg(windows)]
    for entry in std::fs::read_dir(directory)? {
        let path = entry?.path();
        let mut permissions = std::fs::metadata(&path)?.permissions();
        permissions.set_readonly(false);
        std::fs::set_permissions(path, permissions)?;
    }
    std::fs::remove_dir_all(directory)
}

#[cfg(target_os = "macos")]
fn choose_application(app: &AppHandle, path: &Path, title: &str) -> AppResult<bool> {
    use tauri_plugin_dialog::DialogExt;
    let Some(application) = app
        .dialog()
        .file()
        .set_title(title)
        .set_directory("/Applications")
        .add_filter("Application", &["app"])
        .blocking_pick_file()
    else {
        return Ok(false);
    };
    let application = application
        .into_path()
        .map_err(|error| AppError::new(error.to_string()))?;
    if application
        .extension()
        .is_none_or(|extension| extension != "app")
        || !application.is_dir()
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    if !crate::proc::command("open")
        .arg("-a")
        .arg(application)
        .arg("--")
        .arg(path)
        .status()?
        .success()
    {
        return Err(AppError::c("fs.revealStatus"));
    }
    Ok(true)
}
#[cfg(windows)]
fn choose_application(_app: &AppHandle, path: &Path, _title: &str) -> AppResult<bool> {
    windows::choose(path)
}

#[cfg(target_os = "linux")]
fn choose_application(
    app: &AppHandle,
    parent: &Window,
    path: &Path,
    title: &str,
) -> AppResult<bool> {
    use gtk::{gio, prelude::*, AppChooserDialog, DialogFlags, ResponseType};

    let (send, receive) = std::sync::mpsc::sync_channel(1);
    let path = path.to_owned();
    let parent = parent.clone();
    let title = title.to_owned();
    app.run_on_main_thread(move || {
        let result = (|| {
            let parent = parent
                .gtk_window()
                .map_err(|e| AppError::new(e.to_string()))?;
            let file = gio::File::for_path(path);
            let dialog = AppChooserDialog::new(
                Some(&parent),
                DialogFlags::MODAL | DialogFlags::DESTROY_WITH_PARENT,
                &file,
            );
            dialog.set_title(&title);
            let selected = dialog.run() == ResponseType::Ok;
            let application = if selected { dialog.app_info() } else { None };
            dialog.close();
            let Some(application) = application else {
                return Ok(false);
            };
            application
                .launch(&[file], gio::AppLaunchContext::NONE)
                .map_err(|_| AppError::c("fs.revealStatus"))?;
            Ok(true)
        })();
        let _ = send.send(result);
    })
    .map_err(|e| AppError::new(e.to_string()))?;
    receive.recv().map_err(|_| AppError::c("fs.revealStatus"))?
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::{ffi::c_void, os::windows::ffi::OsStrExt};
    type Pointer = *mut c_void;
    #[repr(C)]
    struct ShellExecuteInfo {
        size: u32,
        mask: u32,
        window: Pointer,
        verb: *const u16,
        file: *const u16,
        parameters: *const u16,
        directory: *const u16,
        show: i32,
        instance: Pointer,
        id_list: Pointer,
        class: *const u16,
        class_key: Pointer,
        hot_key: u32,
        icon: Pointer,
        process: Pointer,
    }
    #[repr(C)]
    struct OpenWithInfo {
        file: *const u16,
        class: *const u16,
        flags: u32,
    }
    #[link(name = "shell32")]
    unsafe extern "system" {
        fn ShellExecuteExW(info: *mut ShellExecuteInfo) -> i32;
        fn SHOpenWithDialog(window: Pointer, info: *const OpenWithInfo) -> i32;
    }
    #[link(name = "ole32")]
    unsafe extern "system" {
        fn CoInitializeEx(reserved: Pointer, flags: u32) -> i32;
        fn CoUninitialize();
    }
    struct Apartment(bool);
    impl Apartment {
        fn new() -> AppResult<Self> {
            let result = unsafe { CoInitializeEx(std::ptr::null_mut(), 2) };
            if result >= 0 {
                return Ok(Self(true));
            }
            if result == 0x80010106u32 as i32 {
                return Ok(Self(false));
            }
            Err(AppError::p(
                "io.other",
                [("error", format!("COM initialization: {result:#x}"))],
            ))
        }
    }
    impl Drop for Apartment {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() }
            }
        }
    }
    fn wide(value: &std::ffi::OsStr) -> Vec<u16> {
        value.encode_wide().chain(Some(0)).collect()
    }
    pub(super) fn open_text(path: &Path) -> AppResult<()> {
        let _apartment = Apartment::new()?;
        let path = wide(path.as_os_str());
        let verb = wide(std::ffi::OsStr::new("open"));
        let class = wide(std::ffi::OsStr::new(".txt"));
        // The .txt class resolves the user's default text editor even for extensionless Git files.
        // No process handle is retained and no hardcoded editor or command shell is involved.
        let mut info: ShellExecuteInfo = unsafe { std::mem::zeroed() };
        info.size = std::mem::size_of::<ShellExecuteInfo>() as u32;
        info.mask = 0x1 | 0x100; // SEE_MASK_CLASSNAME | SEE_MASK_NOASYNC
        info.verb = verb.as_ptr();
        info.file = path.as_ptr();
        info.class = class.as_ptr();
        info.show = 1;
        if unsafe { ShellExecuteExW(&mut info) } == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        Ok(())
    }
    pub(super) fn choose(path: &Path) -> AppResult<bool> {
        let _apartment = Apartment::new()?;
        let path = wide(path.as_os_str());
        let info = OpenWithInfo {
            file: path.as_ptr(),
            class: std::ptr::null(),
            flags: 0x4 | 0x20,
        }; // execute, hide registration
        let result = unsafe { SHOpenWithDialog(std::ptr::null_mut(), &info) };
        if result == 0x800704c7u32 as i32 {
            return Ok(false);
        } // user cancelled
        if result < 0 {
            return Err(AppError::p(
                "io.other",
                [("error", format!("Open with: {result:#x}"))],
            ));
        }
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pending_and_opened_copies_are_bounded_and_cleaned_without_touching_unowned_files() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("keep.txt", "unowned");
        let state = AppState::default();
        let mut copies = Vec::new();
        for index in 0..9 {
            let directory = repo.root.join(format!("copy-{index}"));
            std::fs::create_dir(&directory).unwrap();
            let path = directory.join("snapshot.txt");
            std::fs::write(&path, "readonly snapshot").unwrap();
            let mut permissions = std::fs::metadata(&path).unwrap().permissions();
            permissions.set_readonly(true);
            std::fs::set_permissions(path, permissions).unwrap();
            state.retain_external_file(directory.clone());
            copies.push(directory);
        }
        assert!(!copies[0].exists());
        state.release_external_file(&copies[1]);
        assert!(!copies[1].exists());
        state.cleanup_external_files();
        assert!(copies.iter().all(|path| !path.exists()));
        assert_eq!(
            std::fs::read_to_string(repo.root.join("keep.txt")).unwrap(),
            "unowned"
        );
    }
}
