//! One-file history follows Git's rename tracking and keeps only a bounded page.
use super::git_graph::{bounded, read_job, strings, valid_sha};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::Serialize;
use std::{path::Path, sync::atomic::AtomicBool};
use tauri::{State, Window};
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    sha: String,
    parents: Vec<String>,
    author: String,
    email: String,
    time: i64,
    subject: String,
    path: String,
    previous_path: Option<String>,
    status: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    entries: Vec<Entry>,
    anchor: String,
    has_more: bool,
}
fn path(root: &Path, rel: &str) -> AppResult<()> {
    if rel.is_empty() || rel.len() > 4096 || rel.contains('\0') {
        return Err(AppError::c("git.invalidQuery"));
    }
    crate::state::assert_inside(root, &crate::state::resolve_in_root(root, rel)?)
}
fn parse(bytes: &[u8]) -> AppResult<Vec<Entry>> {
    let text = |value: &[u8]| String::from_utf8_lossy(value).into_owned();
    let mut parts = bytes.split(|value| *value == 0).peekable();
    let mut entries = Vec::new();
    while let Some(value) = parts.next() {
        if value.is_empty() || value == b"\n" {
            continue;
        }
        let sha = text(value);
        valid_sha(&sha)?;
        let parents = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        )
        .split_whitespace()
        .map(str::to_owned)
        .collect();
        let author = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        );
        let email = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        );
        let time = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        )
        .parse()
        .map_err(|_| AppError::c("git.invalidQuery"))?;
        let subject = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        );
        while parts.peek().is_some_and(|value| value.is_empty()) {
            parts.next();
        }
        let Some(status) = parts.next() else {
            continue;
        };
        let status = text(status).trim_start_matches('\n').to_owned();
        if !matches!(
            status.as_bytes().first(),
            Some(b'A' | b'M' | b'D' | b'R' | b'C' | b'T')
        ) {
            return Err(AppError::c("git.invalidQuery"));
        }
        let first = text(
            parts
                .next()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        );
        let renamed = status.starts_with(['R', 'C']);
        let destination = if renamed {
            Some(text(
                parts
                    .next()
                    .ok_or_else(|| AppError::c("git.invalidQuery"))?,
            ))
        } else {
            None
        };
        entries.push(Entry {
            sha,
            parents,
            author,
            email,
            time,
            subject,
            path: destination.clone().unwrap_or_else(|| first.clone()),
            previous_path: destination.map(|_| first),
            status: status[..1].into(),
        });
    }
    Ok(entries)
}
pub(super) fn read(
    root: &Path,
    rel: &str,
    revision: Option<&str>,
    offset: usize,
    cancel: Option<&AtomicBool>,
) -> AppResult<Page> {
    path(root, rel)?;
    if offset > 10_000_000 {
        return Err(AppError::c("git.invalidQuery"));
    }
    let root_string = root.to_string_lossy();
    if let Some(revision) = revision {
        valid_sha(revision)?;
    }
    let requested = revision.unwrap_or("HEAD");
    let anchor = match bounded(
        &root_string,
        &strings(&["rev-parse", "--verify", &format!("{requested}^{{commit}}")]),
        1024,
        cancel,
    ) {
        Ok(value) => String::from_utf8_lossy(&value).trim().to_owned(),
        Err(_) if revision.is_none() && super::git::read_status(root)?.head.is_empty() => {
            return Ok(Page {
                entries: vec![],
                anchor: String::new(),
                has_more: false,
            })
        }
        Err(error) => return Err(error),
    };
    valid_sha(&anchor)?;
    let args = strings(&[
        "--literal-pathspecs",
        "log",
        "--follow",
        "--find-renames=50%",
        "--date-order",
        "--no-show-signature",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--format=%x00%H%x00%P%x00%an%x00%ae%x00%ct%x00%s%x00",
        "--name-status",
        "-z",
        "--max-count=101",
        &format!("--skip={offset}"),
        &anchor,
        "--",
        rel,
    ]);
    let mut entries = parse(&bounded(
        &root_string,
        &args,
        super::git_graph::profile(false).output_bytes,
        cancel,
    )?)?;
    for entry in &entries {
        path(root, &entry.path)?;
        if let Some(previous) = &entry.previous_path {
            path(root, previous)?;
        }
    }
    let has_more = entries.len() > 100;
    entries.truncate(100);
    Ok(Page {
        entries,
        anchor,
        has_more,
    })
}
#[tauri::command(async)]
pub fn git_file_history(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    revision: Option<String>,
    offset: usize,
    request_id: String,
) -> AppResult<Page> {
    let root = state.authorize_window(window.label(), &root)?;
    let guard = read_job(&state, &window, &root.to_string_lossy(), &request_id)?;
    read(
        &root,
        &rel,
        revision.as_deref(),
        offset,
        Some(&guard.job.cancel),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn follows_renames_and_retains_the_path_used_by_each_old_commit() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("old name.txt", "first\n");
        let first = repo.commit("Initial file");
        repo.write("old name.txt", "first\nsecond\n");
        repo.commit("Append content");
        repo.git(&["mv", "old name.txt", "new name.txt"]);
        repo.commit("Rename file");
        repo.write("new name.txt", "first\nsecond\nthird\n");
        repo.commit("Edit renamed file");
        let page = read(&repo.root, "new name.txt", None, 0, None).unwrap();
        assert_eq!(page.entries.len(), 4);
        assert_eq!(page.entries[0].path, "new name.txt");
        assert_eq!(
            page.entries[1].previous_path.as_deref(),
            Some("old name.txt")
        );
        assert_eq!(page.entries[3].path, "old name.txt");
        assert_eq!(page.entries[3].sha, first);
        assert!(read(&repo.root, "../outside", None, 0, None).is_err());
        assert!(read(&repo.root, "new name.txt", Some("--all"), 0, None).is_err());
    }
}
