use super::{git, git_config, git_graph};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::Serialize;
use std::{
    io::BufReader,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{State, Window};

const FORMAT: &str = "--format=%(refname)%00%(HEAD)%00%(upstream:short)%00%(objectname)%00%(committerdate:unix)%00%(upstream:track)%00%(contents:subject)%00%(symref)";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchPage {
    branches: Vec<git::GitBranch>,
    head: String,
    current: String,
    detached: bool,
    remotes: Vec<git_config::GitRemote>,
    has_more: bool,
    next_cursor: String,
}
fn parse(line: &[u8]) -> Option<(String, git::GitBranch)> {
    let text = String::from_utf8_lossy(line);
    let fields: Vec<_> = text.trim_end_matches('\n').split('\0').collect();
    if fields.len() != 8 || !fields[7].is_empty() {
        return None;
    }
    let (name, kind) = if let Some(name) = fields[0].strip_prefix("refs/heads/") {
        (name, "local")
    } else {
        (fields[0].strip_prefix("refs/remotes/")?, "remote")
    };
    let tracking = |key: &str| {
        fields[5]
            .split(&format!("{key} "))
            .nth(1)
            .and_then(|value| {
                value
                    .split(|c: char| !c.is_ascii_digit())
                    .next()?
                    .parse()
                    .ok()
            })
            .unwrap_or(0)
    };
    Some((
        fields[0].into(),
        git::GitBranch {
            name: name.into(),
            kind: kind.into(),
            current: fields[1].trim() == "*",
            upstream: fields[2].into(),
            sha: fields[3].into(),
            time: fields[4].parse().unwrap_or(0),
            ahead: tracking("ahead"),
            behind: tracking("behind"),
            subject: fields[6].chars().take(1024).collect(),
        },
    ))
}
pub(super) fn page(
    root: &str,
    cursor: String,
    limit: usize,
    search: String,
    remote_only: bool,
    expected_head: String,
    cancel: Option<&AtomicBool>,
) -> AppResult<BranchPage> {
    if search.len() > 512
        || cursor.len() > 2048
        || cursor.chars().any(char::is_control)
        || (!cursor.is_empty()
            && !cursor.starts_with("refs/heads/")
            && !cursor.starts_with("refs/remotes/"))
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let limit = limit.clamp(2, 200);
    let (ok, head) = git::run_text_with_timeout(root, &["rev-parse", "--verify", "HEAD"])?;
    let head = if ok {
        head.trim().to_string()
    } else {
        String::new()
    };
    if !expected_head.is_empty() && expected_head != head {
        return Err(AppError::c("git.graphChanged"));
    }
    let (ok, current) =
        git::run_text_with_timeout(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])?;
    let current = if ok {
        current.trim().to_string()
    } else {
        String::new()
    };
    let query = search.to_lowercase();
    let mut pinned = Vec::new();
    if cursor.is_empty()
        && !remote_only
        && !current.is_empty()
        && current.to_lowercase().contains(&query)
    {
        let bytes = git_graph::bounded(
            root,
            &git_graph::strings(&["for-each-ref", FORMAT, &format!("refs/heads/{current}")]),
            64 * 1024,
            cancel,
        )?;
        if let Some((key, branch)) = parse(&bytes) {
            pinned.push((key, branch));
        }
    }
    let args = git_graph::strings(&[
        "for-each-ref",
        "--sort=refname",
        FORMAT,
        "refs/heads/",
        "refs/remotes/",
    ]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    let current_name = current.clone();
    let rows = git_graph::stream(
        &mut command,
        root,
        &args,
        cancel,
        None,
        git_graph::limits().read_timeout_seconds,
        enough,
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut rows = pinned;
            while let Some(line) = git_graph::record(&mut reader, b'\n', 64 * 1024)? {
                let Some((key, branch)) = parse(&line) else {
                    continue;
                };
                if key <= cursor
                    || (branch.kind == "local" && branch.name == current_name)
                    || (remote_only && branch.kind != "remote")
                    || !branch.name.to_lowercase().contains(&query)
                {
                    continue;
                }
                rows.push((key, branch));
                if rows.len() > limit {
                    done.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok(rows)
        },
    )?;
    let has_more = rows.len() > limit;
    let rows: Vec<_> = rows.into_iter().take(limit).collect();
    let next_cursor = rows.last().map(|(key, _)| key.clone()).unwrap_or_default();
    Ok(BranchPage {
        branches: rows.into_iter().map(|(_, branch)| branch).collect(),
        head,
        detached: current.is_empty(),
        current,
        remotes: git_config::remotes(root)?,
        has_more,
        next_cursor,
    })
}
#[tauri::command(async)]
pub fn git_branch_page(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    cursor: String,
    limit: usize,
    search: String,
    remote_only: bool,
    expected_head: String,
) -> AppResult<BranchPage> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = git_graph::read_job(&state, &window, &root, &request_id)?;
    page(
        &root,
        cursor,
        limit,
        search,
        remote_only,
        expected_head,
        Some(&guard.job.cancel),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;
    #[test]
    fn branch_pages_pin_current_skip_symrefs_and_keep_search_and_cursor_complete() {
        let repo = TestRepo::new();
        repo.write("demo", "initial");
        repo.commit("Initial");
        let current = repo
            .git(&["symbolic-ref", "--short", "HEAD"])
            .trim()
            .to_owned();
        let head = repo.git(&["rev-parse", "HEAD"]).trim().to_owned();
        for index in 0..135 {
            repo.git(&[
                "update-ref",
                &format!("refs/remotes/origin/topic-{index:03}"),
                &head,
            ]);
        }
        repo.git(&[
            "symbolic-ref",
            "refs/remotes/origin/HEAD",
            "refs/remotes/origin/topic-000",
        ]);
        let first = page(
            repo.path(),
            String::new(),
            100,
            String::new(),
            false,
            String::new(),
            None,
        )
        .unwrap();
        assert!(first.has_more && first.branches[0].current);
        assert_eq!(first.branches[0].name, current);
        let second = page(
            repo.path(),
            first.next_cursor.clone(),
            100,
            String::new(),
            false,
            first.head.clone(),
            None,
        )
        .unwrap();
        assert!(!second.has_more);
        let names: std::collections::HashSet<_> = first
            .branches
            .iter()
            .chain(&second.branches)
            .map(|branch| branch.name.clone())
            .collect();
        assert_eq!(names.len(), 136);
        assert!(!names.contains("origin/HEAD"));
        let found = page(
            repo.path(),
            String::new(),
            100,
            "TOPIC-13".into(),
            true,
            head.clone(),
            None,
        )
        .unwrap();
        assert_eq!(found.branches.len(), 5);
        assert!(found
            .branches
            .iter()
            .all(|branch| branch.kind == "remote" && branch.sha == head));
        assert!(page(
            repo.path(),
            "bad\nquery".into(),
            100,
            String::new(),
            false,
            head,
            None
        )
        .is_err());
    }
    #[test]
    fn branch_pages_reject_changed_head_and_cancelled_reads() {
        let repo = TestRepo::new();
        repo.write("demo", "initial");
        repo.commit("Initial");
        assert!(page(
            repo.path(),
            String::new(),
            100,
            String::new(),
            false,
            "0".repeat(40),
            None
        )
        .is_err());
        let cancel = AtomicBool::new(true);
        assert!(page(
            repo.path(),
            String::new(),
            100,
            String::new(),
            false,
            String::new(),
            Some(&cancel)
        )
        .is_err());
    }
}
