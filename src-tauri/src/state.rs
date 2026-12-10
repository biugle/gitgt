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
    grants: Mutex<RootGrants>,
    logical_tabs: Mutex<HashMap<String, HashSet<PathBuf>>>,
    config_files: Mutex<HashSet<PathBuf>>,
    external_files: Mutex<VecDeque<PathBuf>>,
    pub tasks: Mutex<HashMap<String, Arc<crate::commands::tasks::TaskProcess>>>,
    pub git_reads: Mutex<HashMap<String, Arc<crate::commands::git_graph::GitReadJob>>>,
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
        for roots in self.logical_tabs.lock().values_mut() {
            roots.remove(root);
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
        self.logical_tabs
            .lock()
            .insert(owner.to_owned(), roots.iter().map(PathBuf::from).collect());
        Ok(())
    }
    pub fn tab_owner(&self, root: &str, preferred: Option<&str>) -> Option<String> {
        let path = Path::new(root);
        let tabs = self.logical_tabs.lock();
        if let Some(owner) =
            preferred.filter(|owner| tabs.get(*owner).is_some_and(|roots| roots.contains(path)))
        {
            return Some(owner.to_owned());
        }
        tabs.iter()
            .find_map(|(owner, roots)| roots.contains(path).then(|| owner.clone()))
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
        Ok((canonical, count, newly))
    }
    pub fn authorize(&self, root: &str) -> AppResult<PathBuf> {
        if root.is_empty() {
            return Err(AppError::c("workspace.notOpen"));
        }
        let canonical =
            paths::canon(Path::new(root)).map_err(|_| AppError::c("workspace.inaccessible"))?;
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
        let path = PathBuf::from(root);
        let mut grants = self.grants.lock();
        let owned = grants
            .owners
            .get_mut(owner)
            .is_some_and(|roots| roots.remove(&path));
        if !owned {
            return RootRelease::NotOwned;
        }
        grants.owners.retain(|_, roots| !roots.is_empty());
        let remaining = grants.owners.values().any(|roots| roots.contains(&path));
        drop(grants);
        crate::commands::git_graph::cancel_matching(self, owner, Some(root));
        self.kill_root_tasks(owner, &path);
        if remaining {
            RootRelease::StillHeld
        } else {
            crate::commands::git_config::clear_root(root);
            crate::commands::blame::clear_root(root);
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
                    && root.is_none_or(|root| task.root == root)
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

#[cfg(test)]
mod tests {
    use super::AppState;

    #[test]
    fn tab_owner_prefers_the_active_window_when_it_already_has_the_project() {
        let state = AppState::default();
        let root_a = std::env::temp_dir()
            .join("gitgt-dock-open-a")
            .to_string_lossy()
            .into_owned();
        let root_b = std::env::temp_dir()
            .join("gitgt-dock-open-b")
            .to_string_lossy()
            .into_owned();
        state
            .sync_tabs("main", &[root_a.clone(), root_b.clone()])
            .unwrap();
        state.sync_tabs("other", &[root_b.clone()]).unwrap();

        assert_eq!(state.tab_owner(&root_b, Some("main")), Some("main".into()));
        assert_eq!(state.tab_owner(&root_a, Some("other")), Some("main".into()));
        assert_eq!(state.tab_owner("/missing", None), None);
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
            Err(e) => return Err(e.into()),
        }
        probe = probe
            .parent()
            .ok_or_else(|| AppError::c("path.invalidEmpty"))?;
    }
}
