//! A desktop process can outlive a CLI installer. Supplement its PATH with
//! current local install directories without changing the process environment.
use std::{
    ffi::{OsStr, OsString},
    os::windows::ffi::OsStringExt,
    path::{Component, Path, PathBuf, Prefix},
};
use windows_sys::{
    core::{w, PCWSTR},
    Win32::System::Registry::{
        RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_EXPAND_SZ,
        RRF_RT_REG_SZ,
    },
};

fn read_path(hive: HKEY, key: PCWSTR) -> Option<OsString> {
    // One bounded read, including the terminator. Windows expands REG_EXPAND_SZ.
    let mut value = vec![0u16; 32768];
    let mut bytes = std::mem::size_of_val(value.as_slice()) as u32;
    // SAFETY: callers use predefined hives and static NUL-terminated keys.
    // The writable buffer is at least 'bytes' long for the duration of the call.
    let status = unsafe {
        RegGetValueW(
            hive,
            key,
            w!("Path"),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
            std::ptr::null_mut(),
            value.as_mut_ptr().cast(),
            &mut bytes,
        )
    };
    if status != 0 || bytes % 2 != 0 {
        return None;
    }
    let path = value.get(..bytes as usize / 2)?.strip_suffix(&[0])?;
    (!path.contains(&0)).then(|| OsString::from_wide(path))
}

// Supplemental entries must not cause UNC lookups or search the current repo.
fn local(dir: &Path) -> bool {
    dir.is_absolute()
        && matches!(dir.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
}

fn append_local(dirs: &mut Vec<PathBuf>, path: &OsStr) {
    dirs.extend(
        std::env::split_paths(path)
            .filter(|dir| local(dir))
            .take(256),
    );
}

pub(super) fn append_installed(dirs: &mut Vec<PathBuf>) {
    let machine = w!(r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment");
    for (hive, key) in [
        (HKEY_LOCAL_MACHINE, machine),
        (HKEY_CURRENT_USER, w!("Environment")),
    ] {
        if let Some(path) = read_path(hive, key) {
            append_local(dirs, &path);
        }
    }
    if let Some(roaming) = std::env::var_os("APPDATA") {
        let npm = PathBuf::from(roaming).join("npm");
        if local(&npm) {
            dirs.push(npm);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refreshed_path_finds_new_windows_launchers_without_mutating_environment() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let install = root.join("安装 目录");
        std::fs::create_dir_all(&install).unwrap();
        let mut dirs = vec![root.clone()];
        let locate = |dirs: &[PathBuf]| super::super::locate_in("claude", dirs, None);
        assert!(locate(&dirs).is_none());
        append_local(&mut dirs, install.as_os_str());
        for suffix in ["", ".bat", ".cmd", ".exe"] {
            let path = install.join(format!("claude{suffix}"));
            std::fs::write(&path, []).unwrap();
            assert_eq!(locate(&dirs), Some(path));
        }
        let first = root.join("claude.cmd");
        std::fs::write(&first, []).unwrap();
        assert_eq!(locate(&dirs), Some(first));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn supplemental_search_preserves_process_priority_and_ignores_nonlocal_entries() {
        let mut dirs = vec![PathBuf::from(r"C:\existing")];
        append_local(
            &mut dirs,
            OsStr::new(
                r#";.;tools;C:relative;\root;\\server\share\bin;"D:\工具;dir\bin";D:\Program Files\CLI"#,
            ),
        );
        assert_eq!(
            dirs,
            [
                PathBuf::from(r"C:\existing"),
                PathBuf::from(r"D:\工具;dir\bin"),
                PathBuf::from(r"D:\Program Files\CLI"),
            ]
        );
    }
}
