//! Persistent, local error log.
//!
//! Every captured error (global handlers and the graph error boundary) is appended here so users
//! can inspect a failure after the fact. The file lives in the platform log directory and is
//! created empty on startup, so "view error log" always has a real file to reveal. All filesystem
//! access stays inside the app-owned log directory; no frontend path is ever trusted.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::Value;
use tauri::Manager;

const LOG_FILE: &str = "error.log";
/// Bound a single record so a pathological stack cannot fill the disk.
const MAX_ENTRY_BYTES: usize = 32 * 1024;
/// Keep the log bounded; when exceeded, the oldest records are dropped on the next append.
const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;
/// Blank lines separating two records.
const ENTRY_GAP: &str = "\n\n\n";
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// A captured failure reduced to portable, serializable fields.
#[derive(Debug, Clone)]
struct ErrorEntry {
    time: String,
    kind: String,
    reason: String,
    content: String,
}

fn log_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    Ok(dir.join(LOG_FILE))
}

fn clamp(value: &str, limit: usize) -> &str {
    if value.len() <= limit {
        return value;
    }
    let mut end = limit;
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    &value[..end]
}

fn format_entry(entry: &ErrorEntry) -> String {
    let time = clamp(&entry.time, 128);
    let kind = clamp(&entry.kind, 128);
    let reason = clamp(&entry.reason, MAX_ENTRY_BYTES);
    let content = clamp(&entry.content, MAX_ENTRY_BYTES);
    let reason = reason.replace('\n', " ").replace('\r', " ");
    format!("[{time}] [{kind}]\nReason: {reason}\nDetails:\n{content}\n")
}

/// Ensure the log file exists (empty on first launch), creating the log directory as needed.
fn ensure_file(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    drop(file);
    Ok(())
}

fn append_entry(path: &Path, entry: &ErrorEntry) -> Result<(), String> {
    let _guard = WRITE_LOCK.lock().map_err(|error| error.to_string())?;
    ensure_file(path)?;
    let record = format_entry(entry);
    let mut text = fs::read_to_string(path).map_err(|error| error.to_string())?;
    if !text.is_empty() {
        text.push_str(ENTRY_GAP);
    }
    text.push_str(&record);
    while text.len() as u64 > MAX_LOG_BYTES && !text.is_empty() {
        // Drop the oldest record rather than truncate mid-line or lose the newest error.
        match text.find(ENTRY_GAP) {
            Some(index) => text = text[index + ENTRY_GAP.len()..].to_string(),
            None => break,
        }
    }
    let mut file = OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    file.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    file.flush().map_err(|e| e.to_string())
}

fn parse_entry(value: &Value) -> ErrorEntry {
    let str_field = |key: &str| {
        value
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    ErrorEntry {
        time: str_field("time"),
        kind: str_field("kind"),
        reason: str_field("reason"),
        content: str_field("content"),
    }
}

/// Initialize the app-owned log before the webview starts.
pub fn initialize_error_log(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let path = log_path(app)?;
    let _guard = WRITE_LOCK.lock().map_err(|error| error.to_string())?;
    ensure_file(&path)?;
    Ok(path)
}

#[tauri::command(async)]
pub fn ensure_error_log(app: tauri::AppHandle) -> Result<String, String> {
    let path = initialize_error_log(&app)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn append_error_log(app: tauri::AppHandle, entry: Value) -> Result<(), String> {
    let path = log_path(&app)?;
    append_entry(&path, &parse_entry(&entry))
}

/// Open the file's parent folder and select the log file, on every supported platform.
#[tauri::command(async)]
pub fn reveal_error_log(app: tauri::AppHandle) -> Result<(), String> {
    let path = initialize_error_log(&app)?;
    reveal_selected(&path)
}

#[cfg(target_os = "macos")]
fn reveal_selected(path: &Path) -> Result<(), String> {
    use std::process::Command;
    if !Command::new("open")
        .arg("-R")
        .arg(path)
        .status()
        .map_err(|e| e.to_string())?
        .success()
    {
        return Err("fs.revealStatus".into());
    }
    Ok(())
}

#[cfg(windows)]
fn reveal_selected(path: &Path) -> Result<(), String> {
    // explorer /select,"path" selects the file. It returns a non-zero status even on success,
    // so only spawn failure is treated as an error (same rule as open_directory).
    let mut arg = std::ffi::OsString::from("/select,");
    arg.push(path.as_os_str());
    crate::proc::command("explorer")
        .arg(arg)
        .status()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os = "linux")]
fn reveal_selected(path: &Path) -> Result<(), String> {
    // xdg-open cannot select a file; open the containing folder instead.
    let folder = path.parent().unwrap_or(path);
    crate::proc::command("xdg-open")
        .arg(folder)
        .status()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn record_has_time_kind_reason_and_content() {
        let text = format_entry(&ErrorEntry {
            time: "2026-12-13T02:00:00.000Z".into(),
            kind: "graph".into(),
            reason: "undefined is not an object".into(),
            content: "at graphDotBandPaths\nat render".into(),
        });
        assert!(text.starts_with("[2026-12-13T02:00:00.000Z] [graph]\n"));
        assert!(text.contains("Reason: undefined is not an object\n"));
        assert!(text.contains("Details:\nat graphDotBandPaths\nat render\n"));
    }

    #[test]
    fn reason_newlines_are_flattened_but_content_keeps_its_stack() {
        let text = format_entry(&ErrorEntry {
            time: "t".into(),
            kind: "promise".into(),
            reason: "line1\nline2\r\nline3".into(),
            content: "stack\n  at fn".into(),
        });
        assert!(text.contains("Reason: line1 line2  line3\n"));
        assert!(text.contains("Details:\nstack\n  at fn\n"));
    }

    #[test]
    fn records_are_separated_by_three_blank_lines_and_bounded() {
        let dir = std::env::temp_dir().join(format!("gitgt-error-log-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(LOG_FILE);
        let _ = fs::remove_file(&path);
        let entry = || ErrorEntry {
            time: "2026-12-13T02:00:00.000Z".into(),
            kind: "render".into(),
            reason: "boom".into(),
            content: "stack".into(),
        };
        append_entry(&path, &entry()).unwrap();
        append_entry(&path, &entry()).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("stack\n\n\n\n[2026"));
        assert_eq!(text.matches("Reason: boom").count(), 2);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ensure_creates_an_empty_file_and_append_is_bounded() {
        let dir =
            std::env::temp_dir().join(format!("gitgt-error-log-empty-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(LOG_FILE);
        let _ = fs::remove_file(&path);
        ensure_file(&path).unwrap();
        assert_eq!(fs::metadata(&path).unwrap().len(), 0);

        let huge = ErrorEntry {
            time: "t".into(),
            kind: "error".into(),
            reason: "r".into(),
            content: "x".repeat(MAX_ENTRY_BYTES * 2),
        };
        append_entry(&path, &huge).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.len() <= MAX_ENTRY_BYTES * 2 + 256);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn concurrent_appends_preserve_every_bounded_record() {
        const WORKERS: usize = 8;
        const RECORDS_PER_WORKER: usize = 24;
        let dir =
            std::env::temp_dir().join(format!("gitgt-error-log-concurrent-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(LOG_FILE);
        let _ = fs::remove_file(&path);

        let workers = (0..WORKERS)
            .map(|worker| {
                let path = path.clone();
                std::thread::spawn(move || {
                    for index in 0..RECORDS_PER_WORKER {
                        append_entry(
                            &path,
                            &ErrorEntry {
                                time: "t".into(),
                                kind: "render".into(),
                                reason: format!("worker-{worker}-record-{index}"),
                                content: "stack".into(),
                            },
                        )
                        .unwrap();
                    }
                })
            })
            .collect::<Vec<_>>();
        for worker in workers {
            worker.join().unwrap();
        }

        let text = fs::read_to_string(&path).unwrap();
        let mut reasons = text
            .lines()
            .filter_map(|line| line.strip_prefix("Reason: "))
            .collect::<Vec<_>>();
        reasons.sort_unstable();
        reasons.dedup();
        assert_eq!(reasons.len(), WORKERS * RECORDS_PER_WORKER);
        assert!(text.len() as u64 <= MAX_LOG_BYTES);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn english_log_labels_preserve_non_english_error_text() {
        let text = format_entry(&ErrorEntry {
            time: "t".into(),
            kind: "error".into(),
            reason: "权限被拒绝".into(),
            content: "操作系统错误：无法访问文件".into(),
        });

        assert!(text.contains("Reason: 权限被拒绝\n"));
        assert!(text.contains("Details:\n操作系统错误：无法访问文件\n"));
        assert!(!text.contains("原因:"));
        assert!(!text.contains("内容:"));
    }
}
