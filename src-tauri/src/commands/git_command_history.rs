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
    collections::{HashMap, HashSet, VecDeque},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, OnceLock,
    },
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
    records: Arc<Vec<GitCommandRecord>>,
}

impl PendingWrite {
    fn write(&self) -> std::io::Result<()> {
        let bytes = history_bytes(&self.records)?;
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        paths::write_atomic(&self.path, &bytes)
    }

    fn persist(&self, app: &tauri::AppHandle) {
        if let Err(error) = self.write() {
            let entry = serde_json::json!({
                "time": now_ms().to_string(),
                "kind": "git-command-history-write",
                "reason": error.to_string()
            });
            if let Err(log_error) = crate::error_log::append_error_log(app.clone(), entry) {
                eprintln!("Could not persist Git command history: {error}; logging: {log_error}");
            }
        }
    }
}

fn history_bytes(records: &[GitCommandRecord]) -> std::io::Result<Vec<u8>> {
    let mut bytes = serde_json::to_vec(records)?;
    let budget = limits().storage_bytes as usize;
    if bytes.len() <= budget {
        return Ok(bytes);
    }
    // Escapes can almost double the encoded size. Only shorten older output on disk,
    // retaining the latest transcript and every command, timestamp and result status.
    let mut excess = bytes.len() - budget;
    let mut rows = records.to_vec();
    let mut limit = limits().output_bytes / 2;
    'trim: while limit >= OUTPUT_TRUNCATED.len() {
        for row in rows.iter_mut().take(records.len().saturating_sub(1)) {
            for text in [&mut row.stdout, &mut row.stderr, &mut row.result] {
                if text.len() <= limit {
                    continue;
                }
                let before = serde_json::to_vec(&*text)?.len();
                *text = truncated_text(text, limit);
                excess =
                    excess.saturating_sub(before.saturating_sub(serde_json::to_vec(&*text)?.len()));
                if excess == 0 {
                    break 'trim;
                }
            }
        }
        limit /= 2;
    }
    bytes.clear();
    serde_json::to_writer(&mut bytes, &rows)?;
    if bytes.len() > budget {
        return Err(std::io::Error::other(
            "Command history exceeds storage limit",
        ));
    }
    Ok(bytes)
}

#[derive(Default)]
struct Cache {
    histories: HashMap<String, Arc<Vec<GitCommandRecord>>>,
    order: VecDeque<String>,
    active: HashMap<String, ActiveCommands>,
}

#[derive(Default)]
struct ActiveCommands {
    generation: u64,
    count: usize,
    record_ids: HashSet<String>,
}

impl ActiveCommands {
    fn begin(&mut self, id: &str) -> u64 {
        self.count = self.count.saturating_add(1);
        self.record_ids.insert(id.to_owned());
        self.generation
    }

    fn clear(&mut self) {
        self.generation = self.generation.wrapping_add(1);
        self.record_ids.clear();
    }

    fn finish(&mut self, id: &str, generation: u64) -> bool {
        self.count = self.count.saturating_sub(1);
        generation == self.generation && self.record_ids.remove(id)
    }
}

#[derive(Default)]
struct WriterQueue {
    pending: Mutex<VecDeque<PendingWrite>>,
    ready: Condvar,
    space: Condvar,
}

impl WriterQueue {
    // Producers hold the cache lock until publication. The worker only takes this queue lock
    // and never holds it during serialization or disk I/O.
    fn enqueue(&self, write: PendingWrite) {
        let mut pending = self.pending.lock();
        loop {
            pending.retain(|item| item.key != write.key);
            if pending.len() < limits().pending_writes {
                pending.push_back(write);
                self.ready.notify_one();
                return;
            }
            self.space.wait(&mut pending);
        }
    }

    fn next(&self) -> PendingWrite {
        let mut pending = self.pending.lock();
        loop {
            // Keep even the in-flight snapshot visible to reads after cache eviction.
            if let Some(write) = pending.front() {
                return write.clone();
            }
            self.ready.wait(&mut pending);
        }
    }

    fn complete(&self, write: &PendingWrite) {
        let mut pending = self.pending.lock();
        if pending
            .front()
            .is_some_and(|front| Arc::ptr_eq(&front.records, &write.records))
        {
            pending.pop_front();
            self.space.notify_all();
        }
    }

    fn snapshot(&self, key: &str) -> Option<Arc<Vec<GitCommandRecord>>> {
        self.pending
            .lock()
            .iter()
            .find(|item| item.key == key)
            .map(|item| item.records.clone())
    }

    fn drain_until(&self, deadline: Instant) {
        let mut pending = self.pending.lock();
        while !pending.is_empty() {
            if self.space.wait_until(&mut pending, deadline).timed_out() {
                break;
            }
        }
    }
}

struct Store {
    app: tauri::AppHandle,
    directory: PathBuf,
    cache: Mutex<Cache>,
    writer: Option<Arc<WriterQueue>>,
}

static STORE: OnceLock<Option<Arc<Store>>> = OnceLock::new();
static HISTORY_REVISION: AtomicU64 = AtomicU64::new(0);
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
    let writer = Arc::new(WriterQueue::default());
    let worker = writer.clone();
    let worker_app = app.clone();
    let started = thread::Builder::new()
        .name("git-command-history-writer".into())
        .spawn(move || loop {
            let write = worker.next();
            write.persist(&worker_app);
            worker.complete(&write);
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

pub fn flush_on_exit() {
    if let Some(writer) = STORE
        .get()
        .and_then(Option::as_ref)
        .and_then(|store| store.writer.as_ref())
    {
        writer.drain_until(Instant::now() + Duration::from_secs(1));
    }
}

pub struct CommandRecorder {
    root: String,
    record: GitCommandRecord,
    generation: u64,
    started: Instant,
    completed: bool,
}

/// The validated caller supplies intent when the Git command alone cannot identify it.
pub(super) enum StreamCommand<'a> {
    Automatic(&'a mut Command),
    LocalTagDelete(&'a mut Command),
    Reword(&'a mut Command),
}

impl<'a> From<&'a mut Command> for StreamCommand<'a> {
    fn from(command: &'a mut Command) -> Self {
        Self::Automatic(command)
    }
}

impl<'a> StreamCommand<'a> {
    fn operation(&self) -> Option<&'static str> {
        match self {
            Self::Automatic(command) => command_history_operation(command),
            Self::LocalTagDelete(_) => (!is_suppressed()).then_some("tag"),
            Self::Reword(_) => (!is_suppressed()).then_some("reword"),
        }
    }

    pub(super) fn command_mut(&mut self) -> &mut Command {
        match self {
            Self::Automatic(command) | Self::LocalTagDelete(command) | Self::Reword(command) => {
                command
            }
        }
    }

    pub(super) fn start(self, root: &str) -> (&'a mut Command, Option<CommandRecorder>) {
        let operation = self.operation();
        let (Self::Automatic(command) | Self::LocalTagDelete(command) | Self::Reword(command)) =
            self;
        let log = operation.and_then(|kind| start_record(root, command_display(command), kind));
        (command, log)
    }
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
    let (generation, revision) = store.begin_record(root, record.clone())?;
    store.emit(root, &record, revision);
    Some(CommandRecorder {
        root: root.to_owned(),
        record,
        generation,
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
            strip_ansi(&String::from_utf8_lossy(stdout)),
            limits().output_bytes,
        );
        self.record.stderr = bounded_text(
            strip_ansi(&String::from_utf8_lossy(stderr)),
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
            if let Some(revision) =
                store.finish_record(&self.root, self.record.clone(), self.generation)
            {
                store.emit(&self.root, &self.record, revision);
            }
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
            if let Some(revision) =
                store.finish_record(&self.root, self.record.clone(), self.generation)
            {
                store.emit(&self.root, &self.record, revision);
            }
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

#[tauri::command]
pub fn git_clear_command_history(
    state: State<'_, AppState>,
    window: Window,
    root: String,
) -> AppResult<u64> {
    let root = state.authorize_window(window.label(), &root)?;
    super::git::require_work_repo(&root.to_string_lossy())?;
    let store = STORE
        .get()
        .and_then(Option::as_ref)
        .ok_or_else(|| AppError::c("git.commandHistoryUnavailable"))?;
    let root_text = root.to_string_lossy().into_owned();
    let revision = store.clear_history(&root);
    store.emit_cleared(&root_text, revision);
    Ok(revision)
}

impl Store {
    fn history_path(&self, root: &Path) -> (String, PathBuf) {
        let key = root_key(root);
        let path = self.directory.join(format!("{key}.json"));
        (key, path)
    }

    fn read(&self, root: &Path) -> AppResult<Vec<GitCommandRecord>> {
        let (key, path) = self.history_path(root);
        let records = self
            .cache
            .lock()
            .load(&key, &path, self.writer.as_deref())?
            .clone();
        Ok(records.as_ref().clone())
    }

    fn begin_record(&self, root: &str, record: GitCommandRecord) -> Option<(u64, u64)> {
        let (key, path) = self.history_path(Path::new(root));
        let mut cache = self.cache.lock();
        // Never replace a damaged history file with an incomplete snapshot.
        let records = cache.load(&key, &path, self.writer.as_deref()).ok()?;
        let id = record.id.clone();
        upsert_record(Arc::make_mut(records), record);
        let generation = cache.active.entry(key.clone()).or_default().begin(&id);
        let revision = self.persist_current(&cache, key, path);
        Some((generation, revision))
    }

    fn finish_record(&self, root: &str, record: GitCommandRecord, generation: u64) -> Option<u64> {
        let (key, path) = self.history_path(Path::new(root));
        let mut cache = self.cache.lock();
        let active = cache.active.get_mut(&key)?;
        let accepted = active.finish(&record.id, generation);
        if active.count == 0 {
            cache.active.remove(&key);
        }
        if !accepted {
            return None;
        }
        let records = cache.load(&key, &path, self.writer.as_deref()).ok()?;
        if !upsert_record(Arc::make_mut(records), record) {
            return None;
        }
        Some(self.persist_current(&cache, key, path))
    }

    fn clear_history(&self, root: &Path) -> u64 {
        let (key, path) = self.history_path(root);
        let mut cache = self.cache.lock();
        if let Some(active) = cache.active.get_mut(&key) {
            active.clear();
        }
        cache.histories.insert(key.clone(), Arc::default());
        touch_cache(&mut cache, &key);
        trim_cache(&mut cache);
        self.persist_current(&cache, key, path)
    }

    fn persist_current(&self, cache: &Cache, key: String, path: PathBuf) -> u64 {
        let write = PendingWrite {
            records: cache.histories[&key].clone(),
            key,
            path,
        };
        if let Some(writer) = &self.writer {
            writer.enqueue(write);
        } else {
            write.persist(&self.app);
        }
        next_history_revision()
    }

    fn emit(&self, root: &str, record: &GitCommandRecord, revision: u64) {
        let _ = self.app.emit(
            "git-command-history:changed",
            HistoryChanged {
                root: root.to_owned(),
                record: record.clone(),
                revision,
            },
        );
    }

    fn emit_cleared(&self, root: &str, revision: u64) {
        let _ = self.app.emit(
            "git-command-history:cleared",
            HistoryCleared {
                root: root.to_owned(),
                revision,
            },
        );
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HistoryChanged {
    root: String,
    record: GitCommandRecord,
    revision: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HistoryCleared {
    root: String,
    revision: u64,
}

impl Cache {
    fn load(
        &mut self,
        key: &str,
        path: &Path,
        writer: Option<&WriterQueue>,
    ) -> AppResult<&mut Arc<Vec<GitCommandRecord>>> {
        if !self.histories.contains_key(key) {
            let records = match writer.and_then(|queue| queue.snapshot(key)) {
                Some(snapshot) => snapshot,
                None => Arc::new(read_history(path, self.active.get(key))?),
            };
            self.histories.insert(key.to_owned(), records);
        }
        touch_cache(self, key);
        trim_cache(self);
        Ok(self.histories.get_mut(key).expect("just loaded history"))
    }
}

fn read_history(path: &Path, active: Option<&ActiveCommands>) -> AppResult<Vec<GitCommandRecord>> {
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
        if record.status == "running"
            && !active.is_some_and(|active| active.record_ids.contains(&record.id))
        {
            record.status = "interrupted".into();
            record.result = "Command did not finish before the previous app session ended".into();
        }
    }
    Ok(records)
}

fn root_key(root: &Path) -> String {
    format!("{:x}", Sha256::digest(root.to_string_lossy().as_bytes()))
}

fn next_history_revision() -> u64 {
    HISTORY_REVISION
        .fetch_add(1, Ordering::Relaxed)
        .wrapping_add(1)
}

fn touch_cache(cache: &mut Cache, key: &str) {
    cache.order.retain(|old| old != key);
    cache.order.push_back(key.to_owned());
}

fn trim_cache(cache: &mut Cache) {
    while cache.histories.len() > limits().memory_projects {
        if let Some(oldest) = cache.order.pop_front() {
            cache.histories.remove(&oldest);
        } else {
            break;
        }
    }
}

fn upsert_record(records: &mut Vec<GitCommandRecord>, record: GitCommandRecord) -> bool {
    if let Some(existing) = records.iter_mut().find(|item| item.id == record.id) {
        *existing = record;
        return true;
    } else if records
        .last()
        .is_none_or(|latest| latest.started_at <= record.started_at)
        || records.len() < limits().max_entries
    {
        records.push(record);
    } else {
        return false;
    }
    records.sort_by_key(|item| item.started_at);
    if records.len() > limits().max_entries {
        records.drain(..records.len() - limits().max_entries);
    }
    true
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
    truncated_text(&value, max_bytes)
}

fn truncated_text(value: &str, max_bytes: usize) -> String {
    let marker = OUTPUT_TRUNCATED;
    let end = max_bytes.saturating_sub(marker.len());
    format!("{}{}", crate::text::prefix(value, end), marker)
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

pub(super) fn strip_ansi(value: &str) -> String {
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
    fn retains_the_latest_ninety_nine_commands_in_start_order() {
        let mut records = Vec::new();
        for index in 0..250 {
            upsert_record(&mut records, record(index));
        }
        assert_eq!(limits().max_entries, 99);
        assert_eq!(records.len(), limits().max_entries);
        let oldest_retained = (250 - limits().max_entries).to_string();
        assert_eq!(
            records.first().map(|item| item.id.as_str()),
            Some(oldest_retained.as_str())
        );
        assert_eq!(records.last().map(|item| item.id.as_str()), Some("249"));
    }

    #[test]
    fn clearing_history_invalidates_running_rows_without_blocking_new_commands() {
        let mut active = ActiveCommands::default();
        let before_clear = active.begin("before-clear");
        active.clear();
        assert!(!active.finish("before-clear", before_clear));

        let after_clear = active.begin("after-clear");
        assert!(active.finish("after-clear", after_clear));
        assert_eq!(active.count, 0);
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
    fn escaped_transcripts_fit_the_reader_without_losing_commands_or_latest_output() {
        let mut rows = (0..limits().max_entries).map(record).collect::<Vec<_>>();
        assert_eq!(
            history_bytes(&rows).unwrap(),
            serde_json::to_vec(&rows).unwrap()
        );
        for row in &mut rows {
            row.command = "\\".repeat(limits().command_bytes);
            row.stdout = "\t".repeat(limits().output_bytes);
            row.stderr = "\"".repeat(limits().output_bytes);
            row.result = format!("中{}", "\\".repeat(limits().output_bytes - 3));
        }
        let bytes = history_bytes(&rows).unwrap();
        assert!(bytes.len() as u64 <= limits().storage_bytes);
        let loaded: Vec<GitCommandRecord> = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(loaded.len(), rows.len());
        for (loaded, original) in loaded.iter().zip(&rows) {
            assert_eq!(loaded.id, original.id);
            assert_eq!(loaded.command, original.command);
            assert_eq!(loaded.status, original.status);
        }
        assert!(loaded[0].stdout.ends_with(OUTPUT_TRUNCATED));
        assert_eq!(loaded.last().unwrap().stdout, rows.last().unwrap().stdout);
        assert_eq!(loaded.last().unwrap().stderr, rows.last().unwrap().stderr);
        assert_eq!(loaded.last().unwrap().result, rows.last().unwrap().result);
    }

    #[test]
    fn evicted_history_sees_the_latest_snapshot_even_during_an_older_write() {
        let directory =
            std::env::temp_dir().join(format!("gitgt-history-{}", uuid::Uuid::new_v4()));
        let path = directory.join("history.json");
        let queue = WriterQueue::default();
        let mut cache = Cache::default();
        let enqueue = |rows| {
            queue.enqueue(PendingWrite {
                key: "project".into(),
                path: path.clone(),
                records: Arc::new(rows),
            })
        };
        enqueue(vec![record(1)]);
        let writing = queue.next();
        for count in [1, 2, 0, 3] {
            for index in 0..limits().memory_projects {
                cache
                    .load(&index.to_string(), &directory.join("missing"), Some(&queue))
                    .unwrap();
            }
            if count != 1 {
                enqueue((0..count).map(record).collect());
            }
            if count == 2 {
                writing.write().unwrap();
                queue.complete(&writing);
            }
            let rows = cache.load("project", &path, Some(&queue)).unwrap();
            assert_eq!(rows.len(), count);
        }
        let latest = queue.next();
        latest.write().unwrap();
        queue.complete(&latest);
        assert!(queue.snapshot("project").is_none());
        assert_eq!(read_history(&path, None).unwrap().len(), 3);
        std::fs::remove_dir_all(directory).unwrap();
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
            (vec!["show", "-s", "--format=%cn%x00%ce", "HEAD"], None),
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
    fn reword_uses_validated_intent_without_changing_the_git_command() {
        let mut command = Command::new("git");
        command.args(["rebase", "-i", "--rebase-merges", "base"]);
        let original = command_display(&command);
        assert_eq!(
            StreamCommand::Reword(&mut command).operation(),
            Some("reword")
        );
        assert_eq!(command_display(&command), original);
        assert_eq!(
            StreamCommand::from(&mut command).operation(),
            Some("rebase")
        );
        let _quiet = suppress();
        assert_eq!(StreamCommand::Reword(&mut command).operation(), None);
    }

    #[test]
    fn only_explicit_local_tag_transactions_count_as_tag_operations() {
        let mut transaction = Command::new("git");
        transaction.args(["update-ref", "--stdin"]);
        assert_eq!(StreamCommand::from(&mut transaction).operation(), None);
        {
            let _quiet = suppress();
            assert_eq!(
                StreamCommand::LocalTagDelete(&mut transaction).operation(),
                None
            );
        }
        assert_eq!(
            StreamCommand::LocalTagDelete(&mut transaction).operation(),
            Some("tag")
        );
        assert_eq!(StreamCommand::from(&mut transaction).operation(), None);
        let mut cache = Command::new("git");
        cache.args(["update-ref", "-d", "refs/gitgt/remote-tags/origin/v1"]);
        assert_eq!(StreamCommand::from(&mut cache).operation(), None);
        let mut create = Command::new("git");
        create.args(["tag", "--", "v1", "HEAD"]);
        assert_eq!(StreamCommand::from(&mut create).operation(), Some("tag"));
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

        let mut active = ActiveCommands::default();
        active.begin("1");
        assert_eq!(
            read_history(&path, Some(&active)).unwrap()[0].status,
            "running"
        );
        let loaded = read_history(&path, None).unwrap();

        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].status, "interrupted");
        assert!(loaded[0].result.contains("previous app session"));
        std::fs::remove_dir_all(directory).unwrap();
    }
}
