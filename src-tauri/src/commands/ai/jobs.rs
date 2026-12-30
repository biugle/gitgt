use super::context::{Context, Scope};
use crate::error::{AppError, AppResult};
use parking_lot::{Condvar, Mutex};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, LazyLock, Weak,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter};

const MAX_ACTIVE: usize = 3;
const CACHE_TTL: Duration = Duration::from_secs(30);
const CACHE_LIMIT: usize = 8;
const CANCEL_LIMIT: usize = 128;

struct Job {
    owner: String,
    id: String,
    cancel: Arc<AtomicBool>,
    background: bool,
}

struct CachedContext {
    created: Instant,
    root: String,
    owner: String,
    scope: Scope,
    context: Context,
}

#[derive(Default)]
struct Registry {
    active: HashMap<String, Job>,
    waiting: HashMap<(String, String), Option<String>>,
    contexts: HashMap<(String, String), CachedContext>,
    cancelled: HashMap<(String, String), Instant>,
}

static JOBS: LazyLock<Mutex<Registry>> = LazyLock::new(|| Mutex::new(Registry::default()));
static FINISHED: Condvar = Condvar::new();
static HISTORY: LazyLock<Mutex<HashMap<PathBuf, Weak<Mutex<()>>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

// Only the same canonical worktree shares a history transaction. Never hold the
// registry mutex during disk I/O or while waiting for an Agent.
pub(super) fn history_lock(root: &Path) -> Arc<Mutex<()>> {
    let mut locks = HISTORY.lock();
    if let Some(lock) = locks.get(root).and_then(Weak::upgrade) {
        return lock;
    }
    locks.retain(|_, lock| lock.strong_count() > 0);
    let lock = Arc::new(Mutex::new(()));
    locks.insert(root.to_owned(), Arc::downgrade(&lock));
    lock
}

pub(super) struct ActiveJob {
    pub root: String,
    owner: String,
    id: String,
    pub cancel: Arc<AtomicBool>,
    background: bool,
    notify: Option<AppHandle>,
}

impl ActiveJob {
    pub fn new(root: String, owner: &str, id: String, background: bool) -> AppResult<Self> {
        if id.len() > 100 || id.is_empty() {
            return Err(AppError::new("Invalid AI request ID."));
        }
        let key = (owner.to_owned(), id.clone());
        let deadline = Instant::now() + Duration::from_secs(3);
        let mut jobs = JOBS.lock();
        loop {
            if jobs
                .cancelled
                .get(&key)
                .is_some_and(|time| time.elapsed() < CACHE_TTL)
            {
                return Err(AppError::new("Agent request cancelled."));
            }
            if let Some(previous) = jobs.active.get(&root) {
                if !background && previous.background {
                    previous.cancel.store(true, Ordering::Release);
                }
                if !previous.cancel.load(Ordering::Acquire) || Instant::now() >= deadline {
                    return Err(AppError::c("ai.busy"));
                }
            } else if jobs.active.len() < MAX_ACTIVE {
                break;
            } else if Instant::now() >= deadline
                || !jobs
                    .active
                    .values()
                    .any(|job| job.cancel.load(Ordering::Acquire))
            {
                return Err(AppError::c("ai.capacity"));
            }
            // A tab or window can close while the previous Agent is shutting down.
            // Register under the same lock as the handoff so cancellation cannot miss it.
            if jobs.waiting.len() >= CANCEL_LIMIT || jobs.waiting.contains_key(&key) {
                return Err(AppError::c("ai.busy"));
            }
            jobs.waiting.insert(key.clone(), Some(root.clone()));
            FINISHED.wait_until(&mut jobs, deadline);
            if jobs.waiting.remove(&key).flatten().is_none() {
                return Err(AppError::new("Agent request cancelled."));
            }
        }
        let cancel = Arc::new(AtomicBool::new(false));
        jobs.active.insert(
            root.clone(),
            Job {
                owner: owner.to_owned(),
                id: id.clone(),
                cancel: cancel.clone(),
                background,
            },
        );
        Ok(Self {
            root,
            owner: owner.to_owned(),
            id,
            cancel,
            background,
            notify: None,
        })
    }

    pub fn notify_on_release(mut self, app: &AppHandle) -> Self {
        self.notify = Some(app.clone());
        self
    }

    pub fn check_active(&self) -> AppResult<()> {
        if !self.cancel.load(Ordering::Acquire) {
            return Ok(());
        }
        if self.background {
            return Err(AppError::c("ai.busy"));
        }
        Err(AppError::new("Agent request cancelled."))
    }

    pub fn cache_context(&self, scope: Scope, context: &Context) -> AppResult<()> {
        let mut jobs = JOBS.lock();
        self.check_active()?;
        let cache = &mut jobs.contexts;
        cache.retain(|_, entry| entry.created.elapsed() < CACHE_TTL);
        if cache.len() >= CACHE_LIMIT {
            if let Some(oldest) = cache
                .iter()
                .min_by_key(|(_, entry)| entry.created)
                .map(|(id, _)| id.clone())
            {
                cache.remove(&oldest);
            }
        }
        cache.insert(
            (self.owner.clone(), self.id.clone()),
            CachedContext {
                created: Instant::now(),
                root: self.root.clone(),
                owner: self.owner.clone(),
                scope,
                context: context.clone(),
            },
        );
        Ok(())
    }

    pub fn take_context(&self, scope: &Scope, fingerprint: &str) -> Option<Context> {
        let mut jobs = JOBS.lock();
        let key = (self.owner.clone(), self.id.clone());
        let entry = jobs.contexts.get(&key)?;
        if entry.root != self.root
            || entry.scope != *scope
            || entry.created.elapsed() >= CACHE_TTL
            || entry.context.fingerprint != fingerprint
        {
            return None;
        }
        jobs.contexts.remove(&key).map(|entry| entry.context)
    }
}

impl Drop for ActiveJob {
    fn drop(&mut self) {
        let mut jobs = JOBS.lock();
        if jobs
            .active
            .get(&self.root)
            .is_some_and(|job| Arc::ptr_eq(&job.cancel, &self.cancel))
        {
            jobs.active.remove(&self.root);
            FINISHED.notify_all();
            drop(jobs);
            if let Some(app) = &self.notify {
                let _ = app.emit("gitgt:ai-idle", &self.root);
            }
        }
    }
}

pub(super) fn cancel_request(owner: &str, id: &str) {
    if id.is_empty() || id.len() > 100 {
        return;
    }
    let mut jobs = JOBS.lock();
    for job in jobs.active.values() {
        if job.owner == owner && job.id == id {
            job.cancel.store(true, Ordering::Release);
        }
    }
    let key = (owner.to_owned(), id.to_owned());
    jobs.contexts.remove(&key);
    // A stop can arrive before the blocking worker starts, or between preflight and execution.
    remember_cancellation(&mut jobs.cancelled, key);
    FINISHED.notify_all();
}

fn remember_cancellation(
    cancelled: &mut HashMap<(String, String), Instant>,
    key: (String, String),
) {
    cancelled.retain(|_, time| time.elapsed() < CACHE_TTL);
    if cancelled.len() >= CANCEL_LIMIT && !cancelled.contains_key(&key) {
        if let Some(oldest) = cancelled
            .iter()
            .min_by_key(|(_, time)| *time)
            .map(|(key, _)| key.clone())
        {
            cancelled.remove(&oldest);
        }
    }
    cancelled.insert(key, Instant::now());
}

pub fn cancel_owner(owner: Option<&str>) {
    cancel_matching(owner, None);
}

pub(crate) fn cancel_root(owner: &str, root: &str) {
    cancel_matching(Some(owner), Some(root));
}

fn cancel_matching(owner: Option<&str>, root: Option<&str>) {
    let matches = |window: &str, project: &str| {
        owner.is_none_or(|owner| owner == window) && root.is_none_or(|root| root == project)
    };
    let mut jobs = JOBS.lock();
    for (project, job) in &jobs.active {
        if matches(&job.owner, project) {
            job.cancel.store(true, Ordering::Release);
        }
    }
    // A queued worker may already have passed authorization. Removing its cached
    // preflight alone would let it recollect the project and launch the Agent.
    let Registry {
        contexts,
        cancelled,
        ..
    } = &mut *jobs;
    contexts.retain(|key, entry| {
        let remove = matches(&entry.owner, &entry.root);
        if remove {
            remember_cancellation(cancelled, key.clone());
        }
        !remove
    });
    for ((window, _), project) in &mut jobs.waiting {
        if project.as_deref().is_some_and(|root| matches(window, root)) {
            *project = None;
        }
    }
    if !jobs.waiting.is_empty() {
        FINISHED.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    static TEST_JOBS: Mutex<()> = Mutex::new(());

    #[test]
    fn cancellation_covers_preflight_gap_and_cannot_cross_windows() {
        let _guard = TEST_JOBS.lock();
        let root = uuid::Uuid::new_v4().to_string();
        let id = uuid::Uuid::new_v4().to_string();
        cancel_request("first", &id);
        assert!(ActiveJob::new(root.clone(), "first", id.clone(), false).is_err());
        let other = ActiveJob::new(root.clone(), "second", id.clone(), false).unwrap();
        cancel_request("first", &id);
        assert!(!other.cancel.load(Ordering::Acquire));
        drop(other);
        let scope = Scope {
            kind: "chat".into(),
            ..Default::default()
        };
        let context = Context {
            summary: "project".into(),
            full: "test".into(),
            fingerprint: "hash".into(),
            draft_fingerprint: None,
            branch_match: None,
            estimated_tokens: 1,
            carry_tokens: 0,
            large: false,
            truncated: false,
            omitted: false,
            cacheable: true,
        };
        let preflight = ActiveJob::new(root.clone(), "third", id.clone(), false).unwrap();
        preflight.cache_context(scope.clone(), &context).unwrap();
        drop(preflight);
        let foreign = ActiveJob::new(root.clone(), "fourth", id.clone(), false).unwrap();
        assert!(foreign.take_context(&scope, "hash").is_none());
        drop(foreign);
        let foreign = ActiveJob::new(format!("{root}/other"), "third", id.clone(), false).unwrap();
        assert!(foreign.take_context(&scope, "hash").is_none());
        drop(foreign);
        cancel_request("third", &id);
        assert!(ActiveJob::new(root.clone(), "third", id, false).is_err());
        assert!(ActiveJob::new(root.clone(), "third", "replacement".into(), true).is_ok());
        for close in ["project", "window", "disable"] {
            let id = uuid::Uuid::new_v4().to_string();
            let job = ActiveJob::new(root.clone(), "third", id.clone(), false).unwrap();
            job.cache_context(scope.clone(), &context).unwrap();
            drop(job);
            cancel_root("third", "elsewhere");
            cancel_owner(Some("fourth"));
            assert!(JOBS
                .lock()
                .contexts
                .contains_key(&("third".into(), id.clone())));
            match close {
                "project" => cancel_root("third", &root),
                "window" => cancel_owner(Some("third")),
                _ => cancel_owner(None),
            }
            assert!(ActiveJob::new(root.clone(), "third", id.clone(), false).is_err());
            assert!(ActiveJob::new(root.clone(), "fourth", id, false).is_ok());
        }
    }

    #[test]
    fn cancelled_slots_release_for_other_projects_and_drafts() {
        let _guard = TEST_JOBS.lock();
        let root = uuid::Uuid::new_v4().to_string();
        let a = ActiveJob::new(root.clone(), "one", "a".into(), false).unwrap();
        let b = ActiveJob::new(format!("{root}/b"), "one", "b".into(), false).unwrap();
        let c = ActiveJob::new(format!("{root}/c"), "two", "c".into(), false).unwrap();
        let other = format!("{root}/d");
        assert_eq!(
            ActiveJob::new(other.clone(), "two", "d".into(), false)
                .err()
                .unwrap()
                .code,
            "ai.capacity"
        );
        cancel_root("one", &root);
        assert!(a.cancel.load(Ordering::Acquire));
        assert!(!b.cancel.load(Ordering::Acquire));
        assert!(!c.cancel.load(Ordering::Acquire));
        let release = std::thread::spawn(move || drop(a));
        let next = ActiveJob::new(other, "two", "d".into(), false).unwrap();
        release.join().unwrap();
        cancel_request("two", "d");
        let project = next.root.clone();
        let release = std::thread::spawn(move || drop(next));
        let draft = ActiveJob::new(project, "two", "draft".into(), true).unwrap();
        release.join().unwrap();
        assert!(!draft.cancel.load(Ordering::Acquire));
    }

    #[test]
    fn history_transactions_are_shared_only_within_the_same_worktree() {
        let a = history_lock(Path::new("one"));
        let b = history_lock(Path::new("one"));
        let c = history_lock(Path::new("one/worktree"));
        let _write = a.lock();
        assert!(b.try_lock().is_none());
        assert!(c.try_lock().is_some());
    }

    #[test]
    fn closing_a_project_or_disabling_ai_cancels_waiting_turns_before_launch() {
        let _guard = TEST_JOBS.lock();
        for close in ["project", "window", "disable"] {
            let project = uuid::Uuid::new_v4().to_string();
            let draft = ActiveJob::new(project.clone(), "one", "draft".into(), true).unwrap();
            let next = project.clone();
            let waiting = std::thread::spawn(move || {
                ActiveJob::new(next, "two", "chat".into(), false).is_ok()
            });
            let deadline = Instant::now() + Duration::from_secs(2);
            while !draft.cancel.load(Ordering::Acquire) {
                assert!(Instant::now() < deadline);
                std::thread::yield_now();
            }
            cancel_root("two", "unrelated");
            cancel_owner(Some("one"));
            assert_eq!(JOBS.lock().waiting.len(), 1);
            match close {
                "project" => cancel_root("two", &project),
                "window" => cancel_owner(Some("two")),
                _ => cancel_owner(None),
            }
            drop(draft);
            assert!(!waiting.join().unwrap());
            assert!(JOBS.lock().waiting.is_empty());
            assert!(ActiveJob::new(project, "two", "fresh".into(), false).is_ok());
        }
    }

    #[test]
    fn foreground_turn_preempts_draft_and_waits_for_cancelled_turn_cleanup() {
        let _guard = TEST_JOBS.lock();
        let project = format!("priority:{}", uuid::Uuid::new_v4());
        for background in [true, false] {
            let previous =
                ActiveJob::new(project.clone(), "window", "previous".into(), background).unwrap();
            if !background {
                previous.cancel.store(true, Ordering::Release);
            }
            let cleanup = std::thread::spawn(move || {
                let deadline = Instant::now() + Duration::from_secs(2);
                while !previous.cancel.load(Ordering::Acquire) {
                    assert!(Instant::now() < deadline);
                    std::thread::yield_now();
                }
            });
            let next = ActiveJob::new(project.clone(), "window", "chat".into(), false).unwrap();
            cleanup.join().unwrap();
            assert!(!next.cancel.load(Ordering::Acquire));
            assert!(ActiveJob::new(project.clone(), "window", "draft".into(), true).is_err());
        }
    }

    #[test]
    fn shared_worktree_jobs_are_serialized_across_windows_and_other_worktrees_are_independent() {
        let _guard = TEST_JOBS.lock();
        let project = format!("test-project:{}", uuid::Uuid::new_v4());
        let worktree = format!("{project}/worktree");
        let main = ActiveJob::new(project.clone(), "test-main", "chat".into(), false).unwrap();
        assert!(ActiveJob::new(project.clone(), "test-secondary", "chat".into(), false).is_err());
        let other =
            ActiveJob::new(worktree.clone(), "test-secondary", "chat".into(), false).unwrap();
        cancel_owner(Some("test-secondary"));
        assert!(other.cancel.load(Ordering::Acquire));
        assert!(!main.cancel.load(Ordering::Acquire));
        drop(other);
        drop(main);
        assert!(ActiveJob::new(project, "test-secondary", "next".into(), false).is_ok());
    }
}
