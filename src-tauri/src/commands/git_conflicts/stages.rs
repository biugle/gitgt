//! Read-only, on-demand conflict comparison. The worktree may have been edited
//! already, so only the unmerged index identifies the three original snapshots.
use super::{git, git_graph, AppError, AppResult, AppState};
use serde::Serialize;
use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{AppHandle, State, Window};

#[derive(Debug, Default, Serialize)]
pub struct Stages {
    base: Option<String>,
    ours: Option<String>,
    theirs: Option<String>,
    truncated: bool,
}

#[tauri::command(async)]
pub fn git_conflict_stages(
    app: AppHandle,
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    request_id: String,
) -> AppResult<Stages> {
    let path = state.authorize_window(window.label(), &root)?;
    let job = git_graph::read_job(&state, &window, &root, &request_id)?;
    let limits = git::conflict_preview_limits(
        super::super::git_preferences::read_settings(&app).lightweight_mode,
    );
    read(&path, &rel, &limits, &job.job.cancel)
}

fn read(
    root: &Path,
    rel: &str,
    limits: &git::PreviewValues,
    cancel: &AtomicBool,
) -> AppResult<Stages> {
    if rel.is_empty()
        || rel.len() > 16 * 1024
        || rel.contains('\0')
        || rel
            .split(['/', '\\'])
            .any(|part| part.eq_ignore_ascii_case(".git") || matches!(part, "." | ".."))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let path = crate::state::resolve_in_root(root, rel)?;
    crate::state::assert_preview_inside(root, &path)?;
    let root = root.to_string_lossy();
    let entries = || {
        git_graph::local_bounded(
            &root,
            &[
                "--literal-pathspecs",
                "ls-files",
                "--unmerged",
                "-z",
                "--",
                rel,
            ],
            64 * 1024,
            cancel,
        )
    };
    let index = entries()?;
    let records = std::str::from_utf8(&index).map_err(|_| AppError::c("git.invalidQuery"))?;
    let mut ids = [None; 3];
    let changed = || AppError::c("git.graphChanged");
    let unavailable = || Stages {
        truncated: true,
        ..Stages::default()
    };
    for record in records.split_terminator('\0') {
        let (metadata, name) = record.split_once('\t').ok_or_else(changed)?;
        if name != rel {
            return Err(changed());
        }
        let mut fields = metadata.split(' ');
        if !matches!(fields.next(), Some("100644" | "100755")) {
            return Ok(unavailable());
        }
        let id = fields.next().ok_or_else(changed)?;
        git_graph::valid_sha(id)?;
        let position = match fields.next() {
            Some("1") => 0,
            Some("2") => 1,
            Some("3") => 2,
            _ => return Err(changed()),
        };
        if fields.next().is_some() || ids[position].replace(id).is_some() {
            return Err(changed());
        }
    }
    if ids.iter().all(Option::is_none) {
        return Err(changed());
    }

    // Only full object IDs go to stdin. Check type and size before decompressing
    // the blobs, with a hard output limit even if a later read is inconsistent.
    let mut input = String::new();
    for id in ids.iter().flatten() {
        input.push_str(id);
        input.push('\n');
    }
    let batch = |mode: &str, limit| {
        let args = git_graph::strings(&["--no-replace-objects", "cat-file", mode]);
        git_graph::run_command(
            git_graph::local_git(&root).args(&args),
            &root,
            &args,
            limit,
            Some(cancel),
            Some(input.as_bytes()),
        )
    };
    let headers = batch("--batch-check", 512)?;
    let mut lines = std::str::from_utf8(&headers)
        .map_err(|_| changed())?
        .split_inclusive('\n');
    let mut blobs = vec![];
    let mut total = 0;
    for id in ids {
        let Some(id) = id else {
            blobs.push(None);
            continue;
        };
        let line = lines.next().ok_or_else(changed)?;
        let size = line
            .strip_prefix(id)
            .and_then(|value| value.strip_prefix(" blob "))
            .and_then(|value| value.trim_end().parse::<usize>().ok())
            .ok_or_else(changed)?;
        if size > limits.bytes {
            return Ok(unavailable());
        }
        total += line.len() + size + 1;
        blobs.push(Some((line, size)));
    }
    let bytes = batch("--batch", total)?;
    let mut rest = bytes.as_slice();
    let mut result = Stages::default();
    for (field, blob) in [&mut result.base, &mut result.ours, &mut result.theirs]
        .into_iter()
        .zip(blobs)
    {
        let Some((header, size)) = blob else { continue };
        let (data, tail) = rest
            .strip_prefix(header.as_bytes())
            .and_then(|value| value.split_at_checked(size))
            .ok_or_else(changed)?;
        rest = tail.strip_prefix(b"\n").ok_or_else(changed)?;
        let Ok(text) = std::str::from_utf8(data) else {
            return Ok(unavailable());
        };
        if text.contains('\0') || git::preview_too_large(text, limits) {
            return Ok(unavailable());
        }
        *field = Some(text.to_owned());
    }
    if !rest.is_empty() || entries()? != index {
        return Err(changed());
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;

    #[test]
    fn snapshots_follow_the_live_index_and_distinguish_missing_from_empty_sides() {
        let repo = TestRepo::new();
        let cases = [
            (
                "[a] space.txt",
                Some("base\n"),
                Some("ours\n"),
                Some("theirs\n"),
            ),
            (
                "a space.txt",
                Some("other\n"),
                Some("left\n"),
                Some("right\n"),
            ),
            ("added", None, Some("first\n"), Some("new\n")),
            ("empty", Some("was\n"), Some(""), Some("now\n")),
            ("deleted-ours", Some("former\n"), None, Some("updated\n")),
            ("deleted-theirs", Some("former\n"), Some("updated\n"), None),
            ("binary", Some("base\0"), Some("ours\0"), Some("theirs\0")),
        ];
        for (name, base, _, _) in cases {
            if let Some(data) = base {
                repo.write(name, data);
            }
        }
        repo.commit("base");
        for (branch, ours) in [("topic", false), ("main", true)] {
            if ours {
                repo.git(&["switch", branch]);
            } else {
                repo.git(&["switch", "-c", branch]);
            }
            for (name, _, left, right) in cases {
                match if ours { left } else { right } {
                    Some(text) => repo.write(name, text),
                    None => std::fs::remove_file(repo.root.join(name)).unwrap(),
                }
            }
            repo.commit(branch);
        }
        assert!(!git::run_text(repo.path(), &["merge", "topic"]).unwrap().0);
        let limits = git::conflict_preview_limits(false);
        let cancel = AtomicBool::new(false);
        let index = repo.git(&["ls-files", "-u"]);
        for (name, base, left, right) in cases {
            repo.write(name, "manual worktree edit\n");
            let result = read(&repo.root, name, &limits, &cancel).unwrap();
            if name == "binary" {
                assert!(result.truncated);
                assert!(result.base.is_none() && result.ours.is_none() && result.theirs.is_none());
            } else {
                assert!(!result.truncated);
                assert_eq!(
                    (
                        result.base.as_deref(),
                        result.ours.as_deref(),
                        result.theirs.as_deref()
                    ),
                    (base, left, right)
                );
            }
            assert_eq!(
                std::fs::read_to_string(repo.root.join(name)).unwrap(),
                "manual worktree edit\n"
            );
        }
        assert_eq!(repo.git(&["ls-files", "-u"]), index);
        let path = cases[0].0;
        for (bytes, lines, expected) in [(7, 1, false), (6, 1, true), (100, 0, true)] {
            let result = read(
                &repo.root,
                path,
                &git::PreviewValues { bytes, lines },
                &cancel,
            )
            .unwrap();
            assert_eq!(result.truncated, expected);
            if expected {
                assert!(result.base.is_none() && result.ours.is_none() && result.theirs.is_none());
            }
        }
        assert_eq!(
            read(&repo.root, path, &limits, &AtomicBool::new(true))
                .unwrap_err()
                .code,
            "git.readCancelled"
        );
        for bad in ["", ".git/config", "../outside", "./added", "added\0"] {
            assert!(read(&repo.root, bad, &limits, &cancel).is_err());
        }
        repo.git(&["--literal-pathspecs", "add", "--", path]);
        assert_eq!(
            read(&repo.root, path, &limits, &cancel).unwrap_err().code,
            "git.graphChanged"
        );
    }
}
