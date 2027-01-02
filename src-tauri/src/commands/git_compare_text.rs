//! A plain-text comparison has no repository, index, or user-supplied filesystem path.
use super::{git, git_graph};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{AppHandle, State, Window};

struct Scratch(PathBuf);

impl Scratch {
    fn new() -> AppResult<Self> {
        let path = std::env::temp_dir().join(format!("gitgt-text-diff-{}", uuid::Uuid::new_v4()));
        let mut builder = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&path)?;
        Ok(Self(path))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn compare(
    left: String,
    right: String,
    limits: &git::PreviewValues,
    cancel: &AtomicBool,
) -> AppResult<Option<String>> {
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    if [left.as_str(), right.as_str()]
        .into_iter()
        .any(|text| text.len() > git::preview_defaults().bytes.max || text.contains('\0'))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    compare_text(
        left,
        right,
        git::preview_patch_options(false),
        limits,
        cancel,
    )
}

pub(super) fn compare_text(
    left: String,
    right: String,
    options: &[&str],
    limits: &git::PreviewValues,
    cancel: &AtomicBool,
) -> AppResult<Option<String>> {
    if left == right {
        return Ok(Some(String::new()));
    }
    let scratch = Scratch::new()?;
    fs::write(scratch.0.join("text"), right)?;
    let bytes = git::read_untracked_patch(
        &scratch.0.to_string_lossy(),
        "text",
        Some(left.into_bytes()),
        false,
        limits.bytes,
        cancel,
        options,
    )?;
    if bytes.len() > limits.bytes {
        return Ok(None);
    }
    let patch = String::from_utf8(bytes).map_err(|_| AppError::c("git.readFailed"))?;
    Ok((!git::preview_too_large(&patch, limits)).then_some(patch))
}

#[tauri::command(async)]
pub fn git_compare_text(
    app: AppHandle,
    window: Window,
    state: State<'_, AppState>,
    left: String,
    right: String,
    request_id: String,
) -> AppResult<Option<String>> {
    let read = git_graph::read_job(&state, &window, "", &request_id)?;
    compare(left, right, &git::preview_limits(&app), &read.job.cancel)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn text_pairs_keep_git_line_coordinates_without_a_worktree() {
        let limits = git::PreviewValues {
            bytes: 8192,
            lines: 100,
        };
        let read = |a: &str, b: &str| {
            compare(a.into(), b.into(), &limits, &AtomicBool::new(false))
                .unwrap()
                .unwrap()
        };
        for line in ["beta", "重复", " x ", "+old", ""] {
            let a = format!("alpha\n{line}\nomega\n");
            let b = "alpha\nnew\nomega\n";
            let patch = read(&a, b);
            assert!(patch.contains(&format!("-{line}\n+new\n")), "{patch}");
            assert!(read(&a, &a).is_empty());
            assert!(read("", &a).contains("+alpha\n"));
            assert!(read(&a, "").contains("-alpha\n"));
        }
        assert!(read("one", "one\n").contains("No newline"));
        assert!(compare(
            "a".into(),
            "b".repeat(500),
            &git::PreviewValues {
                bytes: 100,
                lines: 100
            },
            &AtomicBool::new(false)
        )
        .unwrap()
        .is_none());
        assert!(compare(
            String::new(),
            "a".repeat(git::preview_defaults().bytes.max + 1),
            &limits,
            &AtomicBool::new(false)
        )
        .is_err());
        assert!(compare(
            String::new(),
            String::new(),
            &limits,
            &AtomicBool::new(true)
        )
        .is_err());
    }
}
