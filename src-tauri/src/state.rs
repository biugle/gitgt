//! Repository grants and bounded, window-owned jobs. No editor, agent or terminal state.
use crate::{
    error::{AppError, AppResult},
    paths,
};
use parking_lot::{Mutex, MutexGuard};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    path::{Component, Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};

static GIT_WRITE: Mutex<()> = Mutex::new(());
pub(crate) static ACTION_RUNNING: AtomicBool = AtomicBool::new(false);
pub(crate) fn begin_git_write() -> AppResult<MutexGuard<'static, ()>> {
    let guard = GIT_WRITE.lock();
    if ACTION_RUNNING.load(Ordering::Acquire) {
        return Err(AppError::new(
            "A Git action is running. Stop it or wait for it to finish.",
        ));
    }
    Ok(guard)
}

fn canonical_path_or_original(path: &Path) -> PathBuf {
    paths::canon(path).unwrap_or_else(|_| path.to_path_buf())
}

fn same_path(left: &Path, right: &Path) -> bool {
    paths::same_path(left, right)
}

fn is_within(path: &Path, root: &Path) -> bool {
    let path = canonical_path_or_original(path);
    let root = canonical_path_or_original(root);
    paths::is_inside(&root, &path)
}

#[derive(Default)]
struct RootGrants {
    owners: HashMap<String, HashSet<PathBuf>>,
}
#[derive(Debug, PartialEq, Eq)]
pub enum RootRelease {
    Last,
    StillHeld,
    NotOwned,
}
#[derive(Default)]
pub struct AppState {
    pub quick_look: Arc<crate::commands::git_quick_look::Viewer>,
    pub updates: crate::update_coordinator::UpdateCoordinator,
    grants: Mutex<RootGrants>,
    logical_tabs: Mutex<HashMap<String, HashSet<PathBuf>>>,
    removing_worktrees: Mutex<HashSet<PathBuf>>,
    config_files: Mutex<HashSet<PathBuf>>,
    external_files: Mutex<VecDeque<PathBuf>>,
    pub tasks: Mutex<HashMap<String, Arc<crate::commands::tasks::TaskProcess>>>,
    pub git_reads: Mutex<crate::commands::git_graph::GitReads>,
}
impl AppState {
    pub fn retain_external_file(&self, directory: PathBuf) {
        let mut files = self.external_files.lock();
        files.push_back(directory);
        while files.len() > 8 {
            if let Some(directory) = files.pop_front() {
                let _ = crate::commands::git_file_open::remove_temporary(&directory);
            }
        }
    }
    pub fn cleanup_external_files(&self) {
        for directory in self.external_files.lock().drain(..) {
            let _ = crate::commands::git_file_open::remove_temporary(&directory);
        }
    }
    pub fn release_external_file(&self, directory: &Path) {
        self.external_files.lock().retain(|path| path != directory);
        let _ = crate::commands::git_file_open::remove_temporary(directory);
    }
    pub fn forget_repository(&self, root: &Path) {
        for job in self.git_reads.lock().active.values() {
            if same_path(Path::new(&job.root), root) {
                job.cancel.store(true, Ordering::Relaxed);
            }
        }
        for roots in self.logical_tabs.lock().values_mut() {
            roots.retain(|open| !same_path(open, root));
        }
        let owners: Vec<_> = self.grants.lock().owners.keys().cloned().collect();
        for owner in owners {
            self.unregister_root(&owner, &root.to_string_lossy());
        }
    }
    pub fn sync_tabs(&self, owner: &str, roots: &[String]) -> AppResult<()> {
        if roots.len() > 64
            || roots.iter().any(|root| {
                root.len() > 4096
                    || root.chars().any(char::is_control)
                    || !Path::new(root).is_absolute()
            })
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        let removing = self.removing_worktrees.lock();
        if roots.iter().any(|root| {
            let root = Path::new(root);
            removing.iter().any(|path| is_within(root, path))
        }) {
            return Err(AppError::c("git.worktreeRemovalInProgress"));
        }
        self.logical_tabs
            .lock()
            .insert(owner.to_owned(), roots.iter().map(PathBuf::from).collect());
        Ok(())
    }
    pub fn tab_roots(&self) -> Vec<PathBuf> {
        self.logical_tabs
            .lock()
            .values()
            .flat_map(|roots| roots.iter().cloned())
            .collect::<HashSet<_>>()
            .into_iter()
            .collect()
    }
    #[cfg(target_os = "macos")]
    pub fn project_tab_windows(&self, root: &str) -> Vec<String> {
        let mut owners: Vec<_> = self
            .logical_tabs
            .lock()
            .iter()
            .filter(|(_, paths)| paths.contains(Path::new(root)))
            .map(|(owner, _)| owner.clone())
            .collect();
        owners.sort();
        owners
    }
    pub fn grant_config(&self, path: PathBuf) {
        let mut files = self.config_files.lock();
        if files.len() >= 128 && !files.contains(&path) {
            if let Some(oldest) = files.iter().next().cloned() {
                files.remove(&oldest);
            }
        }
        files.insert(path);
    }
    pub fn is_granted_config(&self, path: &Path) -> bool {
        self.config_files.lock().contains(path)
    }
    pub fn begin_git_write(&self) -> AppResult<MutexGuard<'static, ()>> {
        begin_git_write()
    }
    pub fn register_root(&self, owner: &str, path: &Path) -> AppResult<(PathBuf, usize, bool)> {
        let canonical = paths::canon(path).map_err(|e| AppError::io(path, e))?;
        if !canonical.is_dir() {
            return Err(AppError::c("fs.notAFolder"));
        }
        let removing = self.removing_worktrees.lock();
        if removing.iter().any(|root| is_within(&canonical, root)) {
            return Err(AppError::c("git.worktreeRemovalInProgress"));
        }
        let mut grants = self.grants.lock();
        let roots = grants.owners.entry(owner.to_owned()).or_default();
        if roots.len() >= 128 && !roots.contains(&canonical) {
            return Err(AppError::c("git.outputLimit"));
        }
        let newly = roots.insert(canonical.clone());
        let count = grants
            .owners
            .values()
            .filter(|roots| roots.contains(&canonical))
            .count();
        drop(grants);
        drop(removing);
        Ok((canonical, count, newly))
    }

    /// Maintenance can prune several stale registrations. It has no explicit removal
    /// confirmation, so it must still refuse open tabs. A confirmed removal may close
    /// the exact worktree, but never an independently opened nested repository.
    /// New native grants and logical tabs for this tree are rejected until the guard is dropped.
    pub(crate) fn reserve_worktree_removal(
        &self,
        path: &Path,
        mode: WorktreeReservation,
    ) -> AppResult<WorktreeRemoval<'_>> {
        let root = canonical_path_or_original(path);
        let mut removing = self.removing_worktrees.lock();
        if removing.iter().any(|active| same_path(active, &root)) {
            return Err(AppError::c("git.worktreeRemovalInProgress"));
        }

        let blocks_removal = |open: &PathBuf| {
            let candidate = canonical_path_or_original(open);
            paths::is_inside(&root, &candidate)
                && (mode == WorktreeReservation::Maintenance
                    || !paths::is_inside(&candidate, &root))
        };
        if self.open_roots().iter().any(blocks_removal)
            || self.tab_roots().iter().any(blocks_removal)
        {
            return Err(AppError::c("git.worktreeStillOpen"));
        }

        removing.insert(root.clone());
        Ok(WorktreeRemoval { state: self, root })
    }
    pub fn authorize(&self, root: &str) -> AppResult<PathBuf> {
        if root.is_empty() {
            return Err(AppError::c("workspace.notOpen"));
        }
        let canonical =
            paths::canon(Path::new(root)).map_err(|_| AppError::c("workspace.inaccessible"))?;
        if self
            .removing_worktrees
            .lock()
            .iter()
            .any(|path| paths::is_inside(path, &canonical))
        {
            return Err(AppError::c("git.worktreeRemovalInProgress"));
        }
        if self
            .grants
            .lock()
            .owners
            .values()
            .any(|roots| roots.contains(&canonical))
        {
            Ok(canonical)
        } else {
            Err(AppError::c("workspace.notAuthorized"))
        }
    }
    pub fn authorize_window(&self, owner: &str, root: &str) -> AppResult<PathBuf> {
        let path = self.authorize(root)?;
        if self
            .grants
            .lock()
            .owners
            .get(owner)
            .is_some_and(|roots| roots.contains(&path))
        {
            Ok(path)
        } else {
            Err(AppError::c("workspace.notAuthorized"))
        }
    }
    /// Folder/terminal tools belong to an open logical tab, independently of its Git view.
    pub fn authorize_project_window(&self, owner: &str, root: &str) -> AppResult<PathBuf> {
        if !Path::new(root).is_absolute() || root.len() > 4096 || root.chars().any(char::is_control)
        {
            return Err(AppError::c("git.invalidQuery"));
        }
        let path =
            paths::canon(Path::new(root)).map_err(|_| AppError::c("workspace.inaccessible"))?;
        if !path.is_dir() {
            return Err(AppError::c("fs.notAFolder"));
        }
        let granted = self
            .grants
            .lock()
            .owners
            .get(owner)
            .is_some_and(|roots| roots.contains(&path));
        let tab = self.logical_tabs.lock().get(owner).is_some_and(|roots| {
            roots
                .iter()
                .any(|root| paths::canon(root).is_ok_and(|root| root == path))
        });
        if granted || tab {
            Ok(path)
        } else {
            Err(AppError::c("workspace.notAuthorized"))
        }
    }
    pub fn owning_root(&self, owner: &str, path: &Path) -> Option<PathBuf> {
        self.grants
            .lock()
            .owners
            .get(owner)?
            .iter()
            .filter(|root| paths::is_inside(root, path))
            .max_by_key(|root| root.components().count())
            .cloned()
    }
    pub fn open_roots(&self) -> Vec<PathBuf> {
        let mut roots: Vec<PathBuf> = self
            .grants
            .lock()
            .owners
            .values()
            .flat_map(|set| set.iter().cloned())
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        roots.sort();
        roots
    }
    pub fn unregister_root(&self, owner: &str, root: &str) -> RootRelease {
        let requested = Path::new(root);
        let path = canonical_path_or_original(requested);
        let mut grants = self.grants.lock();
        let registered_path = grants.owners.get_mut(owner).and_then(|roots| {
            let registered = roots
                .iter()
                .find(|candidate| same_path(candidate, &path))?
                .clone();
            roots.remove(&registered).then_some(registered)
        });
        let Some(path) = registered_path else {
            return RootRelease::NotOwned;
        };
        grants.owners.retain(|_, roots| !roots.is_empty());
        let remaining = grants
            .owners
            .values()
            .any(|roots| roots.iter().any(|candidate| same_path(candidate, &path)));
        drop(grants);
        let normalized_root = path.to_string_lossy();
        crate::commands::git_graph::cancel_matching(self, owner, Some(&normalized_root));
        crate::commands::ai::cancel_root(owner, &normalized_root);
        self.kill_root_tasks(owner, &path);
        if remaining {
            RootRelease::StillHeld
        } else {
            crate::commands::git_config::clear_root(&normalized_root);
            crate::commands::blame::clear_root(&normalized_root);
            RootRelease::Last
        }
    }
    pub fn release_window(&self, owner: &str) {
        self.logical_tabs.lock().remove(owner);
        let paths = self.grants.lock().owners.remove(owner).unwrap_or_default();
        for path in paths {
            if !self.open_roots().contains(&path) {
                let root = path.to_string_lossy();
                crate::commands::git_config::clear_root(&root);
                crate::commands::blame::clear_root(&root);
            }
        }
        crate::commands::git_graph::cancel_matching(self, owner, None);
        self.kill_window_tasks(owner);
    }
    fn stop_tasks(&self, owner: Option<&str>, root: Option<&Path>) {
        let mut running = self.tasks.lock();
        let ids: Vec<String> = running
            .iter()
            .filter(|(_, task)| {
                owner.is_none_or(|owner| task.owner == owner)
                    && root.is_none_or(|root| same_path(Path::new(&task.root), root))
            })
            .map(|(id, _)| id.clone())
            .collect();
        let tasks: Vec<_> = ids.iter().filter_map(|id| running.remove(id)).collect();
        drop(running);
        for task in tasks {
            task.stop();
        }
    }
    fn kill_root_tasks(&self, owner: &str, root: &Path) {
        self.stop_tasks(Some(owner), Some(root));
    }
    pub fn kill_window_tasks(&self, owner: &str) {
        self.stop_tasks(Some(owner), None);
    }
    pub fn kill_all_tasks(&self) {
        self.stop_tasks(None, None);
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum WorktreeReservation {
    ConfirmedRemoval,
    Maintenance,
}

pub(crate) struct WorktreeRemoval<'a> {
    state: &'a AppState,
    root: PathBuf,
}

impl Drop for WorktreeRemoval<'_> {
    fn drop(&mut self) {
        self.state.removing_worktrees.lock().remove(&self.root);
    }
}

pub fn resolve_in_root(root: &Path, rel: &str) -> AppResult<PathBuf> {
    let mut out = root.to_path_buf();
    for component in Path::new(rel).components() {
        match component {
            Component::Normal(segment) => out.push(segment),
            Component::CurDir => {}
            _ => return Err(AppError::p("path.invalid", [("path", rel.to_owned())])),
        }
    }
    Ok(out)
}
pub fn assert_inside(root: &Path, path: &Path) -> AppResult<()> {
    check_ancestor(root, path, false)
}

/// A historical directory may be a file today. Validate that file's canonical
/// location just like the nearest existing parent of a deleted path.
pub fn assert_preview_inside(root: &Path, path: &Path) -> AppResult<()> {
    check_ancestor(root, path, true)
}

fn check_ancestor(root: &Path, path: &Path, historical: bool) -> AppResult<()> {
    let root = paths::canon(root)?;
    let mut probe = path;
    loop {
        match paths::canon(probe) {
            Ok(canonical) => {
                return if paths::is_inside(&root, &canonical) {
                    Ok(())
                } else {
                    Err(AppError::p(
                        "path.outsideWorkspace",
                        [("path", path.display().to_string())],
                    ))
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) if historical && e.kind() == std::io::ErrorKind::NotADirectory => {}
            Err(e) => return Err(e.into()),
        }
        probe = probe
            .parent()
            .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
    }
}

#[test]
fn historical_previews_validate_replaced_ancestors_without_changing_write_checks() {
    let repo = crate::commands::git_test_repo::TestRepo::new();
    let root = &repo.root;
    repo.write("replaced", "now a file");
    for suffix in ["file", "nested/image.png"] {
        let path = root.join("replaced").join(suffix);
        assert_preview_inside(root, &path).unwrap();
        // Windows can report a missing path for the same layout.
        if paths::canon(&path).unwrap_err().kind() == std::io::ErrorKind::NotADirectory {
            assert!(assert_inside(root, &path).is_err());
        }
        assert_preview_inside(root, &root.join("deleted").join(suffix)).unwrap();
        assert!(assert_preview_inside(root, &root.parent().unwrap().join(suffix)).is_err());
    }
}
