//! Read recovery candidates from Git on demand. Never use a moving reflog
//! selector for a preview or a write. Branch creation uses git_history_action.
use super::{
    git_graph::{local_bounded, profile, read_job, valid_sha},
    git_graph_actions::branch_recovery_ref,
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicBool;
use tauri::{State, Window};

#[derive(Deserialize)]
#[serde(tag = "kind", content = "name", rename_all = "lowercase")]
pub enum Source {
    Head,
    Branch(String),
    Saved(String),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    entries: Vec<Entry>,
    has_more: bool,
}

#[derive(Serialize)]
struct Entry {
    sha: String,
    subject: String,
    time: Option<i64>,
    action: &'static str,
    after: Option<String>,
}

fn invalid() -> AppError {
    AppError::c("git.invalidQuery")
}

// Do not return free-form reflog messages. E.g. a clone or pull can include
// a URL or command-line arguments. The subject is the selected commit's title.
fn action(message: &str) -> &'static str {
    match message.split(':').next().unwrap_or_default() {
        "reset" => "reset",
        "commit (amend)" => "amend",
        "checkout" => "checkout",
        "commit" | "commit (initial)" | "commit (merge)" => "commit",
        value
            if value == "rebase"
                || value.starts_with("rebase (")
                || value.starts_with("rebase -i (") =>
        {
            "rebase"
        }
        value if value.starts_with("merge ") => "merge",
        _ => "other",
    }
}

// HEAD moves once per replayed commit. Only the start records the tip being
// replaced. A branch reflog records its own move when the rebase finishes.
fn previous_label(message: &str, head: bool) -> Option<&'static str> {
    let op = message.split(':').next()?;
    match action(message) {
        "reset" => Some("beforeReset"),
        "amend" => Some("beforeAmend"),
        "checkout" => Some("beforeCheckout"),
        "rebase" if (head && op.ends_with("(start)")) || (!head && op.ends_with("(finish)")) => {
            Some("beforeRebase")
        }
        _ => None,
    }
}

fn reflog(
    root: &str,
    reference: &str,
    offset: usize,
    limit: usize,
    cancel: &AtomicBool,
) -> AppResult<Page> {
    // Include one newer event at page boundaries. The ID of a reset event
    // itself is its destination, not the commit the user wants to recover.
    let overlap = usize::from(offset > 0);
    let data = local_bounded(
        root,
        &[
            "reflog",
            "show",
            "--no-show-signature",
            "--no-notes",
            "--no-patch",
            "--no-decorate",
            "--no-color",
            "--date=raw",
            "--format=%H%x00%gD%x00%gs%x00%s",
            "-z",
            &format!("--skip={}", offset - overlap),
            &format!("--max-count={}", limit + overlap + 1),
            reference,
            "--",
        ],
        profile(true).output_bytes,
        cancel,
    )?;
    let text = String::from_utf8_lossy(&data);
    let mut fields = text.split_terminator('\0');
    let mut entries = Vec::new();
    let mut newer: Option<(&str, &'static str, i64)> = None;
    let mut skip_first = offset > 0;
    while let Some(sha) = fields.next() {
        valid_sha(sha)?;
        let time = fields
            .next()
            .and_then(|s| s.rsplit_once("@{"))
            .and_then(|(_, date)| date.split_ascii_whitespace().next())
            .and_then(|s| s.parse::<i64>().ok())
            .ok_or_else(|| AppError::c("git.readFailed"))?;
        let message = fields.next().ok_or_else(invalid)?;
        let subject = fields.next().ok_or_else(invalid)?;
        if !skip_first {
            if entries.len() == limit {
                return Ok(Page {
                    entries,
                    has_more: true,
                });
            }
            let mut entry = Entry {
                sha: sha.into(),
                subject: subject.into(),
                time: Some(time),
                action: action(message),
                after: None,
            };
            if let Some((next, label, at)) = newer {
                if sha != next {
                    entry.action = label;
                    entry.time = Some(at);
                    entry.after = Some(next.into());
                }
            }
            entries.push(entry);
        }
        skip_first = false;
        newer = previous_label(message, reference == "HEAD").map(|label| (sha, label, time));
    }
    Ok(Page {
        entries,
        has_more: false,
    })
}

fn page(
    root: &str,
    source: Source,
    offset: usize,
    limit: usize,
    cancel: &AtomicBool,
) -> AppResult<Page> {
    if limit == 0 || limit > profile(true).page || offset > i32::MAX as usize {
        return Err(invalid());
    }
    let name = match &source {
        Source::Head => return reflog(root, "HEAD", offset, limit, cancel),
        Source::Branch(name) | Source::Saved(name) => name,
    };
    if name.is_empty() || name.len() > 1024 || name.chars().any(char::is_control) {
        return Err(invalid());
    }
    let reference = format!("refs/heads/{name}");
    local_bounded(root, &["check-ref-format", &reference], 1024, cancel)?;
    if matches!(source, Source::Branch(_)) {
        return reflog(root, &reference, offset, limit, cancel);
    }
    if offset != 0 {
        return Err(invalid());
    }
    let saved = branch_recovery_ref(name);
    let data = local_bounded(
        root,
        &[
            "for-each-ref",
            "--count=1",
            "--format=%(refname)%00%(objectname)%00%(subject)",
            &saved,
        ],
        profile(true).output_bytes,
        cancel,
    )?;
    let mut entries = Vec::new();
    if !data.is_empty() {
        let text = String::from_utf8_lossy(&data);
        let mut fields = text.trim_end().splitn(3, '\0');
        if fields.next() == Some(saved.as_str()) {
            let sha = fields.next().ok_or_else(invalid)?;
            valid_sha(sha)?;
            entries.push(Entry {
                sha: sha.into(),
                subject: fields.next().ok_or_else(invalid)?.into(),
                time: None,
                action: "saved",
                after: None,
            });
        }
    }
    Ok(Page {
        entries,
        has_more: false,
    })
}

#[tauri::command(async)]
pub fn git_rescue_page(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    source: Source,
    offset: usize,
    limit: usize,
) -> AppResult<Page> {
    let root = state.authorize_window(window.label(), &root)?;
    let root = root.to_string_lossy();
    let guard = read_job(&state, &window, &root, &request_id)?;
    page(&root, source, offset, limit, &guard.job.cancel)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::{
        git_graph_actions::{execute_history_action, HistoryAction},
        git_test_repo::TestRepo,
    };

    #[test]
    fn rebase_previous_tip_depends_on_the_reference_not_replayed_steps() {
        for interactive in ["rebase", "rebase -i"] {
            for step in ["start", "pick", "reword", "finish"] {
                for head in [true, false] {
                    let message = format!("{interactive} ({step}): example");
                    assert_eq!(
                        previous_label(&message, head),
                        ((head && step == "start") || (!head && step == "finish"))
                            .then_some("beforeRebase")
                    );
                }
            }
        }
    }

    #[test]
    fn reset_candidates_use_the_previous_tip_even_across_page_boundaries() {
        let repo = TestRepo::new();
        repo.write("a", "initial");
        let base = repo.commit("initial");
        repo.write("a", "old");
        let old = repo.commit("old subject");
        repo.git(&["reset", "--hard", &base]);
        repo.git(&["update-ref", &branch_recovery_ref("main"), &old]);
        let cancel = AtomicBool::new(false);
        for source in [Source::Head, Source::Branch("main".into())] {
            let result = page(repo.path(), source, 1, 1, &cancel).unwrap();
            assert!(result.has_more);
            assert_eq!(result.entries.len(), 1);
            let entry = &result.entries[0];
            assert_eq!(entry.sha, old);
            assert_eq!(entry.subject, "old subject");
            assert_eq!(entry.action, "beforeReset");
            assert_eq!(entry.after.as_deref(), Some(base.as_str()));
            assert!(entry.time.is_some());
        }
        let oldest = page(repo.path(), Source::Head, 2, 1, &cancel).unwrap();
        assert_eq!(oldest.entries[0].sha, base);
        assert!(!oldest.has_more);
        let saved = page(repo.path(), Source::Saved("main".into()), 0, 1, &cancel).unwrap();
        assert_eq!(saved.entries[0].sha, old);
        assert!(saved.entries[0].time.is_none());
        assert!(!saved.has_more);
        assert!(
            page(repo.path(), Source::Saved("other".into()), 0, 1, &cancel)
                .unwrap()
                .entries
                .is_empty()
        );
        assert!(page(
            repo.path(),
            Source::Branch("main@{1}".into()),
            0,
            1,
            &cancel
        )
        .is_err());
        assert!(page(repo.path(), Source::Head, 0, 0, &cancel).is_err());
        assert!(page(
            repo.path(),
            Source::Head,
            0,
            profile(true).page + 1,
            &cancel
        )
        .is_err());
        assert!(page(repo.path(), Source::Head, 0, 1, &AtomicBool::new(true)).is_err());
    }

    #[test]
    fn creating_a_rescue_branch_preserves_head_index_and_worktree_and_never_overwrites() {
        let repo = TestRepo::new();
        repo.write("a", "initial");
        let base = repo.commit("initial");
        repo.write("a", "saved");
        let old = repo.commit("saved");
        repo.git(&["reset", "--hard", &base]);
        repo.write("a", "staged");
        repo.git(&["add", "a"]);
        repo.write("a", "unstaged");
        repo.write("new", "untracked");
        let snapshot = || {
            [
                repo.git(&["rev-parse", "HEAD"]),
                repo.git(&["symbolic-ref", "HEAD"]),
                repo.git(&["write-tree"]),
                repo.git(&["diff"]),
                repo.git(&["status", "--porcelain"]),
            ]
        };
        let before = snapshot();
        let create = |sha: &str, head: &str, name: &str| {
            let request: HistoryAction = serde_json::from_value(serde_json::json!({
                "action": "branch", "expectedHead": head, "sha": sha,
                "name": name, "checkout": false
            }))
            .unwrap();
            execute_history_action(&repo.root, request)
        };
        create(&old, &base, "recover/topic").unwrap();
        assert!(create(&base, &base, "recover/topic").is_err());
        assert!(create(&"a".repeat(40), &base, "missing").is_err());
        assert!(create(&old, &old, "stale").is_err());
        assert_eq!(
            repo.git(&["rev-parse", "refs/heads/recover/topic"]).trim(),
            old
        );
        assert_eq!(snapshot(), before);
    }
}
