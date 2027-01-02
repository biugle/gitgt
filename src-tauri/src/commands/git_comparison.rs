//! Read-only comparisons. Freeze ref names to commits once per file page, then use
//! the resulting pair for previews. A working tree is always the live checkout.
use super::{
    git::{self, GitDiffFull, GitFile},
    git_graph::{
        blame_worktree_bytes, limits, local_bounded, profile, read_job, valid_sha, PreviewFormat,
        BLAME_FILE_BYTES,
    },
    git_images::{self, ImageComparison},
    git_tracking::{unique_commits, CommitPage},
};
use crate::{
    error::{AppError, AppResult},
    state::{assert_preview_inside, resolve_in_root, AppState},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{collections::HashSet, path::Path, sync::atomic::AtomicBool};
use tauri::{Manager, State, Window};

#[derive(Serialize, Deserialize)]
#[serde(tag = "kind", content = "name", rename_all = "lowercase")]
enum Target {
    Commit(String),
    Local(String),
    Remote(String),
    Tag(String),
    Worktree,
}

#[derive(Serialize, Deserialize)]
pub struct Comparison {
    from: Target,
    to: Target,
}

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ComparisonMode {
    #[default]
    Tips,
    Base,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    files: Vec<GitFile>,
    has_more: bool,
    total: usize,
    added: usize,
    deleted: usize,
    from_only: Option<usize>,
    to_only: Option<usize>,
    snapshot: String,
    resolved: Comparison,
    merge_base: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum BaseIssue {
    Unrelated,
    Multiple,
    Shallow,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct History {
    from_only: usize,
    to_only: usize,
    common_base: Option<String>,
    base_issue: Option<BaseIssue>,
}

fn invalid() -> AppError {
    AppError::c("git.invalidQuery")
}

impl Target {
    fn resolve(self, root: &str, cancel: &AtomicBool) -> AppResult<Self> {
        let (prefix, name) = match self {
            Self::Worktree => return Ok(self),
            Self::Commit(sha) => {
                valid_sha(&sha)?;
                ("", sha)
            }
            Self::Local(name) => ("refs/heads/", name),
            Self::Remote(name) => ("refs/remotes/", name),
            Self::Tag(name) => ("refs/tags/", name),
        };
        if name.is_empty() || name.len() > 1024 || name.chars().any(char::is_control) {
            return Err(invalid());
        }
        let reference = format!("{prefix}{name}");
        if !prefix.is_empty() {
            local_bounded(root, &["check-ref-format", &reference], 1024, cancel)?;
        }
        let output = local_bounded(
            root,
            &["rev-parse", "--verify", &format!("{reference}^{{commit}}")],
            1024,
            cancel,
        )?;
        let sha = String::from_utf8_lossy(&output).trim().to_owned();
        valid_sha(&sha)?;
        Ok(Self::Commit(sha))
    }
    fn sha(&self) -> AppResult<Option<&str>> {
        match self {
            Self::Worktree => Ok(None),
            Self::Commit(sha) => {
                valid_sha(sha)?;
                Ok(Some(sha))
            }
            _ => Err(invalid()),
        }
    }
}

impl Comparison {
    fn endpoints(&self) -> AppResult<(Option<&str>, Option<&str>)> {
        match (self.from.sha()?, self.to.sha()?) {
            (None, None) => Err(invalid()),
            pair => Ok(pair),
        }
    }

    fn commits(&self) -> AppResult<(&str, &str)> {
        match self.endpoints()? {
            (Some(a), Some(b)) if a.len() == b.len() => Ok((a, b)),
            _ => Err(invalid()),
        }
    }

    fn diff(
        &self,
        root: &str,
        merge_base: Option<&str>,
        options: &[&str],
        cap: usize,
        cancel: &AtomicBool,
    ) -> AppResult<Vec<u8>> {
        let (from, to) = self.endpoints()?;
        let from = merge_base.or(from);
        // --numstat also computes textual differences. Apply the same per-blob
        // ceiling as the history preview without persisting repository config.
        let threshold = format!("core.bigFileThreshold={}", profile(false).output_bytes);
        let mut args = vec![
            "-c",
            &threshold,
            "--no-literal-pathspecs",
            "diff",
            "--relative",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
        ];
        if from.is_none() {
            args.push("-R")
        }
        args.extend(from);
        args.extend(to);
        args.extend_from_slice(options);
        local_bounded(root, &args, cap, cancel)
    }
}

/// Never guess between multiple best ancestors or let Git complete a partial clone.
fn unique_base(root: &str, a: &str, b: &str, cancel: &AtomicBool) -> AppResult<String> {
    let multiple = || AppError::c("git.multipleMergeBases");
    let output = match local_bounded(root, &["merge-base", "--all", a, b], 132, cancel) {
        Ok(output) => output,
        Err(error) if error.code == "git.outputLimit" => return Err(multiple()),
        Err(error) if error.params.get("exitCode").is_some_and(|exit| exit == "1") => {
            let shallow =
                local_bounded(root, &["rev-parse", "--is-shallow-repository"], 16, cancel)?;
            return Err(AppError::c(if shallow.starts_with(b"true") {
                "git.shallowMergeBase"
            } else {
                "git.noMergeBase"
            }));
        }
        Err(error) => return Err(error),
    };
    let mut lines = std::str::from_utf8(&output).map_err(|_| invalid())?.lines();
    let base = lines.next().ok_or_else(|| AppError::c("git.noMergeBase"))?;
    valid_sha(base)?;
    if lines.next().is_some() {
        return Err(multiple());
    }
    Ok(base.to_owned())
}

fn parse_number(field: &str) -> AppResult<usize> {
    field.parse().map_err(|_| AppError::c("git.readFailed"))
}

fn exclusive_counts(
    root: &str,
    a: &str,
    b: &str,
    cancel: &AtomicBool,
) -> AppResult<(usize, usize)> {
    let counts = local_bounded(
        root,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("{a}...{b}"),
            "--",
        ],
        1024,
        cancel,
    )?;
    let counts = String::from_utf8_lossy(&counts);
    let (left, right) = counts
        .trim()
        .split_once('\t')
        .ok_or_else(|| AppError::c("git.readFailed"))?;
    Ok((parse_number(left)?, parse_number(right)?))
}

/// The diagram belongs to the frozen tips, independently of the current file page.
fn history(root: &str, pair: &Comparison, cancel: &AtomicBool) -> AppResult<History> {
    let (a, b) = pair.commits()?;
    let (from_only, to_only) = exclusive_counts(root, a, b, cancel)?;
    // A tip with no exclusive commits is already the best common ancestor.
    let (common_base, base_issue) = if from_only == 0 {
        (Some(a.to_owned()), None)
    } else if to_only == 0 {
        (Some(b.to_owned()), None)
    } else {
        match unique_base(root, a, b, cancel) {
            Ok(base) => (Some(base), None),
            Err(error) => (
                None,
                Some(match error.code {
                    "git.noMergeBase" => BaseIssue::Unrelated,
                    "git.multipleMergeBases" => BaseIssue::Multiple,
                    "git.shallowMergeBase" => BaseIssue::Shallow,
                    _ => return Err(error),
                }),
            ),
        }
    };
    Ok(History {
        from_only,
        to_only,
        common_base,
        base_issue,
    })
}

fn files(
    root: &str,
    pair: Comparison,
    offset: usize,
    limit: usize,
    expected: &str,
    cancel: &AtomicBool,
    mode: ComparisonMode,
    skip_counts: bool,
) -> AppResult<Page> {
    if limit == 0 || limit > profile(false).page {
        return Err(invalid());
    }
    let resolved = Comparison {
        from: pair.from.resolve(root, cancel)?,
        to: pair.to.resolve(root, cancel)?,
    };
    let (from, to) = resolved.endpoints()?;
    let merge_base = match (mode, from, to) {
        (ComparisonMode::Tips, _, _) => None,
        (ComparisonMode::Base, Some(a), Some(b)) => Some(unique_base(root, a, b, cancel)?),
        _ => return Err(invalid()),
    };
    let cap = limits().structured_bytes;
    let tracked = resolved.diff(
        root,
        merge_base.as_deref(),
        &["--raw", "--numstat", "--no-abbrev", "-z", "--"],
        cap,
        cancel,
    )?;
    let mut untracked = Vec::new();
    let (from_only, to_only) = match (from, to) {
        (Some(_), Some(_)) if skip_counts => (None, None),
        (Some(a), Some(b)) => {
            let (left, right) = exclusive_counts(root, a, b, cancel)?;
            (Some(left), Some(right))
        }
        _ => {
            untracked = local_bounded(
                root,
                &["ls-files", "-z", "--others", "--exclude-standard", "--"],
                cap - tracked.len(),
                cancel,
            )?;
            (None, None)
        }
    };
    let mut digest = Sha256::new();
    digest.update(format!("{from:?}\n{to:?}\n"));
    if let Some(base) = &merge_base {
        digest.update(format!("base:{base}\n"));
    }
    digest.update(&tracked);
    digest.update(b"\0");
    digest.update(&untracked);
    let snapshot = format!("{:x}", digest.finalize());
    if (offset > 0 || !expected.is_empty()) && expected != snapshot {
        return Err(AppError::c("git.graphChanged"));
    }
    // --raw and --numstat share a single diff traversal, so names and totals
    // agree. An untracked replacement can also appear as a tracked deletion.
    let untracked = std::str::from_utf8(&untracked).map_err(|_| invalid())?;
    let new_paths: HashSet<_> = untracked.split_terminator('\0').collect();
    let mut files = Vec::new();
    let mut total = 0;
    let mut push = |path: &str, status: &str| {
        if total >= offset && files.len() < limit {
            files.push(GitFile {
                path: path.to_owned(),
                status: status.to_owned(),
                original_path: None,
            });
        }
        total += 1;
    };
    let text = std::str::from_utf8(&tracked).map_err(|_| invalid())?;
    let mut rows = text.split_terminator('\0');
    let (mut added, mut deleted) = (0, 0);
    while let Some(row) = rows.next() {
        if row.starts_with(':') {
            let status = row.rsplit(' ').next().ok_or_else(invalid)?;
            let path = rows.next().ok_or_else(invalid)?;
            if !new_paths.contains(path) {
                push(path, status);
            }
        } else {
            let mut fields = row.splitn(3, '\t');
            let plus = fields.next().ok_or_else(invalid)?;
            let minus = fields.next().ok_or_else(invalid)?;
            let path = fields.next().ok_or_else(invalid)?;
            if plus != "-" && !new_paths.contains(path) {
                added += parse_number(plus)?;
                deleted += parse_number(minus)?;
            }
        }
    }
    for path in untracked.split_terminator('\0') {
        push(path, "??");
    }
    Ok(Page {
        has_more: offset.saturating_add(files.len()) < total,
        files,
        total,
        added,
        deleted,
        from_only,
        to_only,
        snapshot,
        resolved,
        merge_base,
    })
}

struct Preview<'a> {
    root: &'a str,
    rel: &'a str,
    pair: &'a Comparison,
    cancel: &'a AtomicBool,
}

impl Preview<'_> {
    fn absolute(&self) -> AppResult<std::path::PathBuf> {
        let root = Path::new(self.root);
        if self.rel.is_empty()
            || self.rel.len() > 16 * 1024
            || self.rel.contains('\0')
            || self
                .rel
                .split(['/', '\\'])
                .any(|part| part.eq_ignore_ascii_case(".git") || part == "." || part == "..")
        {
            return Err(invalid());
        }
        let path = resolve_in_root(root, self.rel)?;
        assert_preview_inside(root, &path)?;
        Ok(path)
    }
    fn worktree_kind(&self) -> AppResult<Option<u8>> {
        let [file, descendants] = git::file_pathspecs(self.rel);
        let output = local_bounded(
            self.root,
            &[
                "--no-literal-pathspecs",
                "ls-files",
                "--cached",
                "--others",
                "--exclude-standard",
                "-t",
                "-z",
                "--",
                &file,
                &descendants,
            ],
            65536,
            self.cancel,
        )?;
        Ok(output
            .split(|byte| *byte == 0)
            .find(|line| line.get(2..) == Some(self.rel.as_bytes()))
            .and_then(|line| line.first())
            .copied())
    }
    fn revision(&self, sha: &str, limit: usize) -> AppResult<Option<Vec<u8>>> {
        git_images::read_revision(sha, self.rel, limit, |args, cap| {
            local_bounded(self.root, args, cap, self.cancel)
        })
    }
    fn format(&self) -> Option<PreviewFormat> {
        let (from, to) = self.pair.endpoints().ok()?;
        // Prefer the destination. Only a missing file falls back to the deleted side.
        for side in [to, from] {
            let bytes = match side {
                Some(sha) => self.revision(sha, BLAME_FILE_BYTES).ok()?,
                None => {
                    let path = self.absolute().ok()?;
                    match path.symlink_metadata() {
                        Ok(_) => Some(blame_worktree_bytes(&path).ok()?),
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
                        Err(_) => return None,
                    }
                }
            };
            if let Some(data) = bytes {
                return (data.len() <= BLAME_FILE_BYTES).then(|| PreviewFormat::inspect(&data));
            }
        }
        None
    }
    fn image(&self, limit: usize) -> AppResult<ImageComparison> {
        let kind = git_images::image_kind(self.rel, limit)?;
        let path = self.absolute()?;
        let (from, to) = self.pair.endpoints()?;
        let read = |sha: Option<&str>| match sha {
            Some(sha) => self.revision(sha, limit),
            None if self.worktree_kind()?.is_some() => git_images::worktree_image(&path, limit),
            None => Ok(None),
        };
        git_images::image_pair(kind, limit, read(from)?, read(to)?, self.cancel)
    }
    fn patch(
        &self,
        preview: &git::PreviewValues,
        ignore_whitespace: bool,
    ) -> AppResult<GitDiffFull> {
        let path = self.absolute()?;
        let (from, to) = self.pair.endpoints()?;
        let truncated = || GitDiffFull {
            format: None,
            patch: String::new(),
            binary: false,
            truncated: true,
        };
        let max = profile(false).output_bytes;
        let bytes = if (from.is_none() || to.is_none()) && self.worktree_kind()? == Some(b'?') {
            let meta = std::fs::symlink_metadata(&path)?;
            if !meta.is_file() {
                return Err(invalid());
            }
            if meta.len() > max as u64 {
                return Ok(truncated());
            }
            let source = self.revision(from.or(to).ok_or_else(invalid)?, max)?;
            if source.as_ref().is_some_and(|bytes| bytes.len() > max) {
                return Ok(truncated());
            }
            git::read_untracked_patch(
                self.root,
                self.rel,
                source,
                from.is_none(),
                preview.bytes,
                self.cancel,
                git::preview_patch_options(ignore_whitespace),
            )?
        } else {
            let [file, descendants] = git::file_pathspecs(self.rel);
            let mut options = git::preview_patch_options(ignore_whitespace).to_vec();
            options.extend(["--", &file, &descendants]);
            match self
                .pair
                .diff(self.root, None, &options, preview.bytes, self.cancel)
            {
                Ok(bytes) => bytes,
                Err(error) if error.code == "git.outputLimit" => return Ok(truncated()),
                Err(error) => return Err(error),
            }
        };
        let patch = String::from_utf8_lossy(&bytes).into_owned();
        if git::preview_too_large(&patch, preview) {
            return Ok(truncated());
        }
        let binary = patch.lines().any(|line| line.starts_with("Binary files"));
        // Git marks both oversized text and true binary data as binary. Only
        // probe sizes on this uncommon path to keep ordinary previews cheap.
        if binary {
            if (from.is_none() || to.is_none())
                && path.symlink_metadata().is_ok_and(|m| m.len() > max as u64)
            {
                return Ok(truncated());
            }
            for sha in from.into_iter().chain(to) {
                let size = git_images::object_size(sha, self.rel, |args, cap| {
                    local_bounded(self.root, args, cap, self.cancel)
                })?;
                if size.is_some_and(|size| size > max) {
                    return Ok(truncated());
                }
            }
        }
        Ok(GitDiffFull {
            format: None,
            patch,
            binary,
            truncated: false,
        })
    }
}

fn with_read<T>(
    state: &AppState,
    window: &Window,
    root: &str,
    id: &str,
    read: impl FnOnce(&str, &AtomicBool) -> AppResult<T>,
) -> AppResult<T> {
    let path = state.authorize_window(window.label(), root)?;
    let root = path.to_string_lossy();
    let guard = read_job(state, window, &root, id)?;
    read(&root, &guard.job.cancel)
}

#[tauri::command(async)]
pub fn git_comparison_files(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    comparison: Comparison,
    offset: usize,
    limit: usize,
    snapshot: String,
    mode: Option<ComparisonMode>,
    skip_counts: Option<bool>,
) -> AppResult<Page> {
    with_read(&state, &window, &root, &request_id, |root, cancel| {
        files(
            root,
            comparison,
            offset,
            limit,
            &snapshot,
            cancel,
            mode.unwrap_or_default(),
            skip_counts.unwrap_or_default(),
        )
    })
}

#[tauri::command(async)]
pub fn git_comparison_history(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    comparison: Comparison,
) -> AppResult<History> {
    with_read(&state, &window, &root, &request_id, |root, cancel| {
        history(root, &comparison, cancel)
    })
}

#[tauri::command(async)]
pub fn git_comparison_diff(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    comparison: Comparison,
    rel: String,
    ignore_whitespace: Option<bool>,
    include_encoding: Option<bool>,
) -> AppResult<GitDiffFull> {
    with_read(&state, &window, &root, &request_id, |root, cancel| {
        let preview = Preview {
            root,
            rel: &rel,
            pair: &comparison,
            cancel,
        };
        let mut diff = preview.patch(
            &git::preview_limits(window.app_handle()),
            ignore_whitespace.unwrap_or(false),
        )?;
        if include_encoding == Some(true) && !diff.binary && !diff.truncated {
            diff.format = preview.format();
        }
        Ok(diff)
    })
}

#[tauri::command(async)]
pub fn git_comparison_image(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    comparison: Comparison,
    rel: String,
    limit: usize,
) -> AppResult<ImageComparison> {
    with_read(&state, &window, &root, &request_id, |root, cancel| {
        Preview {
            root,
            rel: &rel,
            pair: &comparison,
            cancel,
        }
        .image(limit)
    })
}

#[tauri::command(async)]
pub fn git_comparison_commits(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    comparison: Comparison,
    side: String,
    offset: usize,
) -> AppResult<CommitPage> {
    let (from, to) = comparison.commits()?;
    let (source, other) = match side.as_str() {
        "from" => (from, to),
        "to" => (to, from),
        _ => return Err(invalid()),
    };
    with_read(&state, &window, &root, &request_id, |root, cancel| {
        unique_commits(root, source, other, offset, cancel)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;
    use ComparisonMode::{Base, Tips};
    use Target::{Commit, Local, Remote, Tag, Worktree};

    fn pair(from: Target, to: Target) -> Comparison {
        Comparison { from, to }
    }
    fn load(repo: &TestRepo, pair: Comparison) -> Page {
        files(
            repo.path(),
            pair,
            0,
            100,
            "",
            &AtomicBool::new(false),
            Tips,
            false,
        )
        .unwrap()
    }
    fn preview<'a>(
        repo: &'a TestRepo,
        page: &'a Page,
        rel: &'a str,
        cancel: &'a AtomicBool,
    ) -> Preview<'a> {
        Preview {
            root: repo.path(),
            rel,
            pair: &page.resolved,
            cancel,
        }
    }

    #[test]
    fn divergent_history_keeps_first_middle_and_last_pages_bounded_even_for_identical_trees() {
        use crate::commands::git_graph::run_command;
        use std::fmt::Write;
        let repo = TestRepo::new();
        repo.write("shared", "unchanged");
        let base = repo.commit("shared");
        // Date the imported children relative to their parent, not years before it.
        let start: i64 = repo
            .git(&["show", "-s", "--format=%ct", &base])
            .trim()
            .parse()
            .unwrap();
        let mut input = String::new();
        for (branch, count) in [("left", 127), ("right", 12_345)] {
            for index in 1..=count {
                let subject = format!("{branch} {index}");
                writeln!(
                    input,
                    "commit refs/heads/{branch}\ncommitter QA <qa@example.invalid> {} +0000\ndata {}\n{subject}",
                    start + index, subject.len()
                ).unwrap();
                if index == 1 {
                    writeln!(input, "from {base}").unwrap();
                }
                input.push('\n');
            }
        }
        let args = ["fast-import".to_owned(), "--quiet".to_owned()];
        run_command(
            git::git_cmd(repo.path()).args(&args),
            repo.path(),
            &args,
            1024,
            None,
            Some(input.as_bytes()),
        )
        .unwrap();
        let head = |branch: &str| repo.git(&["rev-parse", branch]).trim().to_string();
        let (left, right) = (head("left"), head("right"));
        let cancel = AtomicBool::new(false);
        let tips = pair(Commit(left.clone()), Commit(right.clone()));
        let summary = history(repo.path(), &tips, &cancel).unwrap();
        assert_eq!((summary.from_only, summary.to_only), (127, 12_345));
        assert_eq!(summary.common_base, Some(base));
        let listing = files(repo.path(), tips, 0, 100, "", &cancel, Tips, true).unwrap();
        assert_eq!(listing.total, 0);
        assert_eq!((listing.from_only, listing.to_only), (None, None));
        for offset in [0, 50, 6_150, 12_250, 12_300] {
            let page = unique_commits(repo.path(), &right, &left, offset, &cancel).unwrap();
            let page = serde_json::to_value(page).unwrap();
            let rows = page["commits"].as_array().unwrap();
            assert_eq!(rows.len(), 50.min(12_345 - offset));
            assert_eq!(page["hasMore"], offset + 50 < 12_345);
            for (index, row) in rows.iter().enumerate() {
                assert_eq!(row["subject"], format!("right {}", 12_345 - offset - index));
            }
        }
        // Shared ancestry can include a merge. A whole merged side has no exclusive commits.
        repo.git(&["merge", "--no-ff", "-qm", "include left", "left"]);
        let merged = pair(Commit(left.clone()), Commit(head("main")));
        let summary = history(repo.path(), &merged, &cancel).unwrap();
        assert_eq!((summary.from_only, summary.to_only), (0, 1));
        assert_eq!(summary.common_base, Some(left));
    }

    #[test]
    fn history_accepts_only_frozen_tips_and_cancels_the_count() {
        let repo = TestRepo::new();
        repo.write("a", "one\n");
        let base = repo.commit("one");
        repo.write("a", "two\n");
        let tip = repo.commit("two");
        let cancel = AtomicBool::new(false);
        for (a, b, left, right) in [
            (&base, &tip, 0, 1),
            (&tip, &base, 1, 0),
            (&base, &base, 0, 0),
        ] {
            let frozen = pair(Commit(a.clone()), Commit(b.clone()));
            assert_eq!(
                serde_json::to_value(history(repo.path(), &frozen, &cancel).unwrap()).unwrap(),
                serde_json::json!({"fromOnly": left, "toOnly": right, "commonBase": base, "baseIssue": null})
            );
        }
        for invalid in [
            pair(Local("main".into()), Commit(base.clone())),
            pair(Commit(base.clone()), Tag("tip".into())),
            pair(Worktree, Commit(base.clone())),
            pair(Commit(base.clone()), Worktree),
            pair(Commit(base[..8].to_owned()), Commit(tip.clone())),
        ] {
            assert!(history(repo.path(), &invalid, &cancel).is_err());
        }
        let frozen = pair(Commit(base), Commit(tip));
        assert_eq!(
            history(repo.path(), &frozen, &AtomicBool::new(true))
                .err()
                .unwrap()
                .code,
            "git.readCancelled"
        );
    }

    #[test]
    fn format_tracks_the_destination_or_the_removed_file_in_either_direction() {
        let repo = TestRepo::new();
        repo.write(".gitattributes", "*.txt -text\n");
        repo.write("a.txt", "before\n");
        let base = repo.commit("base");
        repo.write("a.txt", "\u{feff}after\r\n");
        let tip = repo.commit("tip");
        repo.write("a.txt", "mixed\r\nsecond\n");
        let cancel = AtomicBool::new(false);
        let inspect = |from, to| {
            let page = load(&repo, pair(from, to));
            serde_json::to_value(preview(&repo, &page, "a.txt", &cancel).format()).unwrap()
        };
        assert_eq!(
            inspect(Commit(base.clone()), Commit(tip.clone()))["eol"],
            "CRLF"
        );
        assert_eq!(inspect(Worktree, Commit(base.clone()))["eol"], "LF");
        assert_eq!(inspect(Commit(tip.clone()), Worktree)["eol"], "mixed");
        repo.git(&["rm", "-f", "a.txt"]);
        assert_eq!(inspect(Commit(tip), Worktree)["encoding"], "UTF-8 BOM");
    }

    #[test]
    fn ignoring_space_keeps_file_lists_and_supports_reversed_untracked_replacements() {
        let repo = TestRepo::new();
        repo.write("a", "let a = 1;\n");
        let base = repo.commit("base");
        repo.write("a", "\tlet a=1;  \n");
        let tip = repo.commit("only spacing");
        let cancel = AtomicBool::new(false);
        let check = |pair| {
            let page = load(&repo, pair);
            assert_eq!(page.total, 1);
            let file = preview(&repo, &page, "a", &cancel);
            let limits = &git::preview_defaults().defaults;
            let filtered = file.patch(limits, true).unwrap();
            assert!(filtered.patch.is_empty() && !filtered.binary && !filtered.truncated);
            assert!(file.patch(limits, false).unwrap().patch.contains("@@ "));
        };
        check(pair(Commit(base.clone()), Commit(tip)));
        check(pair(Commit(base.clone()), Worktree));
        repo.git(&["rm", "--cached", "--", "a"]);
        check(pair(Commit(base.clone()), Worktree));
        check(pair(Worktree, Commit(base)));
    }

    #[test]
    fn compare_namespaces_pages_directions_and_pinned_commits() {
        let repo = TestRepo::new();
        repo.write("old", "base\n");
        let base = repo.commit("shared");
        repo.git(&["tag", "-a", "main", &base, "-m", "tag"]);
        repo.git(&["update-ref", "refs/remotes/origin/main", &base]);
        repo.write("old", "new\n");
        repo.write("added", "first\nsecond\n");
        let tip = repo.commit("local");
        let targets = || pair(Tag("main".into()), Local("main".into()));
        let cancel = AtomicBool::new(false);
        let first = files(repo.path(), targets(), 0, 1, "", &cancel, Tips, false).unwrap();
        assert_eq!(first.total, 2);
        assert_eq!((first.from_only, first.to_only), (Some(0), Some(1)));
        assert_eq!((first.added, first.deleted), (3, 1));
        assert!(first.has_more);
        assert_eq!(first.files[0].path, "added");
        let last = files(
            repo.path(),
            targets(),
            1,
            1,
            &first.snapshot,
            &cancel,
            Tips,
            true,
        )
        .unwrap();
        assert_eq!((last.from_only, last.to_only), (None, None));
        assert_eq!(last.snapshot, first.snapshot);
        assert_eq!(last.merge_base, None);
        assert!(!last.has_more);
        assert_eq!(last.files[0].path, "old");
        let reverse = load(&repo, pair(Commit(tip), Remote("origin/main".into())));
        assert_eq!(reverse.files[0].status, "D");
        assert_eq!((reverse.added, reverse.deleted), (1, 3));
        assert_eq!((reverse.from_only, reverse.to_only), (Some(1), Some(0)));
        repo.write("old", "another version\n");
        repo.commit("more changes");
        let patch = preview(&repo, &first, "old", &cancel)
            .patch(&git::preview_defaults().defaults, false)
            .unwrap()
            .patch;
        assert!(patch.contains("-base\n+new"));
        assert_eq!(
            files(
                repo.path(),
                targets(),
                1,
                1,
                &first.snapshot,
                &cancel,
                Tips,
                true
            )
            .err()
            .unwrap()
            .code,
            "git.graphChanged"
        );
        assert_eq!(load(&repo, pair(Tag("main".into()), Commit(base))).total, 0);
    }

    #[test]
    fn reviews_only_the_right_side_but_counts_both_original_tips() {
        let repo = TestRepo::new();
        let cancel = AtomicBool::new(false);
        repo.write("shared", "UTC\nid\n");
        repo.write("logo.svg", "<svg/>");
        let ancestor = repo.commit("shared");
        repo.write("shared", "Shanghai\nid\n");
        repo.write("logo.svg", "<svg>main</svg>");
        let left = repo.commit("time zone");
        repo.git(&["checkout", "-qb", "topic", &ancestor]);
        repo.write("shared", "UTC\nid,city\n");
        repo.write("logo.svg", "<svg>topic</svg>");
        let right = repo.commit("city column");
        repo.write("test", "city\n");
        let tip = repo.commit("test");
        repo.write("shared", "staged");
        repo.git(&["add", "shared"]);
        repo.write("shared", "unstaged");
        let state = || {
            (
                repo.git(&["status", "--porcelain=v2", "-z"]),
                repo.git(&["show-ref", "--head"]),
                repo.git(&["diff", "--cached"]),
                repo.git(&["diff"]),
            )
        };
        let before = state();
        for (a, b, counts, added, removed) in [
            (&left, &tip, (Some(1), Some(2)), "+id,city", "Shanghai"),
            (&tip, &left, (Some(2), Some(1)), "+Shanghai", "id,city"),
            (&left, &right, (Some(1), Some(1)), "+id,city", "Shanghai"),
        ] {
            let request = pair(Commit(a.clone()), Commit(b.clone()));
            let page = files(repo.path(), request, 0, 100, "", &cancel, Base, false).unwrap();
            assert_eq!(page.merge_base.as_ref(), Some(&ancestor));
            assert_eq!(
                page.resolved.endpoints().unwrap(),
                (Some(a.as_str()), Some(b.as_str()))
            );
            assert_eq!((page.from_only, page.to_only), counts);
            let graph = history(repo.path(), &page.resolved, &cancel).unwrap();
            assert_eq!((Some(graph.from_only), Some(graph.to_only)), counts);
            assert_eq!(graph.common_base.as_ref(), Some(&ancestor));
            assert!(graph.base_issue.is_none());
            let effective = pair(Commit(ancestor.clone()), Commit(b.clone()));
            let direct = load(&repo, pair(Commit(ancestor.clone()), Commit(b.clone())));
            assert_eq!(page.total, direct.total);
            assert_eq!((page.added, page.deleted), (direct.added, direct.deleted));
            assert_eq!(
                page.files.iter().map(|f| &f.path).collect::<Vec<_>>(),
                direct.files.iter().map(|f| &f.path).collect::<Vec<_>>()
            );
            let patch = Preview {
                root: repo.path(),
                pair: &effective,
                rel: "shared",
                cancel: &cancel,
            }
            .patch(&git::preview_defaults().defaults, false)
            .unwrap()
            .patch;
            assert!(patch.contains(added) && !patch.contains(removed));
        }
        assert_eq!(before, state());
        let request = || pair(Local("main".into()), Local("topic".into()));
        let first = files(repo.path(), request(), 0, 1, "", &cancel, Base, false).unwrap();
        let next = files(
            repo.path(),
            request(),
            1,
            1,
            &first.snapshot,
            &cancel,
            Base,
            true,
        )
        .unwrap();
        assert_eq!((next.from_only, next.to_only), (None, None));
        assert_eq!(next.merge_base.as_ref(), Some(&ancestor));
        assert_eq!(next.snapshot, first.snapshot);
        assert_ne!(first.files[0].path, next.files[0].path);
        repo.git(&["update-ref", "refs/heads/main", &ancestor]);
        // Even though the review patch is unchanged, the exclusive commits moved.
        assert_eq!(
            files(
                repo.path(),
                request(),
                1,
                1,
                &first.snapshot,
                &cancel,
                Base,
                true
            )
            .err()
            .unwrap()
            .code,
            "git.graphChanged"
        );
        let direct = load(&repo, request());
        assert_eq!(
            files(
                repo.path(),
                request(),
                1,
                1,
                &direct.snapshot,
                &cancel,
                Base,
                true,
            )
            .err()
            .unwrap()
            .code,
            "git.graphChanged"
        );
        for start in [&tip, &ancestor] {
            let page = files(
                repo.path(),
                pair(Commit(tip.clone()), Commit(start.clone())),
                0,
                100,
                "",
                &cancel,
                Base,
                false,
            )
            .unwrap();
            assert_eq!(page.total, 0);
            assert_eq!(page.merge_base.as_ref(), Some(start));
        }
    }

    #[test]
    fn review_never_guesses_an_ancestor_or_falls_back_to_a_direct_diff() {
        let repo = TestRepo::new();
        let cancel = AtomicBool::new(false);
        repo.write("file", "shared\n");
        let base = repo.commit("shared");
        let commit = |msg: &str, parents: &[&str]| {
            let mut args = vec!["commit-tree", "HEAD^{tree}", "-m", msg];
            for parent in parents {
                args.extend(["-p", *parent]);
            }
            repo.git(&args).trim().to_owned()
        };
        let left = commit("left", &[&base]);
        let right = commit("right", &[&base]);
        let other = commit("other", &[]);
        let x = commit("x", &[&left, &right]);
        let y = commit("y", &[&right, &left]);
        let failure = |from, to| {
            files(repo.path(), pair(from, to), 0, 100, "", &cancel, Base, true)
                .err()
                .unwrap()
                .code
        };
        let issue = |a: &str, b: &str| {
            let frozen = pair(Commit(a.into()), Commit(b.into()));
            let graph = history(repo.path(), &frozen, &cancel).unwrap();
            assert!(graph.from_only > 0 && graph.to_only > 0);
            assert!(graph.common_base.is_none());
            serde_json::to_value(graph).unwrap()["baseIssue"].clone()
        };
        for (a, b, reason, expected_issue) in [
            (&x, &y, "git.multipleMergeBases", "multiple"),
            (&left, &other, "git.noMergeBase", "unrelated"),
        ] {
            for (a, b) in [(a, b), (b, a)] {
                assert_eq!(issue(a, b), expected_issue);
                assert_eq!(failure(Commit(a.clone()), Commit(b.clone())), reason);
                assert_eq!(
                    load(&repo, pair(Commit(a.clone()), Commit(b.clone()))).total,
                    0
                );
            }
        }
        assert_eq!(failure(Worktree, Commit(left.clone())), "git.invalidQuery");
        assert_eq!(failure(Commit(right.clone()), Worktree), "git.invalidQuery");
        repo.write(".git/shallow", &format!("{left}\n{right}\n"));
        assert_eq!(issue(&left, &right), "shallow");
        assert_eq!(failure(Commit(left), Commit(right)), "git.shallowMergeBase");
    }

    #[test]
    fn worktree_reads_include_only_final_changes_and_keep_untracked_replacements_distinct() {
        let repo = TestRepo::new();
        repo.write(".gitignore", "ignored\n");
        repo.write("tracked", "base\n");
        repo.write("reused", "old\n");
        repo.write("unstaged", "before\n");
        let base = repo.commit("base");
        repo.git(&["rm", "reused"]);
        repo.write("tracked", "intermediate\n");
        repo.git(&["add", "tracked"]);
        repo.write("tracked", "base\n");
        repo.write("unstaged", "after\nmore\n");
        repo.write("reused", "replacement\n");
        repo.write("filename with [brackets]", "new file\n");
        repo.write("ignored", "ignored\n");
        let state = || repo.git(&["status", "--porcelain=v2", "-z"]);
        let before = state();
        let cancel = AtomicBool::new(false);
        for reverse in [false, true] {
            let commit = Commit(base.clone());
            let page = files(
                repo.path(),
                if reverse {
                    pair(Worktree, commit)
                } else {
                    pair(commit, Worktree)
                },
                0,
                100,
                "",
                &cancel,
                Tips,
                true,
            )
            .unwrap();
            assert_eq!(page.total, 3);
            assert_eq!(
                page.files.iter().filter(|file| file.status == "??").count(),
                2
            );
            assert_eq!(
                page.files
                    .iter()
                    .filter(|file| file.path == "reused")
                    .count(),
                1
            );
            assert_eq!(
                (page.added, page.deleted),
                if reverse { (1, 2) } else { (2, 1) }
            );
            assert_eq!(page.from_only, None);
            let diff = |rel: &str| {
                preview(&repo, &page, rel, &cancel)
                    .patch(&git::preview_defaults().defaults, false)
                    .unwrap()
                    .patch
            };
            assert!(diff("reused").contains(if reverse {
                "-replacement\n+old"
            } else {
                "-old\n+replacement"
            }));
            assert!(diff("filename with [brackets]").contains(if reverse {
                "-new file"
            } else {
                "+new file"
            }));
            assert!(diff("unstaged").contains(if reverse { "-after" } else { "+after" }));
        }
        assert_eq!(before, state());
    }

    #[test]
    fn file_and_replacement_directory_previews_stay_separate_in_both_directions() {
        let repo = TestRepo::new();
        let rel = "same [name].svg";
        let child = "same [name].svg/child.svg";
        let cancel = AtomicBool::new(false);
        repo.write(rel, "<svg>parent</svg>\n");
        let file = repo.commit("file");
        std::fs::remove_file(repo.root.join(rel)).unwrap();
        std::fs::create_dir(repo.root.join(rel)).unwrap();
        repo.write(child, "<svg>child</svg>\n");
        repo.git(&["add", "-A"]);
        let staged = git::read_diff_full(&repo.root, rel, true).unwrap();
        assert!(staged.patch.contains("-<svg>parent") && !staged.patch.contains("child"));
        let directory = repo.commit("directory");
        for checkout in [&file, &directory] {
            repo.git(&["checkout", "-q", "--detach", checkout]);
            for (from, to, deleting) in [
                (Commit(file.clone()), Commit(directory.clone()), true),
                (Commit(directory.clone()), Commit(file.clone()), false),
                if checkout == &directory {
                    (Commit(file.clone()), Worktree, true)
                } else {
                    (Commit(directory.clone()), Worktree, false)
                },
            ] {
                let page = load(&repo, pair(from, to));
                assert_eq!(page.total, 2);
                for (path, name, removed) in
                    [(rel, "parent", deleting), (child, "child", !deleting)]
                {
                    let item = preview(&repo, &page, path, &cancel);
                    let patch = item
                        .patch(&git::preview_defaults().defaults, false)
                        .unwrap()
                        .patch;
                    assert_eq!(patch.matches("diff --git ").count(), 1);
                    let sign = if removed { '-' } else { '+' };
                    assert!(patch.contains(&format!("{sign}<svg>{name}")));
                    let image = serde_json::to_value(item.image(1024).unwrap()).unwrap();
                    assert_eq!(image["before"]["data"].is_string(), removed);
                    assert_eq!(image["after"]["data"].is_string(), !removed);
                }
            }
        }
    }

    #[test]
    fn large_files_stay_listed_without_diffing_or_changing_git_config() {
        let repo = TestRepo::new();
        repo.git(&["config", "--local", "core.bigFileThreshold", "32m"]);
        repo.write("large", &"x".repeat(profile(false).output_bytes + 1));
        repo.write("binary", "a\0b");
        let base = repo.commit("base");
        repo.write("large", "tiny");
        repo.write("binary", "b\0aa");
        let cancel = AtomicBool::new(false);
        for (from, to) in [(Commit(base.clone()), Worktree), (Worktree, Commit(base))] {
            let page = load(&repo, pair(from, to));
            assert_eq!((page.total, page.added, page.deleted), (2, 0, 0));
            let patch = |path| {
                preview(&repo, &page, path, &cancel)
                    .patch(&git::preview_defaults().defaults, false)
                    .unwrap()
            };
            assert!(patch("large").truncated);
            assert!(patch("binary").binary);
        }
        assert_eq!(
            repo.git(&["config", "--local", "core.bigFileThreshold"])
                .trim(),
            "32m"
        );
    }
    #[test]
    fn compares_images_and_enforces_input_preview_and_cancellation_limits() {
        let repo = TestRepo::new();
        repo.write("test.svg", "<svg/>");
        let base = repo.commit("image");
        repo.write("test.svg", "<svg><path/></svg>");
        let cancel = AtomicBool::new(false);
        let page = load(&repo, pair(Commit(base.clone()), Worktree));
        let reverse = load(&repo, pair(Worktree, Commit(base)));
        let image = |page: &Page| {
            serde_json::to_value(
                preview(&repo, page, "test.svg", &cancel)
                    .image(1024)
                    .unwrap(),
            )
            .unwrap()
        };
        let forward = image(&page);
        assert!(forward["before"]["data"].is_string());
        assert_ne!(forward["before"], forward["after"]);
        assert_eq!(forward["before"], image(&reverse)["after"]);
        assert!(
            preview(&repo, &page, "test.svg", &cancel)
                .patch(
                    &git::PreviewValues {
                        bytes: 16,
                        lines: 1
                    },
                    false
                )
                .unwrap()
                .truncated
        );
        for path in ["", "../other", ".git/config", "a/../../bad"] {
            assert!(preview(&repo, &page, path, &cancel).absolute().is_err());
        }
        for bad in [
            pair(Worktree, Worktree),
            pair(Local("main^".into()), Worktree),
            pair(Commit("HEAD".into()), Worktree),
        ] {
            assert!(files(repo.path(), bad, 0, 1, "", &cancel, Tips, false).is_err());
        }
        let stopped = AtomicBool::new(true);
        assert_eq!(
            files(
                repo.path(),
                pair(Local("main".into()), Worktree),
                0,
                1,
                "",
                &stopped,
                Tips,
                false,
            )
            .err()
            .unwrap()
            .code,
            "git.readCancelled"
        );
    }
}
