//! Validate files which Git may silently discard when removing a directory.
use super::{
    git,
    git_graph::{limits, record, run_command_timeout, stream, strings},
};
use crate::{
    error::{AppError, AppResult},
    state,
};
use std::{
    io::{BufReader, ErrorKind},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};

// Deinit and worktree removal erase entire directories. Git rm on a subtree
// keeps ordinary untracked files but erases the full contents of its gitlinks.
pub(super) enum Removal<'a> {
    Directory,
    TrackedSubtree(&'a str),
}

fn local_files(directory: &Path) -> AppError {
    AppError::p(
        "git.removalLocalFiles",
        [("path", directory.display().to_string())],
    )
}

fn seconds_left(deadline: Instant) -> AppResult<u64> {
    deadline
        .checked_duration_since(Instant::now())
        .map(|remaining| remaining.as_secs().max(1))
        .ok_or_else(|| AppError::c("git.readTimeout"))
}

// Only retain gitlinks and the inputs needed to verify files skipped by status.
// Regular tracked rows are discarded as they arrive, regardless of index size.
#[derive(Default)]
struct IndexScan {
    modules: Vec<PathBuf>,
    paths: Vec<u8>,
    expected: Vec<u8>,
    retained: usize,
}

const INDEX_ENTRY_BYTES: usize = 8192;

impl IndexScan {
    fn inspect(&mut self, directory: &Path, row: &[u8], budget: usize) -> AppResult<()> {
        // ls-files -v --stage -z: <tag> <mode> <object> <stage>\t<path>\0
        // --others without --exclude-standard includes ignored files.
        if row.starts_with(b"? ") {
            return Err(local_files(directory));
        }
        let gitlink = row.get(2..9) == Some(b"160000 ");
        if !gitlink && !matches!(row.first(), Some(b'h' | b'S' | b's')) {
            return Ok(());
        }
        if row.len() >= INDEX_ENTRY_BYTES {
            return Err(AppError::c("git.outputLimit"));
        }
        let invalid = || AppError::c("git.worktreeCheckFailed");
        let (metadata, relative) = std::str::from_utf8(row)
            .ok()
            .and_then(|line| line.split_once('\t'))
            .ok_or_else(invalid)?;
        if relative.is_empty() || relative.contains(['\r', '\n']) {
            return Err(invalid());
        }
        let absolute = state::resolve_in_root(directory, relative)?;
        let info = match std::fs::symlink_metadata(&absolute) {
            Ok(value) => value,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(AppError::io(&absolute, error)),
        };
        state::assert_inside(directory, &absolute)?;
        if info.file_type().is_symlink() {
            return Err(AppError::c("fs.symlinkUnsupported"));
        }
        self.retained += row.len() + absolute.as_os_str().len();
        if self.retained > budget {
            return Err(AppError::c("git.outputLimit"));
        }
        if gitlink {
            self.modules.push(absolute);
        } else {
            if !info.is_file() {
                return Err(invalid());
            }
            let oid = metadata
                .split_ascii_whitespace()
                .nth(2)
                .ok_or_else(invalid)?;
            // Prefix each literal path so even a leading quote is ordinary data
            // to hash-object --stdin-paths. No -w, no index or object writes.
            self.paths.extend_from_slice(b"./");
            self.paths.extend_from_slice(relative.as_bytes());
            self.paths.push(b'\n');
            self.expected.extend_from_slice(oid.as_bytes());
            self.expected.push(b'\n');
        }
        Ok(())
    }

    fn check_hidden_files(&self, root: &str, deadline: Instant) -> AppResult<()> {
        if self.paths.is_empty() {
            return Ok(());
        }
        let args = strings(&["hash-object", "--stdin-paths"]);
        let actual = run_command_timeout(
            git::git_cmd(root).args(&args),
            root,
            &args,
            limits().structured_bytes,
            None,
            Some(&self.paths),
            seconds_left(deadline)?,
        )?;
        if actual != self.expected {
            return Err(AppError::c("git.branchDirty"));
        }
        Ok(())
    }
}

pub(super) fn protect(root: &Path, scope: Removal<'_>) -> AppResult<()> {
    let deadline = Instant::now() + Duration::from_secs(limits().read_timeout_seconds);
    let mut pending = vec![(root.to_path_buf(), scope)];
    let mut remaining = limits().structured_bytes;
    while let Some((directory, scope)) = pending.pop() {
        seconds_left(deadline)?;
        let mut args = strings(&["--literal-pathspecs", "ls-files", "-v", "--stage", "-z"]);
        match scope {
            Removal::Directory => {
                if !directory.try_exists()? {
                    continue;
                }
                // Never let an uninitialized module silently resolve to its parent.
                if !directory.join(".git").try_exists()? {
                    if std::fs::read_dir(&directory)?.next().transpose()?.is_some() {
                        return Err(local_files(&directory));
                    }
                    continue;
                }
                git::read_status(&directory)?.require_clean_worktree()?;
                args.extend(strings(&[
                    "--others",
                    "--directory",
                    "--no-empty-directory",
                ]));
            }
            Removal::TrackedSubtree(relative) => args.extend(strings(&["--", relative])),
        }
        let root = directory.to_string_lossy().into_owned();
        let enough = Arc::new(AtomicBool::new(false));
        let done = enough.clone();
        let scan = stream(
            git::git_cmd(&root).args(&args),
            &root,
            &args,
            None,
            None,
            seconds_left(deadline)?,
            enough,
            move |stdout| {
                let mut reader = BufReader::new(stdout);
                let mut scan = IndexScan::default();
                while let Some(entry) = record(&mut reader, 0, INDEX_ENTRY_BYTES)? {
                    if let Err(error) = scan.inspect(&directory, &entry, remaining) {
                        done.store(true, Ordering::Relaxed);
                        return Ok(Err(error));
                    }
                }
                Ok(Ok(scan))
            },
        )??;
        scan.check_hidden_files(&root, deadline)?;
        remaining -= scan.retained;
        pending.extend(
            scan.modules
                .into_iter()
                .map(|path| (path, Removal::Directory)),
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::git_test_repo::TestRepo;
    use super::*;

    #[test]
    fn uninitialized_modules_never_use_the_parent_status_as_proof_of_safety() {
        let repo = TestRepo::new();
        repo.write("file", "tracked");
        repo.commit("init");
        let module = repo.root.join("module");
        protect(&module, Removal::Directory).unwrap();
        std::fs::create_dir(&module).unwrap();
        protect(&module, Removal::Directory).unwrap();
        repo.write("module/local", "keep");
        assert_eq!(
            protect(&module, Removal::Directory).unwrap_err().code,
            "git.removalLocalFiles"
        );
    }

    #[test]
    fn ignored_worktree_files_are_found_even_when_status_suppresses_untracked_files() {
        let repo = TestRepo::new();
        repo.write("tracked", "base");
        repo.commit("init");
        repo.git(&["config", "status.showUntrackedFiles", "no"]);
        repo.write(".git/info/exclude", "*.private\n");
        repo.write("test.private", "local");
        assert_eq!(
            protect(&repo.root, Removal::Directory).unwrap_err().code,
            "git.removalLocalFiles"
        );
    }
}
