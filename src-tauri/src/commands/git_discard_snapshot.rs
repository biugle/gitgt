//! A confirmation protects the selected bytes and index entries, including conflict stages.
use super::*;
use sha2::{Digest, Sha256};
use std::io::Read;

#[tauri::command(async)]
pub fn git_discard_snapshot(
    state: State<'_, AppState>,
    window: tauri::Window,
    root: String,
    paths: Vec<String>,
) -> AppResult<String> {
    fingerprint(&state.authorize_window(window.label(), &root)?, &paths)
}

pub(crate) fn check_snapshot(root: &Path, paths: &[String], expected: &str) -> AppResult<()> {
    if fingerprint(root, paths)? != expected {
        return Err(AppError::c("git.discardContentChanged"));
    }
    Ok(())
}

fn fingerprint(root: &Path, paths: &[String]) -> AppResult<String> {
    if paths.is_empty() || paths.len() > super::super::git_graph::limits().normal.refs {
        return Err(AppError::c("git.outputLimit"));
    }
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 65536];
    let mut remaining = 1024u64 * 1024 * 1024;
    let deadline = std::time::Instant::now() + READ_TIMEOUT;
    for rel in paths {
        if std::time::Instant::now() >= deadline {
            return Err(AppError::c("git.readTimeout"));
        }
        let path = validate_discard_file(root, rel)?;
        digest.update(rel.as_bytes());
        digest.update([0]);
        let meta = match std::fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                digest.update([0]);
                continue;
            }
            Err(error) => return Err(error.into()),
        };
        if meta.is_symlink() {
            digest.update([1]);
            let link = std::fs::read_link(path)?;
            let data = link.as_os_str().as_encoded_bytes();
            digest.update((data.len() as u64).to_le_bytes());
            digest.update(data);
            continue;
        }
        if !crate::paths::plain_file(&meta) {
            return Err(AppError::c("git.invalidQuery"));
        }
        digest.update([2]);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            digest.update(meta.permissions().mode().to_le_bytes());
        }
        digest.update(meta.len().to_le_bytes());
        remaining = remaining
            .checked_sub(meta.len())
            .ok_or_else(|| AppError::c("git.outputLimit"))?;
        let mut file = crate::paths::no_follow_read()
            .open(path)?
            .take(meta.len() + 1);
        let mut read = 0;
        loop {
            if std::time::Instant::now() >= deadline {
                return Err(AppError::c("git.readTimeout"));
            }
            let n = file.read(&mut buffer)?;
            if n == 0 {
                break;
            }
            read += n as u64;
            digest.update(&buffer[..n]);
        }
        if read != meta.len() {
            return Err(AppError::p(
                "git.discardStatusChanged",
                [("path", rel.clone())],
            ));
        }
    }
    let mut rest = paths;
    let mut budget = super::super::git_graph::limits().structured_bytes;
    while !rest.is_empty() {
        if std::time::Instant::now() >= deadline {
            return Err(AppError::c("git.readTimeout"));
        }
        let (batch, next) = rest.split_at(path_argument_count(rest).max(1));
        let mut args = vec!["--literal-pathspecs", "ls-files", "--stage", "-z", "--"];
        args.extend(batch.iter().map(String::as_str));
        let (ok, data, error) = run_bytes(&root.to_string_lossy(), &args)?;
        if !ok {
            return Err(AppError::new(error));
        }
        budget = budget
            .checked_sub(data.len())
            .ok_or_else(|| AppError::c("git.outputLimit"))?;
        digest.update(data);
        rest = next;
    }
    Ok(format!("{:x}", digest.finalize()))
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::git_test_repo::TestRepo;
    #[test]
    fn same_status_edits_and_index_updates_invalidate_the_entire_selection() {
        let repo = TestRepo::new();
        repo.write("tracked", "old");
        repo.commit("base");
        repo.write("tracked", "aaa");
        repo.write("new", "bbb");
        let paths = vec!["tracked".to_owned(), "new".to_owned()];
        let original = fingerprint(&repo.root, &paths).unwrap();
        for (path, text) in [("tracked", "aaa"), ("new", "bbb")] {
            repo.write(path, "xyz");
            assert!(check_snapshot(&repo.root, &paths, &original).is_err());
            repo.write(path, text);
            check_snapshot(&repo.root, &paths, &original).unwrap();
        }
        repo.git(&["add", "tracked"]);
        assert!(check_snapshot(&repo.root, &paths, &original).is_err());
    }
}
