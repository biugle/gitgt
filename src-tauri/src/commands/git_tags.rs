use super::{
    git,
    git_graph::{
        bounded, limits, profile, read_job, record, run_command_timeout, stream, strings, valid_sha,
    },
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    io::{BufReader, Error as IoError, ErrorKind as IoErrorKind},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{State, Window};

fn validate_stream_sha(sha: &str) -> std::io::Result<()> {
    if matches!(sha.len(), 40 | 64) && sha.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(IoError::new(
            IoErrorKind::InvalidData,
            "invalid tag object ID",
        ))
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitTag {
    pub name: String,
    pub sha: String,
    pub commit: String,
    pub kind: String,
    pub remote: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagPage {
    tags: Vec<GitTag>,
    has_more: bool,
}
fn local_page(
    root: &str,
    offset: usize,
    limit: usize,
    search: String,
    cancel: Option<&AtomicBool>,
) -> AppResult<(Vec<GitTag>, Option<usize>)> {
    let args = strings(&["for-each-ref", "--sort=refname", "--format=%(refname:strip=2)%00%(objectname)%00%(*objectname)%00%(objecttype)%00%(*objecttype)", "refs/tags/"]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    let result = stream(
        &mut command,
        root,
        &args,
        cancel,
        None,
        limits().read_timeout_seconds,
        enough.clone(),
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut tags = Vec::new();
            let mut seen = 0usize;
            while let Some(line) = record(&mut reader, b'\n', 32 * 1024)? {
                let text = String::from_utf8_lossy(&line);
                let fields: Vec<_> = text.split('\0').collect();
                if fields.len() != 5 || !fields[0].to_lowercase().contains(&search.to_lowercase()) {
                    continue;
                }
                if seen >= offset {
                    tags.push(GitTag {
                        name: fields[0].into(),
                        sha: fields[1].into(),
                        commit: if fields[3] == "commit" {
                            fields[1]
                        } else if fields[4] == "commit" {
                            fields[2]
                        } else {
                            ""
                        }
                        .into(),
                        kind: "local".into(),
                        remote: None,
                    });
                }
                seen += 1;
                if tags.len() > limit {
                    done.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok((tags, seen))
        },
    )?;
    let (tags, seen) = result;
    let complete = !enough.load(Ordering::Relaxed);
    let count = complete.then_some(seen);
    Ok((tags, count))
}

fn remote_page(
    root: &str,
    remote: &str,
    offset: usize,
    limit: usize,
    search: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<(Vec<GitTag>, Option<usize>)> {
    let prefix = format!("refs/gitgt/remote-tags/{remote}/");
    let args = strings(&[
        "for-each-ref",
        "--sort=refname",
        "--format=%(refname)%00%(objectname)%00%(*objectname)%00%(objecttype)%00%(*objecttype)",
        &prefix,
    ]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    let remote = remote.to_owned();
    let search = search.to_lowercase();
    let result = stream(
        &mut command,
        root,
        &args,
        cancel,
        None,
        limits().read_timeout_seconds,
        enough.clone(),
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut tags = Vec::new();
            let mut seen = 0usize;
            while let Some(line) = record(&mut reader, b'\n', 32 * 1024)? {
                let text = String::from_utf8_lossy(&line);
                let fields: Vec<_> = text.split('\0').collect();
                if fields.len() != 5 {
                    continue;
                }
                let Some(name) = fields[0].strip_prefix(&prefix) else {
                    continue;
                };
                if !name.to_lowercase().contains(&search) {
                    continue;
                }
                if seen >= offset {
                    validate_stream_sha(fields[1])?;
                    tags.push(GitTag {
                        name: name.into(),
                        sha: fields[1].into(),
                        commit: if fields[3] == "commit" {
                            fields[1]
                        } else if fields[4] == "commit" {
                            fields[2]
                        } else {
                            ""
                        }
                        .into(),
                        kind: "remote".into(),
                        remote: Some(remote.clone()),
                    });
                }
                seen += 1;
                if tags.len() > limit {
                    done.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok((tags, seen))
        },
    )?;
    let (tags, count) = result;
    let complete = !enough.load(Ordering::Relaxed);
    Ok((tags, complete.then_some(count)))
}

pub(super) fn page(
    root: &str,
    offset: usize,
    limit: usize,
    search: String,
    source_filter: String,
    light: bool,
    cancel: Option<&AtomicBool>,
) -> AppResult<TagPage> {
    if search.len() > 512 || !matches!(source_filter.as_str(), "all" | "local" | "remote") {
        return Err(AppError::c("git.invalidQuery"));
    }
    let limit = limit.clamp(1, profile(light).page);
    let mut tags = Vec::with_capacity(limit + 1);
    let mut skip = offset;
    let mut remaining = limit;
    let mut has_more = false;

    if source_filter != "remote" {
        let (local, count) = local_page(root, offset, limit, search.clone(), cancel)?;
        if local.len() > limit {
            tags.extend(local.into_iter().take(limit));
            return Ok(TagPage {
                tags,
                has_more: true,
            });
        }
        tags.extend(local);
        remaining = limit.saturating_sub(tags.len());
        let local_count = count.unwrap_or(offset + tags.len());
        if source_filter == "local" {
            return Ok(TagPage {
                has_more: count.is_none_or(|count| count > offset + tags.len()),
                tags,
            });
        }
        skip = offset.saturating_sub(local_count);
        if remaining == 0 {
            has_more = count.is_none_or(|count| count > offset + limit)
                || !super::git_config::remotes(root)?.is_empty();
            return Ok(TagPage { tags, has_more });
        }
    }

    let mut remotes = super::git_config::remotes(root)?;
    remotes.sort_by(|left, right| left.name.cmp(&right.name));
    for (index, remote) in remotes.iter().enumerate() {
        let source_offset = skip;
        let (page, count) = remote_page(
            root,
            &remote.name,
            source_offset,
            remaining,
            &search,
            cancel,
        )?;
        if page.len() > remaining {
            tags.extend(page.into_iter().take(remaining));
            has_more = true;
            break;
        }
        let added = page.len();
        tags.extend(page);
        remaining = limit.saturating_sub(tags.len());
        if let Some(count) = count {
            if source_offset >= count {
                skip = source_offset - count;
                continue;
            }
            if remaining == 0 {
                has_more = count > source_offset + added || index + 1 < remotes.len();
                break;
            }
            if source_offset + added >= count {
                skip = 0;
                continue;
            }
            has_more = true;
            break;
        } else {
            has_more = true;
            break;
        }
    }
    Ok(TagPage { tags, has_more })
}
#[tauri::command(async)]
pub fn git_tag_page(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: String,
    offset: usize,
    limit: usize,
    search: String,
    source_filter: String,
    light: bool,
) -> AppResult<TagPage> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = read_job(&state, &window, &root, &request_id)?;
    page(
        &root,
        offset,
        limit,
        search,
        source_filter,
        light,
        Some(&guard.job.cancel),
    )
}
fn tag_ref(root: &str, tag: &GitTag) -> AppResult<String> {
    git::require_work_repo(root)?;
    if tag.name.len() > 1024 {
        return Err(AppError::c("git.invalidQuery"));
    }
    valid_sha(&tag.sha)?;
    let full = match tag.kind.as_str() {
        "local" => format!("refs/tags/{}", tag.name),
        "remote" => {
            let remote = tag
                .remote
                .as_deref()
                .filter(|remote| !remote.is_empty())
                .ok_or_else(|| AppError::c("git.unknownRemote"))?;
            if !super::git_config::remotes(root)?
                .iter()
                .any(|item| item.name == remote)
            {
                return Err(AppError::c("git.unknownRemote"));
            }
            format!("refs/gitgt/remote-tags/{remote}/{}", tag.name)
        }
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    bounded(root, &strings(&["check-ref-format", &full]), 1024, None)?;
    let value = bounded(
        root,
        &strings(&["rev-parse", "--verify", &full]),
        1024,
        None,
    )?;
    if String::from_utf8_lossy(&value).trim() != tag.sha {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok(full)
}
fn remote_tag_shas(
    root: &str,
    remote: &str,
    names: &HashSet<String>,
) -> AppResult<HashMap<String, String>> {
    if !super::git_config::remotes(root)?
        .iter()
        .any(|item| item.name == remote)
    {
        return Err(AppError::c("git.unknownRemote"));
    }
    let args = strings(&["ls-remote", "--tags", "--", remote]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let enough = Arc::new(AtomicBool::new(false));
    let done = enough.clone();
    let names = names.clone();
    stream(
        &mut command,
        root,
        &args,
        None,
        None,
        limits().read_timeout_seconds,
        enough,
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut found = HashMap::new();
            while let Some(line) = record(&mut reader, b'\n', 32 * 1024)? {
                let text = String::from_utf8_lossy(&line);
                let Some((sha, reference)) = text.trim_end().split_once('\t') else {
                    continue;
                };
                let Some(name) = reference.strip_prefix("refs/tags/") else {
                    continue;
                };
                if name.ends_with("^{}") || !names.contains(name) {
                    continue;
                }
                validate_stream_sha(sha)?;
                found.insert(name.into(), sha.into());
                if found.len() == names.len() {
                    done.store(true, Ordering::Relaxed);
                    break;
                }
            }
            Ok(found)
        },
    )
}

fn delete_cached_remote_tag(root: &str, remote: &str, name: &str, expected: &str) -> AppResult<()> {
    let reference = format!("refs/gitgt/remote-tags/{remote}/{name}");
    let args = strings(&["update-ref", "-d", &reference, expected]);
    let borrowed = args.iter().map(String::as_str).collect::<Vec<_>>();
    let (ok, output) = git::run_text_with_timeout(root, &borrowed)?;
    if ok {
        return Ok(());
    }
    let (exists, current) =
        git::run_text_with_timeout(root, &["rev-parse", "--verify", &reference])?;
    if !exists || current.trim() != expected {
        // Preserve a cache ref that changed concurrently after the remote delete was confirmed.
        return Ok(());
    }
    Err(AppError::new(output.trim().to_owned()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagCreated {
    pub tag: GitTag,
    pub push_error: Option<AppError>,
}
pub(super) fn create_tag(
    root: &str,
    name: &str,
    target: &str,
    remote: Option<&str>,
    expected_head: &str,
) -> AppResult<TagCreated> {
    git::require_work_repo(root)?;
    if name.len() > 1024
        || target.len() < 7
        || target.len() > 64
        || !target.bytes().all(|c| c.is_ascii_hexdigit())
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    valid_sha(expected_head)?;
    if git::read_status(std::path::Path::new(root))?.head != expected_head {
        return Err(AppError::c("git.graphChanged"));
    }
    bounded(
        root,
        &strings(&["check-ref-format", &format!("refs/tags/{name}")]),
        1024,
        None,
    )?;
    if let Some(remote) = remote {
        if !super::git_config::remotes(root)?
            .iter()
            .any(|item| item.name == remote)
        {
            return Err(AppError::c("git.unknownRemote"));
        }
    }
    let commit = bounded(
        root,
        &strings(&["rev-parse", "--verify", &format!("{target}^{{commit}}")]),
        1024,
        None,
    )?;
    let sha = String::from_utf8_lossy(&commit).trim().to_owned();
    valid_sha(&sha)?;
    bounded(root, &strings(&["tag", "--", name, &sha]), 64 * 1024, None)?;
    let full = format!("refs/tags/{name}");
    let push_error = remote.and_then(|remote| {
        let args = strings(&[
            "-c",
            "push.followTags=false",
            "push",
            "--",
            remote,
            &format!("{sha}:{full}"),
        ]);
        let mut command = git::git_cmd(root);
        command.args(&args);
        run_command_timeout(
            &mut command,
            root,
            &args,
            64 * 1024,
            None,
            None,
            limits().operation_timeout_seconds,
        )
        .err()
    });
    Ok(TagCreated {
        tag: GitTag {
            name: name.into(),
            sha: sha.clone(),
            commit: sha,
            kind: "local".into(),
            remote: None,
        },
        push_error,
    })
}
#[tauri::command(async)]
pub fn git_create_tag(
    state: State<'_, AppState>,
    root: String,
    name: String,
    target: String,
    remote: Option<String>,
    expected_head: String,
) -> AppResult<TagCreated> {
    let _write = crate::state::begin_git_write()?;
    create_tag(
        &state.authorize(&root)?.to_string_lossy(),
        &name,
        &target,
        remote.as_deref(),
        &expected_head,
    )
}
pub(super) fn delete_tags(root: &str, tags: &[GitTag], delete_remote: bool) -> AppResult<()> {
    if tags.is_empty() || tags.len() > limits().normal.refs {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut input = "start\n".to_owned();
    let mut seen = HashSet::new();
    let mut local = Vec::new();
    let mut local_names = HashSet::new();
    let mut selected_remote = HashMap::new();
    for tag in tags {
        if tag.kind == "local" {
            let full = tag_ref(root, tag)?;
            if !seen.insert(full.clone()) || !local_names.insert(tag.name.clone()) {
                return Err(AppError::c("git.invalidQuery"));
            }
            local.push(tag);
            input.push_str(&format!("delete {full} {}\n", tag.sha));
        } else if tag.kind == "remote" && delete_remote {
            // The dialog selection is a snapshot of the source cache. Recheck it before touching
            // the remote so a stale row cannot delete a tag the user did not select.
            tag_ref(root, tag)?;
            let remote = tag
                .remote
                .as_deref()
                .filter(|remote| !remote.is_empty())
                .ok_or_else(|| AppError::c("git.unknownRemote"))?;
            bounded(
                root,
                &strings(&["check-ref-format", &format!("refs/tags/{}", tag.name)]),
                1024,
                None,
            )?;
            valid_sha(&tag.sha)?;
            if selected_remote
                .insert((remote.to_owned(), tag.name.clone()), tag.sha.clone())
                .is_some()
            {
                return Err(AppError::c("git.invalidQuery"));
            }
        } else {
            return Err(AppError::c("git.invalidQuery"));
        }
    }

    let mut remote_deletions = selected_remote.clone();
    if delete_remote && !local_names.is_empty() {
        for remote in super::git_config::remotes(root)? {
            for (name, sha) in remote_tag_shas(root, &remote.name, &local_names)? {
                let key = (remote.name.clone(), name);
                if let Some(expected) = remote_deletions.get(&key) {
                    if expected != &sha {
                        return Err(AppError::c("git.graphChanged"));
                    }
                } else {
                    remote_deletions.insert(key, sha);
                }
            }
        }
    }
    let mut remote_names = HashMap::<String, HashSet<String>>::new();
    for (remote, name) in remote_deletions.keys() {
        remote_names
            .entry(remote.clone())
            .or_default()
            .insert(name.clone());
    }
    for (remote, names) in remote_names {
        let actual = remote_tag_shas(root, &remote, &names)?;
        for name in names {
            let expected = remote_deletions
                .get(&(remote.clone(), name.clone()))
                .ok_or_else(|| AppError::c("git.graphChanged"))?;
            if actual.get(&name) != Some(expected) {
                return Err(AppError::c("git.graphChanged"));
            }
        }
    }
    for ((remote, name), expected) in remote_deletions {
        let full = format!("refs/tags/{name}");
        let args = strings(&[
            "-c",
            "push.followTags=false",
            "push",
            &format!("--force-with-lease={full}:{expected}"),
            "--",
            &remote,
            &format!(":{full}"),
        ]);
        let mut command = git::git_cmd(root);
        command.args(&args);
        run_command_timeout(
            &mut command,
            root,
            &args,
            64 * 1024,
            None,
            None,
            limits().operation_timeout_seconds,
        )?;
        delete_cached_remote_tag(root, &remote, &name, &expected)?;
    }
    if local.is_empty() {
        return Ok(());
    }
    input.push_str("prepare\ncommit\n");
    let args = strings(&["update-ref", "--stdin"]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    run_command_timeout(
        &mut command,
        root,
        &args,
        64 * 1024,
        None,
        Some(input.as_bytes()),
        limits().operation_timeout_seconds,
    )?;
    Ok(())
}
#[tauri::command(async)]
pub fn git_delete_tags(
    state: State<'_, AppState>,
    root: String,
    tags: Vec<GitTag>,
    delete_remote: bool,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    delete_tags(
        &state.authorize(&root)?.to_string_lossy(),
        &tags,
        delete_remote,
    )
}
#[tauri::command(async)]
pub fn git_tag_action(
    state: State<'_, AppState>,
    root: String,
    tag: GitTag,
    action: String,
    remote: Option<String>,
    expected_head: String,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    tag_action(&root, &tag, &action, remote.as_deref(), &expected_head)
}
fn tag_action(
    root: &str,
    tag: &GitTag,
    action: &str,
    remote: Option<&str>,
    expected_head: &str,
) -> AppResult<String> {
    let full = tag_ref(root, tag)?;
    let args = if action == "checkout" {
        valid_sha(&expected_head)?;
        let head = bounded(root, &strings(&["rev-parse", "HEAD"]), 1024, None)?;
        if String::from_utf8_lossy(&head).trim() != expected_head {
            return Err(AppError::c("git.graphChanged"));
        }
        if git::read_status(std::path::Path::new(root))?
            .operation
            .is_some()
        {
            return Err(AppError::c("git.branchDirty"));
        }
        let commit = bounded(
            root,
            &strings(&["rev-parse", "--verify", &format!("{full}^{{commit}}")]),
            1024,
            None,
        )?;
        strings(&[
            "switch",
            "--detach",
            String::from_utf8_lossy(&commit).trim(),
        ])
    } else if action == "push" {
        let remote = remote.ok_or_else(|| AppError::c("git.unknownRemote"))?;
        if !super::git_config::remotes(root)?
            .iter()
            .any(|item| item.name == remote)
        {
            return Err(AppError::c("git.unknownRemote"));
        }
        strings(&[
            "-c",
            "push.followTags=false",
            "push",
            "--",
            &remote,
            &format!("{}:refs/tags/{}", tag.sha, tag.name),
        ])
    } else {
        return Err(AppError::c("git.invalidQuery"));
    };
    let mut command = git::git_cmd(root);
    command.args(&args);
    Ok(String::from_utf8_lossy(&run_command_timeout(
        &mut command,
        root,
        &args,
        64 * 1024,
        None,
        None,
        limits().operation_timeout_seconds,
    )?)
    .into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tags_page_annotated_targets_and_guard_atomic_deletion() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let sha = repo.commit("base");
        for name in ["a", "b", "c"] {
            repo.git(&["tag", name]);
        }
        repo.git(&["tag", "-a", "annotated", "-m", "note"]);
        let first = page(repo.path(), 0, 2, "".into(), "local".into(), false, None).unwrap();
        assert!(first.has_more);
        assert_eq!(first.tags[1].commit, sha);
        assert_eq!(
            page(repo.path(), 2, 2, "".into(), "local".into(), false, None)
                .unwrap()
                .tags
                .len(),
            2
        );
        let tags = page(repo.path(), 0, 200, "".into(), "local".into(), false, None)
            .unwrap()
            .tags;
        let mut stale = tags.clone();
        stale[1].sha = "f".repeat(40);
        assert!(delete_tags(repo.path(), &stale, false).is_err());
        assert_eq!(repo.git(&["tag", "-l"]).lines().count(), 4);
        delete_tags(repo.path(), &tags, false).unwrap();
        assert!(repo.git(&["tag", "-l"]).trim().is_empty());
    }
    #[test]
    fn tag_pages_filter_sources_and_keep_local_tags_before_remote_sources() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let sha = repo.commit("base");
        repo.git(&["remote", "add", "origin", repo.path()]);
        repo.git(&["remote", "add", "gitlab", repo.path()]);
        for name in ["a-local", "b-local", "c-local"] {
            repo.git(&["tag", name, &sha]);
        }
        for (source, name) in [
            ("origin", "a-remote"),
            ("origin", "b-remote"),
            ("gitlab", "c-remote"),
        ] {
            repo.git(&[
                "update-ref",
                &format!("refs/gitgt/remote-tags/{source}/{name}"),
                &sha,
            ]);
        }

        let first = page(repo.path(), 0, 2, "".into(), "all".into(), false, None).unwrap();
        assert_eq!(
            first
                .tags
                .iter()
                .map(|tag| tag.name.as_str())
                .collect::<Vec<_>>(),
            ["a-local", "b-local"]
        );
        assert!(first.has_more);
        let second = page(repo.path(), 2, 2, "".into(), "all".into(), false, None).unwrap();
        assert_eq!(
            second
                .tags
                .iter()
                .map(|tag| (tag.kind.as_str(), tag.remote.as_deref(), tag.name.as_str()))
                .collect::<Vec<_>>(),
            [
                ("local", None, "c-local"),
                ("remote", Some("gitlab"), "c-remote")
            ]
        );
        let last = page(repo.path(), 3, 2, "".into(), "all".into(), false, None).unwrap();
        assert_eq!(
            last.tags
                .iter()
                .map(|tag| (tag.remote.as_deref(), tag.name.as_str()))
                .collect::<Vec<_>>(),
            [(Some("gitlab"), "c-remote"), (Some("origin"), "a-remote")]
        );
        let remote = page(repo.path(), 0, 20, "".into(), "remote".into(), false, None).unwrap();
        assert!(remote.tags.iter().all(|tag| tag.kind == "remote"));
        assert_eq!(remote.tags.len(), 3);
        assert_eq!(
            page(repo.path(), 0, 20, "".into(), "local".into(), false, None)
                .unwrap()
                .tags
                .len(),
            3
        );
    }
    #[test]
    fn remote_tag_checkout_and_delete_validate_the_cached_source_and_live_ref() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let first = repo.commit("base");
        repo.write("a", "next");
        let head = repo.commit("next");
        let remote = super::super::git_test_repo::TestRepo::new();
        let mirror = remote.root.join("mirror.git");
        let mirror_text = mirror.to_string_lossy().into_owned();
        remote.git(&["clone", "--bare", repo.path(), &mirror_text]);
        remote.git(&["--git-dir", &mirror_text, "tag", "remote-release", &first]);
        repo.git(&["remote", "add", "origin", &mirror_text]);
        repo.git(&[
            "fetch",
            "--no-tags",
            "origin",
            "+refs/tags/remote-release:refs/gitgt/remote-tags/origin/remote-release",
        ]);
        let remote = page(repo.path(), 0, 20, "".into(), "remote".into(), false, None)
            .unwrap()
            .tags
            .remove(0);
        assert_eq!(remote.kind, "remote");
        assert_eq!(remote.remote.as_deref(), Some("origin"));
        tag_action(repo.path(), &remote, "checkout", None, &head).unwrap();
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), first);

        repo.git(&["switch", "main"]);
        repo.git(&[
            "update-ref",
            "refs/gitgt/remote-tags/origin/remote-release",
            &head,
        ]);
        assert!(delete_tags(repo.path(), &[remote.clone()], true).is_err());
        assert!(
            git::run_text_with_timeout(
                repo.path(),
                &[
                    "--git-dir",
                    &mirror_text,
                    "show-ref",
                    "--verify",
                    "refs/tags/remote-release"
                ]
            )
            .unwrap()
            .0
        );
        repo.git(&[
            "update-ref",
            "refs/gitgt/remote-tags/origin/remote-release",
            &first,
        ]);
        delete_tags(repo.path(), &[remote], true).unwrap();
        assert!(
            !git::run_text_with_timeout(
                repo.path(),
                &[
                    "--git-dir",
                    &mirror_text,
                    "show-ref",
                    "--verify",
                    "refs/tags/remote-release"
                ]
            )
            .unwrap()
            .0
        );
        assert!(
            !git::run_text_with_timeout(
                repo.path(),
                &["show-ref", "--verify", "refs/tags/remote-release"]
            )
            .unwrap()
            .0
        );
        assert!(
            !git::run_text_with_timeout(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "refs/gitgt/remote-tags/origin/remote-release"
                ]
            )
            .unwrap()
            .0
        );
    }
    #[test]
    fn tag_creation_pins_commit_and_reports_push_failure_separately() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        let base = repo.commit("base");
        let remote = super::super::git_test_repo::TestRepo::new();
        repo.git(&["remote", "add", "origin", remote.path()]);
        let created = create_tag(repo.path(), "release", &base[..8], None, &base).unwrap();
        assert_eq!(created.tag.sha, base);
        assert!(created.push_error.is_none());
        let pushed =
            create_tag(repo.path(), "remote-release", &base, Some("origin"), &base).unwrap();
        assert!(pushed.push_error.is_none());
        assert_eq!(
            remote
                .git(&["rev-parse", "refs/tags/remote-release"])
                .trim(),
            base
        );
        repo.git(&[
            "remote",
            "set-url",
            "origin",
            repo.root.join("missing").to_str().unwrap(),
        ]);
        let partial =
            create_tag(repo.path(), "local-retained", &base, Some("origin"), &base).unwrap();
        assert!(partial.push_error.is_some());
        assert_eq!(
            repo.git(&["rev-parse", "refs/tags/local-retained"]).trim(),
            base
        );
        assert!(create_tag(repo.path(), "invalid tag", &base, None, &base).is_err());
    }
}
