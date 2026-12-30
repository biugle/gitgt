//! Opt-in regression on an isolated copy of real repository history. Never opens the source.
use super::{git, git_graph, git_graph_actions, git_lines, git_repositories, git_tags, git_ui};
use crate::state::AppState;
use serde_json::json;
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Arc},
};

struct Fixture {
    base: PathBuf,
    root: PathBuf,
    evidence: PathBuf,
}
impl Fixture {
    fn new(case: &str) -> Self {
        let acceptance = crate::paths::canon(Path::new(
            &std::env::var("GITGT_ACCEPTANCE_ROOT")
                .expect("Set GITGT_ACCEPTANCE_ROOT to the prepared isolated acceptance directory"),
        ))
        .unwrap();
        let system_temporary = crate::paths::canon(&std::env::temp_dir()).unwrap();
        let explicit_temporary = crate::paths::canon(Path::new("/tmp")).ok();
        assert!(
            acceptance.starts_with(system_temporary)
                || explicit_temporary.is_some_and(|path| acceptance.starts_with(path))
        );
        assert!(acceptance.join("manifest.json").is_file());
        let base = acceptance
            .join("fixtures")
            .join(format!("{case}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let root = base.join("repository");
        let origin = base.join("origin.git");
        for (source, target) in [
            (acceptance.join("repository"), &root),
            (acceptance.join("origin.git"), &origin),
        ] {
            #[cfg(target_os = "macos")]
            let result = crate::proc::command("cp")
                .args(["-cR"])
                .arg(source)
                .arg(target)
                .status()
                .unwrap();
            #[cfg(not(target_os = "macos"))]
            let result = crate::proc::command("cp")
                .args(["-R"])
                .arg(source)
                .arg(target)
                .status()
                .unwrap();
            assert!(result.success());
        }
        let root = crate::paths::canon(&root).unwrap();
        command(
            &root,
            &[
                "config",
                "--local",
                "remote.origin.url",
                origin.to_str().unwrap(),
            ],
        );
        command(
            &root,
            &[
                "config",
                "--local",
                "remote.origin.pushurl",
                origin.to_str().unwrap(),
            ],
        );
        assert_eq!(
            command(&root, &["config", "protocol.allow"]).trim(),
            "never"
        );
        assert_eq!(
            command(&root, &["config", "protocol.file.allow"]).trim(),
            "always"
        );
        assert_eq!(command(&root, &["remote"]).trim(), "origin");
        assert_eq!(
            crate::paths::canon(Path::new(
                command(&root, &["remote", "get-url", "--push", "origin"]).trim()
            ))
            .unwrap(),
            crate::paths::canon(&origin).unwrap()
        );
        // The user's real checkout may be detached. Only this disposable fixture gets a named base.
        if command(&root, &["branch", "--show-current"])
            .trim()
            .is_empty()
        {
            command(
                &root,
                &[
                    "switch",
                    "-c",
                    &format!("gitgt-acceptance-base-{}", uuid::Uuid::new_v4()),
                ],
            );
        }
        std::fs::create_dir_all(acceptance.join("results")).unwrap();
        Self {
            base,
            root,
            evidence: acceptance.join("results").join(format!("{case}.json")),
        }
    }
    fn clean(&self) {
        git::reset_all(&self.root).unwrap();
    }
    fn write(&self, relative: &str, text: &str) {
        std::fs::write(self.root.join(relative), text).unwrap();
    }
    fn commit(&self, relative: &str, message: &str) -> String {
        git::stage_paths(&self.root, &[relative.into()]).unwrap();
        git::commit_with_options(&self.root, message, &Default::default()).unwrap();
        head(&self.root)
    }
    fn report(&self, checks: serde_json::Value) {
        std::fs::write(
            &self.evidence,
            serde_json::to_vec_pretty(
                &json!({"status":"passed","fixture":self.root,"checks":checks}),
            )
            .unwrap(),
        )
        .unwrap();
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.base);
    }
}
fn command(root: &Path, args: &[&str]) -> String {
    let (ok, text) = git::run_text(&root.to_string_lossy(), args).unwrap();
    assert!(ok, "git {args:?}: {text}");
    text
}
fn head(root: &Path) -> String {
    command(root, &["rev-parse", "HEAD"]).trim().into()
}
fn history(
    root: &Path,
    action: &str,
    sha: &str,
    mode: Option<&str>,
    name: Option<&str>,
) -> crate::error::AppResult<String> {
    let request = serde_json::from_value(
        json!({"action":action,"sha":sha,"expectedHead":head(root),"mode":mode,"name":name}),
    )
    .unwrap();
    git_graph_actions::execute_history_action(root, request)
}
fn graph_query(scope: &str, offset: usize, snapshot: Option<String>) -> git_graph::GraphQuery {
    git_graph::GraphQuery {
        pickaxe: None,
        scope: scope.into(),
        remote_source: None,
        related_remotes: false,
        remote_tags: None,
        remote: true,
        ascending: false,
        search: String::new(),
        offset,
        limit: 200,
        snapshot,
        light: false,
        include_layout_seed: false,
        branch: None,
        total: None,
    }
}

#[test]
#[ignore = "requires an isolated real-history copy via GITGT_ACCEPTANCE_ROOT"]
fn ds_web_graph_pages_filters_and_real_tags() {
    let fixture = Fixture::new("graph");
    let root = fixture.root.to_string_lossy();
    let refs = command(&fixture.root, &["for-each-ref", "--format=%(refname)"]);
    let tags = command(&fixture.root, &["tag", "--list"]);
    assert!(refs.lines().count() > 5000);
    assert!(tags.lines().count() > 1900);
    let job = Arc::new(git_graph::GitReadJob {
        owner: "acceptance".into(),
        root: root.into_owned(),
        cancel: AtomicBool::new(false),
    });
    let mut snapshot = None;
    let mut commits = HashSet::new();
    let mut page_sizes = Vec::new();
    for offset in [0, 200, 400] {
        let page = git_graph::read_graph_page(
            &job.root,
            graph_query("all", offset, snapshot.clone()),
            &job,
        )
        .unwrap();
        assert_eq!(page.offset, offset);
        assert_eq!(page.commits.len(), 200);
        assert!(page.has_more);
        for commit in &page.commits {
            assert!(commits.insert(commit.sha.clone()));
        }
        snapshot = Some(page.snapshot);
        page_sizes.push(page.commits.len());
    }
    assert_eq!(commits.len(), 600);
    let current =
        git_graph::read_graph_page(&job.root, graph_query("current", 0, None), &job).unwrap();
    assert_eq!(current.commits[0].sha, head(&fixture.root));
    let mut query = graph_query("branch", 0, None);
    let branch_name = command(&fixture.root, &["branch", "--show-current"])
        .trim()
        .to_owned();
    query.branch = Some(branch_name.clone());
    let branch_page = git_graph::read_graph_page(&job.root, query, &job).unwrap();
    assert_eq!(
        branch_page.commits[0].sha,
        command(
            &fixture.root,
            &["rev-parse", &format!("refs/heads/{branch_name}")]
        )
        .trim()
    );
    let mut query = graph_query("current", 0, None);
    query.light = true;
    query.limit = 100;
    assert_eq!(
        git_graph::read_graph_page(&job.root, query, &job)
            .unwrap()
            .commits
            .len(),
        100
    );
    let mut query = graph_query("current", 0, None);
    query.search = head(&fixture.root)[..8].into();
    let search = git_graph::read_graph_page(&job.root, query, &job).unwrap();
    assert!(search
        .commits
        .iter()
        .any(|commit| commit.sha == head(&fixture.root)));
    let tag_page = git_tags::page(
        &job.root,
        0,
        200,
        String::new(),
        "local".into(),
        false,
        None,
    )
    .unwrap();
    let tag_page = serde_json::to_value(tag_page).unwrap();
    assert_eq!(tag_page["tags"].as_array().unwrap().len(), 200);
    assert_eq!(tag_page["hasMore"], true);
    fixture.report(json!({"realRefs":refs.lines().count(),"realTags":tags.lines().count(),"normalPageSizes":page_sizes,"uniqueCommits":commits.len(),"currentHead":current.commits[0].sha,"branchFilter":branch_name,"lightPageSize":100,"shaSearch":true,"tagPageSize":200}));
}

#[test]
#[ignore = "requires an isolated real-history copy via GITGT_ACCEPTANCE_ROOT"]
fn ds_web_status_lines_commit_stash_tags_and_branches() {
    let fixture = Fixture::new("workflow");
    fixture.clean();
    let files: Vec<String> = (0..4)
        .map(|index| format!("gitgt-status-{index}.txt"))
        .collect();
    for file in &files {
        fixture.write(file, "baseline\n");
    }
    git::stage_paths(&fixture.root, &files).unwrap();
    git::commit_with_options(
        &fixture.root,
        "Controlled status fixture",
        &Default::default(),
    )
    .unwrap();
    for file in &files {
        fixture.write(file, "modified\n");
    }
    let status = git::read_status(&fixture.root).unwrap();
    assert_eq!(status.changes.len(), 4);
    assert!(status.staged.is_empty());
    let changed = status.changes[0].path.clone();
    git::stage_paths(&fixture.root, std::slice::from_ref(&changed)).unwrap();
    assert!(git::read_status(&fixture.root)
        .unwrap()
        .staged
        .iter()
        .any(|file| file.path == changed));
    git::unstage_paths(&fixture.root, std::slice::from_ref(&changed)).unwrap();
    assert!(git::read_status(&fixture.root).unwrap().staged.is_empty());
    fixture.clean();
    let file = "gitgt-acceptance.txt";
    let base = (1..=20)
        .map(|line| format!("line {line}\n"))
        .collect::<String>();
    fixture.write(file, &base);
    fixture.commit(file, "GitGT acceptance baseline");
    fixture.write(
        file,
        &base
            .replace("line 1\n", "first changed\n")
            .replace("line 12\n", "second changed\n"),
    );
    let patch = git::read_diff_full(&fixture.root, file, false).unwrap();
    let selection = [git_lines::SelectedLine {
        old_line: Some(1),
        new_line: Some(1),
    }];
    git_lines::apply_lines(
        &fixture.root,
        file,
        false,
        "stage",
        &patch.patch,
        &selection,
    )
    .unwrap();
    let staged = command(&fixture.root, &["show", &format!(":{file}")]);
    assert!(staged.contains("first changed"));
    assert!(!staged.contains("second changed"));
    let staged_patch = git::read_diff_full(&fixture.root, file, true).unwrap();
    git_lines::apply_lines(
        &fixture.root,
        file,
        true,
        "unstage",
        &staged_patch.patch,
        &selection,
    )
    .unwrap();
    assert!(git::read_status(&fixture.root).unwrap().staged.is_empty());
    assert!(std::fs::read_to_string(fixture.root.join(file))
        .unwrap()
        .contains("second changed"));
    assert!(git_lines::apply_lines(
        &fixture.root,
        file,
        false,
        "stage",
        "stale patch",
        &selection
    )
    .is_err());
    git::stage_paths(&fixture.root, &[file.into()]).unwrap();
    let options = git_ui::GitCommitOptions {
        sign_off: true,
        identity: Some(git_ui::GitIdentity {
            name: "Acceptance identity".into(),
            email: "identity@example.invalid".into(),
        }),
        ..Default::default()
    };
    git::commit_with_options(&fixture.root, "Signed identity commit", &options).unwrap();
    assert!(command(&fixture.root, &["log", "-1", "--format=%B"])
        .contains("Signed-off-by: Acceptance identity <identity@example.invalid>"));
    let options = git_ui::GitCommitOptions {
        amend: true,
        reset_author: true,
        sign_off: true,
        identity: Some(git_ui::GitIdentity {
            name: "Amended identity".into(),
            email: "amend@example.invalid".into(),
        }),
        ..Default::default()
    };
    git::commit_with_options(&fixture.root, "Amended identity commit", &options).unwrap();
    assert_eq!(
        command(&fixture.root, &["log", "-1", "--format=%an <%ae>"]).trim(),
        "Amended identity <amend@example.invalid>"
    );
    let original_stashes = git::stash_count(&fixture.root).unwrap();
    fixture.write(file, "stash change\n");
    git::stash_push(&fixture.root).unwrap();
    let stash = command(&fixture.root, &["rev-parse", "refs/stash"])
        .trim()
        .to_owned();
    git::stash_action(&fixture.root.to_string_lossy(), &stash, "apply").unwrap();
    assert_eq!(
        git::stash_count(&fixture.root).unwrap(),
        original_stashes + 1
    );
    git::stash_action(&fixture.root.to_string_lossy(), &stash, "delete").unwrap();
    fixture.clean();
    fixture.write(file, "pop change\n");
    git::stash_push(&fixture.root).unwrap();
    let stash = command(&fixture.root, &["rev-parse", "refs/stash"])
        .trim()
        .to_owned();
    git::stash_pop_selected(&fixture.root, &stash).unwrap();
    assert_eq!(git::stash_count(&fixture.root).unwrap(), original_stashes);
    fixture.clean();
    let commit = head(&fixture.root);
    let tag = git_tags::create_tag(
        &fixture.root.to_string_lossy(),
        "gitgt-acceptance-tag",
        &commit,
        Some("origin"),
        &commit,
        Some(
            &super::git_remote::push_targets(&fixture.root.to_string_lossy(), "origin", None)
                .unwrap()
                .snapshot,
        ),
    )
    .unwrap();
    assert!(tag.push_error.is_none());
    git_tags::delete_tags(&fixture.root.to_string_lossy(), &[tag.tag], true).unwrap();
    assert!(
        !git::run_text(
            &fixture.root.to_string_lossy(),
            &["show-ref", "--verify", "refs/tags/gitgt-acceptance-tag"]
        )
        .unwrap()
        .0
    );
    let original_branch = command(&fixture.root, &["branch", "--show-current"])
        .trim()
        .to_owned();
    history(
        &fixture.root,
        "checkout-as",
        &commit,
        None,
        Some("gitgt-acceptance-branch"),
    )
    .unwrap();
    let target = git_ui::BranchTarget {
        name: "gitgt-acceptance-branch".into(),
        kind: "local".into(),
    };
    git_ui::rename_branch(
        &fixture.root.to_string_lossy(),
        &target,
        "gitgt-acceptance-renamed",
    )
    .unwrap();
    history(
        &fixture.root,
        "return",
        &commit,
        None,
        Some(&original_branch),
    )
    .unwrap();
    let target = git_ui::BranchTarget {
        name: "gitgt-acceptance-renamed".into(),
        kind: "local".into(),
    };
    assert!(
        git_ui::delete_branch(&fixture.root.to_string_lossy(), &target, false, false)
            .unwrap()
            .local_deleted
    );
    fixture.report(json!({"controlledModifiedFiles":4,"stageUnstage":true,"selectedLinesAndMixedChanges":true,"stalePatchRejected":true,"commitSignOffTemporaryIdentity":true,"amendAuthor":true,"stashApplyDropPop":true,"tagCreateLocalOriginPushAtomicDelete":true,"branchCreateCheckoutRenameDelete":true}));
}

#[test]
#[ignore = "requires an isolated real-history copy via GITGT_ACCEPTANCE_ROOT"]
fn ds_web_rebase_and_reset_recovery() {
    let fixture = Fixture::new("recovery");
    fixture.clean();
    let local_file = "gitgt-acceptance-baseline.txt";
    fixture.write(local_file, "controlled baseline\n");
    let base = fixture.commit(local_file, "Controlled recovery baseline");
    let original_contents = std::fs::read_to_string(fixture.root.join(local_file)).unwrap();
    let original = command(&fixture.root, &["branch", "--show-current"])
        .trim()
        .to_owned();
    history(
        &fixture.root,
        "checkout-as",
        &base,
        None,
        Some("gitgt-acceptance-upstream"),
    )
    .unwrap();
    fixture.write("gitgt-upstream.txt", "upstream\n");
    let upstream = fixture.commit("gitgt-upstream.txt", "Upstream acceptance change");
    history(&fixture.root, "return", &upstream, None, Some(&original)).unwrap();
    fixture.write(
        local_file,
        &format!("{original_contents}\n// isolated local acceptance change\n"),
    );
    let before = fixture.commit(local_file, "Local acceptance change");
    history(&fixture.root, "rebase", &upstream, None, None).unwrap();
    let rebased = head(&fixture.root);
    assert_ne!(rebased, before);
    command(
        &fixture.root,
        &["merge-base", "--is-ancestor", &upstream, "HEAD"],
    );
    let refs = command(
        &fixture.root,
        &[
            "for-each-ref",
            "--format=%(objectname)",
            "refs/gitgt/recovery",
        ],
    );
    assert!(refs.lines().any(|sha| sha == before));
    history(&fixture.root, "recover", &before, None, None).unwrap();
    assert_eq!(head(&fixture.root), before);
    assert!(!fixture.root.join("gitgt-upstream.txt").exists());
    for mode in ["soft", "mixed", "hard"] {
        history(&fixture.root, "reset", &base, Some(mode), None).unwrap();
        let status = git::read_status(&fixture.root).unwrap();
        match mode {
            "soft" => assert!(status.staged.iter().any(|file| file.path == local_file)),
            "mixed" => assert!(status.changes.iter().any(|file| file.path == local_file)),
            "hard" => assert_eq!(
                std::fs::read_to_string(fixture.root.join(local_file)).unwrap(),
                original_contents
            ),
            _ => unreachable!(),
        };
        if mode != "hard" {
            let error = history(&fixture.root, "recover", &before, None, None).unwrap_err();
            assert_eq!(error.code, "git.branchDirty");
            fixture.clean();
        }
        history(&fixture.root, "recover", &before, None, None).unwrap();
        assert_eq!(head(&fixture.root), before);
    }
    let request = serde_json::from_value(
        json!({"action":"reset","sha":base,"expectedHead":base,"mode":"hard"}),
    )
    .unwrap();
    assert!(git_graph_actions::execute_history_action(&fixture.root, request).is_err());
    assert_eq!(head(&fixture.root), before);
    fixture.report(json!({"rebase":true,"originalHeadRecoveryRef":before,"recoverRestoredHead":true,"resetModes":["soft","mixed","hard"],"dirtyRecoveryRejectedBeforeExplicitCleanup":true,"staleHeadRejected":true}));
}

#[test]
#[ignore = "requires an isolated real-history copy via GITGT_ACCEPTANCE_ROOT"]
fn ds_web_conflict_strategies_and_rebase_sides() {
    let fixture = Fixture::new("conflicts");
    fixture.clean();
    let file = "gitgt-conflict.txt";
    fixture.write(file, "base\n");
    let base = fixture.commit(file, "Conflict acceptance baseline");
    let original = command(&fixture.root, &["branch", "--show-current"])
        .trim()
        .to_owned();
    history(
        &fixture.root,
        "checkout-as",
        &base,
        None,
        Some("gitgt-conflict-side"),
    )
    .unwrap();
    fixture.write(file, "theirs\n");
    let theirs = fixture.commit(file, "Conflict other side");
    history(&fixture.root, "return", &theirs, None, Some(&original)).unwrap();
    fixture.write(file, "ours\n");
    let ours = fixture.commit(file, "Conflict local side");
    let side = git_ui::BranchTarget {
        name: "gitgt-conflict-side".into(),
        kind: "local".into(),
    };
    for (strategy, expected) in [
        ("ours", "ours\n"),
        ("theirs", "theirs\n"),
        ("both", "ours\ntheirs\n"),
    ] {
        command(&fixture.root, &["reset", "--hard", &ours]);
        assert!(git_ui::integrate_branch(&fixture.root, &side, false, None).is_err());
        assert_eq!(git::read_status(&fixture.root).unwrap().conflicts.len(), 1);
        git_repositories::resolve_conflict(&fixture.root, file, strategy).unwrap();
        assert_eq!(
            std::fs::read_to_string(fixture.root.join(file)).unwrap(),
            expected
        );
        assert!(git::read_status(&fixture.root)
            .unwrap()
            .conflicts
            .is_empty());
        command(&fixture.root, &["merge", "--abort"]);
    }
    command(&fixture.root, &["reset", "--hard", &ours]);
    assert!(history(&fixture.root, "rebase", &theirs, None, None).is_err());
    assert_eq!(
        git::read_status(&fixture.root)
            .unwrap()
            .operation
            .unwrap()
            .kind,
        "rebase"
    );
    git_repositories::resolve_conflict(&fixture.root, file, "ours").unwrap();
    assert_eq!(
        std::fs::read_to_string(fixture.root.join(file)).unwrap(),
        "theirs\n"
    );
    command(&fixture.root, &["rebase", "--abort"]);
    assert!(history(&fixture.root, "rebase", &theirs, None, None).is_err());
    git_repositories::resolve_conflict(&fixture.root, file, "theirs").unwrap();
    assert_eq!(
        std::fs::read_to_string(fixture.root.join(file)).unwrap(),
        "ours\n"
    );
    command(&fixture.root, &["rebase", "--abort"]);
    command(&fixture.root, &["reset", "--hard", &base]);
    std::fs::remove_file(fixture.root.join(file)).unwrap();
    let deleted = fixture.commit(file, "Conflict deleted local side");
    for strategy in ["ours", "theirs"] {
        command(&fixture.root, &["reset", "--hard", &deleted]);
        assert!(git_ui::integrate_branch(&fixture.root, &side, false, None).is_err());
        git_repositories::resolve_conflict(&fixture.root, file, strategy).unwrap();
        if strategy == "ours" {
            assert!(!fixture.root.join(file).exists());
        } else {
            assert_eq!(
                std::fs::read_to_string(fixture.root.join(file)).unwrap(),
                "theirs\n"
            );
        }
        assert!(git::read_status(&fixture.root)
            .unwrap()
            .conflicts
            .is_empty());
        command(&fixture.root, &["merge", "--abort"]);
    }
    fixture.report(json!({"mergeOursTheirsBoth":true,"deleteSideResolution":true,"rebaseOursIsUpstreamStage2":true,"rebaseTheirsIsReplayedStage3":true,"authoritativeIndexHasNoUnmergedEntries":true}));
}

#[test]
#[ignore = "requires an isolated real-history copy via GITGT_ACCEPTANCE_ROOT"]
fn ds_web_native_worktree_lifecycle_and_guards() {
    let fixture = Fixture::new("worktrees");
    fixture.clean();
    let local_file = "gitgt-acceptance-baseline.txt";
    fixture.write(local_file, "controlled baseline\n");
    fixture.commit(local_file, "Controlled worktree baseline");
    let state = AppState::default();
    state
        .register_root("acceptance-main", &fixture.root)
        .unwrap();
    let main_head = head(&fixture.root);
    let default = git_repositories::create_worktree(&fixture.root, None, None, None, None).unwrap();
    let suffix = default.name.rsplit('_').next().unwrap_or_default();
    assert_eq!(suffix.len(), 17);
    assert!(suffix.bytes().all(|byte| byte.is_ascii_digit()));
    assert!(default.branch.ends_with(&format!("_{suffix}")));
    assert_eq!(default.head, main_head);
    let destination = fixture.base.join("custom worktree");
    let custom = git_repositories::create_worktree(
        &fixture.root,
        Some("custom worktree".into()),
        Some("gitgt-custom-worktree".into()),
        None,
        Some(destination.to_string_lossy().into_owned()),
    )
    .unwrap();
    assert_eq!(custom.branch, "gitgt-custom-worktree");
    assert_eq!(
        git_repositories::worktree_list(&fixture.root.to_string_lossy())
            .unwrap()
            .len(),
        3
    );
    assert!(git_repositories::remove_worktree(
        &state,
        &fixture.root,
        &fixture.root.to_string_lossy(),
        &main_head,
        true
    )
    .is_err());
    command(&fixture.root, &["worktree", "lock", &default.path]);
    assert!(git_repositories::remove_worktree(
        &state,
        &fixture.root,
        &default.path,
        &default.head,
        true
    )
    .is_err());
    command(&fixture.root, &["worktree", "unlock", &default.path]);
    state
        .register_root("acceptance-window-1", Path::new(&default.path))
        .unwrap();
    state
        .register_root("acceptance-window-2", Path::new(&default.path))
        .unwrap();
    for owner in ["acceptance-window-1", "acceptance-window-2"] {
        state
            .sync_tabs(owner, std::slice::from_ref(&default.path))
            .unwrap();
    }
    let canonical_default = crate::paths::canon(Path::new(&default.path)).unwrap();
    let read = Arc::new(git_graph::GitReadJob {
        owner: "acceptance-window-2".into(),
        root: canonical_default.to_string_lossy().into_owned(),
        cancel: AtomicBool::new(false),
    });
    state.git_reads.lock().active.insert(
        (read.owner.clone(), "acceptance-worktree-read".into()),
        read.clone(),
    );
    let dirty = Path::new(&default.path).join(local_file);
    let mut text = std::fs::read_to_string(&dirty).unwrap();
    text.push_str("\n// isolated worktree acceptance\n");
    std::fs::write(&dirty, text).unwrap();
    assert!(git_repositories::remove_worktree(
        &state,
        &fixture.root,
        &default.path,
        &default.head,
        false
    )
    .is_err());
    assert!(dirty.is_file());
    git_repositories::remove_worktree(&state, &fixture.root, &default.path, &default.head, true)
        .unwrap();
    assert!(!Path::new(&default.path).exists());
    assert!(state.tab_roots().is_empty());
    assert_eq!(state.open_roots().len(), 1);
    assert!(read.cancel.load(std::sync::atomic::Ordering::Relaxed));
    std::fs::write(
        Path::new(&custom.path).join("gitgt-worktree.txt"),
        "worktree commit\n",
    )
    .unwrap();
    git::stage_paths(Path::new(&custom.path), &["gitgt-worktree.txt".into()]).unwrap();
    git::commit_with_options(
        Path::new(&custom.path),
        "Worktree independent commit",
        &Default::default(),
    )
    .unwrap();
    assert_eq!(head(&fixture.root), main_head);
    assert!(git_repositories::remove_worktree(
        &state,
        &fixture.root,
        &custom.path,
        &custom.head,
        false
    )
    .is_err());
    let current = head(Path::new(&custom.path));
    git_repositories::remove_worktree(&state, &fixture.root, &custom.path, &current, false)
        .unwrap();
    assert_eq!(
        git_repositories::worktree_list(&fixture.root.to_string_lossy())
            .unwrap()
            .len(),
        1
    );
    state.release_window("acceptance-main");
    assert!(state.open_roots().is_empty());
    fixture.report(json!({"defaultUuidName":true,"customNameBranchPath":true,"mainAndLockedDeletionRejected":true,"removedFromBothWindows":true,"openWorktreeDeletionCancelsPendingReads":true,"dirtyRemovalDefaultRejected":true,"explicitForceRemoval":true,"staleHeadDeletionRejected":true,"independentCommitDoesNotChangeMainHead":true,"allLinkedWorktreesRemoved":true,"grantsReleased":true}));
}
