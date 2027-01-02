//! Merged worktree cleanup uses Git reachability, never branch names or timestamps alone.
use super::super::git_graph::{limits, valid_sha};
use super::*;
use serde::Deserialize;
use std::{
    collections::HashSet,
    time::{Duration, Instant},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeCheck {
    base: String,
    head: String,
    branch: String,
}
#[derive(Serialize)]
pub struct Candidates {
    base: String,
    head: String,
    items: Vec<GitWorktree>,
}

fn base_tree(list: &[GitWorktree]) -> AppResult<&GitWorktree> {
    list.iter()
        .find(|w| w.is_main && !w.branch.is_empty() && !w.head.is_empty())
        .ok_or_else(|| AppError::c("git.invalidQuery"))
}

fn merged_branches(root: &Path, base: &GitWorktree) -> AppResult<HashSet<String>> {
    valid_sha(&base.head)?;
    let data = bounded(
        &root.to_string_lossy(),
        &strings(&[
            "--no-replace-objects",
            "for-each-ref",
            &format!("--merged={}", base.head),
            "--format=%(objectname) %(refname)",
            "refs/heads/",
        ]),
        limits().structured_bytes,
        None,
    )?;
    Ok(String::from_utf8(data)
        .map_err(|_| AppError::c("git.invalidQuery"))?
        .lines()
        .map(str::to_owned)
        .collect())
}

fn eligible(item: &GitWorktree, base: &GitWorktree, merged: &HashSet<String>) -> bool {
    !item.is_main
        && !item.locked
        && !item.prunable
        && !item.branch.is_empty()
        && item.branch != base.branch
        && merged.contains(&format!("{} refs/heads/{}", item.head, item.branch))
}
pub(super) fn verify(
    list: &[GitWorktree],
    item: &GitWorktree,
    check: &MergeCheck,
    root: &Path,
) -> AppResult<()> {
    let base = base_tree(list)?;
    if base.head != check.head
        || base.branch != check.base
        || item.branch != check.branch
        || !eligible(item, base, &merged_branches(root, base)?)
    {
        return Err(AppError::c("git.cleanupChanged"));
    }
    git::read_status(Path::new(&base.path))?.require_no_operation()
}
#[tauri::command(async)]
pub fn git_worktree_candidates(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
) -> AppResult<Candidates> {
    candidates(&state, &state.authorize_window(window.label(), &root)?)
}
fn candidates(state: &AppState, root: &Path) -> AppResult<Candidates> {
    let list = worktree_list(&root.to_string_lossy())?;
    let Ok(base) = base_tree(&list) else {
        return Ok(Candidates {
            base: String::new(),
            head: String::new(),
            items: Vec::new(),
        });
    };
    git::read_status(Path::new(&base.path))?.require_no_operation()?;
    let merged = merged_branches(root, base)?;
    let deadline = Instant::now() + Duration::from_secs(limits().read_timeout_seconds);
    let mut items = Vec::new();
    for tree in list.iter().filter(|w| eligible(w, base, &merged)) {
        if Instant::now() >= deadline {
            return Err(AppError::c("git.readTimeout"));
        }
        let path = Path::new(&tree.path);
        let Ok(_reservation) =
            state.reserve_worktree_removal(path, WorktreeReservation::Maintenance)
        else {
            continue;
        };
        if validate_worktree_directory(root, path, &tree.head).is_ok()
            && git_removal::protect(path, Removal::Directory).is_ok()
        {
            items.push(tree.clone());
        }
    }
    Ok(Candidates {
        base: base.branch.clone(),
        head: base.head.clone(),
        items,
    })
}
#[tauri::command(async)]
pub fn git_worktree_lock(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
    path: String,
    expected_head: String,
    locked: bool,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    change_lock(&root, &path, &expected_head, locked)
}
fn change_lock(root: &Path, path: &str, head: &str, locked: bool) -> AppResult<()> {
    let name = root.to_string_lossy();
    let tree = worktree_list(&name)?
        .into_iter()
        .find(|w| {
            !w.is_main
                && w.head == head
                && w.locked != locked
                && (!locked || !w.prunable)
                && paths::same_path(Path::new(&w.path), Path::new(path))
        })
        .ok_or_else(|| AppError::c("git.graphChanged"))?;
    bounded(
        &name,
        &strings(&[
            "worktree",
            if locked { "lock" } else { "unlock" },
            "--",
            &tree.path,
        ]),
        64 * 1024,
        None,
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;
    #[test]
    fn locked_dirty_and_changed_worktrees_survive_cleanup() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        let head = repo.commit("base");
        let linked = repo.root.join("linked");
        let path = linked.to_str().unwrap();
        repo.git(&["worktree", "add", "-b", "topic", path, "HEAD"]);
        let state = AppState::default();
        let preview = candidates(&state, &repo.root).unwrap();
        assert_eq!(preview.items.len(), 1);
        let check = MergeCheck {
            base: preview.base,
            head: preview.head,
            branch: "topic".into(),
        };
        // Git can report the same directory with different separators or a normalized path.
        let alternate = repo.root.join(".").join("linked");
        let alternate = alternate.to_str().unwrap();
        assert!(change_lock(&repo.root, alternate, "stale", true).is_err());
        change_lock(&repo.root, alternate, &head, true).unwrap();
        assert!(candidates(&state, &repo.root).unwrap().items.is_empty());
        assert!(remove_checked(&state, &repo.root, path, &head, false, Some(&check)).is_err());
        assert!(remove_worktree(&state, &repo.root, path, &head, true).is_err());
        change_lock(&repo.root, path, &head, false).unwrap();
        std::fs::write(linked.join("file"), "edit").unwrap();
        assert!(candidates(&state, &repo.root).unwrap().items.is_empty());
        assert!(remove_checked(&state, &repo.root, path, &head, false, Some(&check)).is_err());
        std::fs::write(linked.join("file"), "base").unwrap();
        repo.git(&["checkout", "-b", "another"]);
        assert!(remove_checked(&state, &repo.root, path, &head, false, Some(&check)).is_err());
        repo.git(&["checkout", "main"]);
        repo.git(&["-C", path, "commit", "--allow-empty", "-m", "ahead"]);
        assert!(candidates(&state, &repo.root).unwrap().items.is_empty());
        repo.git(&["merge", "--ff-only", "topic"]);
        let preview = candidates(&state, &repo.root).unwrap();
        assert_eq!(preview.items.len(), 1);
        let check = MergeCheck {
            base: preview.base,
            head: preview.head,
            branch: "topic".into(),
        };
        remove_checked(
            &state,
            &repo.root,
            path,
            &preview.items[0].head,
            false,
            Some(&check),
        )
        .unwrap();
        assert!(!linked.exists());
        assert_eq!(
            repo.git(&["rev-parse", "refs/heads/topic"]).trim(),
            check.head
        );
    }
}
