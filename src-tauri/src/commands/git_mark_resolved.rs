//! Mark externally edited conflict files resolved without replacing their contents.
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use std::{collections::HashSet, io::Read, path::Path};
use tauri::{State, Window};
fn markers(path: &Path) -> AppResult<bool> {
    let metadata = match std::fs::symlink_metadata(path) {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error.into()),
    };
    if metadata.file_type().is_symlink() {
        return Ok(false);
    }
    if !metadata.is_file() {
        return Err(AppError::c("git.invalidQuery"));
    }
    let mut file = std::fs::File::open(path)?;
    let mut buffer = [0u8; 8192];
    let mut prefix = [0u8; 8];
    let mut count = 0usize;
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        for byte in &buffer[..read] {
            if *byte == b'\n' {
                count = 0;
                continue;
            }
            if count < prefix.len() {
                prefix[count] = *byte;
                count += 1;
            }
            if count >= 7
                && (&prefix[..7] == b"<<<<<<<"
                    || &prefix[..7] == b"======="
                    || &prefix[..7] == b">>>>>>>")
            {
                return Ok(true);
            }
        }
    }
    Ok(false)
}
pub(super) fn mark(root: &Path, paths: &[String]) -> AppResult<()> {
    if paths.is_empty()
        || paths.len() > 256
        || paths.iter().map(String::len).sum::<usize>() > 16 * 1024
    {
        return Err(AppError::c("git.invalidQuery"));
    }
    let status = super::git::read_status(root)?;
    let conflicts: HashSet<_> = status
        .conflicts
        .iter()
        .map(|file| file.path.as_str())
        .collect();
    for rel in paths {
        if !conflicts.contains(rel.as_str()) {
            return Err(AppError::c("git.graphChanged"));
        }
        let target = crate::state::resolve_in_root(root, rel)?;
        // Parent validation preserves Git's symlink staging without reading an outside target.
        crate::state::assert_inside(
            root,
            target
                .parent()
                .ok_or_else(|| AppError::c("git.invalidQuery"))?,
        )?;
        if markers(&target)? {
            return Err(AppError::p(
                "git.unresolvedMarkers",
                [("path", rel.clone())],
            ));
        }
    }
    let mut args = vec!["--literal-pathspecs", "add", "-A", "--"];
    args.extend(paths.iter().map(String::as_str));
    let (ok, message) = super::git::mutation_text(&root.to_string_lossy(), &args)?;
    if !ok {
        return Err(AppError::new(message));
    }
    if super::git::read_status(root)?
        .conflicts
        .iter()
        .any(|file| paths.contains(&file.path))
    {
        return Err(AppError::c("git.graphChanged"));
    }
    Ok(())
}
#[tauri::command(async)]
pub fn git_mark_resolved(
    state: State<'_, AppState>,
    window: Window,
    root: String,
    paths: Vec<String>,
) -> AppResult<()> {
    let _write = state.begin_git_write()?;
    let root = state.authorize_window(window.label(), &root)?;
    mark(&root, &paths)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_manual_content_and_preflights_every_file_before_staging() {
        let repo = super::super::git_test_repo::TestRepo::new();
        repo.write("a", "base\n");
        repo.write("b", "base\n");
        repo.commit("Base");
        repo.git(&["checkout", "-qb", "side"]);
        repo.write("a", "side\n");
        repo.write("b", "side\n");
        repo.commit("Side");
        repo.git(&["checkout", "-q", "main"]);
        repo.write("a", "main\n");
        repo.write("b", "main\n");
        repo.commit("Main");
        let (ok, _) = super::super::git::mutation_text(repo.path(), &["merge", "side"]).unwrap();
        assert!(!ok);
        repo.write("a", "manual resolution\n");
        assert!(mark(&repo.root, &["a".into(), "b".into()]).is_err());
        assert_eq!(
            super::super::git::read_status(&repo.root)
                .unwrap()
                .conflicts
                .len(),
            2
        );
        repo.write("b", "other manual resolution\n");
        mark(&repo.root, &["a".into(), "b".into()]).unwrap();
        assert!(super::super::git::read_status(&repo.root)
            .unwrap()
            .conflicts
            .is_empty());
        assert_eq!(
            std::fs::read_to_string(repo.root.join("a")).unwrap(),
            "manual resolution\n"
        );
    }
}
