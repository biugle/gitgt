use super::{
    git, git_config,
    git_graph::{
        bounded, limits, profile, read_job, record, run_command_timeout, stream, strings, valid_sha,
    },
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    io::{BufReader, Error as IoError, ErrorKind as IoErrorKind, Read},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{AppHandle, Emitter, State, Window};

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
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagSyncChange {
    pub name: String,
    pub action: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagSyncPreview {
    pub remote: String,
    pub fingerprint: String,
    pub local_count: usize,
    pub remote_count: usize,
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub changes: Vec<TagSyncChange>,
    pub omitted: Vec<TagSyncChange>,
}

fn tag_sync_remote_url(root: &str, remote: &str, expected_url: &str) -> AppResult<()> {
    if remote.is_empty() || remote.len() > 256 || expected_url.len() > 4096 {
        return Err(AppError::c("git.invalidQuery"));
    }
    let remotes = super::git_config::remotes(root)?;
    let selected = remotes
        .iter()
        .find(|item| item.name == remote)
        .ok_or_else(|| AppError::c("git.unknownRemote"))?;
    if !selected.matches_url(expected_url) {
        return Err(AppError::c("git.tagSyncRemoteChanged"));
    }
    Ok(())
}

type TagMap = BTreeMap<String, String>;

fn read_tag_map(
    root: &str,
    remote: Option<&str>,
    byte_limit: usize,
    cancel: Option<&AtomicBool>,
) -> AppResult<(TagMap, usize)> {
    let args = match remote {
        Some(remote) => strings(&["ls-remote", "--tags", "--refs", "--", remote]),
        None => strings(&[
            "for-each-ref",
            "--sort=refname",
            "--format=%(refname:strip=2)%00%(objectname)",
            "refs/tags/",
        ]),
    };
    let mut command = git::git_cmd(root);
    command.args(&args);
    let done = Arc::new(AtomicBool::new(false));
    let finish = done.clone();
    let overflow = Arc::new(AtomicBool::new(false));
    let too_large = overflow.clone();
    let prefix = remote.map(|_| "refs/tags/");
    let result = stream(
        &mut command,
        root,
        &args,
        cancel,
        None,
        limits().operation_timeout_seconds,
        done,
        move |stdout| {
            let mut reader = BufReader::new(stdout);
            let mut tags = BTreeMap::new();
            let mut bytes = 0usize;
            while let Some(line) = record(&mut reader, b'\n', 32 * 1024)? {
                bytes = bytes.saturating_add(line.len());
                if bytes > byte_limit || tags.len() >= limits().normal.refs {
                    too_large.store(true, Ordering::Relaxed);
                    finish.store(true, Ordering::Relaxed);
                    break;
                }
                let text = String::from_utf8_lossy(&line);
                let (sha, name) = if let Some(prefix) = prefix {
                    let Some((sha, reference)) = text.trim_end().split_once('\t') else {
                        continue;
                    };
                    let Some(name) = reference.strip_prefix(prefix) else {
                        continue;
                    };
                    (sha, name)
                } else {
                    let Some((name, sha)) = text.trim_end().split_once('\0') else {
                        continue;
                    };
                    (sha, name)
                };
                if name.is_empty() || name.len() > 1024 || name.chars().any(char::is_control) {
                    return Err(IoError::new(IoErrorKind::InvalidData, "invalid tag name"));
                }
                validate_stream_sha(sha)?;
                if tags.insert(name.to_owned(), sha.to_owned()).is_some() {
                    return Err(IoError::new(
                        IoErrorKind::InvalidData,
                        "duplicate tag reference",
                    ));
                }
            }
            Ok((tags, bytes))
        },
    )?;
    if overflow.load(Ordering::Relaxed) {
        return Err(AppError::c("git.outputLimit"));
    }
    Ok(result)
}

fn tag_sync_preview(
    root: &str,
    remote: &str,
    expected_url: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<TagSyncPreview> {
    let (local, remote_tags, fingerprint) = tag_sync_snapshot(root, remote, expected_url, cancel)?;
    let names = local
        .keys()
        .chain(remote_tags.keys())
        .cloned()
        .collect::<BTreeSet<_>>();
    let mut added = 0;
    let mut updated = 0;
    let mut removed = 0;
    let mut changes = Vec::new();
    let mut omitted = Vec::new();
    for name in names {
        let action = match (local.get(&name), remote_tags.get(&name)) {
            (None, Some(_)) => {
                added += 1;
                "added"
            }
            (Some(local), Some(remote)) if local != remote => {
                updated += 1;
                "updated"
            }
            (Some(_), None) => {
                removed += 1;
                "removed"
            }
            _ => continue,
        };
        let item = TagSyncChange {
            name,
            action: action.into(),
        };
        if changes.len() < 100 {
            changes.push(item);
        } else {
            omitted.push(item);
        }
    }
    Ok(TagSyncPreview {
        remote: remote.into(),
        fingerprint,
        local_count: local.len(),
        remote_count: remote_tags.len(),
        added,
        updated,
        removed,
        changes,
        omitted,
    })
}

fn tag_sync_snapshot(
    root: &str,
    remote: &str,
    expected_url: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<(TagMap, TagMap, String)> {
    git::require_work_repo(root)?;
    tag_sync_remote_url(root, remote, expected_url)?;
    let (local, local_bytes) = read_tag_map(root, None, limits().structured_bytes, cancel)?;
    let (remote_tags, _) = read_tag_map(
        root,
        Some(remote),
        limits().structured_bytes.saturating_sub(local_bytes),
        cancel,
    )?;
    let mut hash = Sha256::new();
    hash.update(b"gitgt-tag-sync-v1\0");
    for (kind, tags) in [
        (b"local".as_slice(), &local),
        (b"remote".as_slice(), &remote_tags),
    ] {
        hash.update(kind);
        hash.update([0]);
        for (name, sha) in tags {
            hash.update((name.len() as u64).to_be_bytes());
            hash.update(name.as_bytes());
            hash.update(sha.as_bytes());
        }
    }
    Ok((local, remote_tags, format!("{:x}", hash.finalize())))
}

#[tauri::command(async)]
pub fn git_tag_sync_preview(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    remote: String,
    expected_url: String,
    request_id: String,
) -> AppResult<TagSyncPreview> {
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let guard = read_job(&state, &window, &root, &request_id)?;
    tag_sync_preview(&root, &remote, &expected_url, Some(&guard.job.cancel))
}

fn sync_tags(
    root: &str,
    remote: &str,
    expected_url: &str,
    expected_fingerprint: &str,
) -> AppResult<String> {
    if expected_fingerprint.len() != 64
        || !expected_fingerprint
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let (_, _, fingerprint) = tag_sync_snapshot(root, remote, expected_url, None)?;
    if fingerprint != expected_fingerprint {
        return Err(AppError::c("git.tagSyncChanged"));
    }
    let refspec = "+refs/tags/*:refs/tags/*";
    let args = strings(&[
        "fetch",
        "--no-tags",
        "--prune",
        "--force",
        "--",
        remote,
        refspec,
    ]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    let cap = limits().mutation_log_bytes;
    let output = stream(
        &mut command,
        root,
        &args,
        None,
        None,
        limits().operation_timeout_seconds,
        Arc::new(AtomicBool::new(false)),
        move |mut stdout| {
            let mut output = Vec::with_capacity(cap.min(64 * 1024));
            let mut buffer = [0u8; 8192];
            loop {
                let count = stdout.read(&mut buffer)?;
                if count == 0 {
                    break;
                }
                let remaining = cap.saturating_sub(output.len());
                output.extend_from_slice(&buffer[..count.min(remaining)]);
            }
            Ok(output)
        },
    )?;
    Ok(String::from_utf8_lossy(&output).into_owned())
}

#[tauri::command(async)]
pub fn git_tag_sync_execute(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    remote: String,
    expected_url: String,
    expected_fingerprint: String,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    let output = sync_tags(&root, &remote, &expected_url, &expected_fingerprint)?;
    let _ = app.emit("git:refs-changed", ());
    Ok(output)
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
    sources: Arc<HashSet<String>>,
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
                let Some(path) = fields[0].strip_prefix("refs/gitgt/remote-tags/") else {
                    continue;
                };
                // A nested source's tags must not consume slots or alter the parent page offset.
                if git_config::remote_owner(path, &sources) != Some(remote.as_str())
                    || !name.to_lowercase().contains(&search)
                {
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
    }

    let sources = Arc::new(tag_sources(root, cancel)?);
    let mut remotes = sources.iter().collect::<Vec<_>>();
    remotes.sort_unstable();
    for remote in remotes {
        let source_offset = skip;
        let (page, count) = remote_page(
            root,
            remote,
            sources.clone(),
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
fn tag_sources(root: &str, cancel: Option<&AtomicBool>) -> AppResult<HashSet<String>> {
    Ok(git_config::remote_names(root, cancel)?
        .into_iter()
        .collect())
}
fn tag_ref(root: &str, tag: &GitTag, sources: &HashSet<String>) -> AppResult<String> {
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
            let path = format!("{remote}/{}", tag.name);
            if git_config::remote_owner(&path, sources) != Some(remote) {
                return Err(AppError::c("git.unknownRemote"));
            }
            format!("refs/gitgt/remote-tags/{path}")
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
    let args = strings(&["update-ref", "--no-deref", "-d", &reference, expected]);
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
// Push the unpeeled object, never the commit behind an annotated tag.
fn push_tag(root: &str, tag: &GitTag, remote: &str, expected: Option<&str>) -> AppResult<String> {
    let expected = expected.ok_or_else(|| AppError::c("git.remoteChanged"))?;
    let args = strings(&[
        "-c",
        "push.followTags=false",
        "push",
        "--",
        remote,
        &format!("{}:refs/tags/{}", tag.sha, tag.name),
    ]);
    git::run_push(root, remote, &args, None, Some(expected))
}

pub(super) fn create_tag(
    root: &str,
    name: &str,
    target: &str,
    remote: Option<&str>,
    expected_head: &str,
    expected_push: Option<&str>,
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
        if !tag_sources(root, None)?.contains(remote) {
            return Err(AppError::c("git.unknownRemote"));
        }
        if Some(
            super::git_remote::push_targets(root, remote, None)?
                .snapshot
                .as_str(),
        ) != expected_push
        {
            return Err(AppError::c("git.remoteChanged"));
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
    let object = bounded(
        root,
        &strings(&["rev-parse", "--verify", &full]),
        1024,
        None,
    )?;
    let object = String::from_utf8_lossy(&object).trim().to_owned();
    valid_sha(&object)?;
    if object != sha {
        let peeled = bounded(
            root,
            &strings(&["rev-parse", "--verify", &format!("{object}^{{commit}}")]),
            1024,
            None,
        )?;
        if String::from_utf8_lossy(&peeled).trim() != sha {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    let tag = GitTag {
        name: name.into(),
        sha: object,
        commit: sha,
        kind: "local".into(),
        remote: None,
    };
    let push_error = remote.and_then(|remote| push_tag(root, &tag, remote, expected_push).err());
    Ok(TagCreated { tag, push_error })
}
#[tauri::command(async)]
pub fn git_create_tag(
    state: State<'_, AppState>,
    root: String,
    name: String,
    target: String,
    remote: Option<String>,
    expected_head: String,
    expected_push: Option<String>,
) -> AppResult<TagCreated> {
    let _write = crate::state::begin_git_write()?;
    create_tag(
        &state.authorize(&root)?.to_string_lossy(),
        &name,
        &target,
        remote.as_deref(),
        &expected_head,
        expected_push.as_deref(),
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
    let sources = if delete_remote {
        tag_sources(root, None)?
    } else {
        HashSet::new()
    };
    for tag in tags {
        if tag.kind == "local" {
            let full = tag_ref(root, tag, &sources)?;
            if !seen.insert(full.clone()) || !local_names.insert(tag.name.clone()) {
                return Err(AppError::c("git.invalidQuery"));
            }
            local.push(tag);
            input.push_str(&format!("delete {full} {}\n", tag.sha));
        } else if tag.kind == "remote" && delete_remote {
            // The dialog selection is a snapshot of the source cache. Recheck it before touching
            // the remote so a stale row cannot delete a tag the user did not select.
            tag_ref(root, tag, &sources)?;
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
        let local_ids: HashMap<_, _> = local.iter().map(|tag| (&tag.name, &tag.sha)).collect();
        for remote in &sources {
            for (name, sha) in remote_tag_shas(root, remote, &local_names)? {
                let key = (remote.clone(), name);
                if let Some(expected) = remote_deletions.get(&key) {
                    if expected != &sha {
                        return Err(AppError::c("git.graphChanged"));
                    }
                } else if local_ids.get(&key.1).copied() != Some(&sha) {
                    // A matching name is not consent to delete a different tag object.
                    return Err(AppError::c("git.tagObjectConflict"));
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
        super::git_remote::require_tag_delete_target(root, &remote)?;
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
        // A local tag can name a real server tag whose cache path belongs to another source.
        if git_config::remote_owner(&format!("{remote}/{name}"), &sources) == Some(remote.as_str())
        {
            delete_cached_remote_tag(root, &remote, &name, &expected)?;
        }
    }
    if local.is_empty() {
        return Ok(());
    }
    input.push_str("prepare\ncommit\n");
    let args = strings(&["update-ref", "--no-deref", "--stdin"]);
    let mut command = git::git_cmd(root);
    command.args(&args);
    run_command_timeout(
        super::git_command_history::StreamCommand::LocalTagDelete(&mut command),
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
    expected_push: Option<String>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?.to_string_lossy().into_owned();
    tag_action(
        &root,
        &tag,
        &action,
        remote.as_deref(),
        &expected_head,
        expected_push.as_deref(),
    )
}
fn tag_action(
    root: &str,
    tag: &GitTag,
    action: &str,
    remote: Option<&str>,
    expected_head: &str,
    expected_push: Option<&str>,
) -> AppResult<String> {
    let sources = if tag.kind == "remote" || action == "push" {
        tag_sources(root, None)?
    } else {
        HashSet::new()
    };
    let full = tag_ref(root, tag, &sources)?;
    let args = if action == "checkout" {
        valid_sha(expected_head)?;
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
        if !sources.contains(remote) {
            return Err(AppError::c("git.unknownRemote"));
        }
        return push_tag(root, tag, remote, expected_push);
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
    fn annotated_tags_push_exact_objects_and_reject_conflicts_even_on_the_same_commit() {
        use super::super::{git_remote::push_targets, git_test_repo::TestRepo};
        let remote = TestRepo::new();
        let local = TestRepo::new();
        local.write("a", "base");
        let head = local.commit("base");
        local.git(&["remote", "add", "origin", remote.path()]);
        local.git(&["config", "push.followTags", "true"]);
        let destination = push_targets(local.path(), "origin", None).unwrap();
        let expected = Some(destination.snapshot.as_str());
        // Other Git clients can create distinct tag objects on the same commit.
        local.git(&["tag", "-a", "release/v1", "-m", "Original"]);
        local.git(&["tag", "-a", "private", "-m", "Not selected"]);
        let read = || {
            page(
                local.path(),
                0,
                10,
                "release".into(),
                "local".into(),
                false,
                None,
            )
            .unwrap()
            .tags
            .remove(0)
        };
        let first = read();
        assert_ne!(first.sha, head);
        assert_eq!(first.commit, head);
        let send =
            |tag: &GitTag| tag_action(local.path(), tag, "push", Some("origin"), &head, expected);
        send(&first).unwrap();
        assert_eq!(remote.git(&["tag", "--list"]).trim(), "release/v1");
        let remote_id = || {
            remote
                .git(&["rev-parse", "refs/tags/release/v1"])
                .trim()
                .to_owned()
        };
        assert_eq!(remote_id(), first.sha);
        local.git(&["tag", "-d", "release/v1"]);
        local.git(&["tag", "-a", "release/v1", "-m", "Different"]);
        let other = read();
        assert_ne!(other.sha, first.sha);
        assert_eq!(other.commit, first.commit);
        assert!(send(&other).is_err());
        let preview = tag_sync_preview(local.path(), "origin", remote.path(), None).unwrap();
        assert_eq!(preview.updated, 1);
        assert!(delete_tags(local.path(), std::slice::from_ref(&other), true).is_err());
        assert_eq!(remote_id(), first.sha);
        assert_eq!(read().sha, other.sha);
        let second = TestRepo::new();
        local.git(&["remote", "set-url", "--push", "origin", second.path()]);
        assert!(create_tag(
            local.path(),
            "stale",
            &head,
            Some("origin"),
            &head,
            expected
        )
        .is_err());
        assert!(send(&other).is_err());
        assert!(second.git(&["tag", "--list"]).is_empty());
    }
    #[test]
    fn local_symbolic_tag_deletion_does_not_delete_its_target() {
        use super::super::git_test_repo::TestRepo;
        let repo = TestRepo::new();
        repo.write("file", "base");
        let head = repo.commit("base");
        repo.git(&["branch", "protected", &head]);
        repo.git(&["symbolic-ref", "refs/tags/alias", "refs/heads/protected"]);
        let tags = page(repo.path(), 0, 10, "".into(), "local".into(), false, None)
            .unwrap()
            .tags;
        assert_eq!(tags.len(), 1);
        delete_tags(repo.path(), &tags, false).unwrap();
        assert_eq!(
            repo.git(&["rev-parse", "refs/heads/protected"]).trim(),
            head
        );
        assert!(repo.git(&["tag", "--list"]).trim().is_empty());
    }
    #[test]
    fn tag_delete_cannot_fan_out_to_unselected_push_servers() {
        use super::super::git_test_repo::TestRepo;
        let repo = TestRepo::new();
        let origin = TestRepo::new();
        let mirror = TestRepo::new();
        repo.write("file", "base");
        let head = repo.commit("base");
        repo.git(&["remote", "add", "origin", origin.path()]);
        let tag = create_tag(repo.path(), "release", &head, None, &head, None)
            .unwrap()
            .tag;
        for server in [&origin, &mirror] {
            repo.git(&["push", server.path(), "refs/tags/release"]);
        }
        for url in [mirror.path(), origin.path()] {
            repo.git(&["remote", "set-url", "--add", "--push", "origin", url]);
            let err = delete_tags(repo.path(), std::slice::from_ref(&tag), true).unwrap_err();
            assert_eq!(err.code, "git.tagDeleteDestinations");
            for server in [&repo, &origin, &mirror] {
                assert_eq!(
                    server.git(&["rev-parse", "refs/tags/release"]).trim(),
                    tag.sha
                );
            }
        }
        delete_tags(repo.path(), &[tag], false).unwrap();
    }
    #[test]
    fn tag_sync_mirrors_selected_remote_tags_without_changing_remote_or_branches() {
        use super::super::git_test_repo::TestRepo;
        let remote = TestRepo::new();
        remote.write("base", "remote base");
        let remote_head = remote.commit("remote base");
        remote.git(&["tag", "remote-only", &remote_head]);
        remote.git(&["tag", "-a", "same", "-m", "remote tag", &remote_head]);
        let remote_tags_before = remote.git(&[
            "for-each-ref",
            "--format=%(refname) %(objectname)",
            "refs/tags/",
        ]);
        let remote_head_before = remote.git(&["rev-parse", "HEAD"]);

        let local = TestRepo::new();
        local.write("base", "local base");
        let local_head = local.commit("local base");
        local.git(&["remote", "add", "origin", remote.path()]);
        local.git(&["tag", "local-only", &local_head]);
        local.git(&["tag", "same", &local_head]);
        let local_branch_before = local.git(&[
            "for-each-ref",
            "--format=%(refname) %(objectname)",
            "refs/heads/",
        ]);

        let preview = tag_sync_preview(local.path(), "origin", remote.path(), None).unwrap();
        assert_eq!(preview.added, 1);
        assert_eq!(preview.updated, 1);
        assert_eq!(preview.removed, 1);
        assert!(preview
            .changes
            .iter()
            .any(|change| { change.name == "same" && change.action == "updated" }));

        sync_tags(local.path(), "origin", remote.path(), &preview.fingerprint).unwrap();
        let local_tags_after = local.git(&[
            "for-each-ref",
            "--format=%(refname) %(objectname)",
            "refs/tags/",
        ]);
        assert_eq!(local_tags_after, remote_tags_before);
        assert_eq!(
            local.git(&[
                "for-each-ref",
                "--format=%(refname) %(objectname)",
                "refs/heads/"
            ]),
            local_branch_before
        );
        assert_eq!(remote.git(&["rev-parse", "HEAD"]), remote_head_before);
        assert_eq!(
            remote.git(&[
                "for-each-ref",
                "--format=%(refname) %(objectname)",
                "refs/tags/",
            ]),
            remote_tags_before
        );
        assert_eq!(
            local.git(&["rev-parse", "refs/tags/same"]).trim(),
            remote.git(&["rev-parse", "refs/tags/same"]).trim()
        );
        assert_ne!(local_head, remote_head);
    }

    #[test]
    fn tag_sync_preview_keeps_every_omitted_name_and_rejects_a_changed_remote_url() {
        use super::super::git_test_repo::TestRepo;
        let remote = TestRepo::new();
        remote.write("base", "base");
        let head = remote.commit("base");
        for index in 0..101 {
            remote.git(&["tag", &format!("tag-{index:03}"), &head]);
        }
        let local = TestRepo::new();
        local.write("base", "base");
        local.commit("base");
        local.git(&["remote", "add", "origin", remote.path()]);

        let preview = tag_sync_preview(local.path(), "origin", remote.path(), None).unwrap();
        assert_eq!(preview.added, 101);
        assert_eq!(preview.changes.len(), 100);
        assert_eq!(preview.omitted.len(), 1);
        assert_eq!(preview.omitted[0].name, "tag-100");
        assert!(tag_sync_preview(local.path(), "origin", "/changed/remote", None).is_err());
    }

    #[test]
    fn tag_sync_refuses_to_apply_a_stale_preview() {
        use super::super::git_test_repo::TestRepo;
        let remote = TestRepo::new();
        remote.write("base", "base");
        let head = remote.commit("base");
        remote.git(&["tag", "remote-only", &head]);

        let local = TestRepo::new();
        local.write("base", "base");
        let local_head = local.commit("base");
        local.git(&["remote", "add", "origin", remote.path()]);
        let preview = tag_sync_preview(local.path(), "origin", remote.path(), None).unwrap();
        local.git(&["tag", "created-after-preview", &local_head]);

        assert!(sync_tags(local.path(), "origin", remote.path(), &preview.fingerprint).is_err());
        assert_eq!(
            local
                .git(&["rev-parse", "refs/tags/created-after-preview"])
                .trim(),
            local_head
        );
        assert!(local
            .git(&[
                "for-each-ref",
                "--format=%(refname)",
                "refs/tags/remote-only"
            ])
            .is_empty());
    }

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
    fn nested_tag_sources_are_unique_across_pages_and_protected_during_deletion() {
        use super::super::git_test_repo::TestRepo;
        let local = TestRepo::new();
        local.write("a", "base");
        let sha = local.commit("base");
        let parent = TestRepo::new();
        let child = TestRepo::new();
        local.git(&["remote", "add", "team", parent.path()]);
        local.configure_legacy_remote("team/fork", child.path());
        // Both servers have a tag at the same SHA. The parent tag's spelling collides
        // with the child's cache path, so neither the SHA nor the prefix suffices.
        local.git(&["push", "team", "HEAD:refs/tags/fork/v1"]);
        local.git(&["push", "team/fork", "HEAD:refs/tags/v1"]);
        for path in ["team/fork/v1", "team/forked/v2", "team/other"] {
            local.git(&[
                "update-ref",
                &format!("refs/gitgt/remote-tags/{path}"),
                &sha,
            ]);
        }
        let read = |offset, search: &str| {
            page(
                local.path(),
                offset,
                1,
                search.into(),
                "remote".into(),
                false,
                None,
            )
            .unwrap()
        };
        let expected = [
            ("team", "forked/v2"),
            ("team", "other"),
            ("team/fork", "v1"),
        ];
        for (offset, (source, name)) in expected.into_iter().enumerate() {
            let result = read(offset, "");
            assert_eq!(result.tags.len(), 1);
            assert_eq!(result.tags[0].remote.as_deref(), Some(source));
            assert_eq!(result.tags[0].name, name);
            assert_eq!(result.has_more, offset + 1 < expected.len());
        }
        assert!(!read(0, "forked").has_more);
        let mut result = read(0, "v1");
        assert!(!result.has_more);
        let nested = result.tags.remove(0);
        let mut stale = nested.clone();
        stale.name = "fork/v1".into();
        stale.remote = Some("team".into());
        assert!(tag_action(local.path(), &stale, "checkout", None, &sha, None).is_err());
        assert!(delete_tags(local.path(), &[stale], true).is_err());
        assert_eq!(parent.git(&["rev-parse", "refs/tags/fork/v1"]).trim(), sha);
        local.git(&["tag", "fork/v1"]);
        let local_tags = page(local.path(), 0, 5, "".into(), "local".into(), false, None).unwrap();
        delete_tags(local.path(), &local_tags.tags, true).unwrap();
        assert!(parent.git(&["tag", "--list"]).trim().is_empty());
        assert_eq!(child.git(&["rev-parse", "refs/tags/v1"]).trim(), sha);
        assert_eq!(read(0, "v1").tags[0].remote.as_deref(), Some("team/fork"));
        delete_tags(local.path(), &[nested], true).unwrap();
        assert!(read(0, "v1").tags.is_empty());
        assert!(child.git(&["tag", "--list"]).trim().is_empty());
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
        tag_action(repo.path(), &remote, "checkout", None, &head, None).unwrap();
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), first);

        repo.git(&["switch", "main"]);
        repo.git(&[
            "update-ref",
            "refs/gitgt/remote-tags/origin/remote-release",
            &head,
        ]);
        assert!(delete_tags(repo.path(), std::slice::from_ref(&remote), true).is_err());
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
        let created = create_tag(repo.path(), "release", &base[..8], None, &base, None).unwrap();
        assert_eq!(created.tag.sha, base);
        assert!(created.push_error.is_none());
        let pushed = create_tag(
            repo.path(),
            "remote-release",
            &base,
            Some("origin"),
            &base,
            Some(
                &super::super::git_remote::push_targets(repo.path(), "origin", None)
                    .unwrap()
                    .snapshot,
            ),
        )
        .unwrap();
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
        let partial = create_tag(
            repo.path(),
            "local-retained",
            &base,
            Some("origin"),
            &base,
            Some(
                &super::super::git_remote::push_targets(repo.path(), "origin", None)
                    .unwrap()
                    .snapshot,
            ),
        )
        .unwrap();
        assert!(partial.push_error.is_some());
        assert_eq!(
            repo.git(&["rev-parse", "refs/tags/local-retained"]).trim(),
            base
        );
        assert!(create_tag(repo.path(), "invalid tag", &base, None, &base, None).is_err());
    }
}
