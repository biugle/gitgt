//! Remote tags are disposable fetch results. Invalidate them only after a successful config change.
use super::{
    git::git_cmd,
    git_config::{remote_names, remote_owner},
    git_graph::{bounded, limits, run_command_timeout, strings, valid_sha},
};
use crate::error::{AppError, AppResult};
use std::collections::HashSet;

const CACHE: &str = "refs/gitgt/remote-tags/";

pub(super) struct CacheChange {
    transaction: String,
}

fn has_child(names: &HashSet<&str>, parent: &str) -> bool {
    let prefix = format!("{parent}/");
    names.iter().any(|name| name.starts_with(&prefix))
}

/// Native rename moves the entire old prefix. Removal can retain a child's tracking refs
/// under its parent. A child without descendants can safely be renamed out of that tree.
fn guard(names: &HashSet<&str>, old: Option<&str>, new: Option<&str>) -> AppResult<()> {
    let Some(old) = old.filter(|old| Some(*old) != new) else {
        return Ok(());
    };
    if has_child(names, old)
        || match new {
            Some(dest) => has_child(names, dest) || remote_owner(dest, names).is_some(),
            None => remote_owner(old, names).is_some(),
        }
    {
        return Err(AppError::c("git.remoteOverlap"));
    }
    Ok(())
}

/// Include both prefixes on rename so that recreating an old name cannot revive stale tags.
/// Callers validate the remote names before preparing a change.
pub(super) fn prepare(root: &str, old: Option<&str>, new: Option<&str>) -> AppResult<CacheChange> {
    if old.is_none() && new.is_none() {
        return Err(AppError::c("git.invalidQuery"));
    }
    let configured = remote_names(root, None)?;
    let mut names: HashSet<&str> = configured.iter().map(String::as_str).collect();
    if old.is_some_and(|name| !names.contains(name)) {
        return Err(AppError::c("git.remoteChanged"));
    }
    guard(&names, old, new)?;
    let mut args = strings(&[
        "for-each-ref",
        "--format=%(refname)%00%(objectname)",
        &format!("--count={}", limits().normal.refs + 1),
    ]);
    for name in old.into_iter().chain(new.filter(|_| new != old)) {
        names.insert(name);
        args.push(format!("{CACHE}{name}/"));
    }
    let refs = bounded(root, &args, limits().structured_bytes, None)?;
    let refs = std::str::from_utf8(&refs).map_err(|_| AppError::c("git.invalidRemote"))?;
    let mut transaction = String::new();
    for (index, row) in refs.lines().enumerate() {
        if index >= limits().normal.refs {
            return Err(AppError::c("git.outputLimit"));
        }
        let (reference, sha) = row
            .split_once('\0')
            .ok_or_else(|| AppError::c("git.invalidQuery"))?;
        let path = reference
            .strip_prefix(CACHE)
            .ok_or_else(|| AppError::c("git.invalidQuery"))?;
        let Some(owner) = remote_owner(path, &names) else {
            continue;
        };
        if Some(owner) != old && Some(owner) != new {
            continue;
        }
        valid_sha(sha)?;
        if transaction.is_empty() {
            transaction.push_str("start\0");
        }
        transaction.push_str(&format!("delete {reference}\0{sha}\0"));
    }
    if !transaction.is_empty() {
        transaction.push_str("prepare\0commit\0");
        if transaction.len() > limits().structured_bytes {
            return Err(AppError::c("git.outputLimit"));
        }
    }
    Ok(CacheChange { transaction })
}

impl CacheChange {
    /// One stale ref aborts the entire transaction. Never follow a symbolic ref into user data.
    pub(super) fn apply(self, root: &str) -> AppResult<()> {
        if self.transaction.is_empty() {
            return Ok(());
        }
        let args = strings(&["update-ref", "--no-deref", "--stdin", "-z"]);
        let mut cmd = git_cmd(root);
        cmd.args(&args);
        run_command_timeout(
            &mut cmd,
            root,
            &args,
            limits().mutation_log_bytes,
            None,
            Some(self.transaction.as_bytes()),
            limits().operation_timeout_seconds,
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::super::{git_remote, git_test_repo::TestRepo};
    use super::*;

    fn cache(repo: &TestRepo, path: &str, sha: &str) {
        repo.git(&["update-ref", &format!("{CACHE}{path}"), sha]);
    }

    fn entries(repo: &TestRepo) -> Vec<String> {
        repo.git(&["for-each-ref", "--format=%(refname:lstrip=3)", CACHE])
            .lines()
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn overlapping_tracking_prefixes_require_moving_the_leaf_first() {
        let names = HashSet::from(["team", "team/fork", "other", "shared/leaf"]);
        for (old, new) in [
            ("team", Some("renamed")),
            ("team", None),
            ("team/fork", None),
            ("other", Some("team/new")),
            ("other", Some("shared")),
            ("other", Some("other/child")),
            ("shared/leaf", Some("shared")),
        ] {
            assert_eq!(
                guard(&names, Some(old), new).unwrap_err().code,
                "git.remoteOverlap"
            );
        }
        for (old, new) in [
            (Some("team/fork"), Some("fork")),
            (Some("team"), Some("team")),
            (Some("other"), Some("teamwork")),
            (Some("other"), None),
            (None, Some("team/new")),
        ] {
            guard(&names, old, new).unwrap();
        }
    }

    #[test]
    fn changes_invalidate_only_the_longest_matching_cache_and_never_local_tags() {
        let repo = TestRepo::new();
        let root = repo.path();
        repo.write("file", "data");
        let sha = repo.commit("base");
        repo.git(&["tag", "v1"]);
        repo.git(&["remote", "add", "team/fork", "child"]);
        for path in [
            "team/v1",
            "team/fork/release/v1",
            "teamwork/v1",
            "fork/stale",
        ] {
            cache(&repo, path, &sha);
        }
        git_remote::set(root, None, "team", "first", Some(&[]), None).unwrap();
        assert_eq!(
            entries(&repo),
            ["fork/stale", "team/fork/release/v1", "teamwork/v1"]
        );
        cache(&repo, "team/v1", &sha);
        git_remote::set(
            root,
            Some("team"),
            "team",
            "first",
            Some(&["push".into()]),
            None,
        )
        .unwrap();
        assert!(entries(&repo).contains(&"team/v1".to_owned()));
        git_remote::set(root, Some("team"), "team", "second", None, None).unwrap();
        assert_eq!(
            entries(&repo),
            ["fork/stale", "team/fork/release/v1", "teamwork/v1"]
        );
        repo.git(&["update-ref", "refs/remotes/team/fork/topic", &sha]);
        assert_eq!(
            git_remote::set(root, Some("team"), "other", "second", None, None)
                .unwrap_err()
                .code,
            "git.remoteOverlap"
        );
        assert_eq!(
            repo.git(&["rev-parse", "refs/remotes/team/fork/topic"])
                .trim(),
            sha
        );
        git_remote::set(root, Some("team/fork"), "fork", "child", None, None).unwrap();
        assert_eq!(
            repo.git(&["rev-parse", "refs/remotes/fork/topic"]).trim(),
            sha
        );
        assert_eq!(entries(&repo), ["teamwork/v1"]);
        cache(&repo, "team/v1", &sha);
        let removal = prepare(root, Some("team"), None).unwrap();
        repo.git(&["remote", "remove", "team"]);
        removal.apply(root).unwrap();
        assert_eq!(entries(&repo), ["teamwork/v1"]);
        for name in ["refs/tags/v1", "refs/heads/main", "refs/remotes/fork/topic"] {
            assert_eq!(repo.git(&["rev-parse", name]).trim(), sha);
        }
    }

    #[test]
    fn a_concurrent_update_aborts_all_deletions_and_a_fresh_plan_can_retry() {
        let repo = TestRepo::new();
        let root = repo.path();
        repo.write("file", "before");
        let first = repo.commit("before");
        repo.write("file", "after");
        let next = repo.commit("after");
        repo.git(&["remote", "add", "origin", "example"]);
        for path in ["origin/a", "origin/b"] {
            cache(&repo, path, &first);
        }
        let plan = || prepare(root, Some("origin"), Some("origin")).unwrap();
        let pending = plan();
        cache(&repo, "origin/b", &next);
        assert!(pending.apply(root).is_err());
        assert_eq!(entries(&repo), ["origin/a", "origin/b"]);
        assert_eq!(
            repo.git(&["rev-parse", &format!("{CACHE}origin/b")]).trim(),
            next
        );
        plan().apply(root).unwrap();
        assert!(entries(&repo).is_empty());
    }

    #[test]
    fn a_symbolic_cache_substitution_cannot_delete_a_local_branch() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        let sha = repo.commit("base");
        cache(&repo, "origin/v1", &sha);
        let pending = prepare(repo.path(), None, Some("origin")).unwrap();
        repo.git(&[
            "symbolic-ref",
            &format!("{CACHE}origin/v1"),
            "refs/heads/main",
        ]);
        // Git may reject the changed ref type. Either way the target must survive.
        let _ = pending.apply(repo.path());
        assert_eq!(repo.git(&["rev-parse", "refs/heads/main"]).trim(), sha);
    }
}
