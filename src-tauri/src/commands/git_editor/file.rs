//! Validate the visible path and the opened file. A save must match the exact
//! on-disk snapshot twice, including after flushing and validating the new data.
use super::{check_cancel, invalid, text, EditorConfig, EditorDocument, EditorMetadata, Target};
use crate::{
    commands::{git, git_graph},
    error::{AppError, AppResult},
    error_log, paths, preferences,
};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, Metadata},
    io::{self, Read, Write},
    path::Path,
    sync::atomic::AtomicBool,
};

enum ReadMode<'a> {
    Inspect,
    Open,
    Version,
    Verify(&'a [u8]),
}

struct Snapshot {
    bytes: Vec<u8>,
    version: String,
    exists: bool,
}

fn file_error(error: io::Error) -> AppError {
    match error.kind() {
        io::ErrorKind::NotFound => AppError::c("editor.missing"),
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => {
            AppError::c("editor.readOnly")
        }
        io::ErrorKind::NotADirectory => invalid(),
        _ => error.into(),
    }
}

pub(super) fn validate_project(root: &Path) -> AppResult<()> {
    let marker = fs::symlink_metadata(root.join(".git")).map_err(|_| invalid())?;
    if paths::is_link(&marker) || !(marker.is_file() || marker.is_dir()) {
        return Err(invalid());
    }
    Ok(())
}

/// Git metadata can live outside a directory named .git (bare repositories,
/// linked worktrees and --separate-git-dir).
pub(super) fn metadata_directory(dir: &Path) -> bool {
    dir.file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case(".git"))
        || (dir.join("HEAD").is_file()
            && (dir.join("commondir").is_file()
                || (dir.join("objects").is_dir() && dir.join("refs").is_dir())))
}

fn regular(metadata: &Metadata, limit: usize) -> AppResult<()> {
    if !paths::plain_file(metadata) {
        return Err(invalid());
    }
    if metadata.permissions().readonly() {
        return Err(AppError::c("editor.readOnly"));
    }
    if metadata.len() > limit as u64 {
        return Err(text::too_large(limit));
    }
    Ok(())
}

fn fingerprint(path: &Path, metadata: Option<&Metadata>) -> Sha256 {
    let mut digest = Sha256::new();
    digest.update(path.as_os_str().as_encoded_bytes());
    digest.update([0]);
    if let Some(metadata) = metadata {
        digest.update([1]);
        if let Ok(modified) = metadata.modified().and_then(|time| {
            time.duration_since(std::time::UNIX_EPOCH)
                .map_err(io::Error::other)
        }) {
            digest.update(modified.as_nanos().to_le_bytes());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            digest.update(metadata.dev().to_le_bytes());
            digest.update(metadata.ino().to_le_bytes());
            digest.update(metadata.mode().to_le_bytes());
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            digest.update(metadata.creation_time().to_le_bytes());
            digest.update(metadata.file_attributes().to_le_bytes());
        }
    }
    digest
}

// A file can grow while a menu or dialog is opening. Never allocate beyond
// the validated length or wait for an ever-growing stream to reach EOF.
pub(super) fn read_chunks(
    mut file: impl Read,
    length: usize,
    cancel: &AtomicBool,
    mut consume: impl FnMut(usize, &[u8]) -> AppResult<()>,
) -> AppResult<()> {
    let mut chunk = vec![0; text::CHUNK.min(length + 1)];
    let mut position = 0;
    loop {
        check_cancel(cancel)?;
        let read = match file.read(&mut chunk) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            result => result?,
        };
        if read == 0 {
            break;
        }
        if position + read > length {
            return Err(AppError::c("git.graphChanged"));
        }
        consume(position, &chunk[..read])?;
        position += read;
    }
    if position != length {
        return Err(AppError::c("git.graphChanged"));
    }
    check_cancel(cancel)
}

fn validate_git_config(path: &Path) -> AppResult<()> {
    let args = git_graph::strings(&[
        "config",
        "--no-includes",
        "--file",
        path.to_str().ok_or_else(invalid)?,
        // Validate all keys without collecting an arbitrarily expanded list of names.
        "--name-only",
        "--get-regexp",
        "^$",
    ]);
    let mut command = crate::proc::command("git");
    command.args(&args);
    match git_graph::run_command_timeout(&mut command, "", &args, 1024, None, None, 10) {
        // A well-formed file has no empty key. Git reports no matches with status 1.
        Err(error) if error.params.get("exitCode").is_some_and(|code| code == "1") => Ok(()),
        _ => Err(AppError::c("editor.invalidConfig")),
    }
}

impl Target {
    fn limit(&self) -> usize {
        match self.config {
            Some(EditorConfig::Preferences) => preferences::max_bytes() as usize,
            Some(EditorConfig::ErrorLog) => error_log::MAX_LOG_BYTES as usize,
            _ => git::preview_defaults().editor_bytes,
        }
    }

    fn lock_log(&self) -> AppResult<Option<std::sync::MutexGuard<'static, ()>>> {
        (self.config == Some(EditorConfig::ErrorLog))
            .then(error_log::lock)
            .transpose()
            .map_err(|_| AppError::c("git.readBusy"))
    }

    fn can_create(&self) -> bool {
        matches!(
            self.config,
            Some(
                EditorConfig::Global
                    | EditorConfig::Ignore
                    | EditorConfig::Preferences
                    | EditorConfig::ErrorLog
                    | EditorConfig::Ssh
            )
        )
    }

    pub(super) fn validate(&self) -> AppResult<Option<Metadata>> {
        let parent = self.path.parent().ok_or_else(invalid)?;
        if let Some(root) = &self.worktree {
            validate_project(root)?;
            if !parent.starts_with(root) {
                return Err(invalid());
            }
        }
        for dir in parent.ancestors().collect::<Vec<_>>().into_iter().rev() {
            match fs::symlink_metadata(dir) {
                Ok(meta) if meta.is_dir() && !paths::is_link(&meta) => {
                    #[cfg(unix)]
                    if dir == parent && meta.permissions().readonly() {
                        return Err(AppError::c("editor.readOnly"));
                    }
                }
                Ok(_) => return Err(invalid()),
                Err(e)
                    if e.kind() == io::ErrorKind::NotFound
                        && self.can_create()
                        && self.worktree.is_none() =>
                {
                    continue
                }
                Err(e) => return Err(file_error(e)),
            }
            if self.worktree.is_none()
                && metadata_directory(dir)
                && !(self.config == Some(EditorConfig::Local)
                    && dir == parent
                    && self
                        .path
                        .file_name()
                        .is_some_and(|name| name.eq_ignore_ascii_case("config")))
            {
                return Err(invalid());
            }
            if self
                .worktree
                .as_ref()
                .is_some_and(|root| dir != root && dir.starts_with(root))
            {
                let nested = match fs::symlink_metadata(dir.join(".git")) {
                    Ok(_) => true,
                    Err(e) if e.kind() == io::ErrorKind::NotFound => false,
                    Err(e) => return Err(file_error(e)),
                };
                if nested || metadata_directory(dir) {
                    return Err(invalid());
                }
            }
        }
        match fs::symlink_metadata(&self.path) {
            Ok(meta) => {
                regular(&meta, self.limit())?;
                if let Some(root) = &self.worktree {
                    let canonical = paths::canon(&self.path).map_err(file_error)?;
                    let rel = paths::rel_in(root, &canonical).ok_or_else(invalid)?;
                    if rel.split('/').any(|part| part.eq_ignore_ascii_case(".git")) {
                        return Err(invalid());
                    }
                }
                Ok(Some(meta))
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound && self.can_create() => Ok(None),
            Err(e) => Err(file_error(e)),
        }
    }

    fn snapshot(&self, cancel: &AtomicBool, mode: ReadMode<'_>) -> AppResult<Snapshot> {
        check_cancel(cancel)?;
        if self.validate()?.is_none() {
            return Ok(Snapshot {
                bytes: Vec::new(),
                version: format!("{:x}", fingerprint(&self.path, None).finalize()),
                exists: false,
            });
        }
        let file = paths::no_follow_write()
            .read(true)
            .open(&self.path)
            .map_err(file_error)?;
        let metadata = file.metadata()?;
        regular(&metadata, self.limit())?;
        let length = metadata.len() as usize;
        let collect = matches!(mode, ReadMode::Open | ReadMode::Inspect);
        let mut bytes = Vec::with_capacity(if collect { length } else { 0 });
        let mut digest =
            (!matches!(mode, ReadMode::Inspect)).then(|| fingerprint(&self.path, Some(&metadata)));
        if let ReadMode::Verify(expected) = mode {
            if expected.len() != length {
                return Err(AppError::c("git.graphChanged"));
            }
        }
        read_chunks(file, length, cancel, |offset, chunk| {
            if let ReadMode::Verify(expected) = mode {
                if &expected[offset..offset + chunk.len()] != chunk {
                    return Err(AppError::c("git.graphChanged"));
                }
            }
            if let Some(digest) = &mut digest {
                digest.update(chunk);
            }
            if collect {
                bytes.extend_from_slice(chunk);
            }
            Ok(())
        })?;
        let version = digest
            .map(|d| format!("{:x}", d.finalize()))
            .unwrap_or_default();
        Ok(Snapshot {
            version,
            bytes,
            exists: true,
        })
    }

    pub(super) fn inspect(&self, cancel: &AtomicBool) -> AppResult<()> {
        let _log = self.lock_log()?;
        let data = self.snapshot(cancel, ReadMode::Inspect)?;
        text::decode(
            data.bytes,
            self.config == Some(EditorConfig::ErrorLog),
            false,
            cancel,
        )?;
        Ok(())
    }

    pub(super) fn read(&self, cancel: &AtomicBool) -> AppResult<EditorDocument> {
        let _log = self.lock_log()?;
        let mut doc = self.read_locked(cancel, false)?;
        doc.text = text::normalize(doc.text, &doc.info);
        check_cancel(cancel)?;
        Ok(doc)
    }

    fn read_locked(&self, cancel: &AtomicBool, raw_log: bool) -> AppResult<EditorDocument> {
        let data = self.snapshot(cancel, ReadMode::Open)?;
        let (encoding, eol, mut text) = text::decode(
            data.bytes,
            self.config == Some(EditorConfig::ErrorLog),
            raw_log,
            cancel,
        )?;
        if self.config == Some(EditorConfig::Preferences) && !data.exists {
            text = "{}".to_owned();
        }
        Ok(EditorDocument {
            text,
            info: EditorMetadata {
                version: data.version,
                encoding,
                eol,
                max_bytes: self.limit(),
                path: self
                    .config
                    .map(|_| self.path.to_string_lossy().into_owned()),
            },
        })
    }

    pub(super) fn save(&self, expected: &str, text: &str) -> AppResult<EditorMetadata> {
        self.save_document(expected, text, false)
    }

    pub(super) fn save_document(
        &self,
        expected: &str,
        text: &str,
        raw_log: bool,
    ) -> AppResult<EditorMetadata> {
        let _log = self.lock_log()?;
        let cancel = AtomicBool::new(false);
        let mut info = self.read_locked(&cancel, raw_log)?.info;
        if info.version != expected {
            return Err(AppError::c("git.graphChanged"));
        }
        let bytes = text::encode(&info, text)?;
        let original = self.validate()?;
        if original.is_none() {
            let mut builder = fs::DirBuilder::new();
            #[cfg(unix)]
            {
                use std::os::unix::fs::DirBuilderExt;
                builder.mode(0o700);
            }
            builder
                .recursive(true)
                .create(self.path.parent().ok_or_else(invalid)?)
                .map_err(file_error)?;
            self.validate()?;
        }
        let config_lock = matches!(
            self.config,
            Some(EditorConfig::Local | EditorConfig::Global)
        );
        let temporary = if config_lock {
            self.path.with_added_extension("lock")
        } else {
            self.path
                .with_file_name(format!(".gitgt-{}.tmp", uuid::Uuid::new_v4()))
        };
        let mut file = paths::no_follow_write()
            .create_new(true)
            .open(&temporary)
            .map_err(file_error)?;
        let result = (|| {
            file.write_all(&bytes)?;
            if let Some(metadata) = &original {
                file.set_permissions(metadata.permissions())?;
            }
            file.sync_all()?;
            drop(file);
            if config_lock {
                validate_git_config(&temporary)?;
            }
            let disk = self.snapshot(&cancel, ReadMode::Version)?;
            if disk.version != expected {
                return Err(AppError::c("git.graphChanged"));
            }
            if disk.exists {
                fs::rename(&temporary, &self.path).map_err(file_error)?;
            } else {
                // Atomic create-if-absent. Never replace a newly appeared config.
                fs::hard_link(&temporary, &self.path).map_err(file_error)?;
                fs::remove_file(&temporary)?;
            }
            Ok(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        result?;
        let saved = self.snapshot(&cancel, ReadMode::Verify(&bytes))?;
        if !saved.exists {
            return Err(AppError::c("git.graphChanged"));
        }
        info.version = saved.version;
        if info.eol == "crlf" && !text.contains('\n') {
            info.eol = "lf";
        }
        Ok(info)
    }
}
