use super::{
    blame_worktree_bytes, local_bounded, local_git, read_job, run_command, strings,
    uncommitted_sha, valid_sha, BLAME_FILE_BYTES,
};
use crate::{
    commands::{blame::parse_blame_porcelain, git, git_compare_text::compare_text},
    error::{AppError, AppResult},
    state::{assert_preview_inside, resolve_in_root, AppState},
};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::atomic::AtomicBool};
use tauri::{State, Window};

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LineSource {
    Commit {
        sha: String,
    },
    Working {
        expected: Option<String>,
        original: Option<String>,
    },
    Index {
        expected: Option<String>,
    },
    Draft {
        text: String,
    },
}

#[derive(Serialize)]
pub struct LineChange {
    sha: String,
    author: String,
    time: i64,
    subject: String,
    patch: String,
}

#[derive(Serialize)]
pub struct LineHistory {
    commits: Vec<LineChange>,
    truncated: bool,
}

#[tauri::command(async)]
pub fn git_line_history(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    rel: String,
    line: u32,
    source: LineSource,
) -> AppResult<LineHistory> {
    let root = state.authorize_window(window.label(), &root)?;
    let root = root.to_string_lossy();
    let job = read_job(&state, &window, &root, &request_id)?;
    history(&root, &rel, line, source, &job.job.cancel)
}

fn validated_path(root: &str, rel: &str) -> AppResult<std::path::PathBuf> {
    if rel.is_empty()
        || rel.len() > 16 * 1024
        || rel.contains('\0')
        || rel
            .split(['/', '\\'])
            .any(|s| s == "." || s == ".." || s.eq_ignore_ascii_case(".git"))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let path = resolve_in_root(Path::new(root), rel)?;
    assert_preview_inside(Path::new(root), &path)?;
    Ok(path)
}

fn history(
    root: &str,
    rel: &str,
    line: u32,
    source: LineSource,
    cancel: &AtomicBool,
) -> AppResult<LineHistory> {
    if line == 0 {
        return Err(AppError::c("git.invalidQuery"));
    }
    let path = validated_path(root, rel)?;
    let (sha, path, line) = match source {
        LineSource::Commit { sha } => {
            valid_sha(&sha)?;
            (sha, rel.to_owned(), line)
        }
        mutable => {
            let (bytes, expected, original) = match mutable {
                LineSource::Working { expected, original } => {
                    (blame_worktree_bytes(&path)?, expected, original)
                }
                LineSource::Index { expected } => (
                    bounded_blob(root, &format!(":./{rel}"), cancel)?,
                    expected,
                    None,
                ),
                LineSource::Draft { text } if text.len() <= BLAME_FILE_BYTES => {
                    (text.into_bytes(), None, None)
                }
                _ => return Err(AppError::c("git.outputLimit")),
            };
            if bytes.contains(&0) {
                return Err(AppError::c("git.linesUnsupported"));
            }
            let empty = || LineHistory {
                commits: vec![],
                truncated: false,
            };
            let text =
                std::str::from_utf8(&bytes).map_err(|_| AppError::c("git.linesUnsupported"))?;
            let Some(content) = text.lines().nth(line as usize - 1) else {
                return if expected.is_some() {
                    Err(AppError::c("git.graphChanged"))
                } else {
                    Ok(empty())
                };
            };
            if expected
                .as_deref()
                .is_some_and(|expected| expected != content)
            {
                return Err(AppError::c("git.graphChanged"));
            }
            if let Some(original) = &original {
                validated_path(root, original)?;
            }
            let blame_rel = original.as_deref().unwrap_or(rel);
            if uncommitted_sha(root, blame_rel, original.is_some(), cancel)?.is_some() {
                return Ok(empty());
            }
            let range = format!("{line},{line}");
            let args = strings(&[
                "--literal-pathspecs",
                "blame",
                "--no-textconv",
                "--line-porcelain",
                "--contents",
                "-",
                "-L",
                &range,
                "--",
                blame_rel,
            ]);
            let raw = run_command(
                local_git(root).args(&args),
                root,
                &args,
                BLAME_FILE_BYTES,
                Some(cancel),
                Some(&bytes),
            )?;
            let raw = String::from_utf8_lossy(&raw);
            if raw.lines().find_map(|s| s.strip_prefix('\t')) != Some(content) {
                return Err(AppError::c("git.linesUnsupported"));
            }
            let blame = parse_blame_porcelain(&raw, blame_rel)
                .1
                .into_iter()
                .next()
                .ok_or_else(|| AppError::c("git.readFailed"))?;
            let (sha, path, orig_line) = if blame.uncommitted {
                let (Some(sha), Some(path)) = (blame.previous_sha, blame.previous_path) else {
                    return Ok(empty());
                };
                valid_sha(&sha)?;
                let path = blame_filename(&path)?;
                let Some(old_line) = before_draft(root, &sha, &path, text, line, cancel)? else {
                    return Ok(empty());
                };
                (sha, path, old_line)
            } else {
                (
                    blame.sha,
                    blame_filename(&blame.orig_path)?,
                    blame.orig_line,
                )
            };
            // Porcelain filenames are repository-relative, while -L interprets them from cwd.
            let prefix = local_bounded(root, &["rev-parse", "--show-cdup"], 16 * 1024, cancel)?;
            let prefix = std::str::from_utf8(&prefix)
                .map_err(|_| AppError::c("git.readFailed"))?
                .trim_end();
            (sha, format!("{prefix}{path}"), orig_line)
        }
    };
    let selection = format!("{line},{line}:{path}");
    // -L does its own path parsing and follows changes back through renames.
    let output = local_bounded(
        root,
        &[
            "--literal-pathspecs",
            "log",
            "--max-count=51",
            "--no-color",
            "--no-decorate",
            "--no-notes",
            "--no-show-signature",
            "--no-ext-diff",
            "--no-textconv",
            "--format=%x00%x00commit %H%x00%an%x00%at%x00%s%x00",
            "-L",
            &selection,
            &sha,
            "--",
        ],
        BLAME_FILE_BYTES,
        cancel,
    )?;
    let mut commits = Vec::new();
    for record in String::from_utf8_lossy(&output)
        .split("\0\0commit ")
        .skip(1)
    {
        let mut fields = record.splitn(5, '\0');
        let err = || AppError::c("git.readFailed");
        let sha = fields.next().ok_or_else(err)?;
        valid_sha(sha)?;
        commits.push(LineChange {
            sha: sha.into(),
            author: fields.next().ok_or_else(err)?.into(),
            time: fields.next().ok_or_else(err)?.parse().map_err(|_| err())?,
            subject: fields.next().ok_or_else(err)?.into(),
            patch: fields
                .next()
                .ok_or_else(err)?
                .trim_start_matches('\n')
                .to_owned(),
        });
    }
    let truncated = commits.len() > 50;
    commits.truncate(50);
    Ok(LineHistory { commits, truncated })
}

fn bounded_blob(root: &str, object: &str, cancel: &AtomicBool) -> AppResult<Vec<u8>> {
    let size = local_bounded(root, &["cat-file", "-s", object], 64, cancel)?;
    let size: usize = std::str::from_utf8(&size)
        .ok()
        .and_then(|n| n.trim().parse().ok())
        .ok_or_else(|| AppError::c("git.readFailed"))?;
    if size > BLAME_FILE_BYTES {
        return Err(AppError::c("git.outputLimit"));
    }
    local_bounded(
        root,
        &["cat-file", "blob", object],
        BLAME_FILE_BYTES,
        cancel,
    )
}

// A zero-context patch maps equal-sized replacement runs without guessing a
// predecessor for an added line or an ambiguous many-to-many edit.
fn before_draft(
    root: &str,
    sha: &str,
    path: &str,
    draft: &str,
    line: u32,
    cancel: &AtomicBool,
) -> AppResult<Option<u32>> {
    let object = format!("{sha}:{path}");
    let bytes = bounded_blob(root, &object, cancel)?;
    let previous = std::str::from_utf8(&bytes).map_err(|_| AppError::c("git.linesUnsupported"))?;
    let normalize = |s: &str| {
        s.strip_prefix('\u{feff}')
            .unwrap_or(s)
            .replace("\r\n", "\n")
    };
    let limits = git::PreviewValues {
        bytes: BLAME_FILE_BYTES,
        lines: BLAME_FILE_BYTES,
    };
    let patch = compare_text(
        normalize(previous),
        normalize(draft),
        &["-U0", "--inter-hunk-context=0"],
        &limits,
        cancel,
    )?
    .ok_or_else(|| AppError::c("git.outputLimit"))?;
    let mut old_next = 1;
    let mut new_next = 1;
    for (old, old_count, new, new_count) in patch.lines().filter_map(git::parse_hunk_header) {
        let new_first = new + u32::from(new_count == 0);
        if line < new_first {
            break;
        }
        if line < new_first + new_count {
            return Ok((old_count == new_count).then(|| old + (line - new_first)));
        }
        old_next = old + old_count.max(1);
        new_next = new + new_count.max(1);
    }
    Ok(Some(old_next + (line - new_next)))
}

// Blame porcelain quotes paths containing tabs, quotes, backslashes or control bytes.
fn blame_filename(value: &str) -> AppResult<String> {
    let Some(quoted) = value.strip_prefix('"').and_then(|s| s.strip_suffix('"')) else {
        return Ok(value.into());
    };
    let mut input = quoted.bytes();
    let mut out = Vec::new();
    while let Some(c) = input.next() {
        if c != b'\\' {
            out.push(c);
            continue;
        }
        let invalid = || AppError::c("git.linesUnsupported");
        out.push(match input.next().ok_or_else(invalid)? {
            b'a' => 7,
            b'b' => 8,
            b't' => 9,
            b'n' => 10,
            b'v' => 11,
            b'f' => 12,
            b'r' => 13,
            c @ (b'"' | b'\\') => c,
            c @ b'0'..=b'3' => {
                let mut byte = c - b'0';
                for _ in 0..2 {
                    let digit = input
                        .next()
                        .filter(|c| (b'0'..=b'7').contains(c))
                        .ok_or_else(invalid)?;
                    byte = byte * 8 + (digit - b'0');
                }
                byte
            }
            _ => return Err(invalid()),
        });
    }
    String::from_utf8(out).map_err(|_| AppError::c("git.linesUnsupported"))
}

pub(super) fn encoding(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xfe, 0, 0]) {
        Some("UTF-32 LE")
    } else if bytes.starts_with(&[0, 0, 0xfe, 0xff]) {
        Some("UTF-32 BE")
    } else if bytes.starts_with(&[0xff, 0xfe]) {
        Some("UTF-16 LE")
    } else if bytes.starts_with(&[0xfe, 0xff]) {
        Some("UTF-16 BE")
    } else if bytes.contains(&0) || std::str::from_utf8(bytes).is_err() {
        None
    } else if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
        Some("UTF-8 BOM")
    } else {
        Some("UTF-8")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;

    #[test]
    fn line_history_uses_the_clicked_revision_and_maps_shifted_drafts_through_renames() {
        let repo = TestRepo::new();
        let dir = repo.root.join("nested");
        std::fs::create_dir(&dir).unwrap();
        let orig = "nested/old 文.txt";
        let rel = "nested/new [1].txt";
        repo.write(orig, "top\noriginal\nbottom\nmore\n");
        let first = repo.commit("first");
        repo.write(orig, "top\nupdated\nbottom\nmore\n");
        let second = repo.commit("second");
        repo.git(&["mv", orig, rel]);
        let tip = repo.commit("rename");
        let cancel = AtomicBool::new(false);
        let result = history(
            repo.path(),
            orig,
            2,
            LineSource::Commit { sha: first.clone() },
            &cancel,
        )
        .unwrap();
        assert_eq!(result.commits.len(), 1);
        assert!(result.commits[0].patch.contains("+original"));
        for (root, name) in [(repo.path(), rel), (dir.to_str().unwrap(), "new [1].txt")] {
            for (line, source) in [
                (2, LineSource::Commit { sha: tip.clone() }),
                (
                    3,
                    LineSource::Draft {
                        text: "inserted\ntop\nupdated\nbottom\nmore\n".into(),
                    },
                ),
                (
                    2,
                    LineSource::Working {
                        expected: Some("updated".into()),
                        original: None,
                    },
                ),
            ] {
                let result = history(root, name, line, source, &cancel).unwrap();
                assert_eq!(
                    result
                        .commits
                        .iter()
                        .map(|c| c.sha.as_str())
                        .collect::<Vec<_>>(),
                    [second.as_str(), first.as_str()]
                );
                assert!(result.commits[0].patch.contains("-original\n+updated"));
                assert!(!result.truncated);
            }
        }
        let edited = history(
            repo.path(),
            rel,
            3,
            LineSource::Draft {
                text: "inserted\ntop\nedited\nbottom\nmore\n".into(),
            },
            &cancel,
        )
        .unwrap();
        assert_eq!(edited.commits[0].sha, second);
        assert!(history(
            repo.path(),
            rel,
            1,
            LineSource::Draft {
                text: "new\ntop\nupdated\n".into()
            },
            &cancel
        )
        .unwrap()
        .commits
        .is_empty());
        assert!(
            matches!(history(repo.path(), rel, 2, LineSource::Working { expected: Some("stale".into()),original:None }, &cancel), Err(e) if e.code == "git.graphChanged")
        );
        assert!(
            matches!(history(repo.path(), rel, 1, LineSource::Draft { text: "a".repeat(BLAME_FILE_BYTES + 1) }, &cancel), Err(e) if e.code == "git.outputLimit")
        );
        assert_eq!(blame_filename(r#""a\tb\303\251""#).unwrap(), "a\tbé");
    }

    #[test]
    fn staged_line_history_reads_the_index_even_after_worktree_deletion() {
        let repo = TestRepo::new();
        let name = "nested file.txt";
        repo.write(name, "first\noriginal\nlast\n");
        let base = repo.commit("base");
        repo.write(name, "inserted\nfirst\nstaged\nlast\n");
        repo.git(&["add", "--", name]);
        std::fs::remove_file(repo.root.join(name)).unwrap();
        let cancel = AtomicBool::new(false);
        for expected in [Some("staged".to_owned()), None] {
            let history = history(
                repo.path(),
                name,
                3,
                LineSource::Index { expected },
                &cancel,
            )
            .unwrap();
            assert_eq!(history.commits[0].sha, base);
            assert!(history.commits[0].patch.contains("+original"));
        }
        assert!(
            matches!(history(repo.path(),name,3,LineSource::Index { expected:Some("stale".into()) },&cancel),Err(e) if e.code=="git.graphChanged")
        );
    }

    #[test]
    fn unstaged_rename_uses_index_path_for_ancestry_and_destination_for_contents() {
        let repo = TestRepo::new();
        repo.write("source", "one\ntwo\n");
        let base = repo.commit("base");
        std::fs::rename(repo.root.join("source"), repo.root.join("target")).unwrap();
        repo.git(&["add", "-N", "target"]);
        let read = history(
            repo.path(),
            "target",
            2,
            LineSource::Working {
                expected: Some("two".into()),
                original: Some("source".into()),
            },
            &AtomicBool::new(false),
        )
        .unwrap();
        assert_eq!(read.commits[0].sha, base);
    }

    #[test]
    fn ordinary_editor_history_can_map_replacements_above_the_manual_input_limit() {
        let repo = TestRepo::new();
        let rel = "long.txt";
        let prefix = "x".repeat(git::preview_defaults().bytes.max + 10);
        repo.write(rel, &format!("{prefix}\noriginal\n"));
        let sha = repo.commit("large");
        let draft = format!("{prefix}\nreplaced\n");
        assert_eq!(
            before_draft(repo.path(), &sha, rel, &draft, 2, &AtomicBool::new(false)).unwrap(),
            Some(2)
        );
    }

    #[test]
    fn preview_encoding_requires_actual_bytes_and_covers_bom_precedence() {
        for (bytes, result) in [
            ("中文".as_bytes(), Some("UTF-8")),
            (b"\xef\xbb\xbfhi".as_slice(), Some("UTF-8 BOM")),
            (b"\xff\xfeX\0", Some("UTF-16 LE")),
            (b"\xfe\xff\0X", Some("UTF-16 BE")),
            (b"\xff\xfe\0\0", Some("UTF-32 LE")),
            (b"\0\0\xfe\xff", Some("UTF-32 BE")),
            (b"plain\xfc", None),
            (b"x\0y", None),
        ] {
            assert_eq!(encoding(bytes), result);
        }
    }
}
