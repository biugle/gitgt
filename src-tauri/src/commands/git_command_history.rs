//! Per-repository, bounded history of Git process commands and results.
use crate::{
    error::{AppError, AppResult},
    paths,
    state::AppState,
};
use parking_lot::{Condvar, Mutex};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    cell::Cell,
    collections::{HashMap, VecDeque},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
    sync::{Arc, OnceLock},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager, State, Window};

const OUTPUT_TRUNCATED: &str = "\n[output truncated]";
fn limits() -> &'static super::git_graph::CommandHistoryLimits {
    &super::git_graph::limits().command_history
}
pub fn capture_limit() -> usize {
    limits().output_bytes
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GitCommandRecord {
    pub id: String,
    pub started_at: u64,
    pub command: String,
    pub operation_type: String,
    pub stdout: String,
    pub stderr: String,
    /// running | success | failure | cancelled | interrupted
    pub status: String,
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub result: String,
}

#[derive(Clone)]
struct PendingWrite {
    key: String,
    path: PathBuf,
    bytes: Vec<u8>,
}

#[derive(Default)]
struct Cache {
    histories: HashMap<String, Vec<GitCommandRecord>>,
    order: VecDeque<String>,
}

struct WriterQueue {
    pending: Mutex<VecDeque<PendingWrite>>,
    ready: Condvar,
    space: Condvar,
}

struct Store {
    app: tauri::AppHandle,
    directory: PathBuf,
    cache: Mutex<Cache>,
    writer: Option<Arc<WriterQueue>>,
}

static STORE: OnceLock<Option<Arc<Store>>> = OnceLock::new();
thread_local! {
    static SUPPRESSION_DEPTH: Cell<usize> = const { Cell::new(0) };
}

pub struct SuppressCommandHistory;

pub fn suppress() -> SuppressCommandHistory {
    SUPPRESSION_DEPTH.with(|depth| depth.set(depth.get().saturating_add(1)));
    SuppressCommandHistory
}

impl Drop for SuppressCommandHistory {
    fn drop(&mut self) {
        SUPPRESSION_DEPTH.with(|depth| depth.set(depth.get().saturating_sub(1)));
    }
}

fn is_suppressed() -> bool {
    SUPPRESSION_DEPTH.with(|depth| depth.get() > 0)
}

pub fn initialize(app: &tauri::AppHandle) {
    let directory = app
        .path()
        .app_config_dir()
        .ok()
        .map(|path| path.join("git-command-history"));
    let Some(directory) = directory else {
        let _ = STORE.set(None);
        return;
    };
    let writer = Arc::new(WriterQueue {
        pending: Mutex::new(VecDeque::new()),
        ready: Condvar::new(),
        space: Condvar::new(),
    });
    let worker = writer.clone();
    let started = thread::Builder::new()
        .name("git-command-history-writer".into())
        .spawn(move || loop {
            let write = {
                let mut queue = worker.pending.lock();
                while queue.is_empty() {
                    worker.ready.wait(&mut queue);
                }
                let write = queue.pop_front();
                worker.space.notify_all();
                write
            };
            let Some(write) = write else { continue };
            if let Some(parent) = write.path.parent() {
                if std::fs::create_dir_all(parent).is_err() {
                    continue;
                }
            }
            let _ = paths::write_atomic(&write.path, &write.bytes);
        })
        .is_ok();
    let store = Arc::new(Store {
        app: app.clone(),
        directory,
        cache: Mutex::new(Cache::default()),
        writer: started.then_some(writer),
    });
    let _ = STORE.set(Some(store));
}

pub struct CommandRecorder {
    root: String,
    record: GitCommandRecord,
    started: Instant,
    completed: bool,
}

pub fn start_command(root: &str, command: &Command) -> Option<CommandRecorder> {
    let operation_type = command_history_operation(command)?;
    start_record(root, command_display(command), operation_type)
}

fn command_history_operation(command: &Command) -> Option<&'static str> {
    if is_suppressed() {
        None
    } else {
        operation_type(command)
    }
}

fn operation_type(command: &Command) -> Option<&'static str> {
    let mut args = command
        .get_args()
        .map(|arg| arg.to_string_lossy().into_owned())
        .peekable();
    let mut rest = Vec::new();
    while let Some(arg) = args.next() {
        if matches!(
            arg.as_str(),
            "-c" | "-C"
                | "--git-dir"
                | "--work-tree"
                | "--namespace"
                | "--super-prefix"
                | "--exec-path"
                | "--config-env"
        ) {
            let _ = args.next();
            continue;
        }
        if ["-c", "-C"]
            .iter()
            .any(|prefix| arg.starts_with(prefix) && arg.len() > prefix.len())
            || [
                "--git-dir=",
                "--work-tree=",
                "--namespace=",
                "--super-prefix=",
                "--exec-path=",
                "--config-env=",
            ]
            .iter()
            .any(|prefix| arg.starts_with(prefix))
            || matches!(
                arg.as_str(),
                "--no-optional-locks"
                    | "--no-pager"
                    | "--paginate"
                    | "--no-replace-objects"
                    | "--bare"
                    | "--literal-pathspecs"
                    | "--glob-pathspecs"
                    | "--noglob-pathspecs"
                    | "--icase-pathspecs"
            )
        {
            continue;
        }
        rest.push(arg);
        rest.extend(args);
        break;
    }
    let (subcommand, args) = rest.split_first()?;
    match subcommand.as_str() {
        "fetch" => Some("fetch"),
        "pull" => Some("pull"),
        "push" => Some("push"),
        "clone" => Some("clone"),
        "init" => Some("init"),
        "commit" => Some("commit"),
        "add" => Some("add"),
        "rm" => Some("rm"),
        "mv" => Some("mv"),
        "clean" => Some("clean"),
        "checkout" => Some("checkout"),
        "switch" => Some("switch"),
        "merge" => Some("merge"),
        "rebase" => Some("rebase"),
        "cherry-pick" => Some("cherry-pick"),
        "revert" => Some("revert"),
        "reset" => Some("reset"),
        "restore" => Some("restore"),
        "am" => Some("am"),
        "update-index" => Some("stage"),
        "worktree" if worktree_changes(args) => Some("worktree"),
        "submodule" if submodule_changes(args) => Some("submodule"),
        "lfs" if lfs_changes(args) => Some("lfs"),
        "branch" if branch_changes(args) => Some("branch"),
        "tag" if tag_changes(args) => Some("tag"),
        "stash" if stash_changes(args) => Some("stash"),
        "remote" if remote_changes(args) => Some("remote"),
        "config" if config_changes(args) => Some("config"),
        _ => None,
    }
}

fn branch_changes(args: &[String]) -> bool {
    if args.iter().any(|arg| {
        matches!(
            arg.as_str(),
            "-a" | "--all"
                | "-r"
                | "--remotes"
                | "-l"
                | "--list"
                | "--show-current"
                | "--contains"
                | "--no-contains"
                | "--merged"
                | "--no-merged"
                | "--points-at"
                | "--format"
                | "--sort"
        )
    }) {
        return false;
    }
    !args.is_empty()
}

fn tag_changes(args: &[String]) -> bool {
    if args.iter().any(|arg| {
        matches!(
            arg.as_str(),
            "-l" | "--list"
                | "--contains"
                | "--no-contains"
                | "--merged"
                | "--no-merged"
                | "--points-at"
                | "--format"
                | "--sort"
        )
    }) {
        return false;
    }
    !args.is_empty()
}

fn stash_changes(args: &[String]) -> bool {
    !args
        .iter()
        .any(|arg| matches!(arg.as_str(), "--help" | "-h" | "list" | "show"))
        && args
            .iter()
            .find(|arg| !arg.starts_with('-'))
            .is_none_or(|action| {
                matches!(
                    action.as_str(),
                    "push" | "save" | "apply" | "pop" | "drop" | "clear" | "store"
                )
            })
}

fn remote_changes(args: &[String]) -> bool {
    args.first().is_some_and(|action| {
        matches!(
            action.as_str(),
            "add" | "remove" | "rm" | "rename" | "set-url" | "set-head" | "prune" | "update"
        )
    })
}

fn worktree_changes(args: &[String]) -> bool {
    args.first().is_some_and(|action| {
        matches!(
            action.as_str(),
            "add" | "remove" | "move" | "prune" | "lock" | "unlock" | "repair"
        )
    })
}

fn submodule_changes(args: &[String]) -> bool {
    args.first().is_some_and(|action| {
        matches!(
            action.as_str(),
            "add"
                | "deinit"
                | "update"
                | "sync"
                | "move"
                | "set-branch"
                | "set-url"
                | "absorbgitdirs"
        )
    })
}

fn lfs_changes(args: &[String]) -> bool {
    args.first().is_some_and(|action| {
        matches!(
            action.as_str(),
            "install"
                | "uninstall"
                | "track"
                | "untrack"
                | "pull"
                | "fetch"
                | "push"
                | "checkout"
                | "prune"
                | "migrate"
                | "locks"
                | "unlock"
        )
    })
}

fn config_changes(args: &[String]) -> bool {
    if args.iter().any(|arg| {
        matches!(
            arg.as_str(),
            "--add"
                | "--unset"
                | "--unset-all"
                | "--replace-all"
                | "--remove-section"
                | "--rename-section"
                | "--edit"
        )
    }) {
        return true;
    }
    if args.iter().any(|arg| {
        matches!(
            arg.as_str(),
            "--get"
                | "--get-all"
                | "--get-regexp"
                | "--get-urlmatch"
                | "--list"
                | "-l"
                | "--name-only"
                | "--show-origin"
                | "--show-scope"
        )
    }) {
        return false;
    }
    args.iter().filter(|arg| !arg.starts_with('-')).count() >= 2
}

fn command_display(command: &Command) -> String {
    let program = command.get_program().to_string_lossy();
    let mut args = Vec::new();
    let mut redact_next = false;
    for arg in command.get_args() {
        let arg = arg.to_string_lossy();
        if redact_next {
            args.push("[redacted]".to_owned());
            redact_next = false;
            continue;
        }
        let lower = arg.to_ascii_lowercase();
        if is_sensitive_option(&lower) {
            if arg.contains('=') {
                args.push(format!(
                    "{}=[redacted]",
                    arg.split('=').next().unwrap_or("")
                ));
            } else {
                redact_next = true;
                args.push(arg.into_owned());
            }
        } else {
            args.push(sanitize_text(&arg));
        }
    }
    let command = std::iter::once(quote_arg(&sanitize_text(&program)))
        .chain(args.iter().map(|arg| quote_arg(arg)))
        .collect::<Vec<_>>()
        .join(" ");
    command
}

pub fn start_text(root: &str, command: impl Into<String>) -> Option<CommandRecorder> {
    start_record(root, command, "action")
}

fn start_record(
    root: &str,
    command: impl Into<String>,
    operation_type: &str,
) -> Option<CommandRecorder> {
    if root.is_empty() {
        return None;
    }
    let store = STORE.get()?.as_ref()?.clone();
    let started = Instant::now();
    let command = command.into();
    let record = GitCommandRecord {
        id: uuid::Uuid::new_v4().to_string(),
        started_at: now_ms(),
        command: bounded_text(command, limits().command_bytes),
        operation_type: operation_type.to_owned(),
        status: "running".into(),
        ..GitCommandRecord::default()
    };
    // Persist the running row first so an application exit or process interruption can be
    // recovered as `interrupted` on the next read. A quick completion coalesces this write.
    store.update(root, record.clone(), true);
    store.emit(root, &record);
    Some(CommandRecorder {
        root: root.to_owned(),
        record,
        started,
        completed: false,
    })
}

impl CommandRecorder {
    pub fn finish(
        mut self,
        success: bool,
        exit_code: Option<i32>,
        stdout: &[u8],
        stderr: &[u8],
        result: Option<&str>,
    ) {
        self.record.status = if success {
            "success"
        } else if result.is_some_and(|value| value == "git.readCancelled") {
            "cancelled"
        } else {
            "failure"
        }
        .into();
        self.record.exit_code = exit_code;
        self.record.duration_ms = self.started.elapsed().as_millis().min(u64::MAX as u128) as u64;
        self.record.stdout = bounded_text(
            &strip_ansi(&String::from_utf8_lossy(stdout)),
            limits().output_bytes,
        );
        self.record.stderr = bounded_text(
            &strip_ansi(&String::from_utf8_lossy(stderr)),
            limits().output_bytes,
        );
        self.record.result = result
            .map(sanitize_text)
            .filter(|value| !value.is_empty())
            .or_else(|| {
                (!success).then(|| {
                    exit_code.map_or_else(
                        || "Git process failed".to_owned(),
                        |code| format!("Git exited with code {code}"),
                    )
                })
            })
            .unwrap_or_default();
        if !self.record.result.is_empty() {
            self.record.result = bounded_text(&self.record.result, limits().output_bytes);
        }
        if let Some(store) = STORE.get().and_then(Option::as_ref) {
            store.update(&self.root, self.record.clone(), true);
            store.emit(&self.root, &self.record);
        }
        self.completed = true;
    }

    pub fn fail(self, detail: impl AsRef<str>) {
        let detail = detail.as_ref();
        self.finish(false, None, &[], detail.as_bytes(), Some(detail));
    }
}

impl Drop for CommandRecorder {
    fn drop(&mut self) {
        if self.completed {
            return;
        }
        self.record.status = "failure".into();
        self.record.duration_ms = self.started.elapsed().as_millis().min(u64::MAX as u128) as u64;
        self.record.result = "Git process ended before a result was recorded".into();
        if let Some(store) = STORE.get().and_then(Option::as_ref) {
            store.update(&self.root, self.record.clone(), true);
            store.emit(&self.root, &self.record);
        }
    }
}

#[tauri::command]
pub fn git_command_history(
    state: State<'_, AppState>,
    window: Window,
    root: String,
) -> AppResult<Vec<GitCommandRecord>> {
    let root = state.authorize_window(window.label(), &root)?;
    super::git::require_work_repo(&root.to_string_lossy())?;
    let store = STORE
        .get()
        .and_then(Option::as_ref)
        .ok_or_else(|| AppError::c("git.commandHistoryUnavailable"))?;
    store.read(&root)
}

impl Store {
    fn history_path(&self, root: &Path) -> (String, PathBuf) {
        let key = root_key(root);
        let path = self.directory.join(format!("{key}.json"));
        (key, path)
    }

    fn read(&self, root: &Path) -> AppResult<Vec<GitCommandRecord>> {
        let (key, path) = self.history_path(root);
        let mut cache = self.cache.lock();
        self.load_cached(&mut cache, &key, &path)?;
        Ok(cache.histories.get(&key).cloned().unwrap_or_default())
    }

    fn update(&self, root: &str, record: GitCommandRecord, persist: bool) {
        let path_root = Path::new(root);
        let (key, path) = self.history_path(path_root);
        let snapshot = {
            let mut cache = self.cache.lock();
            if self.load_cached(&mut cache, &key, &path).is_err() {
                // A damaged history file must never be replaced by an empty snapshot.
                return;
            }
            let records = cache.histories.entry(key.clone()).or_default();
            upsert_record(records, record);
            touch_cache(&mut cache, &key);
            if !persist {
                return;
            }
            match serde_json::to_vec(cache.histories.get(&key).unwrap_or(&Vec::new())) {
                Ok(bytes) => Some(bytes),
                Err(_) => None,
            }
        };
        if let Some(bytes) = snapshot {
            self.persist(key, path, bytes);
        }
    }

    fn load_cached(&self, cache: &mut Cache, key: &str, path: &Path) -> AppResult<()> {
        if cache.histories.contains_key(key) {
            touch_cache(cache, key);
            return Ok(());
        }
        let records = match read_history(path) {
            Ok(records) => records,
            Err(error) => return Err(error),
        };
        cache.histories.insert(key.to_owned(), records);
        touch_cache(cache, key);
        while cache.histories.len() > limits().memory_projects {
            if let Some(oldest) = cache.order.pop_front() {
                cache.histories.remove(&oldest);
            } else {
                break;
            }
        }
        Ok(())
    }

    fn persist(&self, key: String, path: PathBuf, bytes: Vec<u8>) {
        if let Some(writer) = &self.writer {
            let mut pending = writer.pending.lock();
            if let Some(existing) = pending.iter_mut().find(|item| item.key == key) {
                *existing = PendingWrite { key, path, bytes };
            } else {
                while pending.len() >= limits().pending_writes {
                    writer.space.wait(&mut pending);
                }
                pending.push_back(PendingWrite { key, path, bytes });
            }
            writer.ready.notify_one();
        } else {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = paths::write_atomic(&path, &bytes);
        }
    }

    fn emit(&self, root: &str, record: &GitCommandRecord) {
        let _ = self.app.emit(
            "git-command-history:changed",
            HistoryChanged {
                root: root.to_owned(),
                record: record.clone(),
            },
        );
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HistoryChanged {
    root: String,
    record: GitCommandRecord,
}

fn read_history(path: &Path) -> AppResult<Vec<GitCommandRecord>> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(AppError::from(error)),
    };
    let mut bytes = Vec::new();
    file.take(limits().storage_bytes + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > limits().storage_bytes {
        return Err(AppError::c("git.commandHistoryReadFailed"));
    }
    let mut records: Vec<GitCommandRecord> =
        serde_json::from_slice(&bytes).map_err(|_| AppError::c("git.commandHistoryReadFailed"))?;
    records.truncate(limits().max_entries);
    records.retain(|record| !record.id.is_empty() && !record.command.is_empty());
    for record in &mut records {
        record.command = bounded_text(std::mem::take(&mut record.command), limits().command_bytes);
        record.stdout = bounded_text(std::mem::take(&mut record.stdout), limits().output_bytes);
        record.stderr = bounded_text(std::mem::take(&mut record.stderr), limits().output_bytes);
        record.result = bounded_text(std::mem::take(&mut record.result), limits().output_bytes);
        if record.status == "running" {
            record.status = "interrupted".into();
            record.result = "Command did not finish before the previous app session ended".into();
        }
    }
    Ok(records)
}

fn root_key(root: &Path) -> String {
    format!("{:x}", Sha256::digest(root.to_string_lossy().as_bytes()))
}

fn touch_cache(cache: &mut Cache, key: &str) {
    cache.order.retain(|old| old != key);
    cache.order.push_back(key.to_owned());
}

fn upsert_record(records: &mut Vec<GitCommandRecord>, record: GitCommandRecord) {
    if let Some(existing) = records.iter_mut().find(|item| item.id == record.id) {
        *existing = record;
    } else if records
        .last()
        .is_none_or(|latest| latest.started_at <= record.started_at)
        || records.len() < limits().max_entries
    {
        records.push(record);
    }
    records.sort_by_key(|item| item.started_at);
    if records.len() > limits().max_entries {
        records.drain(..records.len() - limits().max_entries);
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_millis()
        .min(u64::MAX as u128) as u64
}

fn is_sensitive_option(value: &str) -> bool {
    if !value.starts_with('-') && !value.contains('=') {
        return false;
    }
    let key = value
        .split('=')
        .next()
        .unwrap_or(value)
        .trim_start_matches('-');
    [
        "password",
        "token",
        "secret",
        "extraheader",
        "authorization",
        "private-key",
    ]
    .iter()
    .any(|needle| key.contains(needle))
}

fn quote_arg(value: &str) -> String {
    if value
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || "_./:=@+-".contains(ch))
    {
        value.to_owned()
    } else {
        format!("'{}'", value.replace('\'', "'\\''"))
    }
}

fn bounded_text(value: impl AsRef<str>, max_bytes: usize) -> String {
    let value = sanitize_text(value.as_ref());
    if value.len() <= max_bytes {
        return value;
    }
    let marker = OUTPUT_TRUNCATED;
    let end = max_bytes.saturating_sub(marker.len());
    let mut boundary = end.min(value.len());
    while !value.is_char_boundary(boundary) {
        boundary = boundary.saturating_sub(1);
    }
    format!("{}{}", &value[..boundary], marker)
}

fn sanitize_text(value: &str) -> String {
    let mut lines = Vec::new();
    for line in value.lines() {
        let line = line
            .chars()
            .filter(|ch| !ch.is_control() || *ch == '\t')
            .collect::<String>();
        let lower = line.to_ascii_lowercase();
        if [
            "authorization:",
            "proxy-authorization:",
            "cookie:",
            "set-cookie:",
        ]
        .iter()
        .any(|key| lower.trim_start().starts_with(key))
        {
            if let Some((key, _)) = line.split_once(':') {
                lines.push(format!("{key}: [redacted]"));
                continue;
            }
        }
        lines.push(redact_url_user_info(&line));
    }
    lines.join("\n")
}

fn redact_url_user_info(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    let mut cursor = 0;
    while let Some(relative) = value[cursor..].find("://") {
        let scheme_end = cursor + relative + 3;
        output.push_str(&value[cursor..scheme_end]);
        let authority_end = value[scheme_end..]
            .find(|ch: char| ch.is_whitespace() || matches!(ch, '/' | '?' | '#' | '\'' | '"'))
            .map(|offset| scheme_end + offset)
            .unwrap_or(value.len());
        let authority = &value[scheme_end..authority_end];
        if let Some(at) = authority.rfind('@') {
            output.push_str("[redacted]@");
            output.push_str(&authority[at + 1..]);
        } else {
            output.push_str(authority);
        }
        cursor = authority_end;
        if cursor == value.len() {
            return output;
        }
    }
    output.push_str(&value[cursor..]);
    output
}

fn strip_ansi(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    let mut chars = value.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch != '\u{1b}' {
            output.push(ch);
            continue;
        }
        match chars.next() {
            Some('[') => {
                for next in chars.by_ref() {
                    if ('@'..='~').contains(&next) {
                        break;
                    }
                }
            }
            Some(']') => {
                while let Some(next) = chars.next() {
                    if next == '\u{7}' {
                        break;
                    }
                    if next == '\u{1b}' && chars.next() == Some('\\') {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(index: usize) -> GitCommandRecord {
        GitCommandRecord {
            id: index.to_string(),
            started_at: index as u64,
            command: format!("git status {index}"),
            operation_type: String::new(),
            status: "success".into(),
            ..GitCommandRecord::default()
        }
    }

    #[test]
    fn retains_the_latest_thirty_commands_in_start_order() {
        let mut records = Vec::new();
        for index in 0..250 {
            upsert_record(&mut records, record(index));
        }
        assert_eq!(records.len(), limits().max_entries);
        assert_eq!(records.first().map(|item| item.id.as_str()), Some("220"));
        assert_eq!(records.last().map(|item| item.id.as_str()), Some("249"));
    }

    #[test]
    fn completion_updates_its_running_record_without_changing_order() {
        let mut records = vec![
            record(1),
            GitCommandRecord {
                status: "running".into(),
                ..record(2)
            },
        ];
        let mut completed = records[1].clone();
        completed.status = "failure".into();
        completed.exit_code = Some(1);
        upsert_record(&mut records, completed);
        assert_eq!(records.len(), 2);
        assert_eq!(records[1].status, "failure");
        assert_eq!(records[1].exit_code, Some(1));
    }

    #[test]
    fn repository_paths_have_separate_stable_keys() {
        assert_eq!(
            root_key(Path::new("/repos/one")),
            root_key(Path::new("/repos/one"))
        );
        assert_ne!(
            root_key(Path::new("/repos/one")),
            root_key(Path::new("/repos/two"))
        );
    }

    #[test]
    fn command_and_process_text_redact_credentials_and_authorization_headers() {
        let text = sanitize_text(
            "fetch https://user:secret@example.invalid/repo\nAuthorization: Bearer abc123\n",
        );
        assert_eq!(
            text,
            "fetch https://[redacted]@example.invalid/repo\nAuthorization: [redacted]"
        );
        assert!(!text.contains("secret"));
        assert!(!text.contains("abc123"));
    }

    #[test]
    fn oversized_utf8_output_is_capped_at_a_character_boundary() {
        let text = bounded_text("中文🙂".repeat(100), 40);
        assert!(text.len() <= 40);
        assert!(text.is_char_boundary(text.len()));
        assert!(text.ends_with(OUTPUT_TRUNCATED));
    }

    #[test]
    fn command_display_quotes_paths_and_hides_secret_arguments() {
        let mut command = Command::new("git");
        command
            .arg("-C")
            .arg("/repos/My Project")
            .arg("-c")
            .arg("http.extraHeader=Authorization: Bearer supersecret")
            .arg("fetch")
            .arg("https://user:password@example.invalid/repo");
        let displayed = command_display(&command);
        assert!(displayed.contains("'/repos/My Project'"));
        assert!(displayed.contains("http.extraHeader=[redacted]"));
        assert!(displayed.contains("https://[redacted]@example.invalid/repo"));
        assert!(!displayed.contains("supersecret"));
        assert!(!displayed.contains("password"));
    }

    #[test]
    fn command_history_keeps_user_operations_and_ignores_silent_reads() {
        let cases = [
            (vec!["-c", "color.status=false", "status", "--short"], None),
            (vec!["status", "--porcelain=v2", "-z"], None),
            (vec!["diff", "--cached", "--name-status"], None),
            (vec!["rev-parse", "--show-toplevel"], None),
            (vec!["log", "--format=%H", "-n", "100"], None),
            (vec!["for-each-ref", "--format=%(refname)"], None),
            (vec!["config", "--global", "user.name"], None),
            (vec!["branch", "--list", "feature/*"], None),
            (vec!["tag", "--list"], None),
            (vec!["worktree", "list", "--porcelain"], None),
            (vec!["submodule", "status", "--recursive"], None),
            (vec!["lfs", "status"], None),
            (vec!["pull", "--rebase", "origin", "main"], Some("pull")),
            (vec!["push", "-v", "origin", "HEAD"], Some("push")),
            (vec!["fetch", "origin"], Some("fetch")),
            (vec!["branch", "-D", "old"], Some("branch")),
            (vec!["tag", "--delete", "v1"], Some("tag")),
            (
                vec!["config", "--global", "user.name", "Alice"],
                Some("config"),
            ),
            (vec!["stash", "push", "--keep-index"], Some("stash")),
            (
                vec!["worktree", "add", "../tree", "topic"],
                Some("worktree"),
            ),
            (vec!["submodule", "update", "--init"], Some("submodule")),
        ];

        for (args, expected) in cases {
            let mut command = Command::new("git");
            command.args(args.iter().copied());
            assert_eq!(operation_type(&command), expected, "git {:?}", args);
        }
    }

    #[test]
    fn quiet_background_fetch_suppression_is_scoped_and_nestable() {
        let mut command = Command::new("git");
        command.args(["fetch", "origin"]);
        assert_eq!(command_history_operation(&command), Some("fetch"));
        {
            let _outer = suppress();
            assert_eq!(command_history_operation(&command), None);
            {
                let _inner = suppress();
                assert_eq!(command_history_operation(&command), None);
            }
            assert_eq!(command_history_operation(&command), None);
        }
        assert_eq!(command_history_operation(&command), Some("fetch"));
    }

    #[test]
    fn persisted_running_commands_are_recovered_as_interrupted() {
        let mut interrupted = record(1);
        interrupted.status = "running".into();
        let directory =
            std::env::temp_dir().join(format!("gitgt-command-history-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("history.json");
        std::fs::write(&path, serde_json::to_vec(&[interrupted]).unwrap()).unwrap();

        let loaded = read_history(&path).unwrap();

        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].status, "interrupted");
        assert!(loaded[0].result.contains("previous app session"));
        std::fs::remove_dir_all(directory).unwrap();
    }
}
