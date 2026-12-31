//! Download only to the user's native selection. Reuse local ZIP destination
//! checks, private temporary file ownership and atomic publication.
use super::{http, jobs::Job, Session};
use crate::commands::git_archive::{disk_snapshot, validated_destination, PendingZip, ZIP_LIMIT};
use reqwest::{header, Method, Response, Url};
use serde_json::Value;
use std::{
    io::Write,
    path::PathBuf,
    sync::{atomic::Ordering, Arc},
    time::{Duration, SystemTime},
};
use tauri::{
    async_runtime::{channel, spawn_blocking, Receiver},
    Manager, Window,
};
use tauri_plugin_dialog::DialogExt;

struct Destination {
    selected: PathBuf,
    path: PathBuf,
    before: Option<(u64, SystemTime)>,
}

impl Destination {
    fn new(selected: PathBuf) -> Result<Self, String> {
        let path = validated_destination(&selected).map_err(|_| "archive")?;
        let before = disk_snapshot(&path).map_err(|_| "archive")?;
        Ok(Self {
            selected,
            path,
            before,
        })
    }

    fn choose(window: Window, file_name: String, job: Arc<Job>) -> Result<Option<Self>, String> {
        static PICKER: parking_lot::Mutex<()> = parking_lot::Mutex::new(());
        let _guard = PICKER.try_lock().ok_or("busy")?;
        if job.cancelled.load(Ordering::Acquire) {
            return Err("cancelled".into());
        }
        let mut dialog = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(file_name)
            .add_filter("ZIP", &["zip"]);
        if let Ok(downloads) = window.path().download_dir() {
            dialog = dialog.set_directory(downloads);
        }
        dialog
            .blocking_save_file()
            .map(|file| Self::new(file.into_path().map_err(|_| "archive")?))
            .transpose()
    }

    fn write(self, mut rx: Receiver<Option<Vec<u8>>>, job: Arc<Job>) -> Result<(), String> {
        let (pending, mut file) = PendingZip::create(&self.path).map_err(|_| "archive")?;
        let mut trailer = Vec::new();
        // Channel close without an explicit end marker means the network
        // request failed or was abandoned. Never publish the partial archive.
        while let Some(chunk) = rx.blocking_recv().ok_or("cancelled")? {
            if trailer.is_empty()
                && !chunk.starts_with(b"PK\x03\x04")
                && !chunk.starts_with(b"PK\x05\x06")
            {
                return Err("archive".into());
            }
            file.write_all(&chunk).map_err(|_| "archive")?;
            const TRAILER: usize = 22 + u16::MAX as usize;
            if chunk.len() >= TRAILER {
                trailer.clear();
                trailer.extend_from_slice(&chunk[chunk.len() - TRAILER..]);
            } else {
                trailer.drain(..(trailer.len() + chunk.len()).saturating_sub(TRAILER));
                trailer.extend_from_slice(&chunk);
            }
        }
        if !complete(&trailer) {
            return Err("archive".into());
        }
        file.sync_all().map_err(|_| "archive")?;
        drop(file);
        let now = Self::new(self.selected)?;
        if now.path != self.path || now.before != self.before {
            return Err("stale".into());
        }
        job.begin_effect()?;
        pending
            .publish(&self.path, self.before.is_some())
            .map_err(|_| "archive".into())
    }
}

fn complete(tail: &[u8]) -> bool {
    // End-of-central-directory record and its optional comment.
    tail.windows(22)
        .rev()
        .enumerate()
        .any(|(remaining, block)| {
            block.starts_with(b"PK\x05\x06")
                && u16::from_le_bytes([block[20], block[21]]) as usize == remaining
        })
}

fn download_link(base: &Url, location: &str) -> Result<Url, String> {
    let url = base.join(location).map_err(|_| "archive")?;
    let codeload = base.host_str() == Some("api.github.com")
        && url.host_str() == Some("codeload.github.com")
        && url.port().is_none();
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || (!codeload && url.origin() != base.origin())
    {
        return Err("archive".into());
    }
    Ok(url)
}

async fn transfer(
    mut response: Response,
    destination: Destination,
    job: Arc<Job>,
) -> Result<(), String> {
    http::check_status(&response, false)?;
    if response.content_length().is_some_and(|len| len > ZIP_LIMIT) {
        return Err("large".into());
    }
    let (tx, rx) = channel(2);
    let writer = spawn_blocking(move || destination.write(rx, job));
    let mut total = 0;
    let mut buffer = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "network")? {
        total += chunk.len() as u64;
        if total > ZIP_LIMIT {
            return Err("large".into());
        }
        buffer.extend_from_slice(&chunk);
        if buffer.len() >= 128 * 1024 {
            tx.send(Some(std::mem::take(&mut buffer)))
                .await
                .map_err(|_| "archive")?;
        }
    }
    if !buffer.is_empty() {
        tx.send(Some(buffer)).await.map_err(|_| "archive")?;
    }
    tx.send(None).await.map_err(|_| "archive")?;
    writer.await.map_err(|_| "archive")?
}

impl Session {
    pub(super) async fn archive(
        &self,
        path: &[&str],
        query: &[(&str, &str)],
        file_name: &str,
    ) -> Result<Value, String> {
        let (window, name, job) = (self.window.clone(), file_name.to_owned(), self.job.clone());
        let Some(destination) = spawn_blocking(move || Destination::choose(window, name, job))
            .await
            .map_err(|_| "archive")??
        else {
            return Ok(Value::Bool(false));
        };
        let timeout = Duration::from_secs(300);
        let mut response = self
            .request(Method::GET, path, query)?
            .timeout(timeout)
            .send()
            .await
            .map_err(|_| "network")?;
        if response.status().is_redirection() {
            let location = response
                .headers()
                .get(header::LOCATION)
                .and_then(|s| s.to_str().ok())
                .ok_or("archive")?;
            let target = download_link(response.url(), location)?;
            // Follow the signed download link once, with no API authorization.
            response = http::client()?
                .get(target)
                .timeout(timeout)
                .send()
                .await
                .map_err(|_| "network")?;
        }
        transfer(response, destination, self.job.clone()).await?;
        Ok(Value::Bool(true))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hosted::{jobs, Request};
    use serde_json::json;
    use std::fs;

    #[test]
    fn only_a_completed_zip_can_replace_the_original_and_no_temporary_files_survive() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let path = dir.join("source.zip");
        let mut empty_zip = b"PK\x05\x06".to_vec();
        empty_zip.resize(22, 0);
        for action in ["drop", "cancel", "invalid", "stale", "replace", "create"] {
            let request: Request = serde_json::from_value(json!({
                "requestId":uuid::Uuid::new_v4().to_string(),
                "operation":"zip",
                "account":{"provider":"github","host":"github.com","login":"example"}
            }))
            .unwrap();
            let guard = jobs::register("test", &request).unwrap();
            fs::write(&path, b"before").unwrap();
            if action == "create" {
                fs::remove_file(&path).unwrap();
            }
            let destination = Destination::new(path.clone()).unwrap();
            let (tx, rx) = channel(2);
            tx.try_send(Some(if action == "invalid" {
                b"bad zip".to_vec()
            } else {
                empty_zip.clone()
            }))
            .unwrap();
            if action != "drop" {
                tx.try_send(None).unwrap();
            }
            drop(tx);
            if action == "cancel" {
                jobs::cancel("test", request.request_id);
            }
            if action == "stale" {
                fs::write(&path, b"changed").unwrap();
            }
            let result = destination.write(rx, guard.job.clone());
            let success = matches!(action, "replace" | "create");
            assert_eq!(result.is_ok(), success, "{action}");
            let expected: &[u8] = if success {
                &empty_zip
            } else if action == "stale" {
                b"changed"
            } else {
                b"before"
            };
            assert_eq!(fs::read(&path).unwrap(), expected);
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn archives_only_follow_safe_download_links() {
        let base = Url::parse("https://api.github.com/repos/test/app/zipball/abc").unwrap();
        assert!(download_link(
            &base,
            "https://codeload.github.com/test/app/abc?signature=value"
        )
        .is_ok());
        for url in [
            "https://codeload.github.com.example/",
            "http://codeload.github.com/",
            "https://user@codeload.github.com/",
            "https://codeload.github.com:8443/",
            "file:///foo",
        ] {
            assert!(download_link(&base, url).is_err(), "{url}");
        }
        let private = Url::parse("https://git.example.org:8443/api/v4/").unwrap();
        assert!(download_link(&private, "/download").is_ok());
        assert!(download_link(&private, "https://codeload.github.com/test/app/abc").is_err());
    }

    #[test]
    fn truncated_or_non_zip_responses_are_not_published() {
        for n in [0, 1, 40, u16::MAX] {
            let mut tail = b"PK\x05\x06".to_vec();
            tail.resize(20, 0);
            tail.extend_from_slice(&n.to_le_bytes());
            tail.resize(22 + n as usize, b'a');
            assert!(complete(&tail));
            tail.pop();
            assert!(!complete(&tail));
        }
        assert!(!complete(b"<html>authentication required</html>"));
    }
}
