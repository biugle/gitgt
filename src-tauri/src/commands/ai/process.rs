use crate::error::{AppError, AppResult};
use serde_json::Value;
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, SyncSender},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

const LINE_LIMIT: usize = 2 * 1024 * 1024;
const ERROR_LIMIT: usize = 16 * 1024;

fn terminate(child: &mut Child) {
    #[cfg(unix)]
    unsafe {
        libc::kill(-(child.id() as i32), libc::SIGKILL);
    }
    #[cfg(windows)]
    if crate::proc::may_still_be_running(child) {
        let _ = crate::proc::command("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

pub struct Process {
    child: Child,
    input: Option<SyncSender<Vec<u8>>>,
    output: Receiver<AppResult<String>>,
    reader: Option<JoinHandle<()>>,
    writer: Option<JoinHandle<()>>,
    errors: Option<JoinHandle<String>>,
}

impl Process {
    pub fn spawn(mut command: Command) -> AppResult<Self> {
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let mut stdin = child.stdin.take().expect("piped stdin");
        let stdout = child.stdout.take().expect("piped stdout");
        let mut stderr = child.stderr.take().expect("piped stderr");
        let (input, writes) = mpsc::sync_channel::<Vec<u8>>(16);
        let writer = thread::spawn(move || {
            for bytes in writes {
                if stdin.write_all(&bytes).and_then(|_| stdin.flush()).is_err() {
                    break;
                }
            }
        });
        let (send, output) = mpsc::sync_channel(4);
        let reader = thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut line = Vec::new();
                let result = reader
                    .by_ref()
                    .take((LINE_LIMIT + 1) as u64)
                    .read_until(b'\n', &mut line);
                match result {
                    Ok(0) => break,
                    Ok(_) if line.len() <= LINE_LIMIT => {
                        if send
                            .send(Ok(String::from_utf8_lossy(&line).into_owned()))
                            .is_err()
                        {
                            break;
                        }
                    }
                    _ => {
                        let _ = send.send(Err(AppError::new(
                            "Agent output exceeded its limit or could not be read.",
                        )));
                        break;
                    }
                }
            }
        });
        let errors = thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = stderr
                .by_ref()
                .take(ERROR_LIMIT as u64)
                .read_to_end(&mut bytes);
            let _ = std::io::copy(&mut stderr, &mut std::io::sink());
            String::from_utf8_lossy(&bytes).into_owned()
        });
        Ok(Self {
            child,
            input: Some(input),
            output,
            reader: Some(reader),
            writer: Some(writer),
            errors: Some(errors),
        })
    }

    pub fn send(&self, value: &Value) -> AppResult<()> {
        let mut line =
            serde_json::to_vec(value).map_err(|error| AppError::new(error.to_string()))?;
        line.push(b'\n');
        self.input
            .as_ref()
            .ok_or_else(|| AppError::new("Agent input closed."))?
            .try_send(line)
            .map_err(|_| AppError::new("Agent input is unavailable."))
    }

    pub fn close_input(&mut self) {
        self.input.take();
    }

    pub fn next_line(&self, cancel: &AtomicBool, deadline: Instant) -> AppResult<Option<String>> {
        loop {
            if cancel.load(Ordering::Acquire) {
                return Err(AppError::new("Agent request cancelled."));
            }
            if Instant::now() >= deadline {
                return Err(AppError::new("Agent request timed out."));
            }
            match self.output.recv_timeout(Duration::from_millis(100)) {
                Ok(line) => return line.map(Some),
                Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(None),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
        }
    }

    pub fn next_json(&self, cancel: &AtomicBool, deadline: Instant) -> AppResult<Option<Value>> {
        while let Some(line) = self.next_line(cancel, deadline)? {
            if let Ok(value) = serde_json::from_str(&line) {
                return Ok(Some(value));
            }
        }
        Ok(None)
    }

    pub fn diagnostics(&mut self) -> String {
        if self.child.try_wait().ok().flatten().is_some() {
            #[cfg(unix)]
            terminate(&mut self.child);
            if self
                .errors
                .as_ref()
                .is_some_and(|handle| handle.is_finished())
            {
                return self
                    .errors
                    .take()
                    .and_then(|handle| handle.join().ok())
                    .unwrap_or_default();
            }
        }
        String::new()
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        self.close_input();
        terminate(&mut self.child);
        // Release a reader blocked on the bounded channel before joining the pipes.
        let (_, empty) = mpsc::sync_channel(0);
        drop(std::mem::replace(&mut self.output, empty));
        if let Some(writer) = self.writer.take() {
            let _ = writer.join();
        }
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
        if let Some(errors) = self.errors.take() {
            let _ = errors.join();
        }
    }
}

pub fn capture(command: Command, timeout: Duration, limit: usize) -> AppResult<String> {
    let mut process = Process::spawn(command)?;
    process.close_input();
    let cancel = AtomicBool::new(false);
    let deadline = Instant::now() + timeout;
    let mut text = String::new();
    while let Some(line) = process.next_line(&cancel, deadline)? {
        if text.len() + line.len() > limit {
            return Err(AppError::new("Agent discovery output exceeded its limit."));
        }
        text.push_str(&line);
    }
    let status = loop {
        if let Some(status) = process.child.try_wait()? {
            break status;
        }
        if Instant::now() >= deadline {
            return Err(AppError::new("Agent discovery timed out."));
        }
        thread::sleep(Duration::from_millis(10));
    };
    if !status.success() {
        return Err(AppError::new("Agent discovery failed."));
    }
    Ok(text)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    #[test]
    fn bounded_process_reaps_on_timeout_and_cancellation() {
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", "printf ready; sleep 20"]);
        let started = Instant::now();
        assert!(capture(command, Duration::from_millis(100), 1024).is_err());
        assert!(started.elapsed() < Duration::from_secs(3));
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", "sleep 20"]);
        let process = Process::spawn(command).unwrap();
        let cancelled = AtomicBool::new(true);
        assert!(process
            .next_line(&cancelled, Instant::now() + Duration::from_secs(20))
            .is_err());
        drop(process);
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn bounded_output_handles_eof_and_oversized_reads() {
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", "printf 'hello\\n'"]);
        assert_eq!(
            capture(command, Duration::from_secs(2), 32).unwrap(),
            "hello\n"
        );
        let mut command = crate::proc::command("/bin/sh");
        command.args(["-c", "printf 'hello world\\n'"]);
        assert!(capture(command, Duration::from_secs(2), 3).is_err());
    }
}
