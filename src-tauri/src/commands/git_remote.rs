//! Resolve effective Git destinations only for explicit remote management and push previews.
//! Configuration values and rewritten URLs may contain credentials. Never return them as edit drafts.
use super::{
    git::{git_cmd, run_with_timeout, NET_TIMEOUT},
    git_command_history,
    git_config::{check_remote, edit_locked},
    git_graph::{bounded, limits, read_job, run_command_timeout, strings},
    git_repositories::{common_git_directory, validate_clone_url},
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{collections::HashSet, path::Path, sync::atomic::AtomicBool};
use tauri::{State, Window};

#[derive(Serialize)]
pub struct PushTargets {
    pub urls: Vec<String>,
    pub snapshot: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDetails {
    url: String,
    push_urls: Vec<String>,
    use_fetch_url: bool,
    tracking: Vec<String>,
    editable: bool,
    snapshot: String,
}
fn changed() -> AppError {
    AppError::c("git.remoteChanged")
}

pub(super) fn display_url(value: &str) -> String {
    let Some((scheme, rest)) = value.split_once("://") else {
        return value.to_owned();
    };
    let rest = rest.split(['?', '#']).next().unwrap_or_default();
    let (authority, tail) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    let host = match authority.rsplit_once('@') {
        Some((user, _)) if scheme.eq_ignore_ascii_case("ssh") && !user.contains(':') => authority,
        Some((_, host)) => host,
        None => authority,
    };
    format!("{scheme}://{host}{tail}")
}

fn validate_url(value: &str) -> AppResult<()> {
    if value.len() > limits().remote_url_bytes
        || value.trim() != value
        || value.chars().any(char::is_control)
        || display_url(value) != value
        || value
            .split_once("::")
            .is_some_and(|(prefix, _)| !prefix.contains(['/', ':', '\\']))
        || validate_clone_url(value).is_err()
    {
        return Err(AppError::c("git.invalidRemote"));
    }
    Ok(())
}

fn resolved(
    root: &str,
    name: &str,
    push: bool,
    cancel: Option<&AtomicBool>,
) -> AppResult<Vec<String>> {
    let mut args = strings(&["remote", "get-url", "--all"]);
    if push {
        args.push("--push".into())
    }
    args.extend(strings(&["--", name]));
    let _private = git_command_history::suppress();
    let bytes = bounded(root, &args, limits().normal.output_bytes, cancel)?;
    let raw = std::str::from_utf8(&bytes).map_err(|_| AppError::c("git.invalidRemote"))?;
    let urls: Vec<String> = raw.lines().map(str::to_owned).collect();
    if urls.is_empty() || urls.iter().any(String::is_empty) || urls.len() > limits().normal.refs {
        return Err(AppError::c("git.invalidRemote"));
    }
    Ok(urls)
}
// A tag selected from the fetch cache authorizes deleting that exact ref on that server only.
pub(super) fn require_tag_delete_target(root: &str, name: &str) -> AppResult<()> {
    let fetch = resolved(root, name, false, None)?;
    if fetch.len() != 1 || fetch != resolved(root, name, true, None)? {
        return Err(AppError::c("git.tagDeleteDestinations"));
    }
    Ok(())
}

fn hash_parts<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    let mut digest = Sha256::new();
    for part in parts {
        digest.update((part.len() as u64).to_be_bytes());
        digest.update(part.as_bytes())
    }
    format!("{:x}", digest.finalize())
}
pub(super) fn push_targets(
    root: &str,
    name: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<PushTargets> {
    let raw = resolved(root, name, true, cancel)?;
    Ok(PushTargets {
        snapshot: hash_parts(std::iter::once(name).chain(raw.iter().map(String::as_str))),
        urls: raw.iter().map(|s| display_url(s)).collect(),
    })
}

// Read only the selected key. NUL termination distinguishes missing, empty and multiline values.
pub(super) fn configured(
    root: &str,
    key: &str,
    local: bool,
    cancel: Option<&AtomicBool>,
) -> AppResult<Vec<String>> {
    let mut args = strings(&["config", "--null"]);
    if local {
        args.extend(strings(&["--local", "--no-includes"]))
    }
    args.extend(strings(&["--get-all", "--", key]));
    let _private = git_command_history::suppress();
    match bounded(root, &args, limits().normal.output_bytes, cancel) {
        Ok(bytes) => Ok(std::str::from_utf8(&bytes)
            .map_err(|_| AppError::c("git.invalidRemote"))?
            .split_terminator('\0')
            .map(str::to_owned)
            .collect()),
        Err(error) if error.params.get("exitCode").map(String::as_str) == Some("1") => {
            Ok(Vec::new())
        }
        Err(error) => Err(error),
    }
}
fn tracking(root: &str, name: &str, cancel: Option<&AtomicBool>) -> AppResult<Vec<String>> {
    let refs = bounded(
        root,
        &strings(&[
            "for-each-ref",
            "--format=%(refname:lstrip=2)%00%(upstream:remotename)",
            "refs/heads/",
        ]),
        limits().normal.output_bytes,
        cancel,
    )?;
    let mut branches = Vec::new();
    for line in String::from_utf8_lossy(&refs).lines() {
        if let Some((branch, remote)) = line.split_once('\0') {
            if remote == name {
                branches.push(branch.to_owned())
            }
        }
    }
    if branches.len() > limits().normal.refs {
        return Err(AppError::c("git.outputLimit"));
    }
    Ok(branches)
}
fn details(root: &str, name: &str, cancel: Option<&AtomicBool>) -> AppResult<RemoteDetails> {
    check_remote(root, name)?;
    let fetch = resolved(root, name, false, cancel)?;
    let push = resolved(root, name, true, cancel)?;
    let url_key = format!("remote.{name}.url");
    let push_key = format!("remote.{name}.pushurl");
    let configured_push = configured(root, &push_key, false, cancel)?;
    let local_fetch = configured(root, &url_key, true, cancel)?;
    let local_push = configured(root, &push_key, true, cancel)?;
    let tracking = tracking(root, name, cancel)?;
    let refspecs = configured(root, &format!("remote.{name}.fetch"), false, cancel)?;
    let use_fetch_url = configured_push.is_empty() && push == fetch;
    // Inherited, rewritten and multi-fetch configurations must not be flattened by this editor.
    let editable = fetch.len() == 1
        && fetch == local_fetch
        && push.len() <= limits().remote_push_urls
        && configured_push == local_push
        && (use_fetch_url || push == configured_push)
        && fetch
            .iter()
            .chain(push.iter())
            .all(|u| validate_url(u).is_ok());
    let fingerprint = serde_json::to_vec(&(
        name,
        &fetch,
        &push,
        &configured_push,
        &local_fetch,
        &local_push,
        &tracking,
        &refspecs,
    ))
    .map_err(|_| AppError::c("git.invalidRemote"))?;
    Ok(RemoteDetails {
        url: display_url(&fetch[0]),
        push_urls: push.iter().map(|u| display_url(u)).collect(),
        use_fetch_url,
        tracking,
        editable,
        snapshot: format!("{:x}", Sha256::digest(fingerprint)),
    })
}
pub(super) fn verify(
    root: &str,
    name: &str,
    expected: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<RemoteDetails> {
    let current = details(root, name, cancel)?;
    if current.snapshot != expected {
        return Err(changed());
    }
    Ok(current)
}

#[tauri::command(async)]
pub fn git_push_targets(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    name: String,
    request_id: String,
) -> AppResult<PushTargets> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let job = read_job(&state, &window, &root, &request_id)?;
    check_remote(&root, &name)?;
    push_targets(&root, &name, Some(&job.job.cancel))
}

#[tauri::command(async)]
pub fn git_remote_details(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    name: String,
    request_id: String,
) -> AppResult<RemoteDetails> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let job = read_job(&state, &window, &root, &request_id)?;
    details(&root, &name, Some(&job.job.cancel))
}

fn test_read(root: &str, name: &str, snapshot: &str, cancel: &AtomicBool) -> AppResult<()> {
    verify(root, name, snapshot, Some(cancel))?;
    // Probe just HEAD, leaving local refs (including FETCH_HEAD) unchanged even on an empty server.
    let args = strings(&[
        "-c",
        "protocol.ext.allow=never",
        "ls-remote",
        "--",
        name,
        "HEAD",
    ]);
    let mut cmd = git_cmd(root);
    cmd.args(&args)
        .env("GIT_ALLOW_PROTOCOL", "https:http:ssh:git:file");
    let _private = git_command_history::suppress();
    run_command_timeout(
        &mut cmd,
        root,
        &args,
        limits().stderr_bytes,
        Some(cancel),
        None,
        limits().read_timeout_seconds,
    )?;
    Ok(())
}
#[tauri::command(async)]
pub fn git_test_remote(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    name: String,
    snapshot: String,
    request_id: String,
) -> AppResult<()> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let job = read_job(&state, &window, &root, &request_id)?;
    test_read(&root, &name, &snapshot, &job.job.cancel)
}

pub(super) fn change_value(
    root: &str,
    lock: &Path,
    operation: &str,
    key: &str,
    value: Option<&str>,
) -> AppResult<()> {
    let lock = lock
        .to_str()
        .ok_or_else(|| AppError::c("git.configUnavailable"))?;
    let mut args = strings(&["config", "--file", lock, operation, "--", key]);
    if let Some(value) = value {
        args.push(value.into())
    }
    bounded(root, &args, limits().stderr_bytes, None)?;
    Ok(())
}
pub(super) fn set(
    root: &str,
    old: Option<&str>,
    name: &str,
    url: &str,
    push_urls: Option<&[String]>,
    expected: Option<&str>,
) -> AppResult<()> {
    check_remote(root, name)?;
    validate_url(url)?;
    if let Some(urls) = push_urls {
        if urls.len() > limits().remote_push_urls
            || urls.iter().collect::<HashSet<_>>().len() != urls.len()
        {
            return Err(AppError::c("git.invalidRemote"));
        }
        for u in urls {
            validate_url(u)?;
        }
    }
    let path = common_git_directory(Path::new(root))?.join("config");
    let metadata = std::fs::symlink_metadata(&path)?;
    if metadata.len() > super::git_config::CONFIG_LIMIT {
        return Err(AppError::c("git.outputLimit"));
    }
    if metadata.file_type().is_symlink() {
        return Err(AppError::c("git.configUnavailable"));
    }
    let mut previous = if let Some(original) = old {
        let d = if let Some(snapshot) = expected {
            verify(root, original, snapshot, None)?
        } else {
            details(root, original, None)?
        };
        if !d.editable {
            return Err(AppError::c("git.invalidRemote"));
        }
        Some(d)
    } else {
        None
    };
    let mut cache = if old != Some(name) || previous.as_ref().is_some_and(|d| d.url != url) {
        Some(super::git_remote_cache::prepare(root, old, Some(name))?)
    } else {
        None
    };
    let renamed_remote = old.filter(|original| *original != name);
    let partial = || AppError::c("git.remotePartial");
    if let Some(original) = renamed_remote {
        let (ok, msg) = run_with_timeout(
            root,
            &["remote", "rename", "--", original, name],
            NET_TIMEOUT,
        )?;
        if !ok {
            return Err(AppError::new(msg));
        }
        if let Some(change) = cache.take() {
            change.apply(root).map_err(|_| partial())?;
        }
        let renamed = details(root, name, None).map_err(|_| partial())?;
        if !previous.as_ref().is_some_and(|d| {
            renamed.editable
                && d.url == renamed.url
                && d.push_urls == renamed.push_urls
                && d.use_fetch_url == renamed.use_fetch_url
        }) {
            return Err(partial());
        }
        if renamed.url == url
            && push_urls.is_none_or(|urls| {
                if renamed.use_fetch_url {
                    urls.is_empty()
                } else {
                    urls == renamed.push_urls
                }
            })
        {
            return Ok(());
        }
        previous = Some(renamed);
    }
    let url_key = format!("remote.{name}.url");
    let push_key = format!("remote.{name}.pushurl");
    edit_locked(&path, |lock| {
        if let Some(ref d) = previous {
            verify(root, name, &d.snapshot, None)?;
        } else {
            let names = bounded(
                root,
                &strings(&["remote"]),
                limits().normal.output_bytes,
                None,
            )?;
            if String::from_utf8_lossy(&names).lines().any(|n| n == name) {
                return Err(changed());
            }
            change_value(
                root,
                lock,
                "--add",
                &format!("remote.{name}.fetch"),
                Some(&format!("+refs/heads/*:refs/remotes/{name}/*")),
            )?;
        }
        if previous.as_ref().is_none_or(|d| d.url != url) {
            change_value(root, lock, "--replace-all", &url_key, Some(url))?;
        }
        if let Some(urls) = push_urls {
            if previous.as_ref().is_some_and(|d| !d.use_fetch_url) {
                change_value(root, lock, "--unset-all", &push_key, None)?;
            }
            for value in urls {
                change_value(root, lock, "--add", &push_key, Some(value))?
            }
        }
        Ok(())
    })
    .map_err(|e| {
        if renamed_remote.is_some() {
            partial()
        } else {
            e
        }
    })?;
    if let Some(change) = cache {
        change.apply(root).map_err(|_| partial())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;

    #[test]
    fn management_tracks_explicit_and_inherited_targets_without_touching_other_remotes() {
        let repo = TestRepo::new();
        let root = repo.path();
        repo.write("file", "data");
        repo.commit("base");
        let fetch = "https://example.invalid/team/repo";
        let targets = vec![
            "git@example.invalid:team/repo".into(),
            "ssh://git@backup.invalid/team/repo".into(),
        ];
        repo.git(&["remote", "add", "team", "elsewhere"]);
        set(root, None, "team/fork", fetch, Some(&targets), None).unwrap();
        repo.git(&["config", "branch.main.remote", "team/fork"]);
        repo.git(&["config", "branch.main.merge", "refs/heads/main"]);
        let explicit = details(root, "team/fork", None).unwrap();
        assert!(explicit.editable && !explicit.use_fetch_url);
        assert_eq!(explicit.push_urls, targets);
        assert_eq!(explicit.tracking, ["main"]);
        let head = repo.git(&["rev-parse", "HEAD"]);
        set(
            root,
            Some("team/fork"),
            "fork",
            fetch,
            Some(&[]),
            Some(&explicit.snapshot),
        )
        .unwrap();
        let inherited = details(root, "fork", None).unwrap();
        assert!(inherited.editable && inherited.use_fetch_url);
        assert_eq!(inherited.push_urls, [fetch]);
        assert_eq!(inherited.tracking, ["main"]);
        assert_eq!(repo.git(&["remote", "get-url", "team"]).trim(), "elsewhere");
        assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
        assert!(repo.git(&["status", "--porcelain"]).is_empty());
    }

    #[test]
    fn refuses_stale_duplicate_unsafe_inherited_or_rewritten_drafts_and_keeps_config() {
        let repo = TestRepo::new();
        let root = repo.path();
        repo.git(&["remote", "add", "team", "original"]);
        let snapshot = details(root, "team", None).unwrap().snapshot;
        repo.git(&["remote", "set-url", "--push", "team", "new-target"]);
        let file = repo.root.join(".git/config");
        let unchanged = std::fs::read(&file).unwrap();
        assert!(set(
            root,
            Some("team"),
            "renamed",
            "overwrite",
            Some(&[]),
            Some(&snapshot)
        )
        .is_err());
        assert!(verify(root, "team", &snapshot, None).is_err());
        for invalid in [
            "-f",
            "ext::bad",
            "abc::other",
            "ssh://user:secret@example.invalid/repo",
            "https://token@example.invalid/a",
            "https://example.invalid/repo?token=xx",
            "a\nb",
            "",
        ] {
            assert!(
                set(root, None, "new", "ok", Some(&[invalid.into()]), None).is_err(),
                "{invalid}"
            );
        }
        assert!(set(
            root,
            None,
            "new",
            "ok",
            Some(&["a".into(), "a".into()]),
            None
        )
        .is_err());
        assert!(set(root, None, "team", "ok", Some(&[]), None).is_err());
        assert!(set(
            root,
            None,
            "new",
            "ok",
            Some(&vec!["a".into(); limits().remote_push_urls + 1]),
            None
        )
        .is_err());
        assert_eq!(std::fs::read(&file).unwrap(), unchanged);
        repo.git(&[
            "config",
            "url.https://secret@example.invalid/.insteadOf",
            "original",
        ]);
        let d = details(root, "team", None).unwrap();
        assert!(!d.editable && !d.url.contains("secret"));
        assert!(set(
            root,
            Some("team"),
            "team",
            "wrong",
            Some(&[]),
            Some(&d.snapshot)
        )
        .is_err());
        repo.git(&["remote", "add", "multi", "one"]);
        repo.git(&["remote", "set-url", "--add", "multi", "two"]);
        let d = details(root, "multi", None).unwrap();
        assert!(!d.editable);
        assert_eq!(d.push_urls, ["one", "two"]);
    }

    #[test]
    fn read_probe_is_explicit_and_never_writes_refs_or_fetch_head() {
        let local = TestRepo::new();
        let other = TestRepo::new();
        let root = local.path();
        set(root, None, "origin", other.path(), Some(&[]), None).unwrap();
        let d = details(root, "origin", None).unwrap();
        for populated in [false, true] {
            if populated {
                other.write("file", "x");
                other.commit("new tip");
            }
            test_read(root, "origin", &d.snapshot, &AtomicBool::new(false)).unwrap();
            assert!(local.git(&["for-each-ref"]).is_empty());
            assert!(!local.root.join(".git/FETCH_HEAD").exists());
        }
        assert!(test_read(root, "origin", &d.snapshot, &AtomicBool::new(true)).is_err());
        local.git(&["remote", "set-url", "origin", "different"]);
        assert!(test_read(root, "origin", &d.snapshot, &AtomicBool::new(false)).is_err());
    }
    #[test]
    fn multi_address_push_checks_the_exact_destination_list_before_writing() {
        let local = TestRepo::new();
        let a = TestRepo::new();
        let b = TestRepo::new();
        let root = local.path();
        local.write("file", "example");
        let sha = local.commit("demo");
        let name = "origin";
        let dest = vec![a.path().to_owned(), b.path().to_owned()];
        set(root, None, name, a.path(), Some(&dest), None).unwrap();
        let first = push_targets(root, name, None).unwrap();
        local.git(&["config", "--unset-all", "remote.origin.pushurl"]);
        let args = strings(&[
            "push",
            "--porcelain",
            "--",
            name,
            "refs/heads/main:refs/heads/preview",
        ]);
        let push =
            |expected: &str| super::super::git::run_push(root, name, &args, None, Some(expected));
        assert!(push(&first.snapshot).is_err());
        for r in [&a, &b] {
            assert!(r.git(&["for-each-ref", "refs/heads/preview"]).is_empty());
        }
        let d = details(root, name, None).unwrap();
        set(
            root,
            Some(name),
            name,
            a.path(),
            Some(&dest),
            Some(&d.snapshot),
        )
        .unwrap();
        push(&first.snapshot).unwrap();
        for r in [&a, &b] {
            assert_eq!(r.git(&["rev-parse", "refs/heads/preview"]).trim(), sha);
        }
    }

    #[test]
    fn remote_lists_serialize_without_credentials_and_reject_stale_inputs() {
        let repo = TestRepo::new();
        let root = repo.path();
        let name = "origin";
        repo.git(&[
            "remote",
            "add",
            name,
            "https://secret@example.invalid/project?token=secret",
        ]);
        let remote = super::super::git_config::remotes(root).unwrap().remove(0);
        let wire = serde_json::to_value(&remote).unwrap();
        assert!(!wire.to_string().contains("secret"));
        let expected = wire["fetchSnapshot"].as_str().unwrap();
        assert!(remote.matches_url(expected));
        assert!(!remote.matches_url(wire["url"].as_str().unwrap()));
        let d = details(root, name, None).unwrap();
        repo.git(&[
            "config",
            "--add",
            "remote.origin.fetch",
            "+refs/notes/*:refs/notes/*",
        ]);
        assert!(verify(root, name, &d.snapshot, None).is_err());
        repo.git(&[
            "remote",
            "set-url",
            name,
            "https://other@example.invalid/project",
        ]);
        assert!(!super::super::git_config::remotes(root).unwrap()[0].matches_url(expected));
    }
    #[test]
    fn partial_push_does_not_offer_a_retry_for_the_complete_list() {
        let local = TestRepo::new();
        let accepted = TestRepo::new();
        local.write("file", "1");
        let head = local.commit("initial");
        let root = local.path();
        let dest = vec![
            accepted.path().to_string(),
            local
                .root
                .join("missing.git")
                .to_string_lossy()
                .into_owned(),
        ];
        set(root, None, "origin", accepted.path(), Some(&dest), None).unwrap();
        let snapshot = push_targets(root, "origin", None).unwrap().snapshot;
        let args = strings(&[
            "push",
            "--porcelain",
            "--",
            "origin",
            "refs/heads/main:refs/heads/check",
        ]);
        let error =
            super::super::git::run_push(root, "origin", &args, None, Some(&snapshot)).unwrap_err();
        assert!(!error.params.contains_key("retrySnapshot"));
        assert_eq!(
            accepted.git(&["rev-parse", "refs/heads/check"]).trim(),
            head
        );
    }
}
