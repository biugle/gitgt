//! Bounded conflict-block reads and fingerprinted writes preserve already resolved content.
use super::{git, git_graph};
pub mod stages;
use crate::{
    error::{AppError, AppResult},
    paths,
    state::AppState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{io::Read, path::Path};
use tauri::{AppHandle, State, Window};
const MAX_TEXT: usize = 1024 * 1024;
#[derive(Deserialize)]
pub struct Selection {
    pub id: String,
    pub fingerprint: String,
}
#[derive(Deserialize)]
pub struct AiReplacement {
    pub id: String,
    pub content: String,
}

/// AI candidates use the same live marker and fingerprint checks as manual block resolution.
#[tauri::command(async)]
pub fn git_apply_ai_conflict(
    app: AppHandle,
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    fingerprint: String,
    replacements: Vec<AiReplacement>,
) -> AppResult<()> {
    let preferences = crate::preferences::load_preferences(app).map_err(AppError::new)?;
    if preferences["ai"]["enabled"] != true {
        return Err(AppError::new("AI functionality is disabled."));
    }
    let _write = state.begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    let target = crate::state::resolve_in_root(&root, &rel)?;
    crate::state::assert_inside(&root, &target)?;
    if rel
        .split(['/', '\\'])
        .any(|segment| segment.eq_ignore_ascii_case(".git"))
        || !git::read_status(&root)?
            .conflicts
            .iter()
            .any(|file| file.path == rel)
        || replacements.is_empty()
        || replacements.len() > 256
        || replacements
            .iter()
            .map(|replacement| replacement.content.len())
            .sum::<usize>()
            > MAX_TEXT
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let (ok, entries) = git::run_text_limited(
        &root.to_string_lossy(),
        &["--literal-pathspecs", "ls-files", "--unmerged", "--", &rel],
        64 * 1024,
    )?;
    if !ok
        || entries.is_empty()
        || entries
            .lines()
            .any(|line| !matches!(line.split_whitespace().next(), Some("100644" | "100755")))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let original = text(&target, None)?.ok_or_else(|| AppError::c("git.invalidQuery"))?;
    let updated = apply_ai_replacements(&original, &fingerprint, &replacements)?;
    if text(&target, None)?.as_deref() != Some(original.as_str()) {
        return Err(AppError::c("git.graphChanged"));
    }
    paths::write_atomic(&target, updated.as_bytes())?;
    if !updated
        .lines()
        .any(|line| has_marker_prefix(line.as_bytes()))
    {
        super::git_mark_resolved::mark(&root, &[rel])?;
    }
    Ok(())
}

fn apply_ai_replacements(
    original: &str,
    expected: &str,
    replacements: &[AiReplacement],
) -> AppResult<String> {
    if fingerprint(original) != expected {
        return Err(AppError::c("git.graphChanged"));
    }
    let blocks = parse(original)?;
    let mut matched = 0;
    let mut output = String::new();
    let mut end = 0;
    for block in &blocks {
        output.push_str(&original[end..block.start]);
        let id = block_id(original, block);
        if let Some(replacement) = replacements.iter().find(|replacement| replacement.id == id) {
            if replacement.content.contains('\0')
                || replacement
                    .content
                    .lines()
                    .any(|line| has_marker_prefix(line.as_bytes()))
            {
                return Err(AppError::c("git.invalidQuery"));
            }
            let mut content = replacement.content.clone();
            if original[block.start..block.end].contains("\r\n") {
                content = content.replace("\r\n", "\n").replace('\n', "\r\n");
            }
            if !content.is_empty() && !content.ends_with('\n') && block.end < original.len() {
                content.push_str(if original.contains("\r\n") {
                    "\r\n"
                } else {
                    "\n"
                });
            }
            output.push_str(&content);
            matched += 1;
        } else {
            output.push_str(&original[block.start..block.end]);
        }
        end = block.end;
    }
    output.push_str(&original[end..]);
    if matched != replacements.len() || output.len() > MAX_TEXT {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok(output)
}

#[cfg(test)]
mod ai_candidate_tests {
    use super::*;
    #[test]
    fn candidates_preserve_other_blocks_and_reject_stale_or_marker_content() {
        for newline in ["\n", "\r\n"] {
            let original = [
                "before",
                "<<<<<<< ours",
                "local",
                "=======",
                "remote",
                ">>>>>>> theirs",
                "middle",
                "<<<<<<< ours",
                "a",
                "=======",
                "b",
                ">>>>>>> theirs",
                "after",
                "",
            ]
            .join(newline);
            let blocks = parse(&original).unwrap();
            let id = block_id(&original, &blocks[0]);
            let replacement = AiReplacement {
                id: id.clone(),
                content: "merged\n".into(),
            };
            let rewritten =
                apply_ai_replacements(&original, &fingerprint(&original), &[replacement]).unwrap();
            assert!(rewritten.starts_with(&format!("before{newline}merged{newline}middle")));
            assert_eq!(parse(&rewritten).unwrap().len(), 1);
            assert!(rewritten.ends_with(&format!("after{newline}")));
            assert!(apply_ai_replacements(
                &original,
                "stale",
                &[AiReplacement {
                    id: id.clone(),
                    content: "x".into()
                }]
            )
            .is_err());
            assert!(apply_ai_replacements(
                &original,
                &fingerprint(&original),
                &[AiReplacement {
                    id,
                    content: "<<<<<<< bad\n".into()
                }]
            )
            .is_err());
        }
    }
}
#[derive(Serialize)]
pub struct Preview {
    pub fingerprint: String,
    pub blocks: Vec<PreviewBlock>,
    pub trailing: String,
    pub truncated: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewBlock {
    pub id: String,
    pub before: String,
    pub start_line: usize,
    pub end_line: usize,
    pub ours: String,
    pub theirs: String,
}
struct Block {
    start: usize,
    end: usize,
    ours: String,
    theirs: String,
}
fn fingerprint(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}
fn block_id(text: &str, block: &Block) -> String {
    fingerprint(&format!(
        "{}:{}",
        block.start,
        &text[block.start..block.end]
    ))
}
pub(super) fn has_marker_prefix(line: &[u8]) -> bool {
    matches!(
        line.get(..7),
        Some(b"<<<<<<<" | b"|||||||" | b"=======" | b">>>>>>>")
    )
}

fn parse(text: &str) -> AppResult<Vec<Block>> {
    let mut blocks = Vec::new();
    let mut phase = 0;
    let mut offset = 0;
    let mut start = 0;
    let mut ours = String::new();
    let mut theirs = String::new();
    for line in text.split_inclusive('\n') {
        if line.starts_with("<<<<<<<") {
            if phase != 0 {
                return Err(AppError::c("git.invalidQuery"));
            }
            start = offset;
            phase = 1;
            ours.clear();
            theirs.clear();
        } else if phase == 1 && line.starts_with("|||||||") {
            phase = 2;
        } else if matches!(phase, 1 | 2) && line.starts_with("=======") {
            phase = 3;
        } else if phase == 3 && line.starts_with(">>>>>>>") {
            blocks.push(Block {
                start,
                end: offset + line.len(),
                ours: ours.clone(),
                theirs: theirs.clone(),
            });
            phase = 0;
        } else {
            match phase {
                1 => ours.push_str(line),
                3 => theirs.push_str(line),
                _ => {}
            }
        }
        offset += line.len();
    }
    if phase != 0 {
        return Err(AppError::c("git.invalidQuery"));
    }
    Ok(blocks)
}
fn text(path: &Path, preview_bytes: Option<usize>) -> AppResult<Option<String>> {
    let metadata = match std::fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    if metadata.file_type().is_symlink() {
        return Err(AppError::c("fs.symlinkUnsupported"));
    }
    if !metadata.is_file() {
        return Err(AppError::c("git.invalidQuery"));
    }
    let limit = preview_bytes.unwrap_or(MAX_TEXT).min(MAX_TEXT);
    if preview_bytes.is_some() && metadata.len() > limit as u64 {
        return Ok(None);
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)?
        .take((limit + 1) as u64)
        .read_to_end(&mut bytes)?;
    if bytes.contains(&0) {
        return Ok(None);
    }
    if bytes.len() > limit {
        if preview_bytes.is_none() && bytes.windows(7).any(|w| w == b"<<<<<<<") {
            return Err(AppError::c("git.outputLimit"));
        }
        return Ok(None);
    }
    Ok(String::from_utf8(bytes).ok())
}
pub(super) fn resolve_text(
    path: &Path,
    strategy: &str,
    selection: Option<&Selection>,
) -> AppResult<Option<bool>> {
    if selection.is_some_and(|value| {
        [value.id.as_str(), value.fingerprint.as_str()]
            .iter()
            .any(|text| text.len() != 64 || !text.bytes().all(|byte| byte.is_ascii_hexdigit()))
    }) {
        return Err(AppError::c("git.invalidQuery"));
    }
    let Some(text) = text(path, None)? else {
        return Ok(None);
    };
    if selection.is_some_and(|value| value.fingerprint != fingerprint(&text)) {
        return Err(AppError::c("git.graphChanged"));
    }
    let blocks = parse(&text)?;
    if blocks.is_empty() {
        return Ok(None);
    }
    let mut output = String::new();
    let mut previous = 0;
    let mut resolved = 0;
    for block in &blocks {
        output.push_str(&text[previous..block.start]);
        if selection.is_none_or(|value| value.id == block_id(&text, block)) {
            match strategy {
                "ours" => output.push_str(&block.ours),
                "theirs" => output.push_str(&block.theirs),
                "both" => {
                    output.push_str(&block.ours);
                    output.push_str(&block.theirs);
                }
                _ => return Err(AppError::c("git.invalidQuery")),
            }
            resolved += 1;
        } else {
            output.push_str(&text[block.start..block.end]);
        }
        previous = block.end;
    }
    if resolved == 0 {
        return Err(AppError::c("git.graphChanged"));
    }
    output.push_str(&text[previous..]);
    if resolved == blocks.len()
        && output
            .lines()
            .any(|line| has_marker_prefix(line.as_bytes()))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    // Recheck immediately before the atomic replacement, including external edits after parsing.
    if self::text(path, None)?.as_deref() != Some(text.as_str()) {
        return Err(AppError::c("git.graphChanged"));
    }
    paths::write_atomic(path, output.as_bytes())?;
    Ok(Some(resolved == blocks.len()))
}
#[tauri::command(async)]
pub fn git_conflict_preview(
    app: AppHandle,
    state: State<'_, AppState>,
    window: Window,
    root: String,
    rel: String,
    request_id: String,
) -> AppResult<Preview> {
    let root_path = state.authorize_window(window.label(), &root)?;
    let job = git_graph::read_job(&state, &window, &root, &request_id)?;
    let target = crate::state::resolve_in_root(&root_path, &rel)?;
    crate::state::assert_inside(&root_path, &target)?;
    if !git::read_status_cancel(&root_path, Some(&job.job.cancel))?
        .conflicts
        .iter()
        .any(|file| file.path == rel)
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let limits =
        git::conflict_preview_limits(super::git_preferences::read_settings(&app).lightweight_mode);
    let preview = read_preview(&target, &limits)?;
    if job.job.cancel.load(std::sync::atomic::Ordering::Relaxed) {
        return Err(AppError::c("git.readCancelled"));
    }
    Ok(preview)
}
fn read_preview(path: &Path, limits: &git::PreviewValues) -> AppResult<Preview> {
    match text(path, Some(limits.bytes))? {
        Some(text) if !git::preview_too_large(&text, limits) => preview_text(&text),
        _ => Ok(Preview {
            fingerprint: String::new(),
            blocks: vec![],
            trailing: String::new(),
            truncated: true,
        }),
    }
}
fn preview_text(text: &str) -> AppResult<Preview> {
    let parsed = parse(text)?;
    // Use the same marker safety rule as Mark Resolved: unmatched lines never look ready.
    let mut end = 0;
    for block in &parsed {
        if text[end..block.start]
            .lines()
            .any(|line| has_marker_prefix(line.as_bytes()))
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        end = block.end;
    }
    if text[end..]
        .lines()
        .any(|line| has_marker_prefix(line.as_bytes()))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut previous = 0;
    let mut blocks = Vec::new();
    let mut line = 1;
    for block in parsed {
        let start_line = line
            + text[previous..block.start]
                .bytes()
                .filter(|byte| *byte == b'\n')
                .count();
        let end_line = start_line + text[block.start..block.end].lines().count() - 1;
        blocks.push(PreviewBlock {
            id: block_id(text, &block),
            before: text[previous..block.start].into(),
            start_line,
            end_line,
            ours: block.ours,
            theirs: block.theirs,
        });
        previous = block.end;
        line = end_line + 1;
    }
    Ok(Preview {
        fingerprint: fingerprint(text),
        blocks,
        trailing: text[previous..].into(),
        truncated: false,
    })
}
#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;
    #[test]
    fn conflict_preview_uses_its_own_byte_and_line_bounds() {
        let repo = TestRepo::new();
        let path = repo.root.join("file");
        let block = "<<<<<<< ours\ncurrent\n=======\nincoming\n>>>>>>> theirs\n";
        let longer_than_ordinary = "context\n".repeat(2700) + block + "tail\n";
        assert!(git::preview_too_large(
            &longer_than_ordinary,
            &git::preview_defaults().defaults
        ));
        for lightweight in [false, true] {
            let limits = git::conflict_preview_limits(lightweight);
            repo.write("file", &longer_than_ordinary);
            let preview = read_preview(&path, &limits).unwrap();
            assert!(!preview.truncated);
            assert_eq!(preview.blocks[0].start_line, 2701);
            assert_eq!(preview.trailing, "tail\n");

            for oversized in [
                "x".repeat(limits.bytes - block.len() + 1) + "\n" + block,
                "x\n".repeat(limits.lines) + block,
            ] {
                repo.write("file", &oversized);
                let preview = read_preview(&path, &limits).unwrap();
                assert!(preview.truncated);
                assert!(preview.blocks.is_empty());
            }
        }
    }

    #[test]
    fn preview_ranges_include_diff3_markers_and_keep_normal_context() {
        let text = "normal\r\n<<<<<<< ours\r\na\r\n||||||| base\r\nbase\r\n=======\r\nb\r\n>>>>>>> theirs\r\nmiddle\r\n<<<<<<< ours\r\n=======\r\nc\r\n>>>>>>> theirs\r\ntail";
        let preview = preview_text(text).unwrap();
        assert_eq!(preview.blocks.len(), 2);
        assert_eq!(
            (preview.blocks[0].start_line, preview.blocks[0].end_line),
            (2, 8)
        );
        assert_eq!(
            (preview.blocks[1].start_line, preview.blocks[1].end_line),
            (10, 13)
        );
        assert_eq!(preview.blocks[0].before, "normal\r\n");
        assert_eq!(preview.blocks[1].before, "middle\r\n");
        assert_eq!(preview.blocks[1].ours, "");
        assert_eq!(preview.trailing, "tail");
    }
    #[test]
    fn incomplete_markers_do_not_look_ready_or_allow_a_final_text_write() {
        let repo = TestRepo::new();
        let path = repo.root.join("file");
        for marker in [
            "<<<<<<< unfinished",
            "||||||| base",
            "=======",
            ">>>>>>> orphan",
        ] {
            let broken = format!("normal\n{marker}\n");
            assert!(preview_text(&broken).is_err());
        }
        let content = "<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs\n>>>>>>> orphan\n";
        repo.write("file", content);
        assert!(resolve_text(&path, "both", None).is_err());
        assert_eq!(std::fs::read_to_string(path).unwrap(), content);
    }

    #[test]
    fn partial_resolution_keeps_unmerged_index_and_final_resolution_stages_preserved_choices() {
        for finish_by_block in [true, false] {
            check_partial_then_finish(finish_by_block);
        }
    }

    fn check_partial_then_finish(finish_by_block: bool) {
        let repo = TestRepo::new();
        repo.write("file", "base\n");
        repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("file", "theirs\n");
        repo.commit("topic");
        repo.git(&["switch", "main"]);
        repo.write("file", "ours\n");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(
                repo.root.join("file"),
                std::fs::Permissions::from_mode(0o755),
            )
            .unwrap();
        }
        repo.commit("main");
        let output = std::process::Command::new("git")
            .args(["-C", repo.path(), "merge", "topic"])
            .output()
            .unwrap();
        assert!(!output.status.success());
        let content = "<<<<<<< ours\na1\n=======\nb1\n>>>>>>> theirs\nmiddle\n<<<<<<< ours\na2\n=======\nb2\n>>>>>>> theirs\n";
        repo.write("file", content);
        let blocks = parse(content).unwrap();
        let choice = Selection {
            id: block_id(content, &blocks[0]),
            fingerprint: fingerprint(content),
        };
        super::super::git_repositories::resolve_conflict_region(
            &repo.root,
            "file",
            "ours",
            Some(&choice),
        )
        .unwrap();
        assert_eq!(git::read_status(&repo.root).unwrap().conflicts.len(), 1);
        let partial =
            preview_text(&std::fs::read_to_string(repo.root.join("file")).unwrap()).unwrap();
        assert_eq!(partial.blocks.len(), 1);
        assert_eq!(partial.blocks[0].before, "a1\nmiddle\n");
        let last = Selection {
            id: partial.blocks[0].id.clone(),
            fingerprint: partial.fingerprint,
        };
        super::super::git_repositories::resolve_conflict_region(
            &repo.root,
            "file",
            "theirs",
            finish_by_block.then_some(&last),
        )
        .unwrap();
        let status = git::read_status(&repo.root).unwrap();
        assert!(status.conflicts.is_empty());
        assert_eq!(status.staged.len(), 1);
        #[cfg(unix)]
        assert!(repo
            .git(&["ls-files", "--stage", "--", "file"])
            .starts_with(if finish_by_block {
                "100755 "
            } else {
                "100644 "
            }));
        assert_eq!(
            std::fs::read_to_string(repo.root.join("file")).unwrap(),
            "a1\nmiddle\nb2\n"
        );
        assert!(status.operation.is_some());
        repo.git(&["commit", "--no-edit"]);
        assert!(git::read_status(&repo.root).unwrap().operation.is_none());
        assert_eq!(
            repo.git(&["rev-list", "--parents", "-n", "1", "HEAD"])
                .split_whitespace()
                .count(),
            3
        );
    }
    #[test]
    fn individual_and_remaining_resolutions_preserve_prior_choices_crlf_and_reject_stale_reads() {
        let repo = TestRepo::new();
        let path = repo.root.join("conflict.txt");
        let initial = "prefix\r\n<<<<<<< ours\r\na1\r\n||||||| base\r\nbase1\r\n=======\r\nb1\r\n>>>>>>> theirs\r\nmiddle\r\n<<<<<<< ours\r\na2\r\n=======\r\nb2\r\n>>>>>>> theirs";
        std::fs::write(&path, initial).unwrap();
        let blocks = parse(initial).unwrap();
        assert_eq!(blocks.len(), 2);
        let selected = Selection {
            id: block_id(initial, &blocks[0]),
            fingerprint: fingerprint(initial),
        };
        assert_eq!(
            resolve_text(&path, "ours", Some(&selected)).unwrap(),
            Some(false)
        );
        let partial = std::fs::read_to_string(&path).unwrap();
        assert!(partial.starts_with("prefix\r\na1\r\nmiddle"));
        assert_eq!(parse(&partial).unwrap().len(), 1);
        assert!(resolve_text(&path, "theirs", Some(&selected)).is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), partial);
        assert_eq!(resolve_text(&path, "theirs", None).unwrap(), Some(true));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "prefix\r\na1\r\nmiddle\r\nb2\r\n"
        );
    }
}
