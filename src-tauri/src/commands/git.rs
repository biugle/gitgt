use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, State, Window};

use crate::error::{AppError, AppResult};
use crate::paths;
use crate::proc;
use crate::state::AppState;

/// Timeout for network operations (pull / push / fetch)
pub(super) const NET_TIMEOUT: Duration = Duration::from_secs(180);
/// Read-only probes must never leave the status bar or branch menu spinning forever on Windows.
const READ_TIMEOUT: Duration = Duration::from_secs(20);
pub(super) static STASH_LOCK: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

#[derive(Serialize, serde::Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GitFile {
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_path: Option<String>,
    /// Single-char status: M A D R C T U
    pub status: String,
}

/// Git operation in progress (merge / cherry-pick / revert / rebase)
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GitOperation {
    /// merge | cherry-pick | revert | rebase | am; the frontend maps it to a localized label
    pub kind: String,
    pub can_skip: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub is_repo: bool,
    pub branch: String,
    pub head: String,
    pub ahead: i32,
    pub behind: i32,
    pub staged: Vec<GitFile>,
    pub changes: Vec<GitFile>,
    pub untracked: Vec<GitFile>,
    /// Unmerged (conflicted) files; status is porcelain v2 two-letter XY: UU/AA/DU/UD/AU/UA/DD
    pub conflicts: Vec<GitFile>,
    pub operation: Option<GitOperation>,
    /// Commit message waiting for the in-progress operation (from MERGE_MSG / rebase message)
    pub pending_message: String,
    pub error: Option<String>,
}

impl GitStatus {
    pub(super) fn require_clean_worktree(&self) -> AppResult<()> {
        if !self.is_repo || self.error.is_some() {
            return Err(AppError::c("git.worktreeCheckFailed"));
        }
        self.require_no_operation()?;
        if !self.changes.is_empty()
            || !self.staged.is_empty()
            || !self.conflicts.is_empty()
            || !self.untracked.is_empty()
        {
            return Err(AppError::c("git.branchDirty"));
        }
        Ok(())
    }

    pub(super) fn require_no_operation(&self) -> AppResult<()> {
        if let Some(operation) = &self.operation {
            return Err(AppError::p(
                "git.operationInProgress",
                [("operation", operation.kind.clone())],
            ));
        }
        Ok(())
    }

    /// Empty state on failure: is_repo comes from the caller (a repo whose status failed is still
    /// a repo, otherwise the frontend would treat a transient failure as "not in a git repo")
    fn empty(is_repo: bool, message: Option<String>) -> Self {
        Self {
            is_repo,
            branch: String::new(),
            head: String::new(),
            ahead: 0,
            behind: 0,
            staged: Vec::new(),
            changes: Vec::new(),
            untracked: Vec::new(),
            conflicts: Vec::new(),
            operation: None,
            pending_message: String::new(),
            error: message,
        }
    }
}

/// Single git invocation wrapper: `GIT_TERMINAL_PROMPT=0` blocks interactive credential prompts
/// (otherwise commands hang), and `GIT_OPTIONAL_LOCKS=0` keeps status from taking index.lock so it
/// coexists with the IDE's own refresh.
pub(super) fn git_cmd(root: &str) -> Command {
    let mut cmd = proc::command("git");
    if let Some(path) = git_process_path() {
        cmd.env("PATH", path);
    }
    cmd.arg("-C").arg(root);
    // Keep Git's CLI output stable for UI parsing/presentation, without taking over the user's
    // credential helper. GIT_OPTIONAL_LOCKS=0 below is the environment equivalent of the
    // Git frontends' --no-optional-locks flag.
    cmd.args([
        "-c",
        "core.editor=true",
        "-c",
        "color.branch=false",
        "-c",
        "color.diff=false",
        "-c",
        "color.status=false",
        "-c",
        "diff.mnemonicprefix=false",
        "-c",
        "core.quotepath=false",
    ]);
    if super::git_config::cached_for(root).disable_submodule_recursion {
        cmd.args([
            "-c",
            "submodule.recurse=false",
            "-c",
            "fetch.recurseSubmodules=false",
        ]);
    }
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    cmd.env("GIT_EDITOR", "true");
    cmd.env("GIT_SEQUENCE_EDITOR", "true");
    cmd.env("GIT_MERGE_AUTOEDIT", "no");
    cmd.env("LC_ALL", "C");
    cmd.env("GIT_PAGER", "cat");
    cmd.stdin(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    cmd
}

/// GUI launches may omit Volta's user bin directory from PATH, leaving Git hooks unable to find
/// npx even though the user's shell can. Append the standard Volta bin path without replacing or
/// reordering the inherited PATH; compute it once and add no subprocess or per-command filesystem
/// work beyond the first directory check.
fn git_process_path() -> Option<std::ffi::OsString> {
    static PATH: std::sync::OnceLock<Option<std::ffi::OsString>> = std::sync::OnceLock::new();
    PATH.get_or_init(|| {
        let bin = volta_bin_dir()?;
        if !bin.is_dir() {
            return None;
        }
        append_path_entry(std::env::var_os("PATH").as_deref(), &bin)
    })
    .clone()
}

fn volta_bin_dir() -> Option<PathBuf> {
    let home = if let Some(home) = std::env::var_os("VOLTA_HOME") {
        PathBuf::from(home)
    } else if cfg!(windows) {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)?
            .join("Volta")
    } else {
        PathBuf::from(std::env::var_os("HOME")?).join(".volta")
    };
    Some(home.join("bin"))
}

fn append_path_entry(
    existing: Option<&std::ffi::OsStr>,
    entry: &Path,
) -> Option<std::ffi::OsString> {
    let mut paths = existing.map(std::env::split_paths)?.collect::<Vec<_>>();
    if paths.iter().any(|path| same_path(path, entry)) {
        return None;
    }
    paths.push(entry.to_path_buf());
    std::env::join_paths(paths).ok()
}

fn same_path(left: &Path, right: &Path) -> bool {
    #[cfg(windows)]
    {
        left.to_string_lossy()
            .eq_ignore_ascii_case(&right.to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        left == right
    }
}

#[cfg(test)]
mod git_process_path_tests {
    use super::append_path_entry;
    use std::{env, path::PathBuf};

    #[test]
    fn appends_the_user_tool_path_without_reordering_or_duplicating_entries() {
        let original =
            env::join_paths([PathBuf::from("system-bin"), PathBuf::from("git-bin")]).unwrap();
        let volta = PathBuf::from("user-volta-bin");
        let updated = append_path_entry(Some(&original), &volta).unwrap();
        assert_eq!(
            env::split_paths(&updated).collect::<Vec<_>>(),
            [
                PathBuf::from("system-bin"),
                PathBuf::from("git-bin"),
                volta.clone()
            ]
        );
        assert!(append_path_entry(Some(&updated), &volta).is_none());
    }
}

fn kill_process_tree(child: &mut std::process::Child) {
    #[cfg(unix)]
    unsafe {
        libc::kill(-(child.id() as i32), libc::SIGKILL);
    }
    #[cfg(windows)]
    {
        if !crate::proc::may_still_be_running(child) {
            return;
        }
        let _ = proc::command("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
}

fn spawn_error(e: std::io::Error) -> AppError {
    AppError::p("git.spawnFailed", [("error", e.to_string())])
}

fn run_bytes(root: &str, args: &[&str]) -> AppResult<(bool, Vec<u8>, String)> {
    run_bytes_cancel(root, args, None)
}
fn run_bytes_cancel(
    root: &str,
    args: &[&str],
    cancel: Option<&AtomicBool>,
) -> AppResult<(bool, Vec<u8>, String)> {
    let result = run_bytes_with_deadline_cancel(
        root,
        args,
        READ_TIMEOUT,
        "git.readTimeout",
        Some(super::git_graph::limits().structured_bytes + 1),
        cancel,
    )?;
    if result.1.len() > super::git_graph::limits().structured_bytes {
        return Err(AppError::c("git.outputLimit"));
    }
    Ok(result)
}

pub(super) fn run_text(root: &str, args: &[&str]) -> AppResult<(bool, String)> {
    let (ok, stdout, stderr) = run_bytes(root, args)?;
    let mut text = String::from_utf8_lossy(&stdout).to_string();
    if !ok {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    Ok((ok, text))
}

pub(super) fn mutation_text(root: &str, args: &[&str]) -> AppResult<(bool, String)> {
    mutation_text_timeout(root, args, 120)
}
pub(super) fn mutation_text_timeout(
    root: &str,
    args: &[&str],
    seconds: u64,
) -> AppResult<(bool, String)> {
    let (ok, stdout, stderr) = run_bytes_with_deadline(
        root,
        args,
        Duration::from_secs(seconds),
        "git.readTimeout",
        Some(super::git_graph::limits().mutation_log_bytes),
    )?;
    Ok((
        ok,
        if ok {
            String::from_utf8_lossy(&stdout).into_owned()
        } else {
            stderr
        },
    ))
}

/// Timed command runner that drains both pipes while waiting. Reading only after exit would deadlock once a
/// large `git status` / branch listing fills the OS pipe buffer before the timeout can fire.
fn run_bytes_with_deadline(
    root: &str,
    args: &[&str],
    timeout: Duration,
    timeout_code: &'static str,
    stdout_limit: Option<usize>,
) -> AppResult<(bool, Vec<u8>, String)> {
    run_bytes_with_deadline_cancel(root, args, timeout, timeout_code, stdout_limit, None)
}
fn run_bytes_with_deadline_cancel(
    root: &str,
    args: &[&str],
    timeout: Duration,
    timeout_code: &'static str,
    stdout_limit: Option<usize>,
    cancel: Option<&AtomicBool>,
) -> AppResult<(bool, Vec<u8>, String)> {
    let (ok, stdout, stderr, _) = run_bytes_with_deadline_inner(
        root,
        args,
        timeout,
        timeout_code,
        stdout_limit,
        cancel,
        false,
    )?;
    Ok((ok, stdout, stderr))
}
fn run_bytes_with_deadline_inner(
    root: &str,
    args: &[&str],
    timeout: Duration,
    timeout_code: &'static str,
    stdout_limit: Option<usize>,
    cancel: Option<&AtomicBool>,
    trace_hooks: bool,
) -> AppResult<(bool, Vec<u8>, String, bool)> {
    if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
        return Err(AppError::c("git.readCancelled"));
    }
    let mut command = git_cmd(root);
    run_command_with_deadline_inner(
        &mut command,
        root,
        args,
        timeout,
        timeout_code,
        stdout_limit,
        cancel,
        trace_hooks,
        None,
    )
}

fn run_command_with_deadline_inner(
    command: &mut Command,
    root: &str,
    args: &[&str],
    timeout: Duration,
    timeout_code: &'static str,
    stdout_limit: Option<usize>,
    cancel: Option<&AtomicBool>,
    trace_hooks: bool,
    stdin_input: Option<Vec<u8>>,
) -> AppResult<(bool, Vec<u8>, String, bool)> {
    if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
        return Err(AppError::c("git.readCancelled"));
    }
    let trace_hooks = trace_hooks && std::env::var_os("GIT_TRACE2_EVENT").is_none();
    command.args(args);
    if trace_hooks {
        command.env("GIT_TRACE2_EVENT", "2");
    }
    if stdin_input.is_some() {
        command.stdin(Stdio::piped());
    }
    let mut command_log = super::git_command_history::start_command(root, command);
    if let Err(error) = super::git_transport::prepare(
        command,
        root,
        &args.iter().map(|arg| (*arg).to_owned()).collect::<Vec<_>>(),
        cancel,
    ) {
        if let Some(log) = command_log.take() {
            log.fail(error.to_string());
        }
        return Err(error);
    }
    let mut child = match command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => {
            if let Some(log) = command_log.take() {
                log.fail(error.to_string());
            }
            return Err(spawn_error(error));
        }
    };

    let mut stdout_pipe = child
        .stdout
        .take()
        .ok_or_else(|| AppError::new("Git stdout pipe is unavailable"))?;
    let mut stderr_pipe = child
        .stderr
        .take()
        .ok_or_else(|| AppError::new("Git stderr pipe is unavailable"))?;
    let stdin_writer = match stdin_input {
        Some(input) => match child.stdin.take() {
            Some(mut pipe) => Some(std::thread::spawn(move || pipe.write_all(&input))),
            None => {
                kill_process_tree(&mut child);
                let _ = child.wait();
                if let Some(log) = command_log.take() {
                    log.fail("Git stdin pipe is unavailable");
                }
                return Err(AppError::c("git.messagePipe"));
            }
        },
        None => None,
    };
    let stdout_reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(limit) = stdout_limit {
            (&mut stdout_pipe)
                .take(limit as u64)
                .read_to_end(&mut bytes)?;
            std::io::copy(&mut stdout_pipe, &mut std::io::sink())?;
            Ok(bytes)
        } else {
            stdout_pipe.read_to_end(&mut bytes).map(|_| bytes)
        }
    });
    let stderr_reader = std::thread::spawn(move || {
        if trace_hooks {
            super::git_graph::capture_stderr_with_hooks(stderr_pipe, 64 * 1024)
        } else {
            let mut bytes = Vec::new();
            (&mut stderr_pipe).take(64 * 1024).read_to_end(&mut bytes)?;
            std::io::copy(&mut stderr_pipe, &mut std::io::sink())?;
            Ok(super::git_graph::TraceStderr {
                output: bytes,
                failed_hook: false,
            })
        }
    });

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() > deadline
                    || cancel.is_some_and(|cancel| cancel.load(Ordering::Relaxed))
                {
                    kill_process_tree(&mut child);
                    let _ = child.wait();
                    let stdout = stdout_reader
                        .join()
                        .ok()
                        .and_then(Result::ok)
                        .unwrap_or_default();
                    let stderr = stderr_reader
                        .join()
                        .ok()
                        .and_then(Result::ok)
                        .unwrap_or_default();
                    if let Some(writer) = stdin_writer {
                        let _ = writer.join();
                    }
                    let code = if cancel.is_some_and(|cancel| cancel.load(Ordering::Relaxed)) {
                        "git.readCancelled"
                    } else {
                        timeout_code
                    };
                    if let Some(log) = command_log.take() {
                        log.finish(false, None, &stdout, &stderr.output, Some(code));
                    }
                    return Err(AppError::c(code));
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(error) => {
                kill_process_tree(&mut child);
                let _ = child.wait();
                let _ = stdout_reader.join();
                let _ = stderr_reader.join();
                if let Some(writer) = stdin_writer {
                    let _ = writer.join();
                }
                if let Some(log) = command_log.take() {
                    log.fail(error.to_string());
                }
                return Err(AppError::from(error));
            }
        }
    };

    // Unix helpers can retain inherited pipes after Git exits. Reap the owned group
    // before joining readers. Windows tree termination requires a live parent PID.
    #[cfg(unix)]
    kill_process_tree(&mut child);
    let stdout = stdout_reader
        .join()
        .map_err(|_| AppError::new("Git stdout reader failed"))??;
    let stderr = stderr_reader
        .join()
        .map_err(|_| AppError::new("Git stderr reader failed"))??;
    let input_error = stdin_writer.and_then(|writer| match writer.join() {
        Ok(Ok(())) => None,
        Ok(Err(error)) => Some(error.to_string()),
        Err(_) => Some("Git commit message writer failed".to_owned()),
    });
    if let Some(log) = command_log.take() {
        log.finish(
            status.success(),
            status.code(),
            &stdout,
            &stderr.output,
            (!status.success())
                .then(|| format!("Git exited with code {:?}", status.code()))
                .as_deref(),
        );
    }
    if status.success() {
        if let Some(error) = input_error {
            return Err(AppError::p("git.messageWriteFailed", [("error", error)]));
        }
    }
    Ok((
        status.success(),
        stdout,
        String::from_utf8_lossy(&stderr.output).to_string(),
        stderr.failed_hook,
    ))
}

pub(super) fn run_with_timeout_and_hook_detection(
    root: &str,
    args: &[&str],
    timeout: Duration,
    hook_policy: HookPolicy,
) -> AppResult<String> {
    let hook_bypass = if hook_policy == HookPolicy::BypassOnce {
        Some(OneShotHooksBypass::new()?)
    } else {
        None
    };
    let mut owned = Vec::with_capacity(args.len() + usize::from(hook_bypass.is_some()) * 2);
    if let Some(hook_bypass) = &hook_bypass {
        hook_bypass.prepend_to(&mut owned);
    }
    owned.extend(args.iter().map(|arg| (*arg).to_owned()));
    let refs: Vec<_> = owned.iter().map(String::as_str).collect();
    let (ok, stdout, stderr, failed_hook) = run_bytes_with_deadline_inner(
        root,
        &refs,
        timeout,
        "git.timeout",
        Some(super::git_graph::limits().mutation_log_bytes),
        None,
        true,
    )?;
    let mut text = String::from_utf8_lossy(&stdout).to_string();
    if !ok && !stderr.is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    if !ok {
        let mut error = AppError::new(text.trim().to_owned());
        if failed_hook {
            error.params.insert("failedHook", "true".to_owned());
        }
        return Err(error);
    }
    Ok(text.trim().to_owned())
}

/// Read-only git commands share a short deadline so a stuck repo never pins the UI in loading.
fn run_bytes_with_timeout(root: &str, args: &[&str]) -> AppResult<(bool, Vec<u8>, String)> {
    run_bytes(root, args)
}

pub(super) fn run_text_limited(
    root: &str,
    args: &[&str],
    limit: usize,
) -> AppResult<(bool, String)> {
    run_text_limited_cancel(root, args, limit, None)
}
pub(super) fn run_text_limited_cancel(
    root: &str,
    args: &[&str],
    limit: usize,
    cancel: Option<&AtomicBool>,
) -> AppResult<(bool, String)> {
    let (ok, stdout, error) = run_bytes_with_deadline_cancel(
        root,
        args,
        READ_TIMEOUT,
        "git.readTimeout",
        Some(limit),
        cancel,
    )?;
    Ok((
        ok,
        if ok {
            String::from_utf8_lossy(&stdout).into_owned()
        } else {
            error
        },
    ))
}

pub(super) fn run_text_with_timeout(root: &str, args: &[&str]) -> AppResult<(bool, String)> {
    run_text_cancel(root, args, None)
}
pub(super) fn run_text_cancel(
    root: &str,
    args: &[&str],
    cancel: Option<&AtomicBool>,
) -> AppResult<(bool, String)> {
    let (ok, stdout, stderr) = run_bytes_cancel(root, args, cancel)?;
    let mut text = String::from_utf8_lossy(&stdout).to_string();
    if !ok {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    Ok((ok, text))
}

// Git's --short can return "heads/main" for the branch "main" when a
// same-name tag exists. Branch operations and config keys need the exact name.
pub(super) fn attached_branch(
    root: &str,
    cancel: Option<&AtomicBool>,
) -> AppResult<Option<String>> {
    let (ok, head) = run_text_cancel(root, &["symbolic-ref", "--quiet", "HEAD"], cancel)?;
    Ok(if ok {
        head.trim().strip_prefix("refs/heads/").map(str::to_owned)
    } else {
        None
    })
}

/// Variant with a timeout, for pull / push which may block on the network
pub(super) fn run_with_timeout(
    root: &str,
    args: &[&str],
    timeout: Duration,
) -> AppResult<(bool, String)> {
    let (ok, stdout, stderr) = run_bytes_with_deadline(
        root,
        args,
        timeout,
        "git.timeout",
        Some(super::git_graph::limits().mutation_log_bytes),
    )?;
    let mut text = String::from_utf8_lossy(&stdout).to_string();
    if !ok && !stderr.is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    Ok((ok, text))
}

/// Repo top-level directory + the real git dir: for worktree / submodule the gitdir is not under
/// `<top>/.git`, and state files like MERGE_MSG / CHERRY_PICK_HEAD live in the gitdir.
struct RepoPaths {
    toplevel: String,
    gitdir: std::path::PathBuf,
}

/// Resolve the overwhelmingly common case without spawning `git rev-parse`: the workspace root is the repo
/// top level (a real .git directory, or a worktree/submodule .git file). Anything else falls back to git.
fn local_repo_paths(root: &str) -> Option<RepoPaths> {
    let root_path = Path::new(root);
    let dot_git = root_path.join(".git");
    let meta = std::fs::metadata(&dot_git).ok()?;
    if meta.is_dir() {
        return Some(RepoPaths {
            toplevel: root.to_string(),
            gitdir: dot_git,
        });
    }
    if !meta.is_file() {
        return None;
    }
    let text = std::fs::read_to_string(&dot_git).ok()?;
    let target = text.lines().next()?.strip_prefix("gitdir:")?.trim();
    if target.is_empty() {
        return None;
    }
    let mut gitdir = std::path::PathBuf::from(target);
    if gitdir.is_relative() {
        gitdir = root_path.join(gitdir);
    }
    if !gitdir.is_dir() {
        return None;
    }
    Some(RepoPaths {
        toplevel: root.to_string(),
        gitdir,
    })
}

fn workspace_prefix(repository: &RepoPaths, root: &Path) -> String {
    match paths::canon(Path::new(&repository.toplevel)) {
        Ok(canonical) if canonical != root => paths::rel_in(&canonical, root)
            .filter(|prefix| !prefix.is_empty())
            .map(|prefix| format!("{prefix}/"))
            .unwrap_or_default(),
        _ => String::new(),
    }
}

fn repo_paths(root: &str) -> AppResult<Option<RepoPaths>> {
    if let Some(paths) = local_repo_paths(root) {
        return Ok(Some(paths));
    }
    let (ok, stdout, _) = run_bytes_with_timeout(
        root,
        &["rev-parse", "--show-toplevel", "--absolute-git-dir"],
    )?;
    if !ok {
        return Ok(None);
    }
    let text = String::from_utf8_lossy(&stdout);
    let mut lines = text.lines().map(str::trim).filter(|l| !l.is_empty());
    let Some(toplevel) = lines.next().map(str::to_string) else {
        return Ok(None);
    };
    let gitdir = lines
        .next()
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| Path::new(&toplevel).join(".git"));
    Ok(Some(RepoPaths { toplevel, gitdir }))
}

/// Operation in progress. rebase first: its intermediate state can also leave CHERRY_PICK_HEAD.
fn detect_operation(gitdir: &Path) -> Option<GitOperation> {
    let op = |kind: &str, can_skip: bool| {
        Some(GitOperation {
            kind: kind.to_string(),
            can_skip,
        })
    };
    if gitdir.join("rebase-merge").is_dir() {
        return op("rebase", true);
    }
    if gitdir.join("rebase-apply").is_dir() {
        // git am and rebase share one state directory; the applying marker tells them apart
        return if gitdir.join("rebase-apply/applying").is_file() {
            op("am", true)
        } else {
            op("rebase", true)
        };
    }
    if gitdir.join("CHERRY_PICK_HEAD").is_file() {
        return op("cherry-pick", true);
    }
    if gitdir.join("REVERT_HEAD").is_file() {
        return op("revert", true);
    }
    if gitdir.join("MERGE_HEAD").is_file() {
        return op("merge", false);
    }
    None
}

/// Read the operation's own commit message and drop the `# Conflicts:` comment lines git adds
fn read_pending_message(gitdir: &Path, kind: &str) -> String {
    let candidates: Vec<std::path::PathBuf> = match kind {
        "rebase" => vec![
            gitdir.join("rebase-merge/message"),
            gitdir.join("MERGE_MSG"),
            gitdir.join("rebase-apply/final-commit"),
            gitdir.join("rebase-apply/msg"),
        ],
        "am" => vec![gitdir.join("rebase-apply/final-commit")],
        // In sequencer mode (cherry-pick / revert queue) the message may land here too
        _ => vec![
            gitdir.join("MERGE_MSG"),
            gitdir.join("sequencer/MERGE_MSG"),
            gitdir.join("SQUASH_MSG"),
        ],
    };
    for path in candidates {
        let Ok(bytes) = std::fs::read(&path) else {
            continue;
        };
        if bytes.is_empty() {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        let cleaned = text
            .lines()
            .filter(|line| !line.starts_with('#'))
            .collect::<Vec<_>>()
            .join("\n");
        let trimmed = cleaned.trim_end().to_string();
        if !trimmed.is_empty() {
            return trimmed;
        }
    }
    String::new()
}

/// Before `--continue`, write the message the user edited back into git's own message file.
/// Refuse to continue if the edited message cannot be persisted.
fn write_pending_message(gitdir: &Path, kind: &str, message: &str) -> AppResult<()> {
    let path = if kind == "rebase" && gitdir.join("rebase-merge").is_dir() {
        gitdir.join("rebase-merge/message")
    } else if matches!(kind, "rebase" | "am") && gitdir.join("rebase-apply").is_dir() {
        gitdir.join("rebase-apply/final-commit")
    } else {
        gitdir.join("MERGE_MSG")
    };
    let mut text = message.trim_end().to_string();
    if !text.ends_with('\n') {
        text.push('\n');
    }
    crate::paths::write_atomic(&path, text.as_bytes())?;
    Ok(())
}

/// Convert a repo-relative path to a workspace-relative one; when the workspace is only a
/// subdirectory of the repo, only files inside it are shown. git always emits `/`, so on Windows
/// only the case may differ from the prefix; compare case-insensitively.
fn to_workspace_rel(path: &str, prefix: &str) -> Option<String> {
    if prefix.is_empty() {
        return Some(path.to_string());
    }
    // Porcelain includes siblings. A byte offset from the workspace name
    // can fall inside an unrelated path's multibyte character.
    let (head, rest) = path.split_at_checked(prefix.len())?;
    let same = if cfg!(windows) {
        head.eq_ignore_ascii_case(prefix)
    } else {
        head == prefix
    };
    same.then(|| rest.to_string())
}

fn push_pair(
    staged: &mut Vec<GitFile>,
    changes: &mut Vec<GitFile>,
    xy: &str,
    path: &str,
    prefix: &str,
) {
    let Some(rel) = to_workspace_rel(path, prefix) else {
        return;
    };
    let mut chars = xy.chars();
    let x = chars.next().unwrap_or('.');
    let y = chars.next().unwrap_or('.');
    if x != '.' && x != ' ' {
        staged.push(GitFile {
            original_path: None,
            path: rel.clone(),
            status: x.to_string(),
        });
    }
    if y != '.' && y != ' ' {
        changes.push(GitFile {
            original_path: None,
            path: rel,
            status: y.to_string(),
        });
    }
}

#[tauri::command(async)]
pub fn git_status(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: Option<String>,
) -> AppResult<GitStatus> {
    let root_path = state.authorize_window(window.label(), &root)?;
    let job = request_id
        .as_deref()
        .map(|id| super::git_graph::register_read_job(&state, &window, &root, id))
        .transpose()?;
    read_status_cancel(&root_path, job.as_ref().map(|guard| &guard.job.cancel))
}
pub(super) fn read_status(root_path: &Path) -> AppResult<GitStatus> {
    read_status_cancel(root_path, None)
}
pub(super) fn read_status_cancel(
    root_path: &Path,
    cancel: Option<&AtomicBool>,
) -> AppResult<GitStatus> {
    if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
        return Err(AppError::c("git.readCancelled"));
    }
    let root_str = root_path.to_string_lossy().to_string();

    let Some(paths) = repo_paths(&root_str)? else {
        return Ok(GitStatus::empty(false, None));
    };
    let prefix = workspace_prefix(&paths, root_path);

    let (ok, stdout, stderr) = run_bytes_cancel(
        &root_str,
        &[
            "status",
            "--porcelain=v2",
            "-z",
            "--branch",
            // -uall: list untracked directories file by file. The default normal collapses a whole
            // new directory into `? src/new/`, which looks like tracking a folder and opens no diff
            // (same as VSCode).
            "--untracked-files=all",
            "--ignore-submodules=none",
        ],
        cancel,
    )?;

    if !ok {
        let is_repo = run_text_with_timeout(&root_str, &["rev-parse", "--is-inside-work-tree"])
            .is_ok_and(|(ok, value)| ok && value.trim() == "true");
        return Ok(GitStatus::empty(
            is_repo,
            if stderr.trim().is_empty() {
                None
            } else {
                Some(stderr.trim().to_string())
            },
        ));
    }

    // Operation state needs only a few tiny files; not worth another git process
    let operation = detect_operation(&paths.gitdir);
    let pending_message = operation
        .as_ref()
        .map(|op| read_pending_message(&paths.gitdir, &op.kind))
        .unwrap_or_default();

    let mut status = GitStatus {
        is_repo: true,
        branch: String::new(),
        head: String::new(),
        ahead: 0,
        behind: 0,
        staged: Vec::new(),
        changes: Vec::new(),
        untracked: Vec::new(),
        conflicts: Vec::new(),
        operation,
        pending_message,
        error: None,
    };

    let mut records = stdout.split(|b| *b == 0);
    while let Some(raw) = records.next() {
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            return Err(AppError::c("git.readCancelled"));
        }
        if raw.is_empty() {
            continue;
        }
        let line = String::from_utf8_lossy(raw).to_string();

        if let Some(rest) = line.strip_prefix("# branch.head ") {
            status.branch = rest.to_string();
            continue;
        }
        if let Some(rest) = line.strip_prefix("# branch.oid ") {
            status.head = if rest == "(initial)" {
                String::new()
            } else {
                rest.to_string()
            };
            continue;
        }
        if let Some(rest) = line.strip_prefix("# branch.ab ") {
            for part in rest.split_whitespace() {
                if let Some(v) = part.strip_prefix('+') {
                    status.ahead = v.parse().unwrap_or(0);
                } else if let Some(v) = part.strip_prefix('-') {
                    status.behind = v.parse().unwrap_or(0);
                }
            }
            continue;
        }
        if line.starts_with("# ") {
            continue;
        }

        if line.starts_with("1 ") {
            let mut it = line.splitn(9, ' ');
            it.next();
            let xy = it.next().unwrap_or("..").to_string();
            for _ in 0..6 {
                it.next();
            }
            if let Some(path) = it.next() {
                push_pair(&mut status.staged, &mut status.changes, &xy, path, &prefix);
            }
            continue;
        }

        if line.starts_with("2 ") {
            let original = records.next();
            let mut it = line.splitn(10, ' ');
            it.next();
            let xy = it.next().unwrap_or("..").to_string();
            for _ in 0..6 {
                it.next();
            }
            it.next(); // rename/copy similarity score
            if let Some(path) = it.next() {
                let before = (status.staged.len(), status.changes.len());
                push_pair(&mut status.staged, &mut status.changes, &xy, path, &prefix);
                let original = original
                    .and_then(|raw| to_workspace_rel(&String::from_utf8_lossy(raw), &prefix));
                if let Some(file) = status
                    .staged
                    .get_mut(before.0)
                    .filter(|f| matches!(f.status.as_str(), "R" | "C"))
                {
                    file.original_path = original.clone();
                }
                if let Some(file) = status
                    .changes
                    .get_mut(before.1)
                    .filter(|f| matches!(f.status.as_str(), "R" | "C"))
                {
                    file.original_path = original;
                }
            }
            // The original path has already been consumed as its own NUL record.
            continue;
        }

        if line.starts_with("u ") {
            let mut it = line.splitn(11, ' ');
            it.next();
            // Keep both XY letters (UU / AA / DU / ...) so the UI can tell conflict types apart
            let xy = it.next().unwrap_or("UU").to_string();
            for _ in 0..8 {
                it.next();
            }
            if let Some(path) = it.next() {
                if let Some(rel) = to_workspace_rel(path, &prefix) {
                    // Conflicted files get their own group: mixing them into changes would let
                    // "stage all" mark a file still holding <<<<<<< as resolved
                    status.conflicts.push(GitFile {
                        original_path: None,
                        path: rel,
                        status: xy,
                    });
                }
            }
            continue;
        }

        if let Some(path) = line.strip_prefix("? ") {
            // Untracked nested repos are still reported as directories (trailing slash); strip it
            if let Some(rel) = to_workspace_rel(path.trim_end_matches('/'), &prefix) {
                status.untracked.push(GitFile {
                    original_path: None,
                    path: rel,
                    status: "?".to_string(),
                });
            }
            continue;
        }
    }

    if status.branch.is_empty() {
        status.branch = "(detached)".to_string();
    }
    status.staged.sort_by(|a, b| a.path.cmp(&b.path));
    status.changes.sort_by(|a, b| a.path.cmp(&b.path));
    status.untracked.sort_by(|a, b| a.path.cmp(&b.path));
    status.conflicts.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(status)
}

// Even a literal Git pathspec includes descendants. A file can have been a
// directory on the other side of a diff, so exclude only the subtree.
pub(super) fn file_pathspecs(rel: &str) -> [String; 2] {
    [
        format!(":(literal){rel}"),
        format!(":(exclude,literal){rel}/"),
    ]
}

#[tauri::command(async)]
pub fn git_diff(
    state: State<'_, AppState>,
    root: String,
    rel: String,
    staged: bool,
) -> AppResult<String> {
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let [file, descendants] = file_pathspecs(&rel);
    let mut args = diff_args(preview_patch_options(false), staged);
    args.extend(["--", &file, &descendants]);

    let (_, stdout, stderr) = run_bytes(&root_str, &args)?;
    let text = String::from_utf8_lossy(&stdout).to_string();
    if !text.trim().is_empty() {
        return Ok(text);
    }

    // Same as above: a tracked file with no changes, or no staged change for the file, must not
    // be treated as a whole-file addition
    if staged || is_tracked(&root_str, &rel, None)? {
        if !stderr.trim().is_empty() {
            return Err(AppError::new(stderr.trim().to_string()));
        }
        // Empty patch: the diff view renders its own localized "no changes" state
        return Ok(String::new());
    }

    // Untracked file: diff against /dev/null, which equals "whole file added"
    let (_, raw, _) = run_bytes(
        &root_str,
        &["diff", "--no-color", "--no-index", "--", "/dev/null", &rel],
    )?;
    let fallback = String::from_utf8_lossy(&raw).to_string();
    if fallback.trim().is_empty() {
        if !stderr.trim().is_empty() {
            return Err(AppError::new(stderr.trim().to_string()));
        }
        return Ok(String::new());
    }
    Ok(fallback)
}

/// Full patch for the side-by-side view: context large enough to equal the whole file.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffFull {
    #[serde(flatten)]
    pub format: Option<super::git_graph::PreviewFormat>,
    pub patch: String,
    pub binary: bool,
    /// The patch was limited (large file / byte cap): the frontend only has part of the content
    pub truncated: bool,
}

#[derive(serde::Deserialize)]
pub(super) struct PreviewValues {
    pub bytes: usize,
    pub lines: usize,
}
#[derive(serde::Deserialize)]
pub(super) struct PreviewRange {
    pub min: usize,
    pub max: usize,
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PreviewDefaults {
    pub defaults: PreviewValues,
    pub bytes: PreviewRange,
    pub lines: PreviewRange,
    conflict: PreviewValues,
    pub editor_bytes: usize,
    pub editor_lines: usize,
    light_divisor: usize,
}
pub(super) fn preview_defaults() -> &'static PreviewDefaults {
    static DATA: std::sync::OnceLock<PreviewDefaults> = std::sync::OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!(
            "../../../src/features/git/lib/gitPreviewLimits.json"
        ))
        .expect("bundled Git preview limits")
    })
}
pub(super) fn preview_limits(app: &AppHandle) -> PreviewValues {
    let settings = super::git_preferences::read_settings(app);
    let defaults = preview_defaults();
    let divisor = if settings.lightweight_mode {
        defaults.light_divisor
    } else {
        1
    };
    PreviewValues {
        bytes: (settings.git_diff_preview_bytes as usize)
            .clamp(defaults.bytes.min, defaults.bytes.max)
            / divisor,
        lines: (settings.git_diff_preview_lines as usize)
            .clamp(defaults.lines.min, defaults.lines.max)
            / divisor,
    }
}
pub(super) fn conflict_preview_limits(lightweight: bool) -> PreviewValues {
    let defaults = preview_defaults();
    let divisor = if lightweight {
        defaults.light_divisor
    } else {
        1
    };
    PreviewValues {
        bytes: defaults.conflict.bytes / divisor,
        lines: defaults.conflict.lines / divisor,
    }
}
pub(super) fn preview_too_large(patch: &str, limits: &PreviewValues) -> bool {
    patch.len() > limits.bytes || patch.lines().take(limits.lines + 1).count() > limits.lines
}
#[cfg(test)]
mod preview_memory_tests {
    use super::*;
    #[test]
    fn whitespace_filter_is_preview_only_and_preserves_real_hunk_coordinates() {
        let repo = super::super::git_test_repo::TestRepo::new();
        let lines = "2\n3\n4\n5\n6\n7\n8\n9\n";
        repo.write("a", &format!("one word\n{lines}old\n"));
        repo.commit("base");
        let read = |staged, against_head, ignore_whitespace| {
            read_diff_full_with_mode_cancel(
                &repo.root,
                "a",
                staged,
                against_head,
                Some(PreviewValues {
                    lines: 2000,
                    bytes: 204800,
                }),
                None,
                ignore_whitespace,
            )
            .unwrap()
        };
        repo.write("a", &format!("\toneword  \n{lines}old\n"));
        for against_head in [false, true] {
            let hidden = read(false, against_head, true);
            assert!(hidden.patch.is_empty() && !hidden.binary && !hidden.truncated);
            assert!(read(false, against_head, false)
                .patch
                .contains("-one word\n"));
        }
        repo.git(&["add", "a"]);
        assert!(read(true, false, true).patch.is_empty());
        let original =
            read_diff_full_with_mode_cancel(&repo.root, "a", true, false, None, None, true)
                .unwrap();
        assert!(original.patch.contains("-one word\n+\toneword  \n"));
        repo.write("a", &format!("\toneword  \n{lines}new\n"));
        let mixed = read(false, true, true);
        assert!(!mixed.patch.contains("-one word"));
        assert!(mixed.patch.contains("@@ -7,4 +7,4 @@"));
        assert!(mixed.patch.contains("-old\n+new\n"));
        assert_eq!(
            repo.git(&["show", ":a"]),
            format!("\toneword  \n{lines}old\n")
        );
    }

    #[test]
    fn conflict_preview_uses_unified_head_to_worktree_diff_with_both_sides_visible() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("file.txt", "base\n");
        repo.commit("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("file.txt", "theirs\n");
        repo.commit("topic");
        repo.git(&["switch", "main"]);
        repo.write("file.txt", "ours\n");
        repo.commit("main");
        let merge = std::process::Command::new("git")
            .args(["-C", repo.path(), "merge", "topic"])
            .output()
            .unwrap();
        assert!(!merge.status.success());
        let diff = super::read_diff_full_with_base(&repo.root, "file.txt", false, true).unwrap();
        assert!(diff.patch.contains("@@ "));
        assert!(!diff.patch.contains("@@@"));
        for text in ["ours", "theirs", "<<<<<<<", "=======", ">>>>>>>"] {
            assert!(diff.patch.contains(text), "missing {text}");
        }
    }

    #[test]
    fn oversized_previews_are_empty_before_hunk_parsing() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base\n");
        repo.commit("base");
        repo.write("a", &"line\n".repeat(2001));
        let diff = read_diff_full_with_mode(
            &repo.root,
            "a",
            false,
            false,
            Some(PreviewValues {
                bytes: 204800,
                lines: 2000,
            }),
        )
        .unwrap();
        assert!(diff.truncated);
        assert!(diff.patch.is_empty());
        repo.write("a", &"x".repeat(204801));
        let diff = read_diff_full_with_mode(
            &repo.root,
            "a",
            false,
            false,
            Some(PreviewValues {
                bytes: 204800,
                lines: 2000,
            }),
        )
        .unwrap();
        assert!(diff.truncated);
        assert!(diff.patch.is_empty());
        let parsed = parse_file_diff_with_limits(
            &"x".repeat(204801),
            "a",
            None,
            &preview_defaults().defaults,
        );
        assert!(parsed.truncated);
        assert!(parsed.hunks.is_empty());
    }
    #[test]
    fn working_repository_boundary_accepts_unborn_and_linked_worktrees() {
        let repo = super::super::git_test_repo::TestRepo::new();
        assert!(require_work_repo(repo.path()).is_ok());
        repo.write("a", "base");
        repo.commit("base");
        let linked = repo.root.join("linked");
        repo.git(&["worktree", "add", "-b", "review", linked.to_str().unwrap()]);
        assert!(require_work_repo(linked.to_str().unwrap()).is_ok());
        let bare = repo.root.join("bare");
        repo.git(&["init", "--bare", bare.to_str().unwrap()]);
        assert_eq!(
            require_work_repo(bare.to_str().unwrap()).unwrap_err().code,
            "git.notRepo"
        );
        std::fs::remove_dir_all(repo.root.join(".git")).unwrap();
        std::fs::create_dir(repo.root.join(".git")).unwrap();
        assert!(!read_status(&repo.root).unwrap().is_repo);
        assert_eq!(
            require_work_repo(repo.path()).unwrap_err().code,
            "git.notRepo"
        );
    }
    #[test]
    fn working_repository_probe_rejects_tool_and_access_errors_without_exposing_output() {
        assert!(worktree_probe(true, b"true\r\n", "warning: advisory").is_ok());
        for (ok, stdout, stderr, code) in [
            (true, "false", "", "git.notRepo"),
            (
                false,
                "",
                "fatal: not a git repository (or any of the parent directories): .git",
                "git.notRepo",
            ),
            (
                false,
                "",
                "fatal: cannot use bare repository 'PRIVATE' (safe.bareRepository is 'explicit')",
                "git.notRepo",
            ),
            (
                false,
                "",
                "xcrun: error: unable to load libxcrun: PRIVATE",
                "git.unavailable",
            ),
            (
                false,
                "true",
                "fatal: detected dubious ownership in repository at 'PRIVATE'",
                "git.worktreeCheckFailed",
            ),
            (
                false,
                "",
                "fatal: cannot chdir to 'PRIVATE': Permission denied",
                "git.worktreeCheckFailed",
            ),
            (
                false,
                "fatal: not a git repository",
                "other failure: PRIVATE",
                "git.worktreeCheckFailed",
            ),
            (false, "", "", "git.worktreeCheckFailed"),
            (true, "true\nfalse", "", "git.worktreeCheckFailed"),
        ] {
            let err = worktree_probe(ok, stdout.as_bytes(), stderr).unwrap_err();
            assert_eq!(err.code, code);
            assert!(err.params.is_empty());
        }
        assert_eq!(
            spawn_error(std::io::ErrorKind::NotFound.into()).code,
            "git.spawnFailed"
        );
    }
    #[test]
    fn stash_actions_find_the_selected_sha_after_list_changes() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base");
        repo.commit("base");
        repo.write("a", "older");
        repo.git(&["stash", "push", "-m", "older"]);
        let older = repo.git(&["rev-parse", "refs/stash"]).trim().to_owned();
        repo.write("a", "newer");
        repo.git(&["stash", "push", "-m", "newer"]);
        stash_action(repo.path(), &older, "apply").unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "older"
        );
        assert_eq!(repo.git(&["stash", "list"]).lines().count(), 2);
        repo.git(&["reset", "--hard", "HEAD"]);
        stash_action(repo.path(), &older, "delete").unwrap();
        assert_eq!(repo.git(&["stash", "list"]).lines().count(), 1);
        assert!(stash_action(repo.path(), &older, "delete").is_err());
    }
}

/// Above this byte count, stop rendering the whole file and fall back to a 3-line-context patch
const MAX_FULL_DIFF_BYTES: usize = 1024 * 1024;
/// Never ship a larger patch to the webview: a giant string crosses IPC and blocks the UI thread
const MAX_PATCH_BYTES: usize = 512 * 1024;
/// Probe both sides before asking git for a whole-file patch; a big file only needs nearby context
const MAX_FULL_CONTEXT_FILE_BYTES: u64 = 1024 * 1024;

/// Whether the file is already in the index (= tracked by git).
///
/// This is the only way to tell "untracked": `git diff` outputs nothing both for a tracked file
/// with no changes and for a new untracked file, and the difference shows up only here.
fn is_tracked(root: &str, rel: &str, cancel: Option<&AtomicBool>) -> AppResult<bool> {
    let [file, descendants] = file_pathspecs(rel);
    let (ok, stdout, _) = run_bytes_cancel(
        root,
        &[
            "--no-literal-pathspecs",
            "ls-files",
            "-z",
            "--",
            &file,
            &descendants,
        ],
        cancel,
    )?;
    Ok(ok && !stdout.is_empty())
}

/// The filter applies only to a requested text preview. Counts, blame and
/// reconstruction of writable patches always use the original Git diff.
pub(super) fn preview_patch_options(ignore_whitespace: bool) -> &'static [&'static str] {
    if ignore_whitespace {
        &["-U3", "--ignore-all-space"]
    } else {
        &["-U3"]
    }
}

fn diff_args<'a>(options: &[&'a str], staged: bool) -> Vec<&'a str> {
    let mut args: Vec<&str> = vec![
        "--no-literal-pathspecs",
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
    ];
    args.extend_from_slice(options);
    if staged {
        args.push("--cached");
    }
    args
}

/// Size of one blob in the index (`:path`) or a revision (`HEAD:path`). Missing / invalid specs are
/// normal (new / deleted / untracked files) and only mean "unknown side".
fn blob_size(root: &str, spec: &str) -> Option<u64> {
    let (ok, stdout, _) = run_bytes(root, &["cat-file", "-s", spec]).ok()?;
    if !ok {
        return None;
    }
    String::from_utf8_lossy(&stdout).trim().parse().ok()
}

/// A whole-file patch is useful only while both sides are small. For a large file the 3-line-context
/// patch keeps the subprocess output, IPC payload and side-by-side row count bounded.
fn needs_context_fallback(root: &str, root_path: &Path, rel: &str, staged: bool) -> bool {
    let worktree = std::fs::metadata(root_path.join(rel)).ok().map(|m| m.len());
    // Unstaged diffs are by far the common path (the change-overview bar asks for one after every save):
    // a stat is enough to catch a large worktree file without adding git subprocesses. A large file being
    // deleted on the index side is rare and still caught by the patch-size check after collection.
    if !staged {
        return worktree.is_some_and(|size| size > MAX_FULL_CONTEXT_FILE_BYTES);
    }
    let largest = blob_size(root, &format!(":{rel}"))
        .into_iter()
        .chain(blob_size(root, &format!("HEAD:{rel}")))
        .max();
    largest.is_some_and(|size| size > MAX_FULL_CONTEXT_FILE_BYTES)
}

/// Cut a patch at the last complete line before `max_bytes`, never splitting a UTF-8 code point.
/// A cut hunk is still readable by the frontend; the warning explains that content was omitted.
fn truncate_patch(patch: &str, max_bytes: usize) -> String {
    if patch.len() <= max_bytes {
        return patch.to_string();
    }
    let mut end = 0;
    for (index, _) in patch.char_indices() {
        if index > max_bytes {
            break;
        }
        end = index;
    }
    let prefix = &patch[..end];
    let cut = prefix.rfind('\n').map_or(end, |line| line + 1);
    patch[..cut].to_string()
}

#[tauri::command(async)]
pub fn git_diff_full(
    app: AppHandle,
    window: Window,
    state: State<'_, AppState>,
    root: String,
    rel: String,
    staged: bool,
    against_head: Option<bool>,
    preview: Option<bool>,
    request_id: Option<String>,
    ignore_whitespace: Option<bool>,
    include_encoding: Option<bool>,
) -> AppResult<GitDiffFull> {
    let root_path = state.authorize_window(window.label(), &root)?;
    let job = request_id
        .as_deref()
        .map(|id| super::git_graph::read_job(&state, &window, &root, id))
        .transpose()?;
    let mut diff = read_diff_full_with_mode_cancel(
        &root_path,
        &rel,
        staged,
        against_head.unwrap_or(false) && !staged,
        preview.unwrap_or(false).then(|| preview_limits(&app)),
        job.as_ref().map(|guard| &guard.job.cancel),
        ignore_whitespace.unwrap_or(false),
    )?;
    if include_encoding == Some(true) && preview == Some(true) && !diff.truncated && !diff.binary {
        if let Some(guard) = job.as_ref() {
            diff.format = super::git_graph::working_preview_format(
                &root_path,
                &rel,
                staged,
                against_head.unwrap_or(false),
                &guard.job.cancel,
            );
        }
    }
    Ok(diff)
}

pub(super) fn read_diff_full(root_path: &Path, rel: &str, staged: bool) -> AppResult<GitDiffFull> {
    read_diff_full_with_base(root_path, rel, staged, false)
}
fn read_diff_full_with_base(
    root_path: &Path,
    rel: &str,
    staged: bool,
    against_head: bool,
) -> AppResult<GitDiffFull> {
    read_diff_full_with_mode(root_path, rel, staged, against_head, None)
}
pub(super) fn read_diff_full_with_mode(
    root_path: &Path,
    rel: &str,
    staged: bool,
    against_head: bool,
    preview: Option<PreviewValues>,
) -> AppResult<GitDiffFull> {
    read_diff_full_with_mode_cancel(root_path, rel, staged, against_head, preview, None, false)
}
fn read_diff_full_with_mode_cancel(
    root_path: &Path,
    rel: &str,
    staged: bool,
    against_head: bool,
    preview: Option<PreviewValues>,
    cancel: Option<&AtomicBool>,
    ignore_whitespace: bool,
) -> AppResult<GitDiffFull> {
    let abs = crate::state::resolve_in_root(root_path, rel)?;
    crate::state::assert_preview_inside(root_path, &abs)?;
    let root_str = root_path.to_string_lossy().to_string();
    let [file, descendants] = file_pathspecs(rel);
    let has_head =
        !against_head || run_text_cancel(&root_str, &["rev-parse", "--verify", "HEAD"], cancel)?.0;

    let collect = |options: &[&'static str]| -> AppResult<String> {
        let mut args = diff_args(options, staged);
        if against_head && has_head {
            args.push("HEAD");
        }
        if against_head && !has_head {
            args.extend(["--no-index", "--", "/dev/null", rel]);
        } else {
            args.extend(["--", &file, &descendants]);
        }
        let (_, stdout, stderr) = run_bytes_with_deadline_cancel(
            &root_str,
            &args,
            READ_TIMEOUT,
            "git.readTimeout",
            Some(
                preview
                    .as_ref()
                    .map_or(MAX_FULL_DIFF_BYTES, |limits| limits.bytes)
                    + 1,
            ),
            cancel,
        )?;
        let text = String::from_utf8_lossy(&stdout).to_string();
        if !text.trim().is_empty() {
            return Ok(text);
        }

        // Empty diff != whole file added: an unchanged tracked file also gives an empty `git diff`,
        // so diffing /dev/null again would treat the whole file as added (a full-height green bar).
        // Only untracked files take the fallback.
        if staged || has_head && is_tracked(&root_str, rel, cancel)? {
            if !stderr.trim().is_empty() {
                return Err(AppError::new(stderr.trim().to_string()));
            }
            return Ok(String::new());
        }

        // Untracked file: diff against /dev/null, which equals "whole file added"
        let mut args = vec![
            "--literal-pathspecs",
            "diff",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--no-index",
        ];
        args.extend_from_slice(options);
        args.extend(["--", "/dev/null", rel]);
        let (_, raw, _) = run_bytes_with_deadline_cancel(
            &root_str,
            &args,
            READ_TIMEOUT,
            "git.readTimeout",
            Some(
                preview
                    .as_ref()
                    .map_or(MAX_FULL_DIFF_BYTES, |limits| limits.bytes)
                    + 1,
            ),
            cancel,
        )?;
        let fallback = String::from_utf8_lossy(&raw).to_string();
        if fallback.trim().is_empty() {
            if !stderr.trim().is_empty() {
                return Err(AppError::new(stderr.trim().to_string()));
            }
            return Ok(String::new());
        }
        Ok(fallback)
    };

    let full_context =
        preview.is_none() && !needs_context_fallback(&root_str, root_path, rel, staged);
    let standard = preview_patch_options(preview.is_some() && ignore_whitespace);
    let mut patch = collect(if full_context {
        &["-U100000"]
    } else {
        standard
    })?;
    if preview
        .as_ref()
        .is_some_and(|limits| preview_too_large(&patch, limits))
    {
        return Ok(GitDiffFull {
            format: None,
            patch: String::new(),
            binary: false,
            truncated: true,
        });
    }
    let mut truncated = preview.is_none() && !full_context;
    if full_context && patch.len() > MAX_FULL_DIFF_BYTES {
        patch = collect(standard)?;
        truncated = true;
    }
    if patch.len() > MAX_PATCH_BYTES {
        patch = truncate_patch(&patch, MAX_PATCH_BYTES);
        truncated = true;
    }
    let binary = patch.as_bytes().iter().take(8192).any(|b| *b == 0)
        || patch.lines().any(|line| line.starts_with("Binary files"));
    Ok(GitDiffFull {
        format: None,
        patch,
        binary,
        truncated,
    })
}

/// --no-index reports an ordinary difference with exit 1. A historical version of
/// a now-untracked file can be piped in without writing a temporary blob or index.
pub(super) fn read_untracked_patch(
    root: &str,
    rel: &str,
    previous: Option<Vec<u8>>,
    reverse: bool,
    cap: usize,
    cancel: &AtomicBool,
    options: &[&str],
) -> AppResult<Vec<u8>> {
    let file = format!("./{rel}");
    let old = if previous.is_some() { "-" } else { "/dev/null" };
    let (from, to) = if reverse {
        (file.as_str(), old)
    } else {
        (old, file.as_str())
    };
    let mut args = vec![
        "--literal-pathspecs",
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-index",
    ];
    args.extend_from_slice(options);
    args.extend(["--", from, to]);
    let (ok, bytes, error, _) = run_command_with_deadline_inner(
        &mut super::git_graph::local_git(root),
        root,
        &args,
        READ_TIMEOUT,
        "git.readTimeout",
        Some(cap + 1),
        Some(cancel),
        false,
        previous,
    )?;
    if !ok && !bytes.starts_with(b"diff --git ") {
        return Err(if error.trim().is_empty() {
            AppError::c("git.readFailed")
        } else {
            AppError::new(error)
        });
    }
    Ok(bytes)
}

#[tauri::command(async)]
pub fn git_stage(
    state: State<'_, AppState>,
    root: String,
    paths: Vec<String>,
    expected_changes: Option<Vec<GitFile>>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    if let Some(expected) = expected_changes {
        stage_changes(&root_path, paths, &expected)
    } else {
        stage_paths(&root_path, &paths)
    }
}

// read_status sorts each collection by path. A typed batch must match both the
// category and any rename/copy source, even if the destination has not changed.
fn status_file<'a>(files: &'a [GitFile], path: &str) -> Option<&'a GitFile> {
    files
        .binary_search_by(|f| f.path.as_str().cmp(path))
        .ok()
        .map(|i| &files[i])
}

fn check_file_selection(
    status: &GitStatus,
    paths: &[String],
    expected: &[GitFile],
    staged: bool,
    error: &'static str,
) -> AppResult<()> {
    if let Some(message) = &status.error {
        return Err(AppError::new(message.clone()));
    }
    if paths.len() != expected.len() {
        let path = paths
            .get(expected.len())
            .or_else(|| expected.get(paths.len()).map(|f| &f.path));
        return Err(AppError::p(
            error,
            [("path", path.cloned().unwrap_or_default())],
        ));
    }
    for (path, file) in paths.iter().zip(expected) {
        let rows = if staged {
            &status.staged
        } else if file.status == "?" {
            &status.untracked
        } else {
            &status.changes
        };
        // A copy staged from outside a subfolder has no visible original.
        // Unstaging it resets the destination only. Renames need both ends.
        let needs_original = file.status == "R" || (!staged && file.status == "C");
        if file.path != *path
            || status_file(rows, path) != Some(file)
            || (needs_original && file.original_path.is_none())
        {
            return Err(AppError::p(error, [("path", path.clone())]));
        }
    }
    Ok(())
}

fn stage_changes(root: &Path, mut paths: Vec<String>, expected: &[GitFile]) -> AppResult<()> {
    check_file_selection(
        &read_status(root)?,
        &paths,
        expected,
        false,
        "git.fileActionStatusChanged",
    )?;
    paths.extend(
        expected
            .iter()
            .filter(|f| f.status == "R")
            .filter_map(|f| f.original_path.clone()),
    );
    stage_paths(root, &paths)
}

#[derive(Clone, Copy, PartialEq)]
enum IndexAction {
    Stage,
    Unstage { unborn: bool },
}

// Leave room for Git's executable, root and options on Windows (32K command
// line). Count UTF-8 bytes plus quotes and a separator as an upper bound.
pub(super) fn path_argument_count(paths: &[impl AsRef<str>]) -> usize {
    let mut bytes = 0;
    for (i, path) in paths.iter().enumerate() {
        bytes += path.as_ref().len() + 3;
        if bytes > 24 * 1024 {
            return i;
        }
    }
    paths.len()
}

// Never split a single index write. Long selections use the same literal
// pathspecs as the argv form, including subtree exclusions and newlines.
fn mutate_selected_paths<'a>(
    root: &str,
    mut args: Vec<&'a str>,
    paths: &'a [impl AsRef<str>],
) -> AppResult<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let (ok, error) = if path_argument_count(paths) == paths.len() {
        args.push("--");
        args.extend(paths.iter().map(AsRef::as_ref));
        mutation_text(root, &args)?
    } else {
        let mut input = Vec::new();
        for path in paths {
            let path = path.as_ref();
            if path.contains('\0') {
                return Err(AppError::p("path.invalid", [("path", path.to_owned())]));
            }
            if input.len() + path.len() + 1 > super::git_graph::limits().structured_bytes {
                return Err(AppError::c("git.outputLimit"));
            }
            input.extend_from_slice(path.as_bytes());
            input.push(0);
        }
        args.extend(["--pathspec-from-file=-", "--pathspec-file-nul"]);
        let (ok, _, error, _) = run_command_with_deadline_inner(
            &mut git_cmd(root),
            root,
            &args,
            Duration::from_secs(120),
            "git.readTimeout",
            Some(super::git_graph::limits().mutation_log_bytes),
            None,
            false,
            Some(input),
        )?;
        (ok, error)
    };
    if !ok {
        return Err(AppError::new(error.trim().to_owned()));
    }
    Ok(())
}

// Git's index cannot hold both a file and its descendants. Inserting either
// implicitly evicts the other, even with literal pathspecs. Refuse an implicit
// deletion outside the selection and avoid a recursive add of a replacement tree.
fn update_index_selection(
    root: &Path,
    action: IndexAction,
    selected: std::collections::BTreeSet<&str>,
    removals: std::collections::HashSet<&str>,
) -> AppResult<()> {
    let has_selected_child = |path: &str| {
        let prefix = format!("{path}/");
        selected
            .range(prefix.as_str()..)
            .next()
            .is_some_and(|p| p.starts_with(&prefix))
    };
    for &path in &removals {
        if !selected.contains(path)
            && (has_selected_child(path)
                || path
                    .match_indices('/')
                    .any(|(i, _)| selected.contains(&path[..i])))
        {
            return Err(AppError::p(
                "git.indexPathCollision",
                [("path", path.to_owned())],
            ));
        }
    }
    let mut specs = Vec::new();
    for &rel in &selected {
        if rel
            .split('/')
            .any(|segment| matches!(segment, "" | "." | ".."))
        {
            return Err(AppError::p("path.invalid", [("path", rel.to_owned())]));
        }
        let abs = crate::state::resolve_in_root(root, rel)?;
        // An index-only deletion or restore can be below a directory which
        // has become a regular file. Still validate the nearest real ancestor.
        if removals.contains(rel) || action != IndexAction::Stage {
            crate::state::assert_preview_inside(root, &abs)?;
        } else {
            crate::state::assert_inside(root, &abs)?;
        }
        let directory = action == IndexAction::Stage && abs.is_dir() && !abs.join(".git").exists();
        if (removals.contains(rel) || directory) && has_selected_child(rel) {
            // Adding a selected child already removes its former parent.
            // An exclusion on the parent would hide the selected child too.
            continue;
        }
        if directory || (action != IndexAction::Stage && removals.contains(rel)) {
            specs.extend(file_pathspecs(rel));
        } else {
            specs.push(format!(":(literal){rel}"));
        }
    }
    let args = match action {
        IndexAction::Stage => vec!["--no-literal-pathspecs", "add", "-A"],
        IndexAction::Unstage { unborn: false } => {
            vec!["--no-literal-pathspecs", "reset", "-q"]
        }
        // Preserve Git's protection for staged-only content before the first commit.
        IndexAction::Unstage { unborn: true } => {
            vec!["--no-literal-pathspecs", "rm", "--cached", "-q"]
        }
    };
    mutate_selected_paths(&root.to_string_lossy(), args, &specs)
}

pub(super) fn stage_paths(root: &Path, paths: &[String]) -> AppResult<()> {
    if paths.is_empty() {
        return Ok(());
    }
    // Only inspect tracked deletions, without walking every untracked directory.
    let (ok, output, error) = run_bytes(
        &root.to_string_lossy(),
        &[
            "diff-files",
            "--relative",
            "--no-renames",
            "--name-only",
            "--diff-filter=D",
            "-z",
            "--",
        ],
    )?;
    if !ok {
        return Err(AppError::new(error));
    }
    let deleted = std::str::from_utf8(&output).map_err(|_| AppError::c("git.readFailed"))?;
    update_index_selection(
        root,
        IndexAction::Stage,
        paths.iter().map(String::as_str).collect(),
        deleted.split_terminator('\0').collect(),
    )
}

#[tauri::command(async)]
pub fn git_unstage(
    state: State<'_, AppState>,
    root: String,
    paths: Vec<String>,
    expected_changes: Option<Vec<GitFile>>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    unstage_changes(&root_path, &paths, expected_changes.as_deref())
}

#[cfg(test)]
pub(super) fn unstage_paths(root: &Path, paths: &[String]) -> AppResult<()> {
    unstage_changes(root, paths, None)
}

fn unstage_changes(root: &Path, paths: &[String], expected: Option<&[GitFile]>) -> AppResult<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let status = read_status(root)?;
    if let Some(expected) = expected {
        check_file_selection(
            &status,
            paths,
            expected,
            true,
            "git.fileActionStatusChanged",
        )?;
    }
    let mut selected: std::collections::BTreeSet<_> = paths.iter().map(String::as_str).collect();
    let mut removals = std::collections::HashSet::new();
    let mut staged = std::collections::HashSet::new();
    for file in &status.staged {
        staged.insert(file.path.as_str());
        if matches!(file.status.as_str(), "A" | "R" | "C") {
            removals.insert(file.path.as_str());
        }
        // A rename owns both paths. A copy only owns its destination, even
        // when a separate edit to its source is already in the index.
        if file.status == "R" && selected.contains(file.path.as_str()) {
            if let Some(original) = file.original_path.as_deref() {
                selected.insert(original);
            }
        }
    }
    if let Some(path) = paths.iter().find(|path| !staged.contains(path.as_str())) {
        return Err(AppError::p(
            "git.fileActionStatusChanged",
            [("path", path.clone())],
        ));
    }
    update_index_selection(
        root,
        IndexAction::Unstage {
            unborn: status.head.is_empty(),
        },
        selected,
        removals,
    )
}

#[tauri::command(async)]
pub fn git_discard(
    state: State<'_, AppState>,
    root: String,
    paths: Vec<String>,
    from_index: Option<bool>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    discard_paths(&root_path, &paths, from_index.unwrap_or(false))
}

// ls-files has no --pathspec-from-file. Bound its read-only argument lists
// while retaining the same total output cap across the entire selection.
fn discard_index_entries(root: &str, mut paths: &[String], unmerged: bool) -> AppResult<Vec<u8>> {
    let mut entries = Vec::new();
    while !paths.is_empty() {
        let (batch, remaining) = paths.split_at(path_argument_count(paths).max(1));
        paths = remaining;
        let mut args = vec!["--literal-pathspecs", "ls-files", "-z"];
        if unmerged {
            args.push("-u");
        }
        args.push("--");
        args.extend(batch.iter().map(String::as_str));
        let (ok, listed, error) = run_bytes(root, &args)?;
        if !ok {
            return Err(AppError::new(error));
        }
        if entries.len() + listed.len() > super::git_graph::limits().structured_bytes {
            return Err(AppError::c("git.outputLimit"));
        }
        entries.extend(listed);
    }
    Ok(entries)
}

fn discard_paths(root_path: &Path, paths: &[String], from_index: bool) -> AppResult<()> {
    let root_str = root_path.to_string_lossy().to_string();
    if paths.is_empty() {
        return Ok(());
    }

    for rel in paths {
        let abs = crate::state::resolve_in_root(root_path, rel)?;
        crate::state::assert_inside(root_path, &abs)?;
    }

    if !discard_index_entries(&root_str, paths, true)?.is_empty() {
        return Err(AppError::c("git.conflictCannotDiscard"));
    }

    let mut tracked = Vec::new();
    let mut untracked = Vec::new();
    let listed = discard_index_entries(&root_str, paths, false)?;
    let indexed: std::collections::HashSet<&[u8]> = listed
        .split(|byte| *byte == 0)
        .filter(|path| !path.is_empty())
        .collect();
    for rel in paths {
        if indexed.contains(rel.as_bytes()) {
            // Some Git versions report success while skipping a nonempty directory at a
            // tracked file path. Reject before restoring anything, preserving local contents.
            let abs = crate::state::resolve_in_root(root_path, rel)?;
            match std::fs::symlink_metadata(&abs) {
                Ok(meta) if meta.is_dir() => {
                    return Err(AppError::p("git.discardDirectory", [("path", rel.clone())]));
                }
                Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                    return Err(error.into());
                }
                _ => {}
            }
            tracked.push(rel.as_str());
        } else if from_index {
            return Err(AppError::p("git.notTracked", [("path", rel.clone())]));
        } else {
            untracked.push(rel);
        }
    }

    if !tracked.is_empty() {
        let mut args = vec!["--literal-pathspecs", "restore", "--worktree"];
        if !from_index {
            args.push("--source=HEAD");
        }
        mutate_selected_paths(&root_str, args, &tracked)?;
    }

    for rel in untracked {
        let abs = crate::state::resolve_in_root(root_path, rel)?;
        crate::state::assert_inside(root_path, &abs)?;
        if abs.is_file() {
            std::fs::remove_file(&abs)?;
        }
    }
    Ok(())
}

/// Successful paths are reported even when a later operation fails.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GitDiscardResult {
    pub restored: Vec<String>,
    pub deleted: Vec<String>,
    pub error: Option<AppError>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GitRemoveResult {
    pub deleted: Vec<String>,
    pub error: Option<AppError>,
}

fn source_file(root: &Path, rel: &str) -> AppResult<std::path::PathBuf> {
    let abs = crate::state::resolve_in_root(root, rel)?;
    if let Some(parent) = abs.parent() {
        crate::state::assert_inside(root, parent)?;
    }
    if rel
        .split(['/', '\\'])
        .any(|part| part.eq_ignore_ascii_case(".git"))
    {
        return Err(AppError::p(
            "path.outsideWorkspace",
            [("path", rel.to_owned())],
        ));
    }
    let meta = std::fs::symlink_metadata(&abs)?;
    if meta.is_dir() {
        return Err(AppError::p(
            "git.fileActionDirectory",
            [("path", rel.to_owned())],
        ));
    }
    if !meta.is_file() && !meta.file_type().is_symlink() {
        return Err(AppError::p(
            "git.fileActionStatusChanged",
            [("path", rel.to_owned())],
        ));
    }
    if !meta.file_type().is_symlink() {
        crate::state::assert_inside(root, &abs)?;
    }
    Ok(abs)
}

fn preflight_source_files(root: &Path, paths: &[String], untracked_only: bool) -> AppResult<()> {
    let status = read_status(root)?;
    let valid: std::collections::HashSet<&str> = if untracked_only {
        status
            .untracked
            .iter()
            .map(|file| file.path.as_str())
            .collect()
    } else {
        status
            .staged
            .iter()
            .chain(&status.changes)
            .chain(&status.untracked)
            .chain(&status.conflicts)
            .map(|file| file.path.as_str())
            .collect()
    };
    for rel in paths {
        source_file(root, rel)?;
        if !valid.contains(rel.as_str()) {
            return Err(AppError::p(
                "git.fileActionStatusChanged",
                [("path", rel.clone())],
            ));
        }
    }
    Ok(())
}

fn remove_source_files(root: &Path, paths: &[String]) -> AppResult<GitRemoveResult> {
    preflight_source_files(root, paths, false)?;
    let mut result = GitRemoveResult {
        deleted: Vec::new(),
        error: None,
    };
    let mut seen = std::collections::HashSet::new();
    for rel in paths {
        if !seen.insert(rel) {
            continue;
        }
        let removal = source_file(root, rel)
            .and_then(|abs| std::fs::remove_file(abs).map_err(AppError::from));
        if let Err(error) = removal {
            result.error = Some(error);
            break;
        }
        result.deleted.push(rel.clone());
    }
    Ok(result)
}

#[tauri::command(async)]
pub fn git_remove_files(
    state: State<'_, AppState>,
    root: String,
    paths: Vec<String>,
) -> AppResult<GitRemoveResult> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    remove_source_files(&root, &paths)
}

static IGNORE_WRITE_LOCK: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

fn ignore_pattern(rel: &str) -> AppResult<String> {
    if rel.contains(['\n', '\r']) {
        return Err(AppError::p(
            "git.ignoreUnrepresentable",
            [("path", rel.to_owned())],
        ));
    }
    let mut pattern = String::from("/");
    for ch in rel.chars() {
        if matches!(ch, '\\' | '*' | '?' | '[' | ']' | ' ' | '\t') {
            pattern.push('\\');
        }
        pattern.push(ch);
    }
    Ok(pattern)
}

fn ignore_source_files(root: &Path, paths: &[String]) -> AppResult<()> {
    let _guard = IGNORE_WRITE_LOCK.lock();
    preflight_source_files(root, paths, true)?;
    let patterns: Vec<String> = paths
        .iter()
        .map(|rel| ignore_pattern(rel))
        .collect::<AppResult<_>>()?;
    let target = root.join(".gitignore");
    match std::fs::symlink_metadata(&target) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(AppError::c("fs.symlinkUnsupported"))
        }
        Ok(meta) if !meta.is_file() => {
            return Err(AppError::p(
                "git.fileActionDirectory",
                [("path", ".gitignore".to_owned())],
            ));
        }
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
        _ => {}
    }
    let mut contents = match std::fs::read_to_string(&target) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(error) => return Err(error.into()),
    };
    let newline = if contents.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let mut seen: std::collections::HashSet<String> = contents.lines().map(str::to_owned).collect();
    let mut changed = false;
    for pattern in patterns {
        if !seen.insert(pattern.clone()) {
            continue;
        }
        if !contents.is_empty() && !contents.ends_with('\n') {
            contents.push_str(newline);
        }
        contents.push_str(&pattern);
        contents.push_str(newline);
        changed = true;
    }
    if changed {
        paths::write_atomic(&target, contents.as_bytes())?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn git_ignore_files(
    state: State<'_, AppState>,
    root: String,
    paths: Vec<String>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root = state.authorize(&root)?;
    ignore_source_files(&root, &paths)
}

#[path = "git_discard_snapshot.rs"]
mod discard_snapshot;
pub(super) use discard_snapshot::check_snapshot;
pub use discard_snapshot::*;

#[tauri::command(async)]
pub fn git_discard_changes(
    state: State<'_, AppState>,
    root: String,
    tracked_paths: Vec<String>,
    untracked_paths: Vec<String>,
    expected_changes: Option<Vec<GitFile>>,
    snapshot: String,
) -> AppResult<GitDiscardResult> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let paths = tracked_paths
        .iter()
        .chain(&untracked_paths)
        .cloned()
        .collect::<Vec<_>>();
    check_snapshot(&root_path, &paths, &snapshot)?;
    discard_selection(
        &root_path,
        &tracked_paths,
        &untracked_paths,
        expected_changes.as_deref(),
    )
}

fn validate_discard_file(root: &Path, rel: &str) -> AppResult<std::path::PathBuf> {
    let abs = crate::state::resolve_in_root(root, rel)?;
    crate::state::assert_inside(root, &abs)?;
    // Restoring a missing child can replace a parent symlink even if its target
    // is inside this workspace. Never change that unselected path or a nested repo.
    for parent in abs.ancestors().skip(1).take_while(|path| *path != root) {
        match std::fs::symlink_metadata(parent) {
            Ok(meta) if meta.is_symlink() => return Err(AppError::c("fs.symlinkUnsupported")),
            Ok(meta) if !meta.is_dir() || parent.join(".git").exists() => {
                return Err(AppError::p(
                    "git.fileActionDirectory",
                    [("path", parent.display().to_string())],
                ));
            }
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    match std::fs::symlink_metadata(&abs) {
        Ok(meta) if meta.is_dir() => {
            return Err(AppError::p(
                "git.discardDirectory",
                [("path", rel.to_string())],
            ));
        }
        Ok(meta) if !meta.is_file() && !meta.file_type().is_symlink() => {
            return Err(AppError::p(
                "git.discardStatusChanged",
                [("path", rel.to_string())],
            ));
        }
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
        _ => {}
    }
    Ok(abs)
}

#[cfg(test)]
fn discard_changes(
    root: &Path,
    tracked: &[String],
    untracked: &[String],
) -> AppResult<GitDiscardResult> {
    discard_selection(root, tracked, untracked, None)
}

fn discard_selection(
    root: &Path,
    tracked: &[String],
    untracked: &[String],
    expected: Option<&[GitFile]>,
) -> AppResult<GitDiscardResult> {
    preflight_discard(root, tracked, untracked, expected)?;

    let mut restore = Vec::new();
    let mut intents = Vec::new();
    if let Some(files) = expected {
        for file in files {
            match file.status.as_str() {
                "R" => {
                    let original = file.original_path.as_ref().ok_or_else(|| {
                        AppError::p("git.discardStatusChanged", [("path", file.path.clone())])
                    })?;
                    let abs = validate_discard_file(root, original)?;
                    if std::fs::symlink_metadata(abs).is_ok() {
                        return Err(AppError::p(
                            "git.discardStatusChanged",
                            [("path", original.clone())],
                        ));
                    }
                    restore.push(original.clone());
                    intents.push(file.path.clone());
                }
                "A" | "C" => intents.push(file.path.clone()),
                _ => restore.push(file.path.clone()),
            }
        }
    } else {
        restore.extend_from_slice(tracked);
    }

    let mut result = GitDiscardResult {
        restored: Vec::new(),
        deleted: Vec::new(),
        error: None,
    };

    // Restore every tracked file in one `git restore` process. The previous per-file loop spawned
    // several Git processes for every row, which made a large discard-all feel like it had hung.
    if !restore.is_empty() {
        if let Err(error) = discard_paths(root, &restore, true) {
            result.error = Some(error);
            return Ok(result);
        }
        result.restored = restore;
    }

    // Git reports intent-to-add destinations as worktree A/R/C. Restoring them
    // would leave an empty file. Remove only the placeholder, then use the
    // normal untracked safety checks before unlinking the confirmed name.
    if !intents.is_empty() {
        if let Err(error) = remove_intent_entries(root, &intents) {
            result.error = Some(error);
            return Ok(result);
        }
    }
    if !untracked.is_empty() || !intents.is_empty() {
        let mut deletions = intents;
        deletions.extend_from_slice(untracked);
        let indexed = match discard_index_entries(&root.to_string_lossy(), &deletions, false) {
            Ok(indexed) => indexed,
            Err(error) => {
                result.error = Some(error);
                return Ok(result);
            }
        };
        let indexed: std::collections::HashSet<&[u8]> = indexed
            .split(|byte| *byte == 0)
            .filter(|path| !path.is_empty())
            .collect();
        if let Some(rel) = deletions
            .iter()
            .find(|rel| indexed.contains(rel.as_bytes()))
        {
            result.error = Some(AppError::p(
                "git.discardStatusChanged",
                [("path", rel.clone())],
            ));
            return Ok(result);
        }

        for rel in deletions {
            let abs = match validate_discard_file(root, &rel) {
                Ok(abs) => abs,
                Err(error) => {
                    result.error = Some(error);
                    return Ok(result);
                }
            };
            if let Err(error) = std::fs::remove_file(abs) {
                result.error = Some(error.into());
                return Ok(result);
            }
            result.deleted.push(rel);
        }
    }

    Ok(result)
}

fn remove_intent_entries(root: &Path, paths: &[String]) -> AppResult<()> {
    let root = root.to_string_lossy();
    // A previous restore may have taken time. Recheck that every destination
    // is still an intent-to-add, even after an R/C pair has become an A.
    let (ok, added, error) = run_bytes(
        &root,
        &[
            "diff-files",
            "--relative",
            "--no-renames",
            "--diff-filter=A",
            "--name-only",
            "-z",
            "--",
        ],
    )?;
    if !ok {
        return Err(AppError::new(error));
    }
    let intents: std::collections::HashSet<_> = added.split(|byte| *byte == 0).collect();
    if let Some(path) = paths.iter().find(|path| !intents.contains(path.as_bytes())) {
        return Err(AppError::p(
            "git.discardStatusChanged",
            [("path", path.clone())],
        ));
    }
    mutate_selected_paths(
        &root,
        vec!["--literal-pathspecs", "rm", "--cached", "-q"],
        paths,
    )
}

#[cfg(test)]
fn apply_discard_change(root: &Path, rel: &str, tracked: bool) -> AppResult<()> {
    // Repeat the boundary/type check just before touching each path.
    let abs = validate_discard_file(root, rel)?;
    if tracked {
        discard_paths(root, &[rel.to_string()], true)
    } else {
        // A concurrent git add must never turn an untracked deletion into a tracked deletion.
        let (ok, indexed, error) = run_bytes(
            &root.to_string_lossy(),
            &["--literal-pathspecs", "ls-files", "-z", "--", rel],
        )?;
        if !ok {
            return Err(AppError::new(error));
        }
        if !indexed.is_empty() {
            return Err(AppError::p(
                "git.discardStatusChanged",
                [("path", rel.to_string())],
            ));
        }
        std::fs::remove_file(abs)?;
        Ok(())
    }
}

#[cfg(test)]
fn discard_changes_with(
    root: &Path,
    tracked: &[String],
    untracked: &[String],
    mut apply: impl FnMut(&str, bool) -> AppResult<()>,
) -> AppResult<GitDiscardResult> {
    preflight_discard(root, tracked, untracked, None)?;
    let mut result = GitDiscardResult {
        restored: Vec::new(),
        deleted: Vec::new(),
        error: None,
    };
    for (paths, is_tracked) in [(tracked, true), (untracked, false)] {
        for rel in paths {
            if let Err(error) = apply(rel, is_tracked) {
                result.error = Some(error);
                return Ok(result);
            }
            if is_tracked {
                result.restored.push(rel.clone());
            } else {
                result.deleted.push(rel.clone());
            }
        }
    }
    Ok(result)
}

/// Validate the complete confirmation snapshot before any mutation. In particular, never silently
/// filter paths that were staged, ignored, conflicted or otherwise reclassified.
fn preflight_discard(
    root: &Path,
    tracked: &[String],
    untracked: &[String],
    expected_changes: Option<&[GitFile]>,
) -> AppResult<()> {
    for rel in tracked.iter().chain(untracked) {
        validate_discard_file(root, rel)?;
    }
    let status = read_status(root)?;
    if let Some(error) = status.error {
        return Err(AppError::new(error));
    }
    let mut seen = std::collections::HashSet::new();
    for (paths, expected) in [(tracked, &status.changes), (untracked, &status.untracked)] {
        for rel in paths {
            if status_file(&status.conflicts, rel).is_some() {
                return Err(AppError::c("git.conflictCannotDiscard"));
            }
            if !seen.insert(rel) || status_file(expected, rel).is_none() {
                return Err(AppError::p(
                    "git.discardStatusChanged",
                    [("path", rel.clone())],
                ));
            }
        }
    }
    if let Some(expected) = expected_changes {
        check_file_selection(
            &status,
            tracked,
            expected,
            false,
            "git.discardStatusChanged",
        )?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn git_commit(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    message: String,
    options: Option<super::git_ui::GitCommitOptions>,
) -> AppResult<super::git_history::CommitResult> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let output = commit_with_options(&root_path, &message, &options.unwrap_or_default())?;
    Ok(super::git_history::committed(
        &app, &root_path, &message, output,
    ))
}

fn check_submodules_enabled(root: &str) -> AppResult<bool> {
    let (ok, value) = run_text_with_timeout(
        root,
        &["config", "--bool", "--get", "gitgt.checkSubmodules"],
    )?;
    Ok(!ok || value.trim() == "true")
}
pub(super) fn submodule_push_prefix(root: &str) -> AppResult<Vec<String>> {
    Ok(if check_submodules_enabled(root)? {
        vec!["-c".into(), "push.recurseSubmodules=check".into()]
    } else {
        vec![]
    })
}
fn check_submodule_worktrees(root: &str) -> AppResult<()> {
    let top = repo_paths(root)?.ok_or_else(|| AppError::c("git.notRepo"))?;
    super::git_nested::check_worktrees(&top.toplevel)
}

// Use Git's staged object IDs rather than file names or index mtimes, which can
// change during ordinary status refreshes. Only paid on failure or explicit retry.
fn commit_snapshot(root: &str) -> AppResult<String> {
    use super::git_graph::{hash_output, strings};
    ensure_no_operation(root)?;
    let branch = hash_output(
        root,
        &strings(&[
            "status",
            "--porcelain=v2",
            "--branch",
            "--untracked-files=no",
            "-z",
        ]),
    )?;
    let staged = hash_output(root, &strings(&["ls-files", "--stage", "-z"]))?;
    Ok(format!("{branch:x?}{staged:x?}"))
}

pub(super) fn commit_with_options(
    root_path: &Path,
    message: &str,
    options: &super::git_ui::GitCommitOptions,
) -> AppResult<String> {
    let root_str = root_path.to_string_lossy().to_string();
    let empty_message = message.trim().is_empty();
    if empty_message && !options.allow_empty_message {
        return Err(AppError::c("git.emptyMessage"));
    }
    if check_submodules_enabled(&root_str)? {
        check_submodule_worktrees(&root_str)?;
    }

    if let Some(expected) = &options.retry_snapshot {
        if !options.skip_hooks || options.amend || &commit_snapshot(&root_str)? != expected {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    // git_cmd() sends stdin to /dev/null by default, but commit -F - reads the message from stdin:
    // this must be a pipe, otherwise git sees EOF and wrongly reports "empty commit message".
    let hook_bypass = (options.amend || options.skip_hooks)
        .then(OneShotHooksBypass::new)
        .transpose()?;
    let mut command = git_cmd(&root_str);
    if let Some(identity) = &options.identity {
        super::git_ui::validate_identity(identity)?;
        command
            .env("GIT_COMMITTER_NAME", &identity.name)
            .env("GIT_COMMITTER_EMAIL", &identity.email)
            .env("GIT_AUTHOR_NAME", &identity.name)
            .env("GIT_AUTHOR_EMAIL", &identity.email);
    }
    super::git_signing::configure_command(&mut command, &root_str, options.sign)?;
    let mut args = Vec::new();
    if let Some(hook_bypass) = &hook_bypass {
        hook_bypass.prepend_to(&mut args);
    }
    args.extend([
        "commit".to_owned(),
        "-F".to_owned(),
        "-".to_owned(),
        if options.sign {
            "--gpg-sign".to_owned()
        } else {
            "--no-gpg-sign".to_owned()
        },
    ]);
    if options.amend {
        args.push("--amend".to_owned());
    }
    if empty_message {
        args.push("--allow-empty-message".to_owned());
    }
    if options.sign_off {
        args.push("--signoff".to_owned());
    }
    if options.amend && options.reset_author {
        args.push("--reset-author".to_owned());
    }
    let mut input = message.trim_end().to_owned();
    if !input.ends_with('\n') {
        input.push('\n');
    }
    let refs: Vec<_> = args.iter().map(String::as_str).collect();
    let (ok, stdout, stderr, failed_hook) = run_command_with_deadline_inner(
        &mut command,
        &root_str,
        &refs,
        Duration::from_secs(super::git_graph::limits().operation_timeout_seconds),
        "git.timeout",
        Some(super::git_graph::limits().mutation_log_bytes),
        None,
        true,
        Some(input.into_bytes()),
    )?;
    let stdout = String::from_utf8_lossy(&stdout).into_owned();
    if !ok {
        let message = if stderr.trim().is_empty() {
            stdout
        } else {
            stderr
        };
        let mut error = friendly_commit_error(message.trim());
        if failed_hook && hook_bypass.is_none() {
            if let Ok(key) = commit_snapshot(&root_str) {
                error.params.insert("retrySnapshot", key);
            }
            error.params.insert("failedHook", "true".to_owned());
        }
        return Err(error);
    }
    Ok(stdout.trim().to_string())
}

/// git's own English hints do not help users much, so the known ones become actionable errors.
/// The real cause (message never reaching git) was fixed in git_commit; this is just a fallback.
fn friendly_commit_error(raw: &str) -> AppError {
    if raw.contains("Aborting commit due to empty commit message") {
        return AppError::c("git.emptyCommitMessage");
    }
    if raw.contains("nothing to commit") || raw.contains("no changes added to commit") {
        return AppError::c("git.nothingStaged");
    }
    // Anything else is git's own output: show it as-is, no translation
    AppError::new(raw)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitUndoResult {
    pub message: String,
    /// Post-reset status saves the frontend a second status round-trip; None falls back to a normal refresh.
    pub status: Option<GitStatus>,
}

/// Undo the last commit: changes stay staged, and the full message of the undone commit is
/// returned so the frontend can refill the commit box. For the only commit, delete the branch ref
/// (back to unborn) and leave index and worktree untouched.
#[tauri::command(async)]
pub fn git_undo_commit(state: State<'_, AppState>, root: String) -> AppResult<GitUndoResult> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    undo_commit(&root_path)
}

/// Reject history / worktree rewrites while merge, rebase, cherry-pick, revert or `git am` is running.
/// Undo/history rewrites retain this guard; explicit reset-all has its own confirmed cleanup path.
fn ensure_no_operation(root_str: &str) -> AppResult<()> {
    match repo_paths(root_str)? {
        Some(paths) => {
            if let Some(op) = detect_operation(&paths.gitdir) {
                // One code per operation so each language can phrase it naturally
                let code = match op.kind.as_str() {
                    "rebase" => "git.rebaseInProgress",
                    "am" => "git.amInProgress",
                    "cherry-pick" => "git.cherryPickInProgress",
                    "revert" => "git.revertInProgress",
                    _ => "git.mergeInProgress",
                };
                return Err(AppError::c(code));
            }
            // Batch revert / cherry-pick have no CHERRY_PICK_HEAD, only the sequencer directory
            if paths.gitdir.join("sequencer").is_dir() {
                return Err(AppError::c("git.sequencerRunning"));
            }
            Ok(())
        }
        None => Err(AppError::c("git.notRepo")),
    }
}

fn undo_head(root: &str) -> AppResult<(String, Option<String>)> {
    let (ok, head) = run_text(root, &["rev-parse", "--verify", "HEAD"])?;
    if !ok {
        return Err(AppError::c("git.noCommitToUndo"));
    }
    super::git_graph::valid_sha(head.trim())?;
    Ok((head.trim().to_owned(), attached_branch(root, None)?))
}

fn apply_undo(root: &str, expected: (String, Option<String>)) -> AppResult<()> {
    let (head, branch) = &expected;
    let (parent_ok, parent) = run_text(root, &["rev-parse", "--verify", &format!("{head}^1")])?;
    let reference;
    let args = if parent_ok {
        super::git_graph::valid_sha(parent.trim())?;
        vec!["reset", "--soft", parent.trim()]
    } else {
        // A shallow boundary also looks parentless to revision traversal. Only the
        // original commit headers can prove it is safe to return to an unborn branch.
        let (ok, raw) = run_text(root, &["--no-replace-objects", "cat-file", "commit", head])?;
        let is_root = ok
            && raw.split_once("\n\n").is_some_and(|(headers, _)| {
                headers.starts_with("tree ")
                    && !headers.lines().any(|line| line.starts_with("parent "))
            });
        if !is_root {
            return Err(AppError::c("git.undoParentUnavailable"));
        }
        let name = branch
            .as_ref()
            .ok_or_else(|| AppError::c("git.detachedUndo"))?;
        reference = format!("refs/heads/{name}");
        vec!["update-ref", "-d", reference.as_str(), head.as_str()]
    };
    if undo_head(root)? != expected {
        return Err(AppError::c("git.graphChanged"));
    }
    let (ok, text) = mutation_text(root, &args)?;
    if !ok {
        return Err(AppError::new(text.trim().to_owned()));
    }
    Ok(())
}

pub(super) fn undo_commit(root_path: &Path) -> AppResult<GitUndoResult> {
    let root = root_path.to_string_lossy();
    ensure_no_operation(&root)?;
    let expected = undo_head(&root)?;
    let (ok, message) = run_text(
        &root,
        &[
            "log",
            "-1",
            "--no-show-signature",
            "--format=%B",
            &expected.0,
            "--",
        ],
    )?;
    if !ok {
        return Err(AppError::new(message.trim().to_owned()));
    }
    apply_undo(&root, expected)?;
    let message = message.trim().to_owned();
    let status = read_status(root_path).ok();
    Ok(GitUndoResult { message, status })
}

#[tauri::command(async)]
pub fn git_stash(
    state: State<'_, AppState>,
    root: String,
    message: Option<String>,
    identity: Option<super::git_ui::GitIdentity>,
    keep_index: Option<bool>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let _guard = STASH_LOCK.lock();
    let root_path = state.authorize(&root)?;
    if message.is_none() && identity.is_none() && !keep_index.unwrap_or(false) {
        return stash_push(&root_path);
    }
    let mut args: Vec<String> = Vec::new();
    if let Some(identity) = identity {
        super::git_ui::validate_identity(&identity)?;
        args.extend([
            "-c".into(),
            format!("user.name={}", identity.name),
            "-c".into(),
            format!("user.email={}", identity.email),
        ]);
    }
    args.extend(["stash".into(), "push".into()]);
    if keep_index.unwrap_or(false) {
        args.push("--keep-index".into());
    }
    if let Some(message) = message.filter(|value| !value.trim().is_empty()) {
        if message.contains('\0') || message.len() > 4000 {
            return Err(AppError::c("git.invalidStashMessage"));
        }
        args.extend(["-m".into(), message]);
    }
    let refs: Vec<_> = args.iter().map(String::as_str).collect();
    let (ok, text) = run_with_timeout(&root_path.to_string_lossy(), &refs, NET_TIMEOUT)?;
    if !ok {
        return Err(AppError::new(text));
    }
    Ok(text)
}

/// Stash the tracked index + worktree changes. Untracked files stay in place: a GUI "stash" that
/// silently hides newly created files is more surprising than git's own default.
pub(super) fn stash_push(root: &Path) -> AppResult<String> {
    let root_str = root.to_string_lossy().to_string();
    let (ok, text) = mutation_text(&root_str, &["stash", "push"])?;
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    Ok(text)
}

#[tauri::command(async)]
pub fn git_stash_pop(
    state: State<'_, AppState>,
    root: String,
    sha: Option<String>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let _guard = STASH_LOCK.lock();
    let root_path = state.authorize(&root)?;
    if let Some(sha) = sha {
        return stash_pop_selected(&root_path, &sha);
    }
    stash_pop(&root_path)
}

pub(super) fn stash_pop_selected(root: &Path, sha: &str) -> AppResult<String> {
    if !matches!(sha.len(), 40 | 64) || !sha.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(AppError::c("git.stashMissing"));
    }
    let root = root.to_string_lossy();
    let (ok, listed) = run_text_with_timeout(&root, &["stash", "list", "--format=%gd%x00%H"])?;
    if !ok
        || !listed
            .lines()
            .any(|line| line.split_once('\0').is_some_and(|(_, id)| id == sha))
    {
        return Err(AppError::c("git.stashMissing"));
    }
    let (ok, applied) = run_with_timeout(&root, &["stash", "apply", sha], NET_TIMEOUT)?;
    if !ok {
        return Err(AppError::new(applied));
    }
    let (_, current) = run_text_with_timeout(&root, &["stash", "list", "--format=%gd%x00%H"])?;
    let selector = current.lines().find_map(|line| {
        line.split_once('\0')
            .filter(|(_, id)| *id == sha)
            .map(|(selector, _)| selector)
    });
    if let Some(selector) = selector {
        let (ok, text) = run_with_timeout(&root, &["stash", "drop", selector], NET_TIMEOUT)?;
        if !ok {
            return Err(AppError::new(text));
        }
    }
    Ok(applied)
}

fn stash_selector(root: &str, sha: &str) -> AppResult<String> {
    super::git_graph::valid_sha(sha)?;
    let bytes = super::git_graph::bounded(
        root,
        &super::git_graph::strings(&["stash", "list", "--format=%gd%x00%H"]),
        512 * 1024,
        None,
    )?;
    String::from_utf8_lossy(&bytes)
        .lines()
        .find_map(|line| {
            line.split_once('\0')
                .filter(|(_, id)| *id == sha)
                .map(|(selector, _)| selector.to_owned())
        })
        .ok_or_else(|| AppError::c("git.stashMissing"))
}
/// Only a successful affirmative probe grants access. The Git process runs in the C
/// locale; classify failures from stderr, never a path or diagnostics mixed into stdout.
fn worktree_probe(ok: bool, stdout: &[u8], stderr: &str) -> AppResult<()> {
    if ok {
        return match stdout.trim_ascii() {
            b"true" => Ok(()),
            b"false" => Err(AppError::c("git.notRepo")),
            _ => Err(AppError::c("git.worktreeCheckFailed")),
        };
    }
    let diagnostic = stderr.trim_start();
    if diagnostic.starts_with("fatal: not a git repository")
        || diagnostic.starts_with("fatal: cannot use bare repository ")
    {
        Err(AppError::c("git.notRepo"))
    } else if diagnostic.starts_with("xcrun: error:") {
        // The macOS launcher itself can start even when it cannot load the Git toolchain.
        Err(AppError::c("git.unavailable"))
    } else {
        Err(AppError::c("git.worktreeCheckFailed"))
    }
}
pub(crate) fn require_work_repo(root: &str) -> AppResult<()> {
    let (ok, stdout, stderr) =
        run_bytes_with_timeout(root, &["rev-parse", "--is-inside-work-tree"])?;
    worktree_probe(ok, &stdout, &stderr)
}
#[tauri::command(async)]
pub fn git_stash_action(
    state: State<'_, AppState>,
    root: String,
    sha: String,
    action: String,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let _guard = STASH_LOCK.lock();
    stash_action(&state.authorize(&root)?.to_string_lossy(), &sha, &action)
}
pub(super) fn stash_action(root: &str, sha: &str, action: &str) -> AppResult<String> {
    require_work_repo(root)?;
    let selector = stash_selector(root, sha)?;
    let args = match action {
        "apply" => vec!["stash", "apply", sha],
        "delete" => vec!["stash", "drop", &selector],
        _ => return Err(AppError::c("git.invalidQuery")),
    };
    let (ok, output) = run_with_timeout(root, &args, NET_TIMEOUT)?;
    if !ok {
        return Err(AppError::new(output));
    }
    Ok(output)
}

/// Pop the latest stash. A conflict makes git exit non-zero after partially applying the stash;
/// the raw git output is returned so the frontend can refresh first and then show the conflict.
fn stash_pop(root: &Path) -> AppResult<String> {
    let root_str = root.to_string_lossy().to_string();
    let (ok, text) = mutation_text(&root_str, &["stash", "pop"])?;
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    Ok(text)
}

#[tauri::command(async)]
pub fn git_stash_count(state: State<'_, AppState>, root: String) -> AppResult<u32> {
    let root_path = state.authorize(&root)?;
    stash_count(&root_path)
}

/// Number of stash entries; only asked when the "more actions" menu opens, never on status polls.
pub(super) fn stash_count(root: &Path) -> AppResult<u32> {
    let root_str = root.to_string_lossy().to_string();
    let (ok, stdout, stderr) = run_bytes(&root_str, &["stash", "list"])?;
    if !ok {
        return Err(AppError::new(stderr.trim().to_string()));
    }
    Ok(stdout
        .split(|byte| *byte == b'\n')
        .filter(|line| !line.is_empty())
        .count() as u32)
}

#[tauri::command(async)]
pub fn git_reset_all(
    state: State<'_, AppState>,
    root: String,
    remove_untracked: Option<bool>,
) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root = root_path.to_string_lossy();
    let preview = super::git_graph_actions::return_preview(&root, None)?;
    super::git_graph_actions::execute_return_reset_with_untracked(
        &root,
        &preview,
        remove_untracked.unwrap_or(false),
    )?;
    Ok(())
}

/// `git reset --hard HEAD`: clears staged and unstaged tracked changes, keeps untracked files.
#[cfg(test)]
pub(super) fn reset_all(root: &Path) -> AppResult<()> {
    reset_all_with_untracked(root, false)
}
#[cfg(test)]
pub(super) fn reset_all_with_untracked(root: &Path, remove_untracked: bool) -> AppResult<()> {
    let root_str = root.to_string_lossy().to_string();
    ensure_reset_paths_are_not_nested_repositories(root)?;

    let (head_ok, _) = run_text(&root_str, &["rev-parse", "--verify", "HEAD"])?;
    if !head_ok {
        return Err(AppError::c("git.noCommitToReset"));
    }

    // Explicit reset-all discards conflicted changes at the current HEAD. Quit instead of abort
    // so a partially completed rebase/pick cannot move back to an earlier branch/commit.
    if let Some(paths) = repo_paths(&root_str)? {
        let kind = detect_operation(&paths.gitdir)
            .map(|operation| operation.kind)
            .or_else(|| {
                paths
                    .gitdir
                    .join("sequencer")
                    .is_dir()
                    .then(|| "cherry-pick".to_owned())
            });
        if let Some(kind) = kind {
            let (ok, text) = mutation_text(&root_str, &[&kind, "--quit"])?;
            if !ok {
                return Err(AppError::new(text));
            }
        }
    }

    let (ok, text) = mutation_text(&root_str, &["reset", "--hard", "HEAD"])?;
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    if remove_untracked {
        let (ok, text) = mutation_text(&root_str, &["clean", "-fd", "--"])?;
        if !ok {
            return Err(AppError::new(text));
        }
    }
    Ok(())
}
pub(super) fn ensure_reset_paths_are_not_nested_repositories(root: &Path) -> AppResult<()> {
    let status = read_status(root)?;
    for file in status
        .changes
        .iter()
        .chain(status.staged.iter())
        .chain(status.conflicts.iter())
    {
        let target = crate::state::resolve_in_root(root, &file.path)?;
        for path in target.ancestors().take_while(|path| *path != root) {
            if path.is_dir() && path.join(".git").exists() {
                return Err(AppError::c("git.nestedRepositoryReset"));
            }
        }
    }
    Ok(())
}

#[tauri::command(async)]
pub fn git_pull(
    state: State<'_, AppState>,
    root: String,
    identity: Option<super::git_ui::GitIdentity>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy();
    let preferences = super::git_config::load_project(&root_str)?;
    let local = attached_branch(&root_str, None)?.ok_or_else(|| AppError::c("git.noUpstream"))?;
    let (remote, destination, _) = super::git_ui::tracked_target(&root_str, &local)?;
    let branch = destination
        .strip_prefix("refs/heads/")
        .ok_or_else(|| AppError::c("git.noUpstream"))?;
    let (ok, mode) = run_text_with_timeout(&root_str, &["config", "--get", "pull.rebase"])?;
    let rebase = if ok {
        matches!(mode.trim(), "true" | "merges" | "interactive" | "preserve")
    } else {
        preferences.pull_rebase
    };
    let options = super::git_ui::PullOptions {
        merge_auto_commit: preferences.merge_auto_commit,
        merge_log: preferences.merge_log,
        merge_no_ff: preferences.merge_no_ff,
        pull_rebase: rebase,
    };
    super::git_ui::pull_branch(&root_str, &remote, branch, &options, identity.as_ref())
}

#[tauri::command(async)]
pub fn git_push(
    state: State<'_, AppState>,
    root: String,
    retry_snapshot: Option<String>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    push_current(&root_path, retry_snapshot.as_deref())
}
fn push_current(root: &Path, retry_snapshot: Option<&str>) -> AppResult<String> {
    let root_str = root.to_string_lossy().to_string();
    let local = attached_branch(&root_str, None)?.ok_or_else(|| AppError::c("git.noUpstream"))?;
    super::git_ui::validate_name(&root_str, &local)?;
    let (remote, destination, _) = super::git_ui::tracked_target(&root_str, &local)?;
    let refspec = format!("refs/heads/{local}:{destination}");
    let mut args = submodule_push_prefix(&root_str)?;
    args.extend([
        "push".into(),
        "-v".into(),
        "--".into(),
        remote.clone(),
        refspec,
    ]);
    run_push(&root_str, &remote, &args, retry_snapshot, None)
}

// Bind a one-shot retry to the original source, destination, push URL and exact lease.
// A digest keeps private URLs out of IPC error parameters.
pub(super) fn run_push(
    root: &str,
    remote: &str,
    args: &[String],
    retry: Option<&str>,
    expected_push: Option<&str>,
) -> AppResult<String> {
    use sha2::{Digest, Sha256};
    let destinations = super::git_remote::push_targets(root, remote, None);
    if let Some(expected) = expected_push {
        if !destinations
            .as_ref()
            .is_ok_and(|actual| actual.snapshot == expected)
        {
            return Err(AppError::c("git.remoteChanged"));
        }
    }
    // A single hook retry cannot account for a previous partial success on a second server.
    let key = destinations
        .ok()
        .filter(|d| d.urls.len() == 1)
        .and_then(|d| {
            let (resolved, head) =
                run_text_with_timeout(root, &["rev-parse", "--verify", "HEAD"]).ok()?;
            resolved.then(|| {
                format!(
                    "{:x}",
                    Sha256::digest(format!(
                        "{root}\0{head}\0{}\0{}",
                        d.snapshot,
                        args.join("\0")
                    ))
                )
            })
        });
    if let Some(expected) = retry {
        if key.as_deref() != Some(expected) {
            return Err(AppError::c("git.graphChanged"));
        }
    }
    let refs: Vec<_> = args.iter().map(String::as_str).collect();
    run_with_timeout_and_hook_detection(
        root,
        &refs,
        NET_TIMEOUT,
        if retry.is_some() {
            HookPolicy::BypassOnce
        } else {
            HookPolicy::Preserve
        },
    )
    .map_err(|mut error| {
        if retry.is_none() && error.params.contains_key("failedHook") {
            if let Some(key) = key {
                error.params.insert("retrySnapshot", key);
            }
        }
        error
    })
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchOptions {
    #[serde(default)]
    temporary: bool,
    all_remotes: bool,
    prune: bool,
    store_tags: bool,
    remote: String,
    expected_url: String,
}
enum FetchSource {
    Manual,
    Refresh,
    Background,
}

fn fetch_remotes(
    root: &str,
    options: Option<&FetchOptions>,
    source: FetchSource,
) -> AppResult<String> {
    let preferences = super::git_config::load_project(root)?;
    // The setting may have changed while the workspace was reloading local status.
    let refresh = matches!(source, FetchSource::Refresh);
    if (refresh && !preferences.refresh_fetch_all)
        || (matches!(source, FetchSource::Background) && !preferences.background_fetch)
    {
        return Err(AppError::c("git.readCancelled"));
    }
    let remotes = super::git_config::remotes(root)?;
    if remotes.is_empty() {
        return Err(AppError::c("git.noRemote"));
    }
    let all = options
        .map(|v| v.all_remotes)
        .unwrap_or(refresh || preferences.fetch_all_remotes);
    let prune = options.map(|v| v.prune).unwrap_or(preferences.fetch_prune);
    let tags = options
        .map(|v| v.store_tags)
        .unwrap_or(preferences.fetch_tags);
    let selected = if all {
        None
    } else if let Some(options) = options {
        if !remotes
            .iter()
            .any(|r| r.name == options.remote && r.matches_url(&options.expected_url))
        {
            return Err(AppError::c("git.graphChanged"));
        }
        Some(options.remote.clone())
    } else {
        let current = attached_branch(root, None)?.unwrap_or_default();
        Some(super::git_ui::resolve_default_fetch_remote(
            root, &current, &remotes,
        )?)
    };
    if options.as_ref().is_some_and(|v| !v.temporary) {
        super::git_config::remember_project_options(
            root,
            &[
                ("fetchAllRemotes", all),
                ("fetchPrune", prune),
                ("fetchTags", tags),
            ],
        )?;
    }
    let names = remotes.iter().map(|r| r.name.as_str()).collect();
    let mut output = Vec::new();
    for remote in remotes
        .iter()
        .filter(|r| selected.as_deref().is_none_or(|name| r.name == name))
    {
        output.push(super::git_recovery::sync_remote_options(
            root,
            &remote.name,
            prune,
            tags,
            &names,
        )?);
    }
    Ok(output.join("\n"))
}
/// Fetch updates tracking refs and source-tag caches; storing local tags is an explicit choice.
#[tauri::command(async)]
pub fn git_fetch(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    options: Option<FetchOptions>,
    background: bool,
    refresh: Option<bool>,
) -> AppResult<String> {
    let refresh = refresh.unwrap_or(false);
    if refresh && (background || options.is_some()) {
        return Err(AppError::c("git.invalidQuery"));
    }
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let _history_suppression = background.then(super::git_command_history::suppress);
    let source = if refresh {
        FetchSource::Refresh
    } else if background {
        FetchSource::Background
    } else {
        FetchSource::Manual
    };
    let result = fetch_remotes(&root_str, options.as_ref(), source);
    if options.as_ref().is_some_and(|v| !v.temporary) {
        let _ = tauri::Emitter::emit(&app, "git:config-changed", ());
    }
    result
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    pub additions: i32,
    pub deletions: i32,
    pub binary: bool,
}

/// Commit metadata for the blame hover card. Per-line diffs travel separately through
/// `git_commit_file_diff`, so a card that moves between lines reuses the same metadata.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub sha: String,
    pub short_sha: String,
    pub author: String,
    pub email: String,
    pub author_time: i64,
    pub commit_time: i64,
    pub subject: String,
    pub body: String,
    pub files: Vec<CommitFile>,
    pub additions: i32,
    pub deletions: i32,
    pub merge: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    /// context | add | del
    pub kind: String,
    pub old_line: Option<u32>,
    pub new_line: Option<u32>,
    /// Line content without the leading +/-/space marker
    pub text: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub old_start: u32,
    pub old_count: u32,
    pub new_start: u32,
    pub new_count: u32,
    pub header: String,
    pub lines: Vec<DiffLine>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileDiff {
    /// Path inside the introducing commit (blame `origPath`), not the current worktree path.
    pub path: String,
    /// Set for rename-only commits so the card can explain the move.
    pub renamed_from: Option<String>,
    pub additions: i32,
    pub deletions: i32,
    pub hunks: Vec<DiffHunk>,
    pub truncated: bool,
}

/// Per-hunk cap: the card scrolls, but one enormous hunk must not be shipped whole.
const MAX_HUNK_LINES: usize = 200;
/// Whole-file cap: the frontend caches all hunks of the commit's file version to reuse across lines.
const MAX_DIFF_LINES: usize = 2000;

/// Parse "@@ -a[,b] +c[,d] @@ …" into (old_start, old_count, new_start, new_count).
/// An omitted count means one line; `-0,0` is the empty side of a pure addition.
pub(super) fn parse_hunk_header(line: &str) -> Option<(u32, u32, u32, u32)> {
    let rest = line.strip_prefix("@@ ")?;
    let end = rest.find(" @@")?;
    let mut parts = rest[..end].split(' ');
    let old = parts.next()?.strip_prefix('-')?;
    let new = parts.next()?.strip_prefix('+')?;
    let range = |value: &str| -> Option<(u32, u32)> {
        let mut bits = value.split(',');
        let start: u32 = bits.next()?.parse().ok()?;
        let count: u32 = bits.next().and_then(|v| v.parse().ok()).unwrap_or(1);
        Some((start, count))
    };
    let (old_start, old_count) = range(old)?;
    let (new_start, new_count) = range(new)?;
    Some((old_start, old_count, new_start, new_count))
}

/// A hunk contains the target when the target is inside its new-file line range. Deletion-only
/// hunks (`new_count == 0`) never contain a line that still exists on the new side.
fn hunk_contains(hunk: &DiffHunk, target: u32) -> bool {
    target > 0
        && hunk.new_count > 0
        && target >= hunk.new_start
        && target < hunk.new_start + hunk.new_count
}

fn parse_file_diff_with_limits(
    patch: &str,
    path: &str,
    target_line: Option<u32>,
    limits: &PreviewValues,
) -> CommitFileDiff {
    if preview_too_large(patch, limits) {
        return CommitFileDiff {
            path: path.into(),
            renamed_from: None,
            additions: 0,
            deletions: 0,
            hunks: vec![],
            truncated: true,
        };
    }
    let mut renamed_from = None;
    let mut additions = 0i32;
    let mut deletions = 0i32;
    let mut hunks: Vec<DiffHunk> = Vec::new();
    let mut current: Option<DiffHunk> = None;
    let mut old_no = 0u32;
    let mut new_no = 0u32;

    for line in patch.lines() {
        if line.starts_with("@@") {
            if let Some(hunk) = current.take() {
                hunks.push(hunk);
            }
            let Some((old_start, old_count, new_start, new_count)) = parse_hunk_header(line) else {
                continue;
            };
            old_no = old_start;
            new_no = new_start;
            current = Some(DiffHunk {
                old_start,
                old_count,
                new_start,
                new_count,
                header: line.to_string(),
                lines: Vec::new(),
            });
            continue;
        }

        if let Some(hunk) = current.as_mut() {
            if line.is_empty() {
                continue;
            }
            match line.as_bytes()[0] {
                // No-newline marker: annotates the previous line and consumes no line number.
                b'\\' => continue,
                b'+' => {
                    additions += 1;
                    hunk.lines.push(DiffLine {
                        kind: "add".to_string(),
                        old_line: None,
                        new_line: Some(new_no),
                        text: line[1..].to_string(),
                    });
                    new_no = new_no.saturating_add(1);
                }
                b'-' => {
                    deletions += 1;
                    hunk.lines.push(DiffLine {
                        kind: "del".to_string(),
                        old_line: Some(old_no),
                        new_line: None,
                        text: line[1..].to_string(),
                    });
                    old_no = old_no.saturating_add(1);
                }
                b' ' => {
                    hunk.lines.push(DiffLine {
                        kind: "context".to_string(),
                        old_line: Some(old_no),
                        new_line: Some(new_no),
                        text: line[1..].to_string(),
                    });
                    old_no = old_no.saturating_add(1);
                    new_no = new_no.saturating_add(1);
                }
                _ => {}
            }
            continue;
        }

        if let Some(value) = line.strip_prefix("rename from ") {
            renamed_from = Some(value.to_string());
        }
    }
    if let Some(hunk) = current.take() {
        hunks.push(hunk);
    }

    let mut truncated = false;
    let mut emitted = 0usize;
    let mut kept: Vec<DiffHunk> = Vec::new();
    for mut hunk in hunks {
        if let Some(target) = target_line.filter(|n| *n > 0) {
            if !hunk_contains(&hunk, target) {
                continue;
            }
        }
        if hunk.lines.len() > MAX_HUNK_LINES || emitted + hunk.lines.len() > MAX_DIFF_LINES {
            truncated = true;
            let room = MAX_DIFF_LINES.saturating_sub(emitted).min(MAX_HUNK_LINES);
            hunk.lines.truncate(room);
        }
        emitted += hunk.lines.len();
        kept.push(hunk);
        if emitted >= MAX_DIFF_LINES {
            truncated = true;
            break;
        }
    }

    CommitFileDiff {
        path: path.to_string(),
        renamed_from,
        additions,
        deletions,
        hunks: kept,
        truncated,
    }
}

/// Parent list of a commit; more than one parent means the diff must be taken against its first parent.
fn commit_is_merge(root: &str, sha: &str) -> AppResult<bool> {
    let (ok, text) = run_text(root, &["show", "-s", "--format=%P", sha])?;
    Ok(ok && text.split_whitespace().count() > 1)
}

/// Commit details for the inline blame hover card: metadata only, no per-line diff.
#[tauri::command(async)]
pub fn git_commit_detail(
    state: State<'_, AppState>,
    root: String,
    sha: String,
) -> AppResult<CommitDetail> {
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let sha = sha.trim();
    if sha.is_empty() || sha.len() > 64 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::c("git.invalidSha"));
    }

    // Basic info: fields are NUL separated, so newlines in the commit body cannot break parsing
    let (ok, stdout, stderr) = run_bytes(
        &root_str,
        &[
            "show",
            "-s",
            // %P comes along so merge detection needs no separate rev-list call
            "--format=%H%x00%h%x00%an%x00%ae%x00%at%x00%ct%x00%s%x00%b%x00%P",
            sha,
        ],
    )?;
    if !ok {
        return Err(AppError::new(stderr.trim().to_string()));
    }
    let text = String::from_utf8_lossy(&stdout);
    let mut parts = text.split('\0');
    let full_sha = parts.next().unwrap_or("").trim().to_string();
    let short_sha = parts.next().unwrap_or("").trim().to_string();
    let author = parts.next().unwrap_or("").to_string();
    let email = parts.next().unwrap_or("").to_string();
    let author_time = parts.next().unwrap_or("").trim().parse().unwrap_or(0);
    let commit_time = parts.next().unwrap_or("").trim().parse().unwrap_or(0);
    let subject = parts.next().unwrap_or("").to_string();
    let body = parts.next().unwrap_or("").trim().to_string();
    let parents = parts.next().unwrap_or("");

    // Parent count: >1 means a merge commit, whose numstat is usually empty
    let merge = parents.split_whitespace().count() > 1;
    let parent_sha = format!("{sha}^1");

    let num_result = if merge {
        run_bytes(
            &root_str,
            &["diff", "--numstat", "-M", parent_sha.as_str(), sha],
        )?
    } else {
        run_bytes(
            &root_str,
            &["show", "--numstat", "--format=", "--root", "-M", sha],
        )?
    };
    let (num_ok, num_out, _) = num_result;
    let mut files = Vec::new();
    let mut additions = 0;
    let mut deletions = 0;
    if num_ok {
        for line in String::from_utf8_lossy(&num_out).lines() {
            let mut it = line.split('\t');
            let add = it.next().unwrap_or("");
            let del = it.next().unwrap_or("");
            let path = it.next().unwrap_or("");
            if path.is_empty() {
                continue;
            }
            let binary = add == "-" || del == "-";
            let a: i32 = add.parse().unwrap_or(0);
            let d: i32 = del.parse().unwrap_or(0);
            additions += a;
            deletions += d;
            // The card lists only the first 200 files; totals still use everything
            if files.len() < 200 {
                files.push(CommitFile {
                    path: path.to_string(),
                    additions: a,
                    deletions: d,
                    binary,
                });
            }
        }
    }

    Ok(CommitDetail {
        sha: full_sha,
        short_sha,
        author,
        email,
        author_time,
        commit_time,
        subject,
        body,
        files,
        additions,
        deletions,
        merge,
    })
}

/// Diff of one file at the commit's own path. The card passes blame's `origPath` so renames stay
/// correct; `target_line` (new side) narrows the result to the exact hunk containing that line.
#[tauri::command(async)]
pub fn git_commit_file_diff(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    sha: String,
    path: String,
    target_line: Option<u32>,
) -> AppResult<CommitFileDiff> {
    let preview = preview_limits(&app);
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let sha = sha.trim();
    if sha.is_empty() || sha.len() > 64 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::c("git.invalidSha"));
    }
    let path = path.as_str();
    if path.is_empty() {
        return Err(AppError::new("No file path"));
    }
    // The path comes from the frontend and may only exist in an older commit, so containment is
    // checked against the nearest existing ancestor.
    let abs = crate::state::resolve_in_root(&root_path, path)?;
    crate::state::assert_preview_inside(&root_path, &abs)?;

    let [file, descendants] = file_pathspecs(path);
    let merge = commit_is_merge(&root_str, sha)?;
    let parent_sha = format!("{sha}^1");
    let result = if merge {
        run_bytes_with_deadline(
            &root_str,
            &[
                "--no-literal-pathspecs",
                "diff",
                "--no-color",
                "--no-ext-diff",
                "--no-textconv",
                "--unified=3",
                "-M",
                parent_sha.as_str(),
                sha,
                "--",
                &file,
                &descendants,
            ],
            READ_TIMEOUT,
            "git.readTimeout",
            Some(preview.bytes + 1),
        )?
    } else {
        run_bytes_with_deadline(
            &root_str,
            &[
                "--no-literal-pathspecs",
                "show",
                "--format=",
                "--root",
                "--no-color",
                "--no-ext-diff",
                "--no-textconv",
                "--unified=3",
                "-M",
                sha,
                "--",
                &file,
                &descendants,
            ],
            READ_TIMEOUT,
            "git.readTimeout",
            Some(preview.bytes + 1),
        )?
    };
    let (ok, stdout, stderr) = result;
    if !ok {
        return Err(AppError::new(stderr.trim().to_string()));
    }
    Ok(parse_file_diff_with_limits(
        &String::from_utf8_lossy(&stdout),
        path,
        target_line,
        &preview,
    ))
}

/// Working-tree card for uncommitted blame rows. `None` means the repository has no HEAD yet
/// (an unborn branch), where `git diff HEAD` cannot run and the card shows an explanation.
#[tauri::command(async)]
pub fn git_working_tree_diff(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    rel: String,
) -> AppResult<Option<CommitFileDiff>> {
    let preview = preview_limits(&app);
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let abs = crate::state::resolve_in_root(&root_path, &rel)?;
    crate::state::assert_preview_inside(&root_path, &abs)?;

    let [file, descendants] = file_pathspecs(&rel);
    let (head_ok, _) = run_text(&root_str, &["rev-parse", "--verify", "HEAD"])?;
    if !head_ok {
        return Ok(None);
    }
    let (ok, stdout, stderr) = run_bytes_with_deadline(
        &root_str,
        &[
            "--no-literal-pathspecs",
            "diff",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--unified=3",
            "HEAD",
            "--",
            &file,
            &descendants,
        ],
        READ_TIMEOUT,
        "git.readTimeout",
        Some(preview.bytes + 1),
    )?;
    if !ok {
        return Err(AppError::new(stderr.trim().to_string()));
    }
    Ok(Some(parse_file_diff_with_limits(
        &String::from_utf8_lossy(&stdout),
        &rel,
        None,
        &preview,
    )))
}

pub(super) fn tracking_count(track: &str, direction: &str) -> u32 {
    track
        .trim_matches(['[', ']'])
        .split(',')
        .find_map(|part| {
            part.trim()
                .strip_prefix(direction)
                .and_then(|value| value.trim().parse().ok())
        })
        .unwrap_or(0)
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GitBranch {
    /// Local branches use the short name (main); remote branches carry the remote (origin/main)
    pub name: String,
    /// local | remote
    pub kind: String,
    pub current: bool,
    pub upstream: String,
    pub ahead: u32,
    pub behind: u32,
    pub sha: String,
    pub time: i64,
    pub subject: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranches {
    pub current: String,
    pub detached: bool,
    pub branches: Vec<GitBranch>,
}

#[tauri::command(async)]
pub fn git_branches(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    request_id: Option<String>,
) -> AppResult<GitBranches> {
    let root_path = state.authorize_window(window.label(), &root)?;
    let job = request_id
        .as_deref()
        .map(|id| super::git_graph::register_read_job(&state, &window, &root, id))
        .transpose()?;
    read_branches(&root_path, job.as_ref().map(|guard| &guard.job.cancel))
}
fn read_branches(root_path: &Path, cancel: Option<&AtomicBool>) -> AppResult<GitBranches> {
    let root_str = root_path.to_string_lossy().to_string();
    let (ok, stdout, stderr) = run_bytes_cancel(
        &root_str,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(refname:lstrip=2)%00%(HEAD)%00%(upstream:lstrip=2)%00%(objectname:short)%00%(committerdate:unix)%00%(upstream:track)%00%(contents:subject)",
            "refs/heads",
            "refs/remotes",
        ],
        cancel,
    )?;
    if !ok {
        return Err(AppError::new(stderr.trim().to_string()));
    }

    let text = String::from_utf8_lossy(&stdout);
    let mut branches: Vec<GitBranch> = Vec::new();
    let mut current = String::new();
    for line in text.lines() {
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            return Err(AppError::c("git.readCancelled"));
        }
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split('\0');
        let full = parts.next().unwrap_or("");
        let name = parts.next().unwrap_or("");
        let head = parts.next().unwrap_or("").trim();
        let upstream = parts.next().unwrap_or("");
        let sha = parts.next().unwrap_or("");
        let time = parts.next().unwrap_or("").trim().parse().unwrap_or(0);
        let track = parts.next().unwrap_or("");
        let subject = parts.next().unwrap_or("");
        if name.is_empty() {
            continue;
        }
        let is_remote = full.starts_with("refs/remotes/");
        // origin/HEAD is just a symref, not a switchable branch
        if is_remote && full.ends_with("/HEAD") {
            continue;
        }
        if !is_remote && head == "*" {
            current = name.to_string();
        }
        branches.push(GitBranch {
            name: name.to_string(),
            kind: if is_remote {
                "remote".to_string()
            } else {
                "local".to_string()
            },
            current: head == "*",
            upstream: upstream.to_string(),
            ahead: tracking_count(track, "ahead"),
            behind: tracking_count(track, "behind"),
            sha: sha.to_string(),
            time,
            subject: subject.to_string(),
        });
    }

    // The ref listing identifies an attached HEAD. Only detached or unborn repositories need
    // another process to preserve rev-parse's literal `HEAD`/empty fallback behavior.
    if current.is_empty() {
        current = match run_text_cancel(&root_str, &["rev-parse", "--abbrev-ref", "HEAD"], cancel)?
        {
            (true, text) => text.trim().to_string(),
            _ => String::new(),
        };
    }
    let detached = current.is_empty() || current == "HEAD";

    // Local branches first, each sorted by name
    branches.sort_unstable_by(|a, b| {
        let rank = |k: &str| if k == "local" { 0u8 } else { 1u8 };
        rank(&a.kind)
            .cmp(&rank(&b.kind))
            .then_with(|| a.name.cmp(&b.name))
    });

    Ok(GitBranches {
        current,
        detached,
        branches,
    })
}

#[tauri::command(async)]
pub fn git_checkout(
    state: State<'_, AppState>,
    root: String,
    branch: String,
    kind: String,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    super::git_config::load_project(&root_str)?;
    checkout_branch(&root_str, &branch, &kind)
}

pub(super) fn switch_branch_args(name: &str) -> [&str; 4] {
    // A stale branch must never fall back to restoring a same-name file or
    // silently creating a local branch from a matching remote.
    ["switch", "--no-guess", "--", name]
}

fn checkout_branch(root: &str, branch: &str, kind: &str) -> AppResult<String> {
    use super::git_ui::{branch_is_checked_out_elsewhere, full_ref, remote_branch, BranchTarget};
    let name = branch.trim();
    if name.is_empty() {
        return Err(AppError::c("git.emptyBranch"));
    }
    let full = full_ref(
        root,
        &BranchTarget {
            name: name.into(),
            kind: kind.into(),
        },
    )?;
    let (local, create) = if kind == "remote" {
        let (_, local) = remote_branch(root, &full)?;
        let (exists, _) = run_text_with_timeout(
            root,
            &[
                "show-ref",
                "--verify",
                "--quiet",
                &format!("refs/heads/{local}"),
            ],
        )?;
        (local, !exists)
    } else {
        (name, false)
    };
    if branch_is_checked_out_elsewhere(root, local)? {
        return Err(AppError::c("git.branchInUse"));
    }
    let (ok, text) = if create {
        mutation_text(root, &["switch", "--track", "-c", local, "--", &full])?
    } else {
        mutation_text(root, &switch_branch_args(local))?
    };
    if !ok {
        return Err(AppError::new(text.trim().to_owned()));
    }
    Ok(text.trim().to_owned())
}

/// Create a branch from the current HEAD and switch to it. Validation is left to git; errors go to
/// the frontend as a toast.
#[tauri::command(async)]
pub fn git_branch_create(
    state: State<'_, AppState>,
    root: String,
    branch: String,
    checkout: Option<bool>,
) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let name = branch.trim();
    if name.is_empty() {
        return Err(AppError::c("git.emptyBranch"));
    }
    // A name starting with - would be read by git as an option
    if name.starts_with('-') {
        return Err(AppError::c("git.invalidBranch"));
    }

    // Validate the name first so failures show git's own hint, clearer than checkout's error
    let (valid, text) = run_text_with_timeout(&root_str, &["check-ref-format", "--branch", name])?;
    if !valid {
        return Err(AppError::new(text.trim().to_string()));
    }

    let (ok, text) = if checkout.unwrap_or(true) {
        mutation_text(&root_str, &["checkout", "-b", name])?
    } else {
        mutation_text(&root_str, &["branch", name, "HEAD"])?
    };
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    Ok(text.trim().to_string())
}

/// Whether a file is currently unmerged (conflicted).
/// The frontend asks only when the content really has conflict markers, so normal file opens
/// are not slowed down.
#[tauri::command(async)]
pub fn git_unmerged(state: State<'_, AppState>, root: String, rel: String) -> AppResult<bool> {
    let root_path = state.authorize(&root)?;
    let abs = crate::state::resolve_in_root(&root_path, &rel)?;
    crate::state::assert_inside(&root_path, &abs)?;
    is_unmerged(&root_path.to_string_lossy(), &rel)
}

fn is_unmerged(root: &str, rel: &str) -> AppResult<bool> {
    let (ok, stdout, _) = run_bytes(
        root,
        &["--literal-pathspecs", "ls-files", "-u", "-z", "--", rel],
    )?;
    Ok(ok && !stdout.is_empty())
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum HookPolicy {
    Preserve,
    BypassOnce,
}

/// Continue the operation in progress. When message is non-empty it is written back into git's
/// message file first, so what the user edited becomes the final commit message.
struct EmptyHooksDirectory(PathBuf);

impl EmptyHooksDirectory {
    fn create(path: &Path) -> std::io::Result<()> {
        let mut builder = std::fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(path)
    }

    fn new() -> AppResult<Self> {
        let temp = std::env::temp_dir();
        for attempt in 0..8 {
            let path = temp.join(format!(
                "gitgt-empty-hooks-{}-{attempt}",
                uuid::Uuid::new_v4()
            ));
            match Self::create(&path) {
                Ok(()) => return Ok(Self(path)),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(error) => return Err(AppError::io(&path, error)),
            }
        }
        Err(AppError::c("git.hookBypassUnavailable"))
    }
}

impl Drop for EmptyHooksDirectory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir(&self.0);
    }
}

/// A per-command empty hooks path. Its directory exists only while that Git process runs.
pub(super) struct OneShotHooksBypass {
    _directory: EmptyHooksDirectory,
    config: String,
}

impl OneShotHooksBypass {
    pub(super) fn new() -> AppResult<Self> {
        let directory = EmptyHooksDirectory::new()?;
        let path = directory.0.to_string_lossy().replace('\\', "/");
        Ok(Self {
            _directory: directory,
            config: format!("core.hooksPath={path}"),
        })
    }

    pub(super) fn arguments(&self) -> [String; 2] {
        ["-c".into(), self.config.clone()]
    }

    pub(super) fn prepend_to(&self, args: &mut Vec<String>) {
        args.splice(0..0, self.arguments());
    }
}

#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinueOptions {
    pub sign: Option<bool>,
    #[serde(default)]
    pub sign_off: bool,
}

fn continue_git_operation(
    root_path: &Path,
    message: Option<&str>,
    identity: Option<super::git_ui::GitIdentity>,
    hook_policy: HookPolicy,
    options: Option<&ContinueOptions>,
) -> AppResult<String> {
    let root_str = root_path.to_string_lossy().to_string();
    let paths = repo_paths(&root_str)?.ok_or_else(|| AppError::c("git.notRepo"))?;
    let op = detect_operation(&paths.gitdir).ok_or_else(|| AppError::c("git.noOperation"))?;
    let hook_bypass = if hook_policy == HookPolicy::BypassOnce {
        Some(OneShotHooksBypass::new()?)
    } else {
        None
    };

    if let Some(identity) = &identity {
        super::git_ui::validate_identity(identity)?;
    }
    let mut command = git_cmd(&root_str);
    if let Some(sign) = options.and_then(|options| options.sign) {
        super::git_signing::configure_command(&mut command, &root_str, sign)?;
        command.args([
            "-c",
            if sign {
                "commit.gpgsign=true"
            } else {
                "commit.gpgsign=false"
            },
        ]);
        // Rebase reloads signing from its own saved options rather than commit.gpgsign.
        // Update only this active operation's option; repository/global config is untouched.
        if op.kind == "rebase" {
            let directory = if paths.gitdir.join("rebase-merge").is_dir() {
                "rebase-merge"
            } else {
                "rebase-apply"
            };
            let option = paths.gitdir.join(directory).join("gpg_sign_opt");
            if sign {
                crate::paths::write_atomic(&option, b"-S\n")?;
            } else if option.exists() {
                std::fs::remove_file(option)?;
            }
        }
    }
    let mut pending = message
        .filter(|text| !text.trim().is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| read_pending_message(&paths.gitdir, &op.kind));
    if options.is_some_and(|options| options.sign_off) {
        let signer = match &identity {
            Some(identity) => identity.clone(),
            None => super::git_ui::read_identity(&root_str)?.effective,
        };
        let trailer = format!("Signed-off-by: {} <{}>", signer.name, signer.email);
        if !pending.lines().any(|line| line == trailer) {
            pending = format!("{}\n\n{trailer}\n", pending.trim_end());
        }
    }
    if !pending.trim().is_empty() {
        write_pending_message(&paths.gitdir, &op.kind, &pending)?;
    }

    let args: Vec<&str> = match op.kind.as_str() {
        // merge has no --continue; commit picks up MERGE_MSG (already written back)
        "merge" => vec!["commit", "--no-edit"],
        "cherry-pick" => vec!["cherry-pick", "--continue"],
        "revert" => vec!["revert", "--continue"],
        "rebase" => vec!["rebase", "--continue"],
        "am" => vec!["am", "--continue"],
        other => {
            return Err(AppError::p(
                "git.unsupportedContinue",
                [("operation", other.to_string())],
            ))
        }
    };

    let mut owned: Vec<String> = Vec::new();
    if let Some(identity) = identity {
        super::git_ui::validate_identity(&identity)?;
        owned.extend([
            "-c".into(),
            format!("user.name={}", identity.name),
            "-c".into(),
            format!("user.email={}", identity.email),
        ]);
    }
    if let Some(hook_bypass) = &hook_bypass {
        hook_bypass.prepend_to(&mut owned);
    }
    owned.extend(args.into_iter().map(str::to_owned));
    if op.kind == "am" {
        if let Some(sign) = options.and_then(|options| options.sign) {
            owned.push(if sign { "--gpg-sign" } else { "--no-gpg-sign" }.into());
        }
    }
    if op.kind == "rebase" {
        super::git_graph_actions::configure_rebase_editor(&mut command, &paths.gitdir)?;
    }
    command.args(&owned);
    let result = super::git_graph::run_mutation_timeout_with_hook_detection(
        &mut command,
        &root_str,
        &owned,
        120,
    );
    super::git_graph_actions::cleanup_rebase_plan(&paths.gitdir);
    Ok(String::from_utf8_lossy(&result?).into_owned())
}

#[tauri::command(async)]
pub fn git_continue(
    app: AppHandle,
    state: State<'_, AppState>,
    root: String,
    message: Option<String>,
    identity: Option<super::git_ui::GitIdentity>,
    skip_hooks: Option<bool>,
    options: Option<ContinueOptions>,
) -> AppResult<super::git_history::CommitResult> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let text = continue_git_operation(
        &root_path,
        message.as_deref(),
        identity,
        if skip_hooks.unwrap_or(true) {
            HookPolicy::BypassOnce
        } else {
            HookPolicy::Preserve
        },
        options.as_ref(),
    )?;
    Ok(super::git_history::committed(
        &app,
        &root_path,
        message.as_deref().unwrap_or_default(),
        text.trim().to_string(),
    ))
}

#[tauri::command(async)]
pub fn git_abort(state: State<'_, AppState>, root: String) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let root_str = root_path.to_string_lossy().to_string();
    let paths = repo_paths(&root_str)?.ok_or_else(|| AppError::c("git.notRepo"))?;
    let op = detect_operation(&paths.gitdir).ok_or_else(|| AppError::c("git.noOperation"))?;
    let args = vec![op.kind.as_str(), "--abort"];
    let (ok, text) = run_with_timeout(&root_str, &args, Duration::from_secs(120))?;
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    super::git_graph_actions::cleanup_rebase_plan(&paths.gitdir);
    Ok(text.trim().to_string())
}

#[tauri::command(async)]
pub fn git_skip(state: State<'_, AppState>, root: String) -> AppResult<String> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    skip_git_operation(&root_path)
}

fn skip_git_operation(root_path: &Path) -> AppResult<String> {
    let root_str = root_path.to_string_lossy().to_string();
    let paths = repo_paths(&root_str)?.ok_or_else(|| AppError::c("git.notRepo"))?;
    let op = detect_operation(&paths.gitdir).ok_or_else(|| AppError::c("git.noOperation"))?;
    if !op.can_skip {
        return Err(AppError::c("git.mergeCannotSkip"));
    }
    let args = [op.kind.as_str(), "--skip"];
    // Skipping can immediately replay more existing commits, just like --continue.
    let text = run_with_timeout_and_hook_detection(
        &root_str,
        &args,
        Duration::from_secs(120),
        HookPolicy::BypassOnce,
    )?;
    super::git_graph_actions::cleanup_rebase_plan(&paths.gitdir);
    Ok(text.trim().to_string())
}

/// Regenerate conflict markers from the index: restore a file the user mangled back into
/// <<<<<<< / ======= / >>>>>>> form
#[tauri::command(async)]
pub fn git_conflict_reset(state: State<'_, AppState>, root: String, rel: String) -> AppResult<()> {
    let _write = crate::state::begin_git_write()?;
    let root_path = state.authorize(&root)?;
    let abs = crate::state::resolve_in_root(&root_path, &rel)?;
    crate::state::assert_inside(&root_path, &abs)?;
    reset_conflict(&root_path.to_string_lossy(), &rel)
}

fn reset_conflict(root: &str, rel: &str) -> AppResult<()> {
    let (ok, text) = mutation_text(
        root,
        &["--literal-pathspecs", "checkout", "--merge", "--", rel],
    )?;
    if !ok {
        return Err(AppError::new(text.trim().to_string()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{fetch_remotes, FetchOptions, FetchSource};
    #[test]
    fn clean_worktree_checks_preserve_operation_names_and_reject_unavailable_status() {
        for kind in ["merge", "cherry-pick", "am", "rebase", "revert"] {
            let mut status = super::GitStatus::empty(true, None);
            assert!(status.require_clean_worktree().is_ok());
            status.operation = Some(super::GitOperation {
                kind: kind.to_owned(),
                can_skip: false,
            });
            for error in [
                status.require_no_operation().unwrap_err(),
                status.require_clean_worktree().unwrap_err(),
            ] {
                assert_eq!(error.code, "git.operationInProgress");
                assert_eq!(error.params["operation"], kind);
            }
        }
        for status in [
            super::GitStatus::empty(true, Some("status failed".into())),
            super::GitStatus::empty(false, None),
        ] {
            assert_eq!(
                status.require_clean_worktree().unwrap_err().code,
                "git.worktreeCheckFailed"
            );
        }
    }
    #[test]
    fn command_output_is_stable_without_replacing_the_users_credential_helper() {
        use super::super::git_test_repo::TestRepo;

        let repo = TestRepo::new();
        let global = repo.root.join("git-global-config");
        std::fs::write(
            &global,
            "[color]\n\tbranch = true\n\tdiff = true\n\tstatus = true\n[diff]\n\tmnemonicprefix = true\n[core]\n\tquotepath = true\n[credential]\n\thelper = fixture-helper\n",
        )
        .unwrap();
        let value = |key: &str| {
            let output = super::git_cmd(repo.path())
                .env("GIT_CONFIG_GLOBAL", &global)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .args(["config", "--get", key])
                .output()
                .unwrap();
            assert!(output.status.success(), "{key}: {:?}", output.stderr);
            String::from_utf8_lossy(&output.stdout).trim().to_owned()
        };

        assert_eq!(value("color.branch"), "false");
        assert_eq!(value("color.diff"), "false");
        assert_eq!(value("color.status"), "false");
        assert_eq!(value("diff.mnemonicprefix"), "false");
        assert_eq!(value("core.quotepath"), "false");
        assert_eq!(value("credential.helper"), "fixture-helper");

        let command = super::git_cmd(repo.path());
        assert!(command.get_envs().any(|(key, value)| {
            key == "GIT_OPTIONAL_LOCKS" && value.is_some_and(|value| value == "0")
        }));
    }

    #[cfg(unix)]
    #[test]
    fn exited_git_helpers_cannot_hold_pipes_or_reader_threads() {
        let repo = TestRepo::new();
        let started = Instant::now();
        let (ok, stdout, _) = run_bytes_with_deadline_cancel(
            repo.path(),
            &[
                "-c",
                "alias.background=!sh -c 'sleep 10 & echo complete'",
                "background",
            ],
            Duration::from_secs(2),
            "git.readTimeout",
            Some(4096),
            None,
        )
        .unwrap();
        assert!(ok);
        assert!(String::from_utf8_lossy(&stdout).contains("complete"));
        assert!(started.elapsed() < Duration::from_secs(2));
    }

    #[test]
    fn branch_checkout_reports_clean_divergent_trees_and_preserves_user_changes() {
        let repo = TestRepo::new();
        repo.write("shared.txt", "base\n");
        repo.write("old.txt", "old\n");
        repo.commit();
        repo.git(&["branch", "-M", "main"]);
        repo.git(&["switch", "-c", "feature"]);
        repo.git(&["mv", "old.txt", "renamed.txt"]);
        repo.write("added.txt", "added\n");
        repo.commit();
        for name in ["main", "feature", "main"] {
            super::checkout_branch(repo.path(), name, "local").unwrap();
            let status = read_status(&repo.root).unwrap();
            assert_eq!(status.branch, name);
            assert!(
                status.changes.is_empty()
                    && status.staged.is_empty()
                    && status.conflicts.is_empty()
                    && status.untracked.is_empty()
            );
        }
        repo.write("shared.txt", "user draft\n");
        super::checkout_branch(repo.path(), "feature", "local").unwrap();
        let status = read_status(&repo.root).unwrap();
        assert_eq!(status.changes.len(), 1);
        assert_eq!(status.changes[0].path, "shared.txt");
        assert_eq!(
            std::fs::read_to_string(repo.root.join("shared.txt")).unwrap(),
            "user draft\n"
        );
        repo.write("renamed.txt", "uncommitted\n");
        assert!(super::checkout_branch(repo.path(), "main", "local").is_err());
        assert_eq!(read_status(&repo.root).unwrap().branch, "feature");
    }

    #[test]
    fn stale_branch_targets_never_restore_files_detach_or_guess_a_remote() {
        let repo = TestRepo::new();
        repo.write("topic", "committed\n");
        repo.commit();
        repo.git(&["tag", "topic"]);
        repo.git(&["update-ref", "refs/remotes/origin/topic", "HEAD"]);
        repo.write("topic", "draft\n");
        for (name, kind) in [
            ("topic", "local"),
            ("gone/topic", "remote"),
            ("main", "tag"),
        ] {
            assert!(super::checkout_branch(repo.path(), name, kind).is_err());
            assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "main");
            assert_eq!(repo.read("topic"), "draft\n");
        }
        repo.git(&["tag", "-d", "topic"]);
        assert!(super::checkout_branch(repo.path(), "topic", "local").is_err());
        assert_eq!(repo.read("topic"), "draft\n");
    }

    #[test]
    fn remote_checkout_resolves_the_longest_remote_and_reuses_the_local_branch() {
        let repo = TestRepo::new();
        repo.write("file", "base");
        repo.commit();
        repo.git(&["remote", "add", "team/tools", "."]);
        let remote = "team/tools/feature/work";
        repo.git(&["update-ref", &format!("refs/remotes/{remote}"), "HEAD"]);
        for _ in 0..2 {
            super::checkout_branch(repo.path(), remote, "remote").unwrap();
            assert_eq!(
                repo.git(&["branch", "--show-current"]).trim(),
                "feature/work"
            );
            assert_eq!(
                repo.git(&["config", "branch.feature/work.remote"]).trim(),
                "team/tools"
            );
            super::checkout_branch(repo.path(), "main", "local").unwrap();
        }
    }

    #[test]
    fn checkout_rejects_a_branch_checked_out_in_a_linked_worktree() {
        use super::super::git_test_repo::TestRepo;

        let repo = TestRepo::new();
        repo.write("base", "base\n");
        repo.commit("base");
        repo.git(&["branch", "occupied"]);
        let linked = repo
            .root
            .parent()
            .unwrap()
            .join(format!("gitgt-checkout-{}", uuid::Uuid::new_v4()));
        repo.git(&["worktree", "add", linked.to_str().unwrap(), "occupied"]);

        assert_eq!(
            super::checkout_branch(repo.path(), "occupied", "local")
                .unwrap_err()
                .code,
            "git.branchInUse"
        );
        assert_eq!(repo.git(&["branch", "--show-current"]).trim(), "main");
        repo.git(&["worktree", "remove", linked.to_str().unwrap()]);
    }

    #[test]
    fn cancelled_resident_reads_do_not_spawn_or_parse_repository_data() {
        let repo = TestRepo::new();
        let cancel = AtomicBool::new(true);
        assert_eq!(
            read_status_cancel(&repo.root, Some(&cancel))
                .err()
                .unwrap()
                .code,
            "git.readCancelled"
        );
        assert_eq!(
            read_branches(&repo.root, Some(&cancel)).err().unwrap().code,
            "git.readCancelled"
        );
    }
    #[test]
    fn branch_snapshot_derives_attached_head_and_falls_back_for_detached_head() {
        let repo = TestRepo::new();
        repo.write("base", "base\n");
        repo.commit();
        repo.git(&["branch", "-M", "main"]);
        repo.git(&["switch", "-c", "feature"]);

        repo.git(&["remote", "add", "origin", repo.path()]);
        repo.git(&["update-ref", "refs/remotes/origin/feature", "HEAD"]);
        repo.git(&["branch", "--set-upstream-to=origin/feature", "feature"]);
        for name in ["feature", "origin/feature"] {
            repo.git(&["tag", name]);
        }
        let attached = read_branches(&repo.root, None).unwrap();
        let current = attached.branches.iter().find(|b| b.current).unwrap();
        assert_eq!(current.upstream, "origin/feature");
        assert!(attached
            .branches
            .iter()
            .any(|b| b.kind == "remote" && b.name == "origin/feature"));
        assert_eq!(attached.current, "feature");
        assert!(!attached.detached);
        assert_eq!(
            attached
                .branches
                .iter()
                .filter(|branch| branch.current)
                .map(|branch| branch.name.as_str())
                .collect::<Vec<_>>(),
            ["feature"]
        );

        repo.git(&["switch", "--detach", "HEAD"]);
        let detached = read_branches(&repo.root, None).unwrap();
        assert_eq!(detached.current, "HEAD");
        assert!(detached.detached);
        assert!(detached.branches.iter().all(|branch| !branch.current));
    }
    #[cfg(unix)]
    #[test]
    fn cancelling_a_resident_read_reaps_its_process_tree_before_the_deadline() {
        let repo = TestRepo::new();
        let cancel = std::sync::Arc::new(AtomicBool::new(false));
        let flag = cancel.clone();
        let trigger = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            flag.store(true, Ordering::Relaxed);
        });
        let started = Instant::now();
        let result = run_bytes_with_deadline_cancel(
            repo.path(),
            &["-c", "alias.pause=!sleep 10", "pause"],
            Duration::from_secs(5),
            "git.readTimeout",
            Some(4096),
            Some(&cancel),
        );
        trigger.join().unwrap();
        assert_eq!(result.unwrap_err().code, "git.readCancelled");
        assert!(started.elapsed() < Duration::from_secs(2));
    }
    #[test]
    fn working_graph_diff_includes_staged_and_unstaged_changes_and_unborn_files() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base\n");
        repo.commit("base");
        repo.write("a", "staged\n");
        repo.git(&["add", "a"]);
        let diff = super::read_diff_full_with_base(&repo.root, "a", false, true).unwrap();
        assert!(diff.patch.contains("-base") && diff.patch.contains("+staged"));
        repo.write("a", "working\n");
        let diff = super::read_diff_full_with_base(&repo.root, "a", false, true).unwrap();
        assert!(diff.patch.contains("-base") && diff.patch.contains("+working"));
        let unborn = super::super::git_test_repo::TestRepo::new();
        unborn.write("a", "new\n");
        unborn.git(&["add", "a"]);
        assert!(
            super::read_diff_full_with_base(&unborn.root, "a", false, true)
                .unwrap()
                .patch
                .contains("+new")
        );
    }

    #[test]
    fn submodule_preflight_rejects_dirty_modules_and_enables_push_check() {
        let parent = super::super::git_test_repo::TestRepo::new();
        let child = super::super::git_test_repo::TestRepo::new();
        child.write("a", "base");
        child.commit("base");
        parent.write("base", "base");
        parent.commit("base");
        parent.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            child.path(),
            "module",
        ]);
        parent.commit("module");
        super::check_submodule_worktrees(parent.path()).unwrap();
        std::fs::write(parent.root.join("module/a"), "changed").unwrap();
        assert_eq!(
            super::check_submodule_worktrees(parent.path())
                .unwrap_err()
                .code,
            "git.submoduleChanges"
        );
        parent.git(&["config", "gitgt.checkSubmodules", "true"]);
        assert_eq!(
            super::submodule_push_prefix(parent.path()).unwrap(),
            ["-c", "push.recurseSubmodules=check"]
        );
        parent.git(&["config", "gitgt.checkSubmodules", "false"]);
        assert!(super::submodule_push_prefix(parent.path())
            .unwrap()
            .is_empty());
    }

    #[test]
    fn submodule_preflight_checks_each_registered_tree_without_treating_head_changes_as_edits() {
        use super::super::git_test_repo::TestRepo;
        let parent = TestRepo::new();
        let vendor = TestRepo::new();
        let library = TestRepo::new();
        library.write("tracked", "base");
        library.write(".gitignore", "ignored\n");
        library.commit("library");
        let add = |repo: &TestRepo, child: &TestRepo, name: &str| {
            repo.git(&[
                "-c",
                "protocol.file.allow=always",
                "--literal-pathspecs",
                "submodule",
                "add",
                "--",
                child.path(),
                name,
            ]);
            repo.commit("module");
        };
        add(&vendor, &library, "lib");
        add(&parent, &vendor, "mod [1]");
        let check = || super::check_submodule_worktrees(parent.path());
        let rejected = |path: &str| {
            let error = check().unwrap_err();
            assert_eq!(error.code, "git.submoduleChanges", "{error:?}");
            assert!(error.params["paths"].contains(path), "{error:?}");
        };
        rejected("mod [1]/lib");
        parent.git(&[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "update",
            "--init",
            "--recursive",
        ]);
        parent.git(&["-C", "mod [1]", "config", "submodule.lib.ignore", "all"]);
        let nested = |args: &[&str]| parent.git(&[&["-C", "mod [1]/lib"][..], args].concat());
        nested(&["config", "status.showUntrackedFiles", "no"]);
        parent.write("mod [1]/lib/ignored", "local cache");
        check().unwrap();
        parent.write("review.txt", "only the parent");
        parent.git(&["add", "review.txt"]);
        let head = parent.git(&["rev-parse", "HEAD"]);
        let index = parent.git(&["ls-files", "--stage", "-z"]);
        let commit = || super::commit_with_options(&parent.root, "review", &Default::default());
        parent.write("mod [1]/lib/new file", "untracked");
        let blocked = commit().unwrap_err();
        assert_eq!(blocked.code, "git.submoduleChanges");
        assert!(blocked.params["paths"].contains("mod [1]/lib"));
        assert_eq!(parent.git(&["rev-parse", "HEAD"]), head);
        assert_eq!(parent.git(&["ls-files", "--stage", "-z"]), index);
        let hidden = parent.root.join("mod [1]/lib/new file");
        assert_eq!(std::fs::read_to_string(&hidden).unwrap(), "untracked");
        std::fs::remove_file(hidden).unwrap();
        commit().unwrap();
        assert_eq!(parent.git(&["rev-parse", "HEAD^"]), head);
        assert_eq!(
            parent.git(&["diff", "--name-only", "HEAD^", "HEAD"]).trim(),
            "review.txt"
        );
        assert_eq!(
            std::fs::read_to_string(parent.root.join("mod [1]/lib/ignored")).unwrap(),
            "local cache"
        );
        parent.write("mod [1]/lib/tracked", "edit");
        rejected("mod [1]/lib");
        nested(&["add", "tracked"]);
        rejected("mod [1]/lib");
        nested(&[
            "restore",
            "--source=HEAD",
            "--staged",
            "--worktree",
            "tracked",
        ]);
        check().unwrap();
        parent.git(&[
            "-C",
            "mod [1]",
            "-c",
            "user.name=GitGT tests",
            "-c",
            "user.email=tests@example.invalid",
            "commit",
            "-qm",
            "next",
            "--allow-empty",
        ]);
        check().unwrap();
        parent.write("mod [1]/local", "new");
        rejected("mod [1]");
        let subdir = parent.root.join("project");
        std::fs::create_dir(&subdir).unwrap();
        let error = super::check_submodule_worktrees(subdir.to_str().unwrap()).unwrap_err();
        assert_eq!(error.code, "git.submoduleChanges");
        assert_eq!(error.params["paths"], "mod [1]");
    }
    use super::{
        apply_discard_change, continue_git_operation, discard_changes, discard_changes_with,
        discard_paths, git_cmd, local_repo_paths, push_current, read_branches, read_status,
        read_status_cancel, repo_paths, reset_all, run_text, run_with_timeout_and_hook_detection,
        stash_count, stash_pop, stash_push, truncate_patch, undo_commit, AtomicBool, HookPolicy,
    };
    #[cfg(unix)]
    use super::{run_bytes_with_deadline_cancel, Duration, Instant};
    use std::io::Write;
    use std::path::PathBuf;
    use std::process::Stdio;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static NEXT_REPO: AtomicU64 = AtomicU64::new(0);

    struct TestRepo {
        root: PathBuf,
    }

    impl TestRepo {
        fn new() -> Self {
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let ordinal = NEXT_REPO.fetch_add(1, Ordering::Relaxed);
            let root = std::env::temp_dir().join(format!(
                "gitgt-git-discard-{}-{timestamp}-{ordinal}",
                std::process::id(),
            ));
            std::fs::create_dir_all(&root).unwrap();
            let repo = Self {
                root: crate::paths::canon(&root).unwrap(),
            };
            // Fixtures use a stable branch even when the host defaults to master or another name.
            repo.git(&["init", "-q", "-b", "main"]);
            repo.git(&["config", "user.name", "GitGT tests"]);
            repo.git(&["config", "user.email", "tests@example.invalid"]);
            repo.git(&["config", "core.autocrlf", "false"]);
            repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);
            repo
        }

        fn git(&self, args: &[&str]) -> String {
            let (ok, text) = run_text(self.root.to_str().unwrap(), args).unwrap();
            assert!(ok, "git {args:?}: {text}");
            text
        }

        fn write(&self, rel: &str, content: &str) {
            std::fs::write(self.root.join(rel), content).unwrap();
        }

        fn read(&self, rel: &str) -> String {
            std::fs::read_to_string(self.root.join(rel)).unwrap()
        }

        fn commit(&self) {
            self.commit_with("baseline");
        }

        fn commit_with(&self, message: &str) {
            self.git(&["add", "--all"]);
            self.git(&["-c", "commit.gpgsign=false", "commit", "-qm", message]);
        }

        fn path(&self) -> &str {
            self.root.to_str().unwrap()
        }

        fn discard(&self, paths: &[&str], from_index: bool) -> crate::error::AppResult<()> {
            let paths = paths
                .iter()
                .map(|path| (*path).to_string())
                .collect::<Vec<_>>();
            discard_paths(&self.root, &paths, from_index)
        }
    }

    impl Drop for TestRepo {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn project_identity_reads_repository_includes_and_preserves_config() {
        let repo = TestRepo::new();
        repo.git(&["config", "--unset", "user.name"]);
        repo.git(&["config", "--unset", "user.email"]);
        repo.write(
            ".git/identity",
            "[user]\n name = Included user\n email = included@example.invalid\n",
        );
        repo.git(&["config", "include.path", "identity"]);
        let before = repo.read(".git/config");
        let info = super::super::git_ui::read_identity(repo.path()).unwrap();
        assert_eq!(info.effective.name, "Included user");
        assert_eq!(info.effective.email, "included@example.invalid");
        assert!(!info.use_global);
        assert_eq!(repo.read(".git/config"), before);

        repo.write(".git/identity", "[user]\n name = Included user\n");
        repo.git(&["config", "user.name", "Local name only"]);
        let partial = super::super::git_ui::read_identity(repo.path()).unwrap();
        assert_eq!(partial.effective.name, "Local name only");
        assert!(!partial.use_global);
    }
    #[test]
    fn fetch_options_control_pruning_and_local_tags_without_forcing_them() {
        use super::super::git_test_repo::TestRepo as Fixture;
        let remote = Fixture::new();
        remote.write("base", "base");
        let first = remote.commit("base");
        remote.git(&["branch", "obsolete"]);
        remote.git(&["tag", "v1"]);
        let repo = Fixture::new();
        repo.git(&["remote", "add", "origin", remote.path()]);
        repo.git(&["config", "fetch.pruneTags", "true"]);
        let mut options = FetchOptions {
            temporary: false,
            all_remotes: true,
            prune: false,
            store_tags: false,
            remote: "origin".into(),
            expected_url: remote.path().into(),
        };
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert!(
            !run_text(
                repo.path(),
                &["show-ref", "--verify", "--quiet", "refs/tags/v1"]
            )
            .unwrap()
            .0
        );
        repo.git(&["reset", "--hard", "origin/main"]);
        repo.git(&["tag", "local-only"]);
        remote.git(&["branch", "-D", "obsolete"]);
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert!(
            run_text(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "--quiet",
                    "refs/remotes/origin/obsolete"
                ]
            )
            .unwrap()
            .0
        );
        options.prune = true;
        options.store_tags = true;
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert!(
            !run_text(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "--quiet",
                    "refs/remotes/origin/obsolete"
                ]
            )
            .unwrap()
            .0
        );
        assert_eq!(repo.git(&["rev-parse", "v1"]).trim(), first);
        assert!(
            run_text(
                repo.path(),
                &["show-ref", "--verify", "--quiet", "refs/tags/local-only"]
            )
            .unwrap()
            .0
        );
        remote.write("next", "next");
        remote.commit("next");
        remote.git(&["tag", "-f", "v1"]);
        assert!(fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).is_err());
        assert_eq!(repo.git(&["rev-parse", "v1"]).trim(), first);
    }
    #[test]
    fn refresh_fetches_every_remote_and_branch_without_replacing_fetch_choices() {
        use super::super::git_test_repo::TestRepo as Fixture;
        let repo = Fixture::new();
        repo.write("local", "local");
        let local = repo.commit("local");
        repo.git(&["config", "gitgt.refreshFetchAll", "true"]);
        assert_eq!(
            fetch_remotes(repo.path(), None, FetchSource::Refresh)
                .unwrap_err()
                .code,
            "git.noRemote"
        );
        let remotes = [("origin", Fixture::new()), ("backup", Fixture::new())];
        for (name, remote) in &remotes {
            remote.write("base", name);
            remote.commit("base");
            remote.git(&["branch", "topic"]);
            remote.write("tip", name);
            remote.commit("tip");
            remote.git(&["tag", name]);
            repo.git(&["remote", "add", "-t", "main", name, remote.path()]);
        }
        repo.git(&["config", "branch.main.remote", "backup"]);
        repo.git(&["config", "gitgt.fetchAllRemotes", "false"]);
        repo.git(&["config", "gitgt.refreshFetchAll", "false"]);
        assert_eq!(
            fetch_remotes(repo.path(), None, FetchSource::Refresh)
                .unwrap_err()
                .code,
            "git.readCancelled"
        );
        repo.git(&["config", "gitgt.backgroundFetch", "false"]);
        assert_eq!(
            fetch_remotes(repo.path(), None, FetchSource::Background)
                .unwrap_err()
                .code,
            "git.readCancelled"
        );
        fetch_remotes(repo.path(), None, FetchSource::Manual).unwrap();
        assert_eq!(
            repo.git(&[
                "for-each-ref",
                "--format=%(refname:short)",
                "refs/remotes/origin"
            ]),
            ""
        );
        repo.git(&["rev-parse", "--verify", "refs/remotes/backup/main"]);

        repo.git(&["config", "gitgt.refreshFetchAll", "true"]);
        repo.git(&["config", "fetch.prune", "true"]);
        repo.git(&["config", "gitgt.fetchTags", "true"]);
        repo.git(&["update-ref", "refs/remotes/origin/obsolete", &local]);
        let config = repo.root.join(".git/config");
        let before = std::fs::read(&config).unwrap();
        fetch_remotes(repo.path(), None, FetchSource::Refresh).unwrap();
        for (name, remote) in &remotes {
            for branch in ["main", "topic"] {
                assert_eq!(
                    repo.git(&["rev-parse", &format!("refs/remotes/{name}/{branch}")]),
                    remote.git(&["rev-parse", branch])
                );
            }
            assert_eq!(
                repo.git(&["rev-parse", &format!("refs/tags/{name}")]),
                remote.git(&["rev-parse", "main"])
            );
        }
        assert!(
            !run_text(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "--quiet",
                    "refs/remotes/origin/obsolete"
                ]
            )
            .unwrap()
            .0
        );
        assert_eq!(std::fs::read(config).unwrap(), before);
        assert_eq!(repo.git(&["rev-parse", "HEAD"]).trim(), local);
    }
    #[test]
    fn single_remote_fetch_checks_the_source_and_remembers_only_project_choices() {
        use super::super::git_test_repo::TestRepo as Fixture;
        let one = Fixture::new();
        one.write("one", "one");
        one.commit("one");
        let two = Fixture::new();
        two.write("two", "two");
        two.commit("two");
        let repo = Fixture::new();
        repo.git(&["remote", "add", "origin", one.path()]);
        repo.git(&["remote", "add", "backup", two.path()]);
        repo.git(&["config", "pull.rebase", "merges"]);
        repo.git(&["config", "merge.log", "25"]);
        let mut options = FetchOptions {
            temporary: false,
            all_remotes: false,
            prune: false,
            store_tags: false,
            remote: "origin".into(),
            expected_url: one.path().into(),
        };
        let before = std::fs::read(repo.root.join(".git/config")).unwrap();
        options.temporary = true;
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert_eq!(
            std::fs::read(repo.root.join(".git/config")).unwrap(),
            before
        );
        assert_eq!(
            repo.git(&["rev-parse", "refs/remotes/origin/main"]),
            one.git(&["rev-parse", "HEAD"])
        );
        options.temporary = false;
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert!(
            !run_text(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "--quiet",
                    "refs/remotes/backup/main"
                ]
            )
            .unwrap()
            .0
        );
        assert_eq!(repo.git(&["config", "pull.rebase"]).trim(), "merges");
        assert_eq!(repo.git(&["config", "merge.log"]).trim(), "25");
        assert!(
            !super::super::git_config::load_project(repo.path())
                .unwrap()
                .fetch_all_remotes
        );
        let before = std::fs::read(repo.root.join(".git/config")).unwrap();
        options.expected_url = "changed".into();
        assert_eq!(
            fetch_remotes(repo.path(), Some(&options), FetchSource::Manual)
                .unwrap_err()
                .code,
            "git.graphChanged"
        );
        assert_eq!(
            std::fs::read(repo.root.join(".git/config")).unwrap(),
            before
        );
        options.all_remotes = true;
        fetch_remotes(repo.path(), Some(&options), FetchSource::Manual).unwrap();
        assert!(
            run_text(
                repo.path(),
                &[
                    "show-ref",
                    "--verify",
                    "--quiet",
                    "refs/remotes/backup/main"
                ]
            )
            .unwrap()
            .0
        );
    }
    #[test]
    fn project_preferences_preserve_git_modes_and_ignore_other_apps_config() {
        let repo = TestRepo::new();
        repo.write(".git/other-gui-config", "[core]\nautorefresh = true\nautorefreshremotes = false\ndisablerecursiveoperations = true\n");
        repo.git(&["config", "merge.log", "25"]);
        repo.git(&["config", "merge.ff", "only"]);
        repo.git(&["config", "pull.rebase", "merges"]);
        let before = repo.read(".git/config");
        let preferences = super::super::git_config::load_project(repo.path()).unwrap();
        assert!(preferences.merge_log && preferences.pull_rebase);
        assert!(!preferences.merge_no_ff && preferences.auto_refresh);
        assert!(preferences.background_fetch);
        assert!(!preferences.disable_submodule_recursion);
        assert_eq!(repo.read(".git/config"), before);
        repo.git(&["config", "--local", "gitgt.autoRefresh", "true"]);
        assert!(
            super::super::git_config::load_project(repo.path())
                .unwrap()
                .auto_refresh
        );
        for key in [
            "gitgt.mergeAutoCommit",
            "merge.log",
            "pull.rebase",
            "gitgt.backgroundFetch",
        ] {
            repo.git(&["config", "--local", key, "false"]);
        }
        let disabled = super::super::git_config::load_project(repo.path()).unwrap();
        assert!(!disabled.merge_auto_commit && !disabled.merge_log && !disabled.pull_rebase);
        assert!(!disabled.background_fetch);
    }
    #[test]
    fn literal_stage_and_unstage_do_not_expand_metacharacters() {
        let repo = TestRepo::new();
        repo.write("baseline", "base");
        repo.commit();
        repo.write("[ab].txt", "literal");
        repo.write("a.txt", "other");
        super::stage_paths(&repo.root, &["[ab].txt".into()]).unwrap();
        assert_eq!(
            repo.git(&["diff", "--cached", "--name-only"]).trim(),
            "[ab].txt"
        );
        super::unstage_paths(&repo.root, &["[ab].txt".into()]).unwrap();
        assert!(repo.git(&["diff", "--cached", "--name-only"]).is_empty());
    }

    #[test]
    fn index_selection_never_stages_unselected_replacement_children() {
        for name in ["item", "[ab].txt"] {
            let repo = TestRepo::new();
            repo.write(name, "base");
            repo.commit();
            let path = repo.root.join(name);
            std::fs::remove_file(&path).unwrap();
            std::fs::create_dir(&path).unwrap();
            let first = format!("{name}/chosen");
            let second = format!("{name}/other");
            repo.write(&first, "new");
            repo.write(&second, "keep");
            let staged = || repo.git(&["diff", "--cached", "--no-renames", "--name-only"]);
            assert!(super::stage_paths(&repo.root, std::slice::from_ref(&first)).is_err());
            assert_eq!(staged(), "");
            super::stage_paths(&repo.root, &[name.into()]).unwrap();
            assert_eq!(staged().trim_end(), name);
            super::unstage_paths(&repo.root, &[name.into()]).unwrap();
            let both = [name.into(), first.clone()];
            super::stage_paths(&repo.root, &both).unwrap();
            assert_eq!(staged().trim_end(), format!("{name}\n{first}"));
            assert!(super::unstage_paths(&repo.root, &[name.into()]).is_err());
            assert_eq!(staged().trim_end(), format!("{name}\n{first}"));
            super::unstage_paths(&repo.root, &both).unwrap();
            assert_eq!(staged(), "");
            assert_eq!(repo.read(&second), "keep");
        }
    }

    #[test]
    fn index_selection_can_remove_children_before_inserting_a_replacement_file() {
        let repo = TestRepo::new();
        std::fs::create_dir(repo.root.join("item")).unwrap();
        repo.write("item/one", "one");
        repo.write("item/two", "two");
        repo.commit();
        std::fs::remove_dir_all(repo.root.join("item")).unwrap();
        repo.write("item", "replacement");
        let both = ["item".into(), "item/one".into()];
        let all = ["item".into(), "item/one".into(), "item/two".into()];
        assert!(super::stage_paths(&repo.root, &both).is_err());
        assert_eq!(repo.git(&["diff", "--cached", "--name-only"]), "");
        super::stage_paths(&repo.root, &all).unwrap();
        assert_eq!(repo.git(&["ls-files"]).trim(), "item");
        assert!(super::unstage_paths(&repo.root, &["item/one".into()]).is_err());
        super::unstage_paths(&repo.root, &both).unwrap();
        assert_eq!(repo.git(&["ls-files"]).trim(), "item/one");
        super::unstage_paths(&repo.root, &["item/two".into()]).unwrap();
        assert_eq!(repo.git(&["diff", "--cached", "--name-only"]), "");
        assert_eq!(repo.read("item"), "replacement");
    }

    #[test]
    fn index_selection_works_before_the_first_commit_and_refuses_stale_directories() {
        let repo = TestRepo::new();
        std::fs::create_dir(repo.root.join("folder")).unwrap();
        repo.write("folder/file", "first");
        let paths = ["folder/file".into()];
        super::stage_paths(&repo.root, &paths).unwrap();
        repo.write("folder/file", "later");
        assert!(super::unstage_paths(&repo.root, &["folder".into()]).is_err());
        assert!(super::unstage_paths(&repo.root, &paths).is_err());
        assert_eq!(repo.git(&["show", ":folder/file"]), "first");
        super::stage_paths(&repo.root, &paths).unwrap();
        super::unstage_paths(&repo.root, &paths).unwrap();
        assert_eq!(repo.git(&["ls-files"]), "");
        assert_eq!(repo.read("folder/file"), "later");
    }

    #[test]
    fn index_selection_preserves_paused_merges_and_unrelated_conflicts() {
        let repo = TestRepo::new();
        repo.write("conflict", "base");
        repo.commit();
        repo.git(&["switch", "-c", "topic"]);
        repo.write("conflict", "topic");
        repo.commit();
        repo.git(&["switch", "main"]);
        repo.write("conflict", "main");
        repo.commit();
        assert!(!run_text(repo.path(), &["merge", "topic"]).unwrap().0);
        let before = repo.git(&["ls-files", "-u"]);
        let merge = repo.git(&["rev-parse", "MERGE_HEAD"]);
        repo.write("separate", "draft");
        let paths = ["separate".into()];
        super::stage_paths(&repo.root, &paths).unwrap();
        super::unstage_paths(&repo.root, &paths).unwrap();
        assert_eq!(repo.git(&["rev-parse", "MERGE_HEAD"]), merge);
        assert_eq!(repo.git(&["ls-files", "-u"]), before);
        assert_eq!(repo.read("separate"), "draft");
    }

    #[test]
    fn conflict_reset_and_detection_do_not_expand_metacharacters() {
        let repo = TestRepo::new();
        let literal = "[ab].txt";
        let sibling = "a.txt";
        let write_pair = |text| {
            repo.write(literal, text);
            repo.write(sibling, text);
        };
        write_pair("base\n");
        repo.commit();
        repo.git(&["checkout", "-qb", "other"]);
        write_pair("other\n");
        repo.commit();
        repo.git(&["checkout", "-q", "main"]);
        write_pair("main\n");
        repo.commit();
        assert!(
            !run_text(repo.path(), &["merge", "--no-edit", "other"])
                .unwrap()
                .0
        );
        write_pair("manual\n");
        super::reset_conflict(repo.path(), literal).unwrap();
        assert!(repo.read(literal).contains("<<<<<<<"));
        assert_eq!(repo.read(sibling), "manual\n");
        assert!(super::is_unmerged(repo.path(), literal).unwrap());
        super::stage_paths(&repo.root, &[literal.into()]).unwrap();
        assert!(!super::is_unmerged(repo.path(), literal).unwrap());
        assert!(super::is_unmerged(repo.path(), sibling).unwrap());
    }
    #[cfg(unix)]
    #[test]
    fn batch_remove_unlinks_a_symlink_without_touching_its_outside_target() {
        let repo = TestRepo::new();
        let outside = TestRepo::new();
        outside.write("target", "keep");
        std::os::unix::fs::symlink(outside.root.join("target"), repo.root.join("link")).unwrap();
        assert_eq!(
            super::remove_source_files(&repo.root, &["link".into()])
                .unwrap()
                .deleted,
            vec!["link"]
        );
        assert_eq!(outside.read("target"), "keep");
    }
    #[test]
    fn batch_remove_preflights_all_targets_and_preserves_the_index() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.write("b", "base");
        repo.commit();
        repo.write("a", "stage");
        repo.git(&["add", "a"]);
        repo.write("a", "worktree");
        assert!(
            super::remove_source_files(&repo.root, &["a".into(), "../outside".into()]).is_err()
        );
        assert_eq!(repo.read("a"), "worktree");
        let index = repo.git(&["show", ":a"]);
        let result = super::remove_source_files(&repo.root, &["a".into()]).unwrap();
        assert_eq!(result.deleted, vec!["a"]);
        assert!(!repo.root.join("a").exists());
        assert_eq!(repo.git(&["show", ":a"]), index);
    }
    #[test]
    fn ignored_names_are_literal_and_existing_rules_are_preserved() {
        let repo = TestRepo::new();
        repo.write(".gitignore", "# keep\r\nexisting\r\n");
        repo.commit();
        repo.write("[ab] space.txt", "file");
        repo.write("a space.txt", "other");
        super::ignore_source_files(&repo.root, &["[ab] space.txt".into()]).unwrap();
        assert!(repo
            .read(".gitignore")
            .starts_with("# keep\r\nexisting\r\n"));
        assert!(
            run_text(repo.path(), &["check-ignore", "--", "[ab] space.txt"])
                .unwrap()
                .0
        );
        assert!(
            !run_text(repo.path(), &["check-ignore", "--", "a space.txt"])
                .unwrap()
                .0
        );
        assert!(super::ignore_source_files(&repo.root, &[".gitignore".into()]).is_err());
        assert!(super::ignore_pattern("line\nbreak").is_err());
    }
    #[test]
    fn selected_stash_pop_applies_an_older_entry_and_keeps_newer_entry() {
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit();
        repo.write("a", "older");
        repo.git(&["stash", "push", "-m", "older"]);
        let older = repo.git(&["rev-parse", "stash@{0}"]).trim().to_owned();
        repo.write("a", "newer");
        repo.git(&["stash", "push", "-m", "newer"]);
        let newer = repo.git(&["rev-parse", "stash@{0}"]).trim().to_owned();
        super::stash_pop_selected(&repo.root, &older).unwrap();
        assert_eq!(repo.read("a"), "older");
        assert_eq!(repo.git(&["rev-parse", "stash@{0}"]).trim(), newer);
        assert_eq!(stash_count(&repo.root).unwrap(), 1);
        assert!(super::stash_pop_selected(&repo.root, &older).is_err());
    }
    #[test]
    fn selected_stash_conflicts_do_not_drop_the_entry() {
        let repo = TestRepo::new();
        repo.write("a", "base\n");
        repo.commit();
        repo.write("a", "stash\n");
        repo.git(&["stash", "push", "-m", "conflict"]);
        let sha = repo.git(&["rev-parse", "stash@{0}"]).trim().to_owned();
        repo.write("a", "committed\n");
        repo.commit();
        assert!(super::stash_pop_selected(&repo.root, &sha).is_err());
        assert_eq!(stash_count(&repo.root).unwrap(), 1);
        assert!(repo.read("a").contains("<<<<<<<"));
    }
    #[test]
    fn temporary_commit_identity_and_amend_never_change_git_config() {
        let repo = TestRepo::new();
        repo.git(&["config", "commit.gpgsign", "false"]);
        repo.write("a", "base");
        repo.commit();
        let before = repo.read(".git/config");
        let options = super::super::git_ui::GitCommitOptions {
            amend: true,
            reset_author: true,
            identity: Some(super::super::git_ui::GitIdentity {
                name: "Temporary".into(),
                email: "temp@example.invalid".into(),
            }),
            ..Default::default()
        };
        super::commit_with_options(&repo.root, "amended", &options).unwrap();
        assert_eq!(
            repo.git(&["log", "-1", "--format=%an <%ae>"]).trim(),
            "Temporary <temp@example.invalid>"
        );
        assert_eq!(repo.git(&["log", "-1", "--format=%s"]).trim(), "amended");
        assert_eq!(repo.read(".git/config"), before);
    }
    #[test]
    fn sign_off_is_opt_in_and_uses_the_effective_commit_identity() {
        let repo = TestRepo::new();
        repo.git(&["config", "commit.gpgsign", "false"]);
        let before = repo.read(".git/config");
        repo.write("a", "initial\n");
        repo.git(&["add", "a"]);
        let defaults: super::super::git_ui::GitCommitOptions = serde_json::from_str("{}").unwrap();
        assert!(!defaults.sign_off);
        assert!(!defaults.allow_empty_message);
        super::commit_with_options(&repo.root, "No sign-off", &defaults).unwrap();
        assert!(!repo
            .git(&["log", "-1", "--format=%B"])
            .contains("Signed-off-by:"));

        repo.write("a", "signed\n");
        repo.git(&["add", "a"]);
        let options = super::super::git_ui::GitCommitOptions {
            sign_off: true,
            ..Default::default()
        };
        super::commit_with_options(&repo.root, "Signed change", &options).unwrap();
        assert!(repo
            .git(&["log", "-1", "--format=%B"])
            .contains("Signed-off-by: GitGT tests <tests@example.invalid>"));

        repo.write("a", "temporary author\n");
        repo.git(&["add", "a"]);
        let options: super::super::git_ui::GitCommitOptions = serde_json::from_str(
            r#"{"signOff":true,"identity":{"name":"Temporary","email":"temp@example.invalid"}}"#,
        )
        .unwrap();
        super::commit_with_options(&repo.root, "Temporary identity", &options).unwrap();
        let body = repo.git(&["log", "-1", "--format=%B"]);
        assert!(body.contains("Signed-off-by: Temporary <temp@example.invalid>"));
        assert!(!body.contains("Signed-off-by: GitGT tests"));
        assert_eq!(body.matches("Signed-off-by:").count(), 1);
        assert_eq!(
            repo.git(&["log", "-1", "--format=%an <%ae>|%cn <%ce>"])
                .trim(),
            "Temporary <temp@example.invalid>|Temporary <temp@example.invalid>"
        );
        assert_eq!(repo.read(".git/config"), before);
    }
    #[test]
    fn empty_or_whitespace_commit_messages_require_explicit_opt_in() {
        use super::super::git_ui::GitCommitOptions;

        let repo = TestRepo::new();
        repo.git(&["config", "commit.gpgsign", "false"]);
        repo.write("a", "first\n");
        repo.git(&["add", "a"]);
        assert_eq!(
            super::commit_with_options(&repo.root, "", &GitCommitOptions::default())
                .unwrap_err()
                .code,
            "git.emptyMessage"
        );

        let allow_empty = GitCommitOptions {
            allow_empty_message: true,
            ..Default::default()
        };
        super::commit_with_options(&repo.root, "", &allow_empty).unwrap();
        assert!(repo.git(&["log", "-1", "--format=%B"]).trim().is_empty());

        repo.write("a", "second\n");
        repo.git(&["add", "a"]);
        super::commit_with_options(&repo.root, "  \t  ", &allow_empty).unwrap();
        assert!(repo.git(&["log", "-1", "--format=%B"]).trim().is_empty());
        assert_eq!(repo.git(&["rev-list", "--count", "HEAD"]).trim(), "2");
    }
    #[cfg(unix)]
    #[test]
    fn commit_hooks_run_unless_explicitly_bypassed() {
        use std::os::unix::fs::PermissionsExt;
        let repo = TestRepo::new();
        repo.git(&["config", "commit.gpgsign", "false"]);
        repo.write("a", "base");
        repo.commit();
        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("pre-commit");
        std::fs::write(&hook, "#!/bin/sh\nexit 1\n").unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);
        repo.write("a", "changed");
        repo.git(&["add", "a"]);
        for name in ["pre-commit", "prepare-commit-msg", "commit-msg"] {
            let path = hooks.join(name);
            if path != hook {
                std::fs::rename(&hook, &path).unwrap();
            }
            let error =
                super::commit_with_options(&repo.root, "blocked", &Default::default()).unwrap_err();
            assert_eq!(error.params["failedHook"], "true");
            let options = super::super::git_ui::GitCommitOptions {
                skip_hooks: true,
                retry_snapshot: Some(error.params["retrySnapshot"].clone()),
                ..Default::default()
            };
            repo.write("a", "other");
            repo.git(&["add", "a"]);
            assert_eq!(
                super::commit_with_options(&repo.root, "blocked", &options)
                    .unwrap_err()
                    .code,
                "git.graphChanged"
            );
            repo.write("a", "changed");
            repo.git(&["add", "a"]);
            if name == "commit-msg" {
                super::commit_with_options(&repo.root, "blocked", &options).unwrap();
            }
            if path != hook {
                std::fs::rename(&path, &hook).unwrap();
            }
        }
    }
    #[cfg(unix)]
    #[test]
    fn amend_skips_project_hooks_while_new_commits_still_run_them() {
        use std::os::unix::fs::PermissionsExt;

        let repo = TestRepo::new();
        repo.write("a", "base\n");
        repo.commit_with("base");
        let old_head = repo.git(&["rev-parse", "HEAD"]);

        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = "#!/bin/sh\nprintf x >> .git/no-hooks/hook-count\nexit 1\n";
        for name in [
            "pre-commit",
            "prepare-commit-msg",
            "commit-msg",
            "post-commit",
        ] {
            let path = hooks.join(name);
            std::fs::write(&path, hook).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        }
        repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);

        repo.write("a", "new content\n");
        repo.git(&["add", "a"]);
        assert!(super::commit_with_options(&repo.root, "ordinary", &Default::default()).is_err());
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 1);

        let options = super::super::git_ui::GitCommitOptions {
            amend: true,
            ..Default::default()
        };
        super::commit_with_options(&repo.root, "amended message", &options).unwrap();

        assert_ne!(repo.git(&["rev-parse", "HEAD"]), old_head);
        assert_eq!(
            repo.git(&["log", "-1", "--format=%s"]).trim(),
            "amended message"
        );
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 1);
        assert_eq!(
            repo.git(&["config", "--get", "core.hooksPath"]).trim(),
            ".git/no-hooks"
        );
    }
    #[cfg(unix)]
    #[test]
    fn merge_hook_failure_can_be_bypassed_once_without_changing_hook_config() {
        use std::os::unix::fs::PermissionsExt;

        let repo = TestRepo::new();
        repo.write("base", "base\n");
        repo.commit_with("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("topic", "topic\n");
        repo.commit_with("topic");
        repo.git(&["switch", "main"]);
        repo.write("main", "main\n");
        repo.commit_with("main");

        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("commit-msg");
        std::fs::write(
            &hook,
            "#!/bin/sh\necho CUSTOM_HOOK_FAILURE >&2\nprintf x >> .git/no-hooks/hook-count\nexit 1\n",
        )
        .unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);

        let (merged, output) = run_with_timeout_and_hook_detection(
            repo.path(),
            &["merge", "--no-ff", "--no-edit", "topic"],
            Duration::from_secs(30),
            HookPolicy::Preserve,
        )
        .map(|output| (true, output))
        .unwrap_or_else(|error| {
            assert_eq!(
                error.params.get("failedHook").map(String::as_str),
                Some("true")
            );
            (
                false,
                error.params.get("message").cloned().unwrap_or_default(),
            )
        });
        assert!(!merged);
        assert!(output.contains("CUSTOM_HOOK_FAILURE"));
        assert!(!output.contains("\"event\""));
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 1);
        assert_eq!(
            read_status(&repo.root).unwrap().operation.unwrap().kind,
            "merge"
        );

        let hook_error =
            continue_git_operation(&repo.root, None, None, HookPolicy::Preserve, None).unwrap_err();
        assert_eq!(
            hook_error.params.get("failedHook").map(String::as_str),
            Some("true")
        );
        assert!(hook_error
            .params
            .get("message")
            .is_some_and(|message| message.contains("CUSTOM_HOOK_FAILURE")));
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 2);

        continue_git_operation(
            &repo.root,
            Some("Edited merge message"),
            None,
            HookPolicy::BypassOnce,
            None,
        )
        .unwrap();
        assert!(read_status(&repo.root).unwrap().operation.is_none());
        assert_eq!(
            repo.git(&["log", "-1", "--format=%s"]).trim(),
            "Edited merge message"
        );
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 2);
        assert_eq!(
            repo.git(&["config", "--get", "core.hooksPath"]).trim(),
            ".git/no-hooks"
        );

        repo.write("after", "after\n");
        repo.git(&["add", "after"]);
        assert!(
            super::commit_with_options(&repo.root, "normal commit", &Default::default()).is_err()
        );
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 3);
    }

    #[cfg(unix)]
    #[test]
    fn interactive_rebase_hook_failure_remains_continueable_with_its_pending_message() {
        use std::os::unix::fs::PermissionsExt;

        let repo = TestRepo::new();
        repo.write("base", "base\n");
        repo.commit_with("base");
        repo.git(&["switch", "-c", "topic"]);
        repo.write("topic", "topic\n");
        repo.commit_with("topic");
        repo.git(&["switch", "main"]);
        repo.write("main", "main\n");
        repo.commit_with("main");
        repo.git(&["switch", "topic"]);

        let hooks = repo.root.join(".git/no-hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("commit-msg");
        std::fs::write(
            &hook,
            "#!/bin/sh\necho CUSTOM_HOOK_FAILURE >&2\nprintf x >> .git/no-hooks/hook-count\nexit 1\n",
        )
        .unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);
        let editor = repo.root.join(".git/sequence editor's command");
        std::fs::write(
            &editor,
            "#!/bin/sh\nsed -e 's/^pick /reword /' \"$1\" > \"$1.tmp\" && mv \"$1.tmp\" \"$1\"\n",
        )
        .unwrap();
        std::fs::set_permissions(&editor, std::fs::Permissions::from_mode(0o755)).unwrap();

        let mut command = git_cmd(repo.path());
        command
            .env(
                "GIT_SEQUENCE_EDITOR",
                super::super::git_graph_actions::command_quote(&editor),
            )
            .env("GIT_EDITOR", "true")
            .args([
                "-c",
                "rebase.abbreviateCommands=false",
                "-c",
                "core.abbrev=40",
                "rebase",
                "-i",
                "--rebase-merges",
                "main",
            ]);
        let args = vec![
            "-c".into(),
            "rebase.abbreviateCommands=false".into(),
            "-c".into(),
            "core.abbrev=40".into(),
            "rebase".into(),
            "-i".into(),
            "--rebase-merges".into(),
            "main".into(),
        ];
        let error = super::super::git_graph::run_mutation_timeout_with_hook_detection(
            &mut command,
            repo.path(),
            &args,
            30,
        )
        .unwrap_err();
        assert_eq!(
            error.params.get("failedHook").map(String::as_str),
            Some("true")
        );
        assert!(error
            .params
            .get("message")
            .is_some_and(|message| message.contains("CUSTOM_HOOK_FAILURE")));
        let status = read_status(&repo.root).unwrap();
        assert_eq!(status.operation.as_ref().unwrap().kind, "rebase");
        assert!(repo.root.join(".git/rebase-merge/done").exists());
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 1);
        assert_eq!(status.pending_message, "topic");

        continue_git_operation(
            &repo.root,
            Some(&status.pending_message),
            None,
            HookPolicy::BypassOnce,
            None,
        )
        .unwrap();
        assert!(read_status(&repo.root).unwrap().operation.is_none());
        assert_eq!(repo.git(&["log", "-1", "--format=%s"]).trim(), "topic");
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 1);

        repo.write("after", "after\n");
        repo.git(&["add", "after"]);
        assert!(
            super::commit_with_options(&repo.root, "normal commit", &Default::default()).is_err()
        );
        assert_eq!(repo.read(".git/no-hooks/hook-count").len(), 2);
    }
    #[test]
    fn branch_delete_protects_current_and_requires_force_for_unmerged_commits() {
        use super::super::git_ui::{delete_branch, BranchTarget};
        let repo = TestRepo::new();
        repo.write("a", "base");
        repo.commit();
        let current = repo.git(&["branch", "--show-current"]).trim().to_owned();
        assert_eq!(
            delete_branch(
                repo.path(),
                &BranchTarget {
                    name: current.clone(),
                    kind: "local".into()
                },
                false,
                true
            )
            .unwrap_err()
            .code,
            "git.currentBranchCannotDelete"
        );
        repo.git(&["checkout", "-qb", "side"]);
        repo.write("a", "side");
        repo.commit();
        repo.git(&["checkout", "-q", &current]);
        let side = BranchTarget {
            name: "side".into(),
            kind: "local".into(),
        };
        assert!(delete_branch(repo.path(), &side, false, false).is_err());
        assert!(
            delete_branch(repo.path(), &side, false, true)
                .unwrap()
                .local_deleted
        );
    }
    #[test]
    fn force_push_lease_rejects_remote_updates_not_yet_fetched() {
        let repo = TestRepo::new();
        let remote = super::super::git_test_repo::TestRepo::bare_remote();
        repo.write("a", "base");
        repo.commit();
        repo.git(&["remote", "add", "origin", remote.path()]);
        let current = repo.git(&["branch", "--show-current"]).trim().to_owned();
        repo.git(&["push", "-u", "origin", &current]);
        let peer = TestRepo::new();
        peer.git(&["fetch", remote.path(), &current]);
        peer.git(&["checkout", "-q", "--detach", "FETCH_HEAD"]);
        peer.write("remote", "new");
        peer.commit();
        peer.git(&["push", remote.path(), &format!("HEAD:refs/heads/{current}")]);
        let expected = peer.git(&["rev-parse", "HEAD"]);
        assert!(super::super::git_ui::force_push(repo.path(), None).is_err());
        assert_eq!(remote.git(&["rev-parse", "HEAD"]), expected);
        repo.git(&["fetch", "origin"]);
        super::super::git_ui::force_push(repo.path(), None).unwrap();
        assert_eq!(
            remote.git(&["rev-parse", "HEAD"]),
            repo.git(&["rev-parse", "HEAD"])
        );
    }
    #[test]
    fn remote_rename_updates_only_the_selected_ref_atomically() {
        use super::super::git_ui::{rename_branch, BranchTarget};
        let repo = TestRepo::new();
        let remote = super::super::git_test_repo::TestRepo::bare_remote();
        repo.write("a", "base");
        repo.commit();
        repo.git(&["remote", "add", "origin", remote.path()]);
        repo.git(&["push", "origin", "HEAD:refs/heads/old"]);
        repo.git(&["fetch", "origin"]);
        rename_branch(
            repo.path(),
            &BranchTarget {
                name: "origin/old".into(),
                kind: "remote".into(),
            },
            "new",
        )
        .unwrap();
        assert!(
            run_text(remote.path(), &["show-ref", "--verify", "refs/heads/new"])
                .unwrap()
                .0
        );
        assert!(
            !run_text(remote.path(), &["show-ref", "--verify", "refs/heads/old"])
                .unwrap()
                .0
        );
    }
    #[test]
    fn local_repo_paths_handles_git_directory_and_gitdir_file() {
        let repo = TestRepo::new();
        let root = repo.root.to_str().unwrap();
        let paths = local_repo_paths(root).unwrap();
        assert_eq!(paths.toplevel, root);
        assert_eq!(paths.gitdir, repo.root.join(".git"));

        std::fs::remove_dir_all(repo.root.join(".git")).unwrap();
        let gitdir = repo.root.join("actual-git-dir");
        std::fs::create_dir(&gitdir).unwrap();
        std::fs::write(repo.root.join(".git"), "gitdir: actual-git-dir\n").unwrap();
        let linked = local_repo_paths(root).unwrap();
        assert_eq!(linked.gitdir, gitdir);
    }

    #[test]
    fn repo_paths_falls_back_for_a_workspace_subdirectory() {
        let repo = TestRepo::new();
        let subdir = repo.root.join("nested");
        std::fs::create_dir(&subdir).unwrap();
        assert!(local_repo_paths(subdir.to_str().unwrap()).is_none());
        let paths = repo_paths(subdir.to_str().unwrap()).unwrap().unwrap();
        assert_eq!(PathBuf::from(paths.toplevel), repo.root);
    }

    #[test]
    fn undo_commit_returns_message_and_fresh_status() {
        for detached in [false, true] {
            let repo = TestRepo::new();
            repo.write("a.txt", "one\n");
            repo.commit();
            let parent = repo.git(&["rev-parse", "HEAD"]);
            repo.write("a.txt", "two\n");
            repo.commit_with("second");
            let tip = repo.git(&["rev-parse", "HEAD"]);
            if detached {
                repo.git(&["checkout", "--detach", "HEAD"]);
            }
            let result = undo_commit(&repo.root).unwrap();
            assert_eq!(result.message, "second");
            let status = result.status.expect("post-reset status");
            assert_eq!(status.head, parent.trim());
            assert_eq!(status.staged.len(), 1);
            assert_eq!(status.staged[0].path, "a.txt");
            assert_eq!(repo.read("a.txt"), "two\n");
            assert_eq!(repo.git(&["rev-parse", "ORIG_HEAD"]), tip);
            assert_eq!(
                repo.git(&["rev-parse", "refs/heads/main"]),
                if detached { tip } else { parent }
            );
        }
    }

    #[test]
    fn undo_never_deletes_a_branch_at_a_shallow_boundary() {
        let repo = TestRepo::new();
        repo.write("a", "one");
        repo.commit();
        repo.write("a", "two");
        repo.commit();
        let tip = repo.git(&["rev-parse", "HEAD"]);
        repo.write(".git/shallow", &tip);
        repo.write("a", "staged");
        repo.git(&["add", "a"]);
        repo.write("a", "unstaged");
        let index = repo.git(&["ls-files", "--stage"]);
        for detached in [false, true] {
            if detached {
                repo.git(&["checkout", "--detach", "HEAD"]);
            }
            let before = super::undo_head(repo.path()).unwrap();
            assert_eq!(
                undo_commit(&repo.root).err().unwrap().code,
                "git.undoParentUnavailable"
            );
            assert_eq!(super::undo_head(repo.path()).unwrap(), before);
            assert_eq!(repo.git(&["rev-parse", "refs/heads/main"]), tip);
            assert_eq!(repo.git(&["ls-files", "--stage"]), index);
            assert_eq!(repo.read("a"), "unstaged");
        }
    }

    #[test]
    fn undo_only_returns_an_attached_root_to_unborn() {
        let repo = TestRepo::new();
        repo.write("a", "initial");
        repo.commit_with("first\n\nparent in the message");
        let tip = repo.git(&["rev-parse", "HEAD"]);
        repo.git(&["checkout", "--detach", "HEAD"]);
        assert_eq!(
            undo_commit(&repo.root).err().unwrap().code,
            "git.detachedUndo"
        );
        assert_eq!(repo.git(&["rev-parse", "HEAD"]), tip);
        repo.git(&["checkout", "main"]);
        repo.write("a", "working");
        let result = undo_commit(&repo.root).unwrap();
        assert_eq!(result.message, "first\n\nparent in the message");
        let status = result.status.unwrap();
        assert!(status.head.is_empty());
        assert_eq!(status.branch, "main");
        assert_eq!(repo.git(&["show", ":a"]), "initial");
        assert_eq!(repo.read("a"), "working");
        assert_eq!(
            undo_commit(&repo.root).err().unwrap().code,
            "git.noCommitToUndo"
        );
    }

    #[test]
    fn undo_rejects_a_switched_branch_or_moved_tip() {
        let repo = TestRepo::new();
        repo.write("a", "one");
        repo.commit();
        let first = super::undo_head(repo.path()).unwrap();
        repo.git(&["checkout", "-qb", "other"]);
        assert_eq!(
            super::apply_undo(repo.path(), first.clone())
                .unwrap_err()
                .code,
            "git.graphChanged"
        );
        assert_eq!(repo.git(&["rev-parse", "refs/heads/main"]).trim(), first.0);
        repo.git(&["checkout", "main"]);
        repo.write("a", "two");
        repo.commit();
        let second = super::undo_head(repo.path()).unwrap();
        assert_eq!(
            super::apply_undo(repo.path(), first).unwrap_err().code,
            "git.graphChanged"
        );
        assert_eq!(super::undo_head(repo.path()).unwrap(), second);
    }

    #[test]
    fn stash_push_and_pop_round_trip() {
        let repo = TestRepo::new();
        repo.write("a.txt", "head\n");
        repo.commit();
        repo.write("a.txt", "work\n");

        assert_eq!(stash_count(&repo.root).unwrap(), 0);
        stash_push(&repo.root).unwrap();
        assert_eq!(repo.read("a.txt"), "head\n");
        assert_eq!(stash_count(&repo.root).unwrap(), 1);

        stash_pop(&repo.root).unwrap();
        assert_eq!(repo.read("a.txt"), "work\n");
        assert_eq!(stash_count(&repo.root).unwrap(), 0);
    }

    #[test]
    fn stash_uses_native_operation_semantics_and_independent_drop_remains_available() {
        for kind in ["merge", "cherry-pick", "revert", "rebase", "am"] {
            let repo = conflicted_operation(kind);
            let before = repo.read("shared.txt");
            if kind != "am" {
                assert!(stash_push(&repo.root).is_err());
                assert_eq!(repo.read("shared.txt"), before);
                assert_eq!(read_status(&repo.root).unwrap().conflicts.len(), 1);
            }
            repo.write("shared.txt", "resolved\n");
            repo.git(&["add", "shared.txt"]);
            stash_push(&repo.root).unwrap();
            assert_eq!(stash_count(&repo.root).unwrap(), 1);
            let status = read_status(&repo.root).unwrap();
            assert!(status.conflicts.is_empty());
            if matches!(kind, "rebase" | "am") {
                assert_eq!(status.operation.unwrap().kind, kind);
            } else {
                assert!(status.operation.is_none());
            }
            let sha = repo.git(&["rev-parse", "refs/stash"]);
            super::stash_action(repo.path(), sha.trim(), "delete").unwrap();
            assert_eq!(stash_count(&repo.root).unwrap(), 0);
        }
    }

    fn conflicted_operation(kind: &str) -> TestRepo {
        let repo = TestRepo::new();
        repo.git(&["branch", "-m", "main"]);
        repo.write("shared.txt", "base\n");
        repo.commit_with("base");
        repo.git(&["switch", "-c", "incoming"]);
        repo.write("shared.txt", "incoming\n");
        repo.commit_with("incoming");
        let incoming = repo.git(&["rev-parse", "HEAD"]);
        let patch = if kind == "am" {
            Some(repo.git(&["format-patch", "-1", "--stdout"]))
        } else {
            None
        };
        repo.git(&["switch", "main"]);
        repo.write("shared.txt", "current\n");
        repo.commit_with("current");
        let args = match kind {
            "merge" => vec!["merge", "incoming"],
            "cherry-pick" => vec!["cherry-pick", incoming.trim()],
            "revert" => vec!["revert", incoming.trim()],
            "rebase" => vec!["rebase", "incoming"],
            "rebase-apply" => vec!["rebase", "--apply", "incoming"],
            "am" => {
                repo.write(".git/patch", patch.as_deref().unwrap());
                vec!["am", ".git/patch"]
            }
            _ => unreachable!(),
        };
        assert!(!run_text(repo.path(), &args).unwrap().0);
        assert_eq!(
            read_status(&repo.root).unwrap().operation.unwrap().kind,
            if kind == "rebase-apply" {
                "rebase"
            } else {
                kind
            }
        );
        repo
    }

    #[test]
    fn continue_options_apply_signoff_identity_message_and_explicit_unsigned_across_operations() {
        for kind in [
            "merge",
            "cherry-pick",
            "rebase",
            "rebase-apply",
            "revert",
            "am",
        ] {
            for sign_off in [false, true] {
                let repo = conflicted_operation(kind);
                repo.write("shared.txt", "resolved\n");
                repo.git(&["add", "shared.txt"]);
                repo.git(&["config", "commit.gpgsign", "true"]);
                repo.git(&["config", "gpg.program", "gitgt-missing-signing-program"]);
                if kind.starts_with("rebase") {
                    let directory = if kind == "rebase" {
                        "rebase-merge"
                    } else {
                        "rebase-apply"
                    };
                    repo.write(&format!(".git/{directory}/gpg_sign_opt"), "-S\n");
                }
                let identity = super::super::git_ui::GitIdentity {
                    name: "Temporary".into(),
                    email: "temporary@example.invalid".into(),
                };
                continue_git_operation(
                    &repo.root,
                    Some("Edited operation message"),
                    Some(identity),
                    HookPolicy::BypassOnce,
                    Some(&super::ContinueOptions {
                        sign: Some(false),
                        sign_off,
                    }),
                )
                .unwrap();
                let status = read_status(&repo.root).unwrap();
                assert!(status.operation.is_none(), "{kind}");
                assert!(status.conflicts.is_empty());
                let message = repo.git(&["log", "-1", "--format=%B"]);
                assert!(
                    message.starts_with("Edited operation message"),
                    "{kind}: {message}"
                );
                assert_eq!(
                    message.contains("Signed-off-by: Temporary <temporary@example.invalid>"),
                    sign_off,
                    "{kind}: {message}"
                );
                assert_eq!(
                    repo.git(&["log", "-1", "--format=%cn <%ce>"]).trim(),
                    "Temporary <temporary@example.invalid>"
                );
                assert_eq!(repo.git(&["config", "commit.gpgsign"]).trim(), "true");
            }
        }
    }

    #[test]
    fn selected_signing_failure_keeps_every_operation_recoverable_without_unsigned_fallback() {
        for kind in [
            "merge",
            "cherry-pick",
            "rebase",
            "rebase-apply",
            "revert",
            "am",
        ] {
            let repo = conflicted_operation(kind);
            repo.write("shared.txt", "resolved\n");
            repo.git(&["add", "shared.txt"]);
            repo.git(&["config", "gpg.format", "openpgp"]);
            repo.git(&["config", "user.signingkey", "missing-key"]);
            repo.git(&["config", "gpg.program", "gitgt-missing-signing-program"]);
            let head = repo.git(&["rev-parse", "HEAD"]);
            assert!(
                continue_git_operation(
                    &repo.root,
                    Some("Signed operation"),
                    None,
                    HookPolicy::BypassOnce,
                    Some(&super::ContinueOptions {
                        sign: Some(true),
                        sign_off: false
                    })
                )
                .is_err(),
                "{kind}"
            );
            assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
            assert_eq!(
                read_status(&repo.root).unwrap().operation.unwrap().kind,
                if kind == "rebase-apply" {
                    "rebase"
                } else {
                    kind
                }
            );
            assert_eq!(repo.read("shared.txt"), "resolved\n");
        }
    }

    #[test]
    fn selected_ssh_signature_is_verifiable_for_each_continuation_backend() {
        for kind in [
            "merge",
            "cherry-pick",
            "rebase",
            "rebase-apply",
            "revert",
            "am",
        ] {
            let repo = conflicted_operation(kind);
            repo.write("shared.txt", "resolved\n");
            repo.git(&["add", "shared.txt"]);
            let key = repo.root.join(".git/signing-key");
            assert!(crate::proc::command("ssh-keygen")
                .args(["-q", "-t", "ed25519", "-N", "", "-f"])
                .arg(&key)
                .output()
                .unwrap()
                .status
                .success());
            repo.git(&["config", "gpg.format", "ssh"]);
            repo.git(&["config", "user.signingkey", key.to_str().unwrap()]);
            let public = std::fs::read_to_string(key.with_extension("pub")).unwrap();
            let allowed = repo.root.join(".git/allowed-signers");
            std::fs::write(&allowed, format!("tests@example.invalid {public}")).unwrap();
            let before = repo.git(&["config", "--local", "--list"]);
            continue_git_operation(
                &repo.root,
                Some("Signed operation"),
                None,
                HookPolicy::BypassOnce,
                Some(&super::ContinueOptions {
                    sign: Some(true),
                    sign_off: true,
                }),
            )
            .unwrap();
            repo.git(&[
                "-c",
                &format!("gpg.ssh.allowedSignersFile={}", allowed.display()),
                "verify-commit",
                "HEAD",
            ]);
            assert!(read_status(&repo.root).unwrap().operation.is_none());
            assert_eq!(repo.git(&["config", "--local", "--list"]), before);
        }
    }

    #[cfg(unix)]
    #[test]
    fn skip_replays_remaining_commits_without_rerunning_hooks_or_changing_configuration() {
        use std::os::unix::fs::PermissionsExt;
        for kind in ["cherry-pick", "rebase", "am"] {
            let repo = TestRepo::new();
            repo.git(&["branch", "-m", "main"]);
            repo.write("file", "base\n");
            repo.commit_with("base");
            let base = repo.git(&["rev-parse", "HEAD"]);
            repo.git(&["switch", "-c", "incoming"]);
            repo.write("file", "incoming\n");
            repo.commit_with("first replay");
            repo.write("next.txt", "remaining commit\n");
            repo.commit_with("second replay");
            let range = format!("{}..incoming", base.trim());
            let patch = repo.git(&["format-patch", "--stdout", &range]);
            repo.git(&["switch", "main"]);
            repo.write("file", "current\n");
            repo.commit_with("main");
            repo.write(".git/patch", &patch);
            let args = match kind {
                "cherry-pick" => vec!["cherry-pick", &range],
                "rebase" => vec!["rebase", "incoming"],
                _ => vec!["am", ".git/patch"],
            };
            assert!(!run_text(repo.path(), &args).unwrap().0);
            std::fs::create_dir_all(repo.root.join(".git/no-hooks")).unwrap();
            for hook in [
                "pre-commit",
                "prepare-commit-msg",
                "pre-applypatch",
                "post-applypatch",
                "post-rewrite",
            ] {
                let path = repo.root.join(".git/no-hooks").join(hook);
                std::fs::write(
                    &path,
                    "#!/bin/sh\nprintf x >> .git/no-hooks/invoked\nexit 1\n",
                )
                .unwrap();
                std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
            }
            let before = repo.git(&["config", "--local", "--list"]);
            super::skip_git_operation(&repo.root).unwrap();
            assert!(
                read_status(&repo.root).unwrap().operation.is_none(),
                "{kind}"
            );
            assert_eq!(repo.read("next.txt"), "remaining commit\n");
            assert!(!repo.root.join(".git/no-hooks/invoked").exists(), "{kind}");
            assert_eq!(repo.git(&["config", "--local", "--list"]), before);
        }
    }

    #[test]
    fn independent_push_does_not_change_conflict_content_index_or_operation() {
        for kind in ["merge", "cherry-pick", "rebase", "revert"] {
            let repo = conflicted_operation(kind);
            let remote = super::super::git_test_repo::TestRepo::bare_remote();
            repo.git(&["remote", "add", "origin", remote.path()]);
            repo.git(&["push", "-u", "origin", "main"]);
            let before = repo.read("shared.txt");
            if kind == "rebase" {
                assert_eq!(
                    push_current(&repo.root, None).unwrap_err().code,
                    "git.noUpstream"
                );
            } else {
                push_current(&repo.root, None).unwrap();
                super::super::git_ui::force_push(repo.path(), None).unwrap();
            }
            let status = read_status(&repo.root).unwrap();
            assert_eq!(status.operation.unwrap().kind, kind);
            assert_eq!(status.conflicts.len(), 1);
            assert_eq!(repo.read("shared.txt"), before);
            assert_eq!(
                repo.git(&["rev-parse", "refs/heads/main"]).trim(),
                remote.git(&["rev-parse", "refs/heads/main"]).trim()
            );
        }
    }

    #[test]
    fn push_targets_the_current_branch_upstream_without_relying_on_push_default() {
        let remote = TestRepo::new();
        remote.write("base.txt", "base\n");
        remote.commit();
        remote.git(&["branch", "release/next"]);
        let initial_branch = remote.git(&["branch", "--show-current"]);
        remote.git(&["switch", "release/next"]);
        remote.git(&["branch", "-D", initial_branch.trim()]);
        remote.git(&["config", "core.bare", "true"]);
        let repo = TestRepo::new();
        repo.git(&["remote", "add", "origin", remote.path()]);
        repo.git(&["fetch", "origin"]);
        repo.git(&["reset", "--hard", "origin/release/next"]);
        let current = repo.git(&["branch", "--show-current"]);
        repo.git(&[
            "branch",
            "--set-upstream-to=origin/release/next",
            current.trim(),
        ]);
        repo.git(&["tag", current.trim()]);
        repo.git(&["config", "push.default", "matching"]);
        repo.write("next.txt", "next\n");
        repo.commit();
        let expected = repo.git(&["rev-parse", "HEAD"]);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let hooks = repo.root.join(".git/no-hooks");
            std::fs::create_dir_all(&hooks).unwrap();
            let path = hooks.join("pre-push");
            std::fs::write(&path, "#!/bin/sh\nexit 1\n").unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
            repo.git(&["config", "core.hooksPath", ".git/no-hooks"]);
            let error = push_current(&repo.root, None).unwrap_err();
            let snapshot = &error.params["retrySnapshot"];
            assert_eq!(
                push_current(&repo.root, Some("stale")).unwrap_err().code,
                "git.graphChanged"
            );
            push_current(&repo.root, Some(snapshot)).unwrap();
            assert!(path.exists());
        }
        #[cfg(not(unix))]
        push_current(&repo.root, None).unwrap();
        let remote_refs = repo.git(&["ls-remote", "--heads", remote.path()]);
        assert!(remote_refs.lines().any(|line| {
            line.split_whitespace().next() == Some(expected.trim())
                && line.ends_with("refs/heads/release/next")
        }));
        assert!(!remote_refs.contains("refs/heads/main"));
    }

    #[test]
    fn reset_all_clears_staged_and_unstaged_but_keeps_untracked() {
        let repo = TestRepo::new();
        for path in ["staged.txt", "unstaged.txt"] {
            repo.write(path, "head\n");
        }
        repo.commit();

        repo.write("staged.txt", "staged work\n");
        repo.write("unstaged.txt", "unstaged work\n");
        repo.git(&["add", "staged.txt"]);
        repo.write("untracked.txt", "keep me\n");

        reset_all(&repo.root).unwrap();

        assert_eq!(repo.read("staged.txt"), "head\n");
        assert_eq!(repo.read("unstaged.txt"), "head\n");
        assert_eq!(repo.read("untracked.txt"), "keep me\n");
        let status = read_status(&repo.root).unwrap();
        assert!(status.staged.is_empty());
        assert!(status.changes.is_empty());
        assert_eq!(status.untracked.len(), 1);
    }

    #[test]
    fn explicit_reset_all_clears_merge_state_at_the_current_head() {
        let repo = TestRepo::new();
        repo.write("a.txt", "head\n");
        repo.commit();
        std::fs::write(repo.root.join(".git/MERGE_HEAD"), "deadbeef\n").unwrap();

        let head = repo.git(&["rev-parse", "HEAD"]);
        reset_all(&repo.root).unwrap();
        assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
        assert!(!repo.root.join(".git/MERGE_HEAD").exists());
    }
    #[test]
    fn explicit_reset_all_resolves_merge_pick_and_rebase_conflicts_without_moving_head() {
        for kind in ["merge", "cherry-pick", "rebase"] {
            let repo = super::super::git_test_repo::TestRepo::new();
            repo.write("conflict.txt", "base\n");
            repo.commit("base");
            repo.git(&["checkout", "-qb", "topic"]);
            repo.write("conflict.txt", "incoming\n");
            let topic = repo.commit("incoming");
            repo.git(&["checkout", "-q", "main"]);
            repo.write("conflict.txt", "current\n");
            repo.commit("current");
            let target = if kind == "cherry-pick" {
                &topic
            } else {
                "topic"
            };
            assert!(!super::run_text(repo.path(), &[kind, target]).unwrap().0);
            assert!(!super::read_status(&repo.root).unwrap().conflicts.is_empty());
            let head = repo.git(&["rev-parse", "HEAD"]);
            repo.write("new.txt", "discard\n");
            super::reset_all_with_untracked(&repo.root, true).unwrap();
            assert_eq!(repo.git(&["rev-parse", "HEAD"]), head);
            let status = super::read_status(&repo.root).unwrap();
            assert!(
                status.conflicts.is_empty()
                    && status.staged.is_empty()
                    && status.changes.is_empty()
                    && status.untracked.is_empty()
            );
            assert!(status.operation.is_none());
        }
    }

    #[test]
    fn discard_from_index_preserves_staged_untracked_and_other_files() {
        let repo = TestRepo::new();
        for path in ["first.txt", "second.txt", "untouched.txt"] {
            repo.write(path, "head\n");
        }
        repo.commit();
        repo.write("first.txt", "staged\n");
        repo.git(&["add", "--", "first.txt"]);
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        repo.write("first.txt", "unstaged\n");
        repo.write("second.txt", "unstaged\n");
        repo.write("untouched.txt", "keep\n");
        repo.write("new.txt", "untracked\n");
        let other = TestRepo::new();
        other.write("first.txt", "other repo\n");

        repo.discard(&["first.txt", "second.txt"], true).unwrap();

        assert_eq!(repo.read("first.txt"), "staged\n");
        assert_eq!(repo.read("second.txt"), "head\n");
        assert_eq!(repo.read("untouched.txt"), "keep\n");
        assert_eq!(repo.read("new.txt"), "untracked\n");
        assert_eq!(other.read("first.txt"), "other repo\n");
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
        repo.discard(&["first.txt", "second.txt"], true).unwrap();
        assert_eq!(repo.read("first.txt"), "staged\n");
    }

    #[test]
    fn discard_from_index_restores_deleted_files_and_staged_additions_without_head() {
        let repo = TestRepo::new();
        repo.write("new.txt", "staged addition\n");
        repo.git(&["add", "--", "new.txt"]);
        std::fs::remove_file(repo.root.join("new.txt")).unwrap();
        repo.discard(&["new.txt"], true).unwrap();
        assert_eq!(repo.read("new.txt"), "staged addition\n");
        repo.commit();
        std::fs::remove_file(repo.root.join("new.txt")).unwrap();
        repo.discard(&["new.txt"], true).unwrap();
        assert_eq!(repo.read("new.txt"), "staged addition\n");
    }

    #[test]
    fn discard_treats_special_paths_literally() {
        let repo = TestRepo::new();
        let paths = ["[literal].txt", "--space 'é'.txt"];
        for path in paths.iter().copied().chain(["l.txt"]) {
            repo.write(path, "head\n");
        }
        repo.commit();
        for path in paths.iter().copied().chain(["l.txt"]) {
            repo.write(path, "modified\n");
        }
        repo.discard(&paths, true).unwrap();
        for path in paths {
            assert_eq!(repo.read(path), "head\n");
        }
        assert_eq!(repo.read("l.txt"), "modified\n");
    }

    #[cfg(unix)]
    #[test]
    fn discard_handles_pathspec_magic_and_newlines_in_names() {
        let repo = TestRepo::new();
        let paths = [":(glob)*.txt", "line\nbreak.txt"];
        for path in paths.iter().copied().chain(["other.txt"]) {
            repo.write(path, "head\n");
        }
        repo.commit();
        for path in paths.iter().copied().chain(["other.txt"]) {
            repo.write(path, "modified\n");
        }
        repo.discard(&paths, true).unwrap();
        for path in paths {
            assert_eq!(repo.read(path), "head\n");
        }
        assert_eq!(repo.read("other.txt"), "modified\n");
    }

    #[test]
    fn discard_from_index_rejects_untracked_files_before_restoring_anything() {
        let repo = TestRepo::new();
        repo.write("tracked.txt", "head\n");
        repo.commit();
        repo.write("tracked.txt", "modified\n");
        repo.write("new.txt", "keep\n");
        let error = repo.discard(&["tracked.txt", "new.txt"], true).unwrap_err();
        assert_eq!(error.code, "git.notTracked");
        assert_eq!(repo.read("tracked.txt"), "modified\n");
        assert_eq!(repo.read("new.txt"), "keep\n");
    }

    #[test]
    fn discard_rejects_conflicts_before_restoring_other_files() {
        let repo = TestRepo::new();
        repo.write("conflict.txt", "head\n");
        repo.write("other.txt", "head\n");
        repo.commit();
        let blob = repo.git(&["rev-parse", "HEAD:conflict.txt"]);
        let mut child = git_cmd(repo.root.to_str().unwrap())
            .args(["update-index", "--index-info"])
            .stdin(Stdio::piped())
            .spawn()
            .unwrap();
        let entries = format!(
            "0 {}\tconflict.txt\n100644 {blob} 1\tconflict.txt\n100644 {blob} 2\tconflict.txt\n100644 {blob} 3\tconflict.txt\n",
            "0".repeat(blob.trim().len()),
            blob = blob.trim(),
        );
        child
            .stdin
            .take()
            .unwrap()
            .write_all(entries.as_bytes())
            .unwrap();
        assert!(child.wait().unwrap().success());
        repo.write("conflict.txt", "<<<<<<< ours\n=======\n>>>>>>> theirs\n");
        repo.write("other.txt", "keep\n");
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        let error = repo
            .discard(&["other.txt", "conflict.txt"], true)
            .unwrap_err();
        assert_eq!(error.code, "git.conflictCannotDiscard");
        assert_eq!(repo.read("other.txt"), "keep\n");
        assert!(repo.read("conflict.txt").starts_with("<<<<<<<"));
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
        repo.discard(&["other.txt"], true).unwrap();
        assert_eq!(repo.read("other.txt"), "head\n");
        assert!(repo.read("conflict.txt").starts_with("<<<<<<<"));
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
    }

    #[test]
    fn discard_reports_git_probe_and_restore_failures() {
        let repo = TestRepo::new();
        repo.write("new.txt", "staged\n");
        repo.git(&["add", "--", "new.txt"]);
        repo.write("new.txt", "modified\n");
        let error = repo.discard(&["new.txt"], false).unwrap_err();
        assert_eq!(error.code, "message");
        assert!(!error.params["message"].is_empty());
        assert_eq!(repo.read("new.txt"), "modified\n");
        std::fs::write(repo.root.join(".git/index"), b"broken index").unwrap();
        let error = repo.discard(&["new.txt"], true).unwrap_err();
        assert_eq!(error.code, "message");
        assert!(!error.params["message"].is_empty());
        assert_eq!(repo.read("new.txt"), "modified\n");
    }

    #[test]
    fn default_discard_keeps_head_restore_and_untracked_deletion() {
        let repo = TestRepo::new();
        repo.write("tracked.txt", "head\n");
        repo.commit();
        repo.write("tracked.txt", "staged\n");
        repo.git(&["add", "--", "tracked.txt"]);
        repo.write("tracked.txt", "modified\n");
        repo.write("new.txt", "delete\n");
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        repo.discard(&["tracked.txt", "new.txt"], false).unwrap();
        assert_eq!(repo.read("tracked.txt"), "head\n");
        assert!(!repo.root.join("new.txt").exists());
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
    }

    #[test]
    fn discard_from_index_reports_restore_failure_without_removing_untracked_contents() {
        let repo = TestRepo::new();
        repo.write("tracked.txt", "head\n");
        repo.write("other.txt", "head\n");
        repo.commit();
        repo.write("other.txt", "modified\n");
        std::fs::remove_file(repo.root.join("tracked.txt")).unwrap();
        std::fs::create_dir(repo.root.join("tracked.txt")).unwrap();
        repo.write("tracked.txt/untracked.txt", "keep\n");
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        for from_index in [true, false] {
            let error = repo
                .discard(&["other.txt", "tracked.txt"], from_index)
                .unwrap_err();
            assert_eq!(error.code, "git.discardDirectory");
            assert_eq!(error.params["path"], "tracked.txt");
            assert_eq!(repo.read("other.txt"), "modified\n");
            assert_eq!(repo.read("tracked.txt/untracked.txt"), "keep\n");
            assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
        }
    }

    fn names(paths: &[&str]) -> Vec<String> {
        paths.iter().map(|path| (*path).to_string()).collect()
    }

    #[test]
    fn subdirectory_status_ignores_unrelated_paths_across_unicode_boundaries() {
        let repo = TestRepo::new();
        for name in ["a", "ab", "中文", "repo"] {
            std::fs::create_dir(repo.root.join(name)).unwrap();
            repo.write(&format!("{name}/文件.txt"), "first");
        }
        repo.write("资料.txt", "outside");
        repo.write("🚀.txt", "outside");
        repo.commit();
        for name in ["a", "ab", "中文", "repo"] {
            repo.write(&format!("{name}/文件.txt"), "second");
        }
        repo.write("资料.txt", "changed");
        repo.write("🚀.txt", "changed");
        repo.write("🎉.txt", "new");
        for name in ["a", "ab", "中文", "repo"] {
            let status = read_status(&repo.root.join(name)).unwrap();
            assert_eq!(status.changes.len(), 1);
            assert_eq!(status.changes[0].path, "文件.txt");
            assert!(status.untracked.is_empty());
        }
    }

    #[test]
    fn stale_stage_selection_never_marks_a_new_conflict_resolved() {
        for operation in ["merge", "cherry-pick", "rebase"] {
            let repo = conflicted_operation(operation);
            let before = repo.git(&["ls-files", "-u"]);
            repo.write("extra", "untracked");
            let mut expected = read_status(&repo.root).unwrap().untracked;
            expected.push(super::GitFile {
                path: "shared.txt".to_owned(),
                original_path: None,
                status: "M".to_owned(),
            });
            let result =
                super::stage_changes(&repo.root, names(&["extra", "shared.txt"]), &expected);
            assert_eq!(result.unwrap_err().code, "git.fileActionStatusChanged");
            assert_eq!(before, repo.git(&["ls-files", "-u"]));
            assert_eq!(repo.git(&["ls-files", "--", "extra"]), "");
        }
    }

    #[test]
    fn long_path_lists_preserve_literal_selection_across_index_and_worktree_writes() {
        let repo = TestRepo::new();
        let names = (0..320)
            .map(|i| format!("[ab] {i:03} {}", "x".repeat(80)))
            .collect::<Vec<_>>();
        let other = names[0].replace("[ab]", "a");
        for path in &names {
            repo.write(path, "base");
        }
        repo.commit();
        repo.write(&other, "unselected");
        for path in &names {
            repo.write(path, "changed");
        }
        let status = read_status(&repo.root).unwrap();
        super::stage_changes(&repo.root, names.clone(), &status.changes).unwrap();
        let staged = read_status(&repo.root).unwrap().staged;
        assert_eq!(staged.len(), names.len());
        super::unstage_changes(&repo.root, &names, Some(&staged)).unwrap();
        let result =
            super::discard_selection(&repo.root, &names, &[], Some(&status.changes)).unwrap();
        assert!(result.error.is_none());
        let status = read_status(&repo.root).unwrap();
        assert!(status.staged.is_empty() && status.changes.is_empty());
        assert_eq!(repo.read(&other), "unselected");
        assert_eq!(status.untracked.len(), 1);
    }

    #[test]
    fn typed_untracked_staging_refuses_newly_tracked_replacements() {
        let repo = TestRepo::new();
        repo.write("first", "first");
        repo.write("other", "other");
        let untracked = read_status(&repo.root).unwrap().untracked;
        super::stage_changes(&repo.root, names(&["first"]), &untracked[..1]).unwrap();
        repo.write("first", "changed after staging");
        assert!(super::stage_changes(&repo.root, names(&["first", "other"]), &untracked).is_err());
        assert_eq!(repo.git(&["show", ":first"]), "first");
        assert_eq!(repo.git(&["ls-files"]).trim(), "first");
    }

    #[test]
    fn typed_batches_reject_reclassified_rows_before_mutating_any_file() {
        let repo = TestRepo::new();
        for file in ["one", "two"] {
            repo.write(file, "base");
        }
        repo.commit();
        repo.write("one", "keep");
        repo.write("two", "edit");
        repo.write("new", "keep");
        let paths = names(&["one", "two"]);
        let changes = read_status(&repo.root).unwrap().changes;
        std::fs::remove_file(repo.root.join("two")).unwrap();
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        for invalid in [&changes[..], &changes[..1], &[]] {
            assert!(super::stage_changes(&repo.root, paths.clone(), invalid).is_err());
            let error =
                super::discard_selection(&repo.root, &paths, &names(&["new"]), Some(invalid))
                    .unwrap_err();
            assert_eq!(error.code, "git.discardStatusChanged");
            assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
            assert_eq!(repo.read("one"), "keep");
            assert_eq!(repo.read("new"), "keep");
            assert!(!repo.root.join("two").exists());
        }
        let current = read_status(&repo.root).unwrap();
        super::stage_changes(&repo.root, paths.clone(), &current.changes).unwrap();
        let staged = read_status(&repo.root).unwrap().staged;
        repo.write("two", "new staged content");
        repo.git(&["add", "two"]);
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        assert!(super::unstage_changes(&repo.root, &paths, Some(&staged)).is_err());
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
    }

    #[test]
    fn typed_discard_restores_staged_content_and_removes_only_confirmed_additions() {
        let repo = TestRepo::new();
        repo.write("edited", "base");
        repo.write("deleted", "base");
        repo.commit();
        repo.write("edited", "staged");
        repo.write("added", "staged addition");
        repo.git(&["add", "edited", "added"]);
        let staged = repo.git(&["ls-files", "--stage", "-z"]);
        repo.write("edited", "edited again");
        std::fs::remove_file(repo.root.join("deleted")).unwrap();
        repo.write("intent", "intent to add");
        repo.git(&["add", "-N", "intent"]);
        repo.write("[literal]", "new");
        repo.write("other", "unselected");
        let files = read_status(&repo.root).unwrap().changes;
        let result = super::discard_selection(
            &repo.root,
            &names(&["deleted", "edited", "intent"]),
            &names(&["[literal]"]),
            Some(&files),
        )
        .unwrap();
        assert!(result.error.is_none());
        assert_eq!(repo.read("deleted"), "base");
        assert_eq!(repo.read("edited"), "staged");
        assert_eq!(repo.read("added"), "staged addition");
        assert_eq!(repo.read("other"), "unselected");
        assert!(!repo.root.join("[literal]").exists());
        assert!(!repo.root.join("intent").exists());
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), staged);
    }

    #[test]
    fn typed_rename_checks_both_paths_and_preserves_unrelated_work() {
        for discard in [true, false] {
            let repo = TestRepo::new();
            repo.git(&["config", "status.renames", "true"]);
            repo.write("source", "original\n");
            repo.commit();
            std::fs::rename(repo.root.join("source"), repo.root.join("target")).unwrap();
            repo.git(&["add", "-N", "target"]);
            repo.write("other", "unselected");
            let paths = names(&["target"]);
            let changes = read_status(&repo.root).unwrap().changes;
            assert_eq!(changes[0].status, "R");
            assert_eq!(changes[0].original_path.as_deref(), Some("source"));
            let mut stale = changes.clone();
            stale[0].original_path = Some("other".into());
            assert!(super::stage_changes(&repo.root, paths.clone(), &stale).is_err());
            assert!(super::discard_selection(&repo.root, &paths, &[], Some(&stale)).is_err());
            if discard {
                repo.write("source", "replacement");
                assert!(super::discard_selection(&repo.root, &paths, &[], Some(&changes)).is_err());
                assert_eq!(repo.read("source"), "replacement");
                assert_eq!(repo.read("target"), "original\n");
                std::fs::remove_file(repo.root.join("source")).unwrap();
                let result =
                    super::discard_selection(&repo.root, &paths, &[], Some(&changes)).unwrap();
                assert!(result.error.is_none());
                assert_eq!(repo.read("source"), "original\n");
                assert!(!repo.root.join("target").exists());
                assert!(read_status(&repo.root).unwrap().changes.is_empty());
            } else {
                super::stage_changes(&repo.root, paths.clone(), &changes).unwrap();
                let staged = read_status(&repo.root).unwrap().staged;
                assert_eq!(staged.len(), 1);
                assert_eq!(staged[0].status, "R");
                assert!(super::unstage_changes(&repo.root, &paths, Some(&stale)).is_err());
                super::unstage_changes(&repo.root, &paths, Some(&staged)).unwrap();
                assert_eq!(repo.read("target"), "original\n");
                assert!(!repo.root.join("source").exists());
            }
            assert_eq!(repo.read("other"), "unselected");
            assert_eq!(repo.git(&["diff", "--cached", "--name-only"]), "");
        }
    }

    #[test]
    fn unstaging_a_copy_checks_its_origin_without_resetting_the_source() {
        for (source, destination) in [("source", "copy"), ("z", "[copy].txt")] {
            let repo = TestRepo::new();
            repo.git(&["config", "status.renames", "copies"]);
            repo.write(source, "original\n");
            repo.commit();
            repo.write(source, "staged independently\n");
            repo.write(destination, "original\n");
            repo.git(&["add", "-A"]);
            repo.write(source, "later edit\n");
            let staged = read_status(&repo.root).unwrap().staged;
            let copy = staged.iter().find(|file| file.path == destination).unwrap();
            assert_eq!(copy.status, "C");
            assert_eq!(copy.original_path.as_deref(), Some(source));
            let mut stale = copy.clone();
            stale.original_path = Some("another".to_string());
            let paths = names(&[destination]);
            assert!(super::unstage_changes(&repo.root, &paths, Some(&[stale])).is_err());
            assert_eq!(
                repo.git(&["show", &format!(":{destination}")]),
                "original\n"
            );
            super::unstage_changes(&repo.root, &paths, Some(std::slice::from_ref(copy))).unwrap();
            assert_eq!(
                repo.git(&["show", &format!(":{source}")]),
                "staged independently\n"
            );
            assert_eq!(repo.read(source), "later edit\n");
            assert_eq!(repo.read(destination), "original\n");
            assert_eq!(repo.git(&["ls-files"]).trim(), source);
        }
    }

    #[test]
    fn unstaging_a_copy_in_a_subfolder_never_requires_access_to_the_sibling_source() {
        let repo = TestRepo::new();
        repo.git(&["config", "status.renames", "copies"]);
        repo.write("source", "original\n");
        repo.commit();
        repo.write("source", "staged independently\n");
        std::fs::create_dir(repo.root.join("scope")).unwrap();
        repo.write("scope/copy", "original\n");
        repo.git(&["add", "-A"]);
        let root = repo.root.join("scope");
        let staged = read_status(&root).unwrap().staged;
        assert_eq!(staged.len(), 1);
        assert_eq!(staged[0].status, "C");
        assert!(staged[0].original_path.is_none());
        super::unstage_changes(&root, &names(&["copy"]), Some(&staged)).unwrap();
        assert_eq!(repo.git(&["show", ":source"]), "staged independently\n");
        assert_eq!(repo.git(&["ls-files"]).trim(), "source");
        assert_eq!(repo.read("scope/copy"), "original\n");
    }

    #[test]
    fn typed_copy_never_restores_or_stages_the_modified_source() {
        for discard in [true, false] {
            let repo = TestRepo::new();
            repo.git(&["config", "status.renames", "copies"]);
            repo.write("source", "original\n");
            repo.commit();
            repo.write("source", "independent edit\n");
            repo.write("copy", "original\n");
            repo.git(&["add", "-N", "copy"]);
            let changes = read_status(&repo.root).unwrap().changes;
            let copy = &changes[..1];
            assert_eq!(copy[0].status, "C");
            assert_eq!(copy[0].original_path.as_deref(), Some("source"));
            let paths = names(&["copy"]);
            if discard {
                let result = super::discard_selection(&repo.root, &paths, &[], Some(copy)).unwrap();
                assert!(result.error.is_none());
                assert!(!repo.root.join("copy").exists());
            } else {
                super::stage_changes(&repo.root, paths, copy).unwrap();
                assert_eq!(repo.git(&["show", ":copy"]), "original\n");
            }
            assert_eq!(repo.read("source"), "independent edit\n");
            assert_eq!(repo.git(&["show", ":source"]), "original\n");
        }
    }

    #[test]
    fn bulk_discard_restores_index_and_deletes_only_listed_untracked_files() {
        let repo = TestRepo::new();
        repo.write("tracked", "head");
        repo.commit();
        repo.write("tracked", "staged");
        repo.git(&["add", "tracked"]);
        repo.write("tracked", "worktree");
        repo.write("new", "delete");
        repo.write("other", "keep");
        let index = repo.git(&["ls-files", "--stage", "-z"]);
        let result = discard_changes(&repo.root, &names(&["tracked"]), &names(&["new"])).unwrap();
        assert!(result.error.is_none());
        assert_eq!(result.restored, names(&["tracked"]));
        assert_eq!(result.deleted, names(&["new"]));
        assert_eq!(repo.read("tracked"), "staged");
        assert!(!repo.root.join("new").exists());
        assert_eq!(repo.read("other"), "keep");
        assert_eq!(repo.git(&["ls-files", "--stage", "-z"]), index);
    }

    #[test]
    fn bulk_discard_untracked_only_and_literal_filenames() {
        let repo = TestRepo::new();
        let files = if cfg!(windows) {
            names(&["space name", "-dash", "[literal]"])
        } else {
            names(&["space name", "-dash", ":[literal]", "line\nbreak"])
        };
        for path in &files {
            repo.write(path, "delete");
        }
        let result = discard_changes(&repo.root, &[], &files).unwrap();
        assert!(result.error.is_none());
        assert!(result.restored.is_empty());
        assert_eq!(result.deleted, files);
        for path in &files {
            assert!(!repo.root.join(path).exists());
        }
    }

    #[test]
    fn bulk_discard_rejects_reclassified_snapshot_before_any_changes() {
        let repo = TestRepo::new();
        repo.write("tracked", "base");
        repo.commit();
        repo.write("tracked", "keep");
        repo.write("new", "now staged");
        repo.git(&["add", "new"]);
        let error =
            discard_changes(&repo.root, &names(&["tracked"]), &names(&["new"])).unwrap_err();
        assert_eq!(error.code, "git.discardStatusChanged");
        assert_eq!(repo.read("tracked"), "keep");
        assert_eq!(repo.read("new"), "now staged");
        repo.git(&["rm", "--cached", "tracked"]);
        let error = discard_changes(&repo.root, &names(&["tracked"]), &[]).unwrap_err();
        assert_eq!(error.code, "git.discardStatusChanged");
        assert_eq!(repo.read("tracked"), "keep");
    }

    #[test]
    fn bulk_discard_rejects_directories_and_unsafe_paths_before_mutation() {
        let repo = TestRepo::new();
        repo.write("tracked", "base");
        repo.write("placeholder", "base");
        repo.commit();
        repo.write("tracked", "keep");
        std::fs::remove_file(repo.root.join("placeholder")).unwrap();
        std::fs::create_dir(repo.root.join("placeholder")).unwrap();
        repo.write("placeholder/child", "keep");
        let error =
            discard_changes(&repo.root, &names(&["tracked", "placeholder"]), &[]).unwrap_err();
        assert_eq!(error.code, "git.discardDirectory");
        for path in ["placeholder", "../outside", repo.root.to_str().unwrap()] {
            assert!(discard_changes(&repo.root, &names(&["tracked"]), &names(&[path])).is_err());
            assert_eq!(repo.read("tracked"), "keep");
            assert_eq!(repo.read("placeholder/child"), "keep");
        }
    }

    #[cfg(unix)]
    #[test]
    fn restoring_a_child_does_not_replace_a_symlink_or_enter_a_nested_repo() {
        let repo = TestRepo::new();
        std::fs::create_dir(repo.root.join("parent")).unwrap();
        repo.write("parent/child", "base");
        repo.commit();
        std::fs::remove_dir_all(repo.root.join("parent")).unwrap();
        let changes = read_status(&repo.root).unwrap().changes;
        let restore =
            || super::discard_selection(&repo.root, &names(&["parent/child"]), &[], Some(&changes));
        std::fs::create_dir(repo.root.join("other")).unwrap();
        std::os::unix::fs::symlink("other", repo.root.join("parent")).unwrap();
        assert!(restore().is_err());
        assert!(repo.root.join("parent").is_symlink());
        std::fs::remove_file(repo.root.join("parent")).unwrap();
        repo.git(&["init", "-q", "parent"]);
        assert!(restore().is_err());
        assert!(!repo.root.join("parent/child").exists());
        assert!(repo.root.join("parent/.git").exists());
    }

    #[test]
    fn bulk_discard_stops_at_first_failure_and_reports_successful_prefix() {
        let repo = TestRepo::new();
        repo.write("tracked", "base");
        repo.commit();
        repo.write("tracked", "restore");
        for path in ["first", "fails", "last"] {
            repo.write(path, "keep");
        }
        let result = discard_changes_with(
            &repo.root,
            &names(&["tracked"]),
            &names(&["first", "fails", "last"]),
            |rel, tracked| {
                // Deterministic external change after preflight: never delete a directory recursively.
                if rel == "fails" {
                    std::fs::remove_file(repo.root.join(rel)).unwrap();
                    std::fs::create_dir(repo.root.join(rel)).unwrap();
                    repo.write("fails/child", "keep");
                }
                apply_discard_change(&repo.root, rel, tracked)
            },
        )
        .unwrap();
        assert_eq!(result.restored, names(&["tracked"]));
        assert_eq!(result.deleted, names(&["first"]));
        assert_eq!(result.error.unwrap().code, "git.discardDirectory");
        assert_eq!(repo.read("tracked"), "base");
        assert!(!repo.root.join("first").exists());
        assert_eq!(repo.read("fails/child"), "keep");
        assert_eq!(repo.read("last"), "keep");
    }

    #[test]
    fn bulk_discard_rejects_conflicts_before_deleting_untracked_files() {
        let repo = TestRepo::new();
        repo.write("conflict", "base");
        repo.commit();
        let base = repo.git(&["rev-parse", "HEAD"]).trim().to_string();
        repo.git(&["checkout", "-qb", "side"]);
        repo.write("conflict", "side");
        repo.commit();
        repo.git(&["checkout", "-qb", "other", &base]);
        repo.write("conflict", "other");
        repo.commit();
        let (ok, _) = run_text(repo.root.to_str().unwrap(), &["merge", "side"]).unwrap();
        assert!(!ok);
        repo.write("new", "keep");
        let error =
            discard_changes(&repo.root, &names(&["conflict"]), &names(&["new"])).unwrap_err();
        assert_eq!(error.code, "git.conflictCannotDiscard");
        assert_eq!(repo.read("new"), "keep");
    }

    #[cfg(unix)]
    #[test]
    fn bulk_discard_unlinks_symlinks_without_deleting_targets() {
        use std::os::unix::fs::symlink;
        let repo = TestRepo::new();
        repo.write("target", "keep");
        symlink("target", repo.root.join("link")).unwrap();
        symlink("missing", repo.root.join("dangling")).unwrap();
        let result = discard_changes(&repo.root, &[], &names(&["link", "dangling"])).unwrap();
        assert!(result.error.is_none());
        assert_eq!(repo.read("target"), "keep");
        assert!(std::fs::symlink_metadata(repo.root.join("link")).is_err());
        assert!(std::fs::symlink_metadata(repo.root.join("dangling")).is_err());
        symlink(std::env::temp_dir(), repo.root.join("escape")).unwrap();
        assert!(discard_changes(&repo.root, &[], &names(&["escape"])).is_err());
        assert!(std::fs::symlink_metadata(repo.root.join("escape")).is_ok());
    }

    #[test]
    fn bulk_discard_supports_workspace_subdirectories() {
        let repo = TestRepo::new();
        std::fs::create_dir(repo.root.join("sub")).unwrap();
        repo.write("sub/tracked", "base");
        repo.commit();
        repo.write("sub/tracked", "changed");
        repo.write("sub/new", "delete");
        let result = discard_changes(
            &repo.root.join("sub"),
            &names(&["tracked"]),
            &names(&["new"]),
        )
        .unwrap();
        assert!(result.error.is_none());
        assert_eq!(repo.read("sub/tracked"), "base");
        assert!(!repo.root.join("sub/new").exists());
    }

    #[test]
    fn truncate_patch_keeps_complete_lines_and_valid_utf8() {
        let patch = "第一行\n第二行\n第三行\n";
        let cut = truncate_patch(patch, 12);
        assert_eq!(cut, "第一行\n");
        assert!(cut.is_char_boundary(cut.len()));
    }

    #[test]
    fn truncate_patch_leaves_short_input_untouched() {
        let patch = "short\n";
        assert_eq!(truncate_patch(patch, 100), patch);
    }
    #[test]
    fn explicit_reset_all_removes_new_files_but_preserves_ignored_and_nested_repositories() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("tracked", "before");
        repo.write(".gitignore", "ignored/\n");
        repo.commit("initial");
        repo.write("tracked", "after");
        repo.write("new", "remove");
        std::fs::create_dir_all(repo.root.join("ignored")).unwrap();
        repo.write("ignored/keep", "keep");
        std::fs::create_dir_all(repo.root.join("nested")).unwrap();
        repo.git(&["init", "-q", "nested"]);
        super::reset_all_with_untracked(&repo.root, true).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.root.join("tracked")).unwrap(),
            "before"
        );
        assert!(!repo.root.join("new").exists());
        assert!(repo.root.join("ignored/keep").exists());
        assert!(repo.root.join("nested/.git").exists());
    }
    #[test]
    fn reset_refuses_a_nested_repository_colliding_with_a_tracked_path() {
        let repo = crate::commands::git_test_repo::TestRepo::new();
        repo.write("tracked", "original");
        repo.commit("initial");
        std::fs::remove_file(repo.root.join("tracked")).unwrap();
        repo.git(&["init", "-q", "tracked"]);
        assert!(super::reset_all_with_untracked(&repo.root, true).is_err());
        assert!(repo.root.join("tracked/.git").exists());
    }
    #[test]
    fn rename_status_and_unstage_discard_process_both_paths() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("original.txt", "base\n");
        repo.commit("base");
        repo.git(&["mv", "original.txt", "renamed.txt"]);
        let state = read_status(&repo.root).unwrap();
        assert_eq!(state.staged[0].status, "R");
        assert_eq!(
            state.staged[0].original_path.as_deref(),
            Some("original.txt")
        );
        super::unstage_paths(&repo.root, &["renamed.txt".into()]).unwrap();
        assert!(repo
            .git(&["diff", "--cached", "--name-only"])
            .trim()
            .is_empty());
        repo.git(&["reset", "--hard", "HEAD"]);
        repo.git(&["clean", "-fd"]);
        repo.git(&["mv", "original.txt", "renamed.txt"]);
        repo.write("renamed.txt", "working edit\n");
        discard_paths(&repo.root, &["renamed.txt".into()], true).unwrap();
        assert!(!repo.root.join("original.txt").exists());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("renamed.txt")).unwrap(),
            "base\n"
        );
        assert_eq!(read_status(&repo.root).unwrap().staged[0].status, "R");
    }
}
