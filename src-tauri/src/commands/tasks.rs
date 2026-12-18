use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::proc;
use crate::state::{assert_inside, resolve_in_root, AppState};

const MAX_RUNNING_TASKS: usize = 1;

struct TaskScript(PathBuf);
impl Drop for TaskScript {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

pub struct TaskProcess {
    _script: Option<TaskScript>,
    child: Mutex<Child>,
    stopped: AtomicBool,
    pub owner: String,
    pub root: PathBuf,
}

impl TaskProcess {
    pub fn stop(&self) {
        let mut child = self.child.lock();
        if self.stopped.swap(true, Ordering::AcqRel) {
            return;
        }
        // An exited Windows PID no longer owns a discoverable process tree.
        // Keep explicit cancellation of live scripts, without launching taskkill on completion.
        #[cfg(windows)]
        if !proc::may_still_be_running(&mut child) {
            return;
        }
        // The waiter uses try_wait and never holds this lock across a running process's lifetime.
        kill_tree(&mut child);
        let _ = child.wait();
    }
}

impl Drop for TaskProcess {
    fn drop(&mut self) {
        self.stop();
    }
}

fn kill_tree(child: &mut Child) {
    let pid = child.id();
    #[cfg(unix)]
    unsafe {
        libc::kill(-(pid as i32), libc::SIGKILL);
    }
    #[cfg(windows)]
    {
        let _ = proc::command("taskkill")
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TaskDataEvent {
    id: String,
    data: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TaskExitEvent {
    id: String,
    code: Option<i32>,
    success: bool,
    timed_out: bool,
}

// Preserve UTF-8 characters split between pipe reads; only genuinely invalid bytes are replaced.
fn read_output(mut reader: impl Read, mut emit: impl FnMut(String)) {
    let mut buf = [0u8; 8192];
    let mut pending = Vec::new();
    loop {
        match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(size) => pending.extend_from_slice(&buf[..size]),
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
        loop {
            match std::str::from_utf8(&pending) {
                Ok(text) => {
                    if !text.is_empty() {
                        emit(text.to_owned());
                    }
                    pending.clear();
                    break;
                }
                Err(error) => {
                    let valid = error.valid_up_to();
                    if valid > 0 {
                        emit(String::from_utf8_lossy(&pending[..valid]).into_owned());
                        pending.drain(..valid);
                    }
                    match error.error_len() {
                        Some(size) => {
                            emit("\u{fffd}".into());
                            pending.drain(..size);
                        }
                        None => break,
                    }
                }
            }
        }
    }
    if !pending.is_empty() {
        emit(String::from_utf8_lossy(&pending).into_owned());
    }
}

fn emit_reader(
    app: AppHandle,
    owner: String,
    id: String,
    reader: impl Read + Send + 'static,
    capture: Arc<Mutex<Vec<u8>>>,
) -> JoinHandle<()> {
    std::thread::spawn(move || {
        read_output(reader, |data| {
            {
                let bytes = data.as_bytes();
                let mut captured = capture.lock();
                let remaining =
                    super::git_command_history::capture_limit().saturating_sub(captured.len());
                captured.extend_from_slice(&bytes[..bytes.len().min(remaining)]);
            }
            let _ = app.emit_to(
                owner.as_str(),
                "task:data",
                TaskDataEvent {
                    id: id.clone(),
                    data,
                },
            );
        });
    })
}

fn prepare_shell_command(command: &str, cwd: &Path) -> AppResult<(Command, Option<TaskScript>)> {
    #[cfg(windows)]
    if command.contains(['\n', '\r']) {
        use std::io::Write;
        use std::os::windows::process::CommandExt;
        let path = std::env::temp_dir().join(format!("gitgt-task-{}.cmd", uuid::Uuid::new_v4()));
        let script = TaskScript(path.clone());
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)?;
        file.write_all(
            format!(
                "@echo off\r\nchcp 65001 >nul\r\n{}\r\n",
                command.replace("\r\n", "\n").replace('\n', "\r\n")
            )
            .as_bytes(),
        )?;
        file.sync_all()?;
        // The command is data in a batch file, so %% loop variables and multiple lines retain CMD semantics.
        let mut cmd = proc::command("cmd.exe");
        cmd.args(["/D", "/S", "/C"])
            .raw_arg("\"\"%GITGT_TASK_SCRIPT%\"\"")
            .env("GITGT_TASK_SCRIPT", &path)
            .current_dir(cwd);
        return Ok((cmd, Some(script)));
    }
    Ok((shell_command(command, cwd), None))
}

fn shell_command(command: &str, cwd: &Path) -> Command {
    #[cfg(windows)]
    let mut cmd = {
        let mut cmd = proc::command("cmd.exe");
        cmd.args(["/D", "/S", "/C", command]);
        cmd
    };
    #[cfg(not(windows))]
    let mut cmd = {
        use std::os::unix::process::CommandExt;
        let mut cmd = proc::command("/bin/sh");
        cmd.args(["-c", command]);
        cmd.process_group(0);
        cmd
    };
    cmd.current_dir(cwd);
    cmd
}

fn task_cwd(root: &Path, rel: &str) -> AppResult<PathBuf> {
    if rel.starts_with('/')
        || rel.starts_with(char::from(92))
        || rel.as_bytes().get(1) == Some(&b':')
    {
        return Err(AppError::p("path.invalid", [("path", rel.to_owned())]));
    }
    let path = resolve_in_root(root, rel)?;
    assert_inside(root, &path)?;
    let canon = crate::paths::canon(&path).map_err(|error| AppError::io(&path, error))?;
    if !canon.is_dir() {
        return Err(AppError::p("task.cwdNotFolder", [("path", rel.to_owned())]));
    }
    Ok(canon)
}

#[tauri::command(async)]
pub fn task_run(
    app: AppHandle,
    window: tauri::Window,
    state: State<'_, AppState>,
    root: String,
    id: String,
    command: String,
    cwd: String,
    git_action: Option<bool>,
) -> AppResult<()> {
    // Close/release takes this same lock after revoking the grant, so a concurrent start is also reaped.
    let _write = state.begin_git_write()?;
    let mut running = state.tasks.lock();
    let root_path = state.authorize_window(window.label(), &root)?;
    if !git_action.unwrap_or(false) || !cwd.is_empty() {
        return Err(AppError::c("git.invalidQuery"));
    }
    super::git::require_work_repo(&root_path.to_string_lossy())?;
    if id.is_empty()
        || id.len() > 128
        || !id
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || b"_-".contains(&ch))
        || running.contains_key(&id)
    {
        return Err(AppError::p(
            "task.configInvalid",
            [("error", "Invalid execution id".to_owned())],
        ));
    }
    if running
        .values()
        .filter(|task| task.owner == window.label())
        .count()
        >= MAX_RUNNING_TASKS
    {
        return Err(AppError::p(
            "task.tooManyRunning",
            [("limit", MAX_RUNNING_TASKS.to_string())],
        ));
    }
    let configured = super::git_actions::git_actions(app.clone())?;
    if command.len() > 8192
        || !configured
            .actions
            .iter()
            .any(|action| action.command.trim() == command.trim())
    {
        return Err(AppError::c("git.graphChanged"));
    }
    let command = command.trim();
    if command.is_empty() {
        return Err(AppError::c("task.emptyCommand"));
    }
    let cwd = task_cwd(&root_path, &cwd)?;
    let action_environment = super::git_actions::effective_environment(&app, &root_path)?;
    let (mut process, script) = prepare_shell_command(command, &cwd)?;
    process.envs(&action_environment);
    let root_for_log = root_path.to_string_lossy().into_owned();
    let mut command_log = super::git_command_history::start_text(&root_for_log, command.to_owned());
    process
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = match process.spawn() {
        Ok(child) => child,
        Err(error) => {
            if let Some(log) = command_log.take() {
                log.fail(error.to_string());
            }
            return Err(AppError::p(
                "task.spawnFailed",
                [("error", error.to_string())],
            ));
        }
    };
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let owner = window.label().to_owned();
    let task = Arc::new(TaskProcess {
        _script: script,
        child: Mutex::new(child),
        stopped: AtomicBool::new(false),
        owner: owner.clone(),
        root: root_path,
    });
    crate::state::ACTION_RUNNING.store(true, Ordering::Release);
    running.insert(id.clone(), task.clone());
    drop(running);
    let mut readers = Vec::new();
    let stdout_capture = Arc::new(Mutex::new(Vec::with_capacity(
        super::git_command_history::capture_limit(),
    )));
    let stderr_capture = Arc::new(Mutex::new(Vec::with_capacity(
        super::git_command_history::capture_limit(),
    )));
    if let Some(reader) = stdout {
        readers.push(emit_reader(
            app.clone(),
            owner.clone(),
            id.clone(),
            reader,
            stdout_capture.clone(),
        ));
    }
    if let Some(reader) = stderr {
        readers.push(emit_reader(
            app.clone(),
            owner.clone(),
            id.clone(),
            reader,
            stderr_capture.clone(),
        ));
    }
    std::thread::spawn(move || {
        let started_at = Instant::now();
        let (status, timed_out) = loop {
            let result = task.child.lock().try_wait();
            match result {
                Ok(Some(status)) => break (Some(status), false),
                Ok(None)
                    if started_at.elapsed()
                        >= Duration::from_secs(super::git_actions::action_timeout_seconds()) =>
                {
                    task.stop();
                    break (task.child.lock().try_wait().ok().flatten(), true);
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(25)),
                Err(_) => {
                    task.stop();
                    break (None, false);
                }
            }
        };
        // Reap descendants retaining pipe handles before draining both readers and publishing exit.
        task.stop();
        for reader in readers {
            let _ = reader.join();
        }
        let code = if timed_out {
            Some(124)
        } else {
            status.as_ref().and_then(std::process::ExitStatus::code)
        };
        let success = !timed_out && status.map(|value| value.success()).unwrap_or(false);
        if let Some(log) = command_log.take() {
            let stdout = stdout_capture.lock().clone();
            let stderr = stderr_capture.lock().clone();
            let result = if timed_out {
                Some(format!(
                    "Action timed out after {} seconds",
                    super::git_actions::action_timeout_seconds()
                ))
            } else {
                (!success).then(|| {
                    code.map_or_else(
                        || "Action was stopped or its result could not be read".to_owned(),
                        |code| format!("Action exited with code {code}"),
                    )
                })
            };
            log.finish(success, code, &stdout, &stderr, result.as_deref());
        }
        app.state::<AppState>().tasks.lock().remove(&id);
        crate::state::ACTION_RUNNING.store(false, Ordering::Release);
        let _ = app.emit_to(
            owner.as_str(),
            "task:exit",
            TaskExitEvent {
                id,
                code,
                success,
                timed_out,
            },
        );
    });
    Ok(())
}

#[tauri::command(async)]
pub fn task_stop(window: tauri::Window, state: State<'_, AppState>, id: String) -> AppResult<()> {
    let task = {
        let running = state.tasks.lock();
        running
            .get(&id)
            .filter(|task| task.owner == window.label())
            .cloned()
    };
    if let Some(task) = task {
        task.stop();
    }
    Ok(())
}
