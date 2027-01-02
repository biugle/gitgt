//! Persistent, local error log.
//!
//! Every captured error (global handlers and the graph error boundary) is appended here so users
//! can inspect a failure after the fact. The file lives in the platform log directory and is
//! created empty on startup, so "view error log" always has a real file to reveal. All filesystem
//! access stays inside the app-owned log directory; no frontend path is ever trusted.

use crate::paths;
use std::fs;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::Value;
use tauri::Manager;

pub(crate) const LOG_FILE: &str = "error.log";
/// Bound a single record so a pathological stack cannot fill the disk.
const MAX_ENTRY_BYTES: usize = 32 * 1024;
/// Keep the log bounded; when exceeded, the oldest records are dropped on the next append.
pub(crate) const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;
/// Blank lines separating two records.
const ENTRY_GAP: &str = "\n\n\n";
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// Appends, rotation and editor snapshots/replacements use one lock.
pub(crate) fn lock() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    WRITE_LOCK.lock().map_err(|error| error.to_string())
}

/// A captured failure reduced to portable, serializable fields.
#[derive(Debug, Clone)]
struct ErrorEntry {
    time: String,
    kind: String,
    reason: String,
    content: String,
}

pub(crate) fn log_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    Ok(dir.join(LOG_FILE))
}

fn format_entry(entry: &ErrorEntry) -> String {
    let time = crate::text::prefix(&entry.time, 128);
    let kind = crate::text::prefix(&entry.kind, 128);
    let reason = crate::text::prefix(&entry.reason, MAX_ENTRY_BYTES);
    let content = crate::text::prefix(&entry.content, MAX_ENTRY_BYTES);
    let reason = reason.replace(['\n', '\r'], " ");
    format!("[{time}] [{kind}]\nReason: {reason}\nDetails:\n{content}\n")
}

fn open_log(path: &Path) -> io::Result<fs::File> {
    let invalid = || io::Error::new(io::ErrorKind::InvalidInput, "Invalid log path");
    let parent = path.parent().ok_or_else(invalid)?;
    fs::create_dir_all(parent)?;
    if paths::is_link(&fs::symlink_metadata(parent)?) {
        return Err(invalid());
    }
    // Normalize system aliases such as macOS /var before opening with
    // O_NOFOLLOW_ANY. Never resolve the log file itself through a link.
    let path = paths::canon(parent)?.join(LOG_FILE);
    match fs::symlink_metadata(&path) {
        Ok(meta) if !paths::plain_file(&meta) => return Err(invalid()),
        Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    let file = paths::no_follow_write()
        .create(true)
        .truncate(false)
        .read(true)
        .open(path)?;
    if !paths::plain_file(&file.metadata()?) {
        return Err(invalid());
    }
    Ok(file)
}

fn append_entry(path: &Path, entry: &ErrorEntry) -> Result<(), String> {
    let _guard = lock()?;
    write_record(path, &format_entry(entry)).map_err(|error| error.to_string())
}

#[cfg(test)]
pub(crate) fn append_fixture(path: &Path, content: &str) {
    let entry = ErrorEntry {
        time: "test".into(),
        kind: "test".into(),
        reason: "test".into(),
        content: content.into(),
    };
    append_entry(path, &entry).unwrap();
}

fn write_record(path: &Path, record: &str) -> io::Result<()> {
    let mut file = open_log(path)?;
    let length = file.seek(SeekFrom::End(0))?;
    let available = MAX_LOG_BYTES - record.len() as u64;
    let rotate = length > available - ENTRY_GAP.len() as u64;
    if rotate {
        // Read only the tail that can still fit. A byte offset may land inside UTF-8 or a stack.
        file.seek(SeekFrom::Start(length.saturating_sub(available)))?;
        let mut tail = Vec::with_capacity(available as usize);
        Read::by_ref(&mut file)
            .take(available)
            .read_to_end(&mut tail)?;
        let boundary = b"\n\n\n[";
        let start = tail
            .windows(boundary.len())
            .position(|bytes| bytes == boundary);
        file.rewind()?;
        if let Some(start) = start {
            file.write_all(&tail[start + ENTRY_GAP.len()..])?;
            file.write_all(ENTRY_GAP.as_bytes())?;
        }
    } else if length > 0 {
        file.write_all(ENTRY_GAP.as_bytes())?;
    }
    file.write_all(record.as_bytes())?;
    if rotate {
        let end = file.stream_position()?;
        file.set_len(end)?;
    }
    file.flush()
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
    let _guard = lock()?;
    open_log(&path).map_err(|error| error.to_string())?;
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
pub(crate) fn reveal_selected(path: &Path) -> Result<(), String> {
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
pub(crate) fn reveal_selected(path: &Path) -> Result<(), String> {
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
pub(crate) fn reveal_selected(path: &Path) -> Result<(), String> {
    // xdg-open cannot select a file; open the containing folder instead.
    let folder = path.parent().unwrap_or(path);
    let status = crate::proc::command("xdg-open")
        .arg(folder)
        .status()
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err(format!("xdg-open: {status}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn append_and_reveal_refuse_linked_files_and_log_directories() {
        use std::os::unix::fs::symlink;
        let dir = std::env::temp_dir().join(format!("gitgt-log-links-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(dir.join("target")).unwrap();
        let log = dir.join(LOG_FILE);
        let other = dir.join("target").join(LOG_FILE);
        fs::write(&other, b"keep").unwrap();
        symlink(&other, &log).unwrap();
        assert!(open_log(&log).is_err());
        assert!(write_record(&log, "new").is_err());
        fs::remove_file(&log).unwrap();
        fs::hard_link(&other, &log).unwrap();
        assert!(write_record(&log, "new").is_err());
        symlink(dir.join("target"), dir.join("redirect")).unwrap();
        assert!(open_log(&dir.join("redirect").join(LOG_FILE)).is_err());
        assert_eq!(fs::read(other).unwrap(), b"keep");
        fs::remove_dir_all(dir).unwrap();
    }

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
        open_log(&path).unwrap();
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
    fn rotation_keeps_complete_recent_entries_after_a_large_multibyte_record() {
        let dir = std::env::temp_dir().join(format!("gitgt-error-rotate-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(LOG_FILE);
        let entry = ErrorEntry {
            time: "t".into(),
            kind: "error".into(),
            reason: "最近".into(),
            content: "堆栈".into(),
        };
        let previous = format_entry(&entry);
        let old = "旧".repeat(MAX_LOG_BYTES as usize);
        fs::write(&path, format!("{old}{ENTRY_GAP}{previous}")).unwrap();
        append_entry(&path, &entry).unwrap();
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            format!("{previous}{ENTRY_GAP}{previous}")
        );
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
