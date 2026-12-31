//! Window-scoped cancellations, repository-scoped writes and bounded native reads.
use super::Request;
use parking_lot::Mutex;
use std::{
    collections::{HashMap, VecDeque},
    future::{poll_fn, Future},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, LazyLock, Weak,
    },
    task::{Poll, Waker},
    time::Instant,
};
use tauri::async_runtime::{spawn_blocking, Mutex as AsyncMutex};

type Key = (String, String);
const MAX_JOBS: usize = 16;

#[derive(PartialEq, Eq)]
enum Scope {
    Read,
    Archive,
    Account,
    Write(String),
}

impl Request {
    fn scope(&self) -> Result<Scope, String> {
        match self.operation.as_str() {
            "connect" | "disconnect" => Ok(Scope::Account),
            "zip" => Ok(Scope::Archive),
            "test" | "repositories" | "organizations" | "open" | "tokenPage" | "revealToken"
            | "repo" | "branches" | "tags" | "history" | "commit" | "compare" | "pulls"
            | "pull" | "changes" | "issue" | "issues" | "issueComments" | "blame" => {
                Ok(Scope::Read)
            }
            "createBranch" | "createTag" | "deleteBranch" | "deleteTag" | "createPull"
            | "merge" | "mergeBranch" | "close" | "reopen" | "approve" | "comment" => {
                let id = self
                    .params
                    .get("repo")
                    .and_then(|repo| repo["id"].as_str())
                    .filter(|id| !id.is_empty() && id.len() <= 128)
                    .ok_or("invalid")?;
                Ok(Scope::Write(format!("{}/{}", self.account.host, id)))
            }
            _ => Err("unsupported".into()),
        }
    }
}

#[derive(Default)]
struct Progress {
    waker: Option<Waker>,
    committed: bool,
}

pub(super) struct Job {
    scope: Scope,
    progress: Mutex<Progress>,
    pub cancelled: AtomicBool,
}

impl Job {
    pub fn is_read(&self) -> bool {
        self.scope == Scope::Read
    }

    fn cancel(&self) {
        let wake = {
            let mut progress = self.progress.lock();
            // Once submitted, an API write must run to a result or timeout.
            if progress.committed {
                return;
            }
            self.cancelled.store(true, Ordering::Release);
            progress.waker.take()
        };
        if let Some(waker) = wake {
            waker.wake();
        }
    }

    pub fn begin_effect(&self) -> Result<(), String> {
        let mut progress = self.progress.lock();
        if self.cancelled.load(Ordering::Acquire) {
            return Err("cancelled".into());
        }
        progress.committed = true;
        progress.waker = None;
        Ok(())
    }

    pub fn begin_api_write(&self) -> Result<(), String> {
        if !matches!(self.scope, Scope::Write(_)) {
            return Err("invalid".into());
        }
        self.begin_effect()
    }

    pub async fn read_credential<T: Send + 'static>(
        self: &Arc<Self>,
        keychain_entry: Option<String>,
        read: impl FnOnce(&Self) -> Result<T, String> + Send + 'static,
    ) -> Result<T, String> {
        // OS prompts cannot be interrupted by dropping the awaiting request.
        // Queue for the same entry before taking a worker. Hold the permit in
        // the blocking task until the OS returns, even if the caller has gone.
        let permit = if let Some(entry) = keychain_entry {
            let gate = JOBS.lock().keychain_gate(entry)?;
            Some(gate.lock_owned().await)
        } else {
            None
        };
        let job = self.clone();
        spawn_blocking(move || {
            let _permit = permit;
            if job.cancelled.load(Ordering::Acquire) {
                return Err("cancelled".into());
            }
            let value = read(&job)?;
            if job.cancelled.load(Ordering::Acquire) {
                return Err("cancelled".into());
            }
            Ok(value)
        })
        .await
        .map_err(|_| "failed")?
    }

    pub async fn run<T>(&self, task: impl Future<Output = Result<T, String>>) -> Result<T, String> {
        let mut task = std::pin::pin!(task);
        poll_fn(|context| {
            {
                let mut progress = self.progress.lock();
                if self.cancelled.load(Ordering::Acquire) {
                    return Poll::Ready(Err("cancelled".into()));
                }
                if !progress.committed {
                    progress.waker = Some(context.waker().clone());
                }
            }
            task.as_mut().poll(context)
        })
        .await
    }
}

#[derive(Default)]
struct Jobs {
    active: HashMap<Key, Arc<Job>>,
    early: VecDeque<(Key, Instant)>,
    keychain: HashMap<String, Weak<AsyncMutex<()>>>,
}

static JOBS: LazyLock<Mutex<Jobs>> = LazyLock::new(Mutex::default);

pub(super) struct Guard {
    key: Key,
    pub job: Arc<Job>,
}

impl Drop for Guard {
    fn drop(&mut self) {
        JOBS.lock().active.remove(&self.key);
        self.job.progress.lock().waker = None;
    }
}

impl Jobs {
    fn keychain_gate(&mut self, entry: String) -> Result<Arc<AsyncMutex<()>>, String> {
        if let Some(gate) = self.keychain.get(&entry).and_then(Weak::upgrade) {
            return Ok(gate);
        }
        // Bound even detached prompts for distinct accounts. Never cache a
        // password, a read result or a window in this registry.
        self.keychain.retain(|_, gate| gate.strong_count() > 0);
        if self.keychain.len() >= MAX_JOBS {
            return Err("busy".into());
        }
        let gate = Arc::new(AsyncMutex::new(()));
        self.keychain.insert(entry, Arc::downgrade(&gate));
        Ok(gate)
    }

    fn cancel(&mut self, key: Key) {
        if let Some(job) = self.active.get(&key) {
            job.cancel();
        } else if uuid::Uuid::parse_str(&key.1).is_ok() {
            if self.early.len() == 128 {
                self.early.pop_front();
            }
            self.early.push_back((key, Instant::now()));
        }
    }

    fn start(&mut self, key: Key, scope: Scope) -> Result<Arc<Job>, String> {
        self.early.retain(|(_, time)| time.elapsed().as_secs() < 30);
        if let Some(index) = self.early.iter().position(|(id, _)| *id == key) {
            self.early.remove(index);
            return Err("cancelled".into());
        }
        if self.active.len() >= MAX_JOBS || self.active.contains_key(&key) {
            return Err("busy".into());
        }
        let mut reads = 0;
        for ((owner, _), job) in &self.active {
            if job.scope == scope {
                if scope != Scope::Read {
                    return Err("busy".into());
                }
                if owner == &key.0 && !job.cancelled.load(Ordering::Acquire) {
                    reads += 1;
                }
            }
        }
        if reads >= 3 {
            return Err("busy".into());
        }
        let job = Arc::new(Job {
            scope,
            progress: Mutex::default(),
            cancelled: AtomicBool::new(false),
        });
        self.active.insert(key, job.clone());
        Ok(job)
    }
}

pub(super) fn register(owner: &str, req: &Request) -> Result<Guard, String> {
    uuid::Uuid::parse_str(&req.request_id).map_err(|_| "invalid")?;
    let key = (owner.into(), req.request_id.clone());
    let job = JOBS.lock().start(key.clone(), req.scope()?)?;
    Ok(Guard { key, job })
}

pub(super) fn cancel(owner: &str, id: String) {
    JOBS.lock().cancel((owner.into(), id));
}

pub(crate) fn cancel_owner(owner: Option<&str>) {
    let mut jobs = JOBS.lock();
    jobs.early
        .retain(|((window, _), _)| owner.is_some_and(|id| window != id));
    for ((window, _), job) in &jobs.active {
        if owner.is_none_or(|id| window == id) {
            job.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancelled_reads_wait_for_the_real_prompt_to_finish_without_sharing_its_result() {
        use std::{sync::mpsc, task::Context, time::Duration};
        use tauri::async_runtime::block_on;

        let entry = uuid::Uuid::new_v4().to_string();
        let reader = || {
            Jobs::default()
                .start(
                    ("window".into(), uuid::Uuid::new_v4().to_string()),
                    Scope::Read,
                )
                .unwrap()
        };
        let mut cx = Context::from_waker(Waker::noop());
        let (started, wait) = mpsc::channel();
        let (release, pending) = mpsc::channel();
        let first = reader();
        let mut work = Box::pin(
            first.run(first.read_credential(Some(entry.clone()), move |_| {
                started.send(()).unwrap();
                pending.recv_timeout(Duration::from_secs(10)).unwrap();
                Ok(1)
            })),
        );
        assert!(work.as_mut().poll(&mut cx).is_pending());
        wait.recv_timeout(Duration::from_secs(5)).unwrap();
        first.cancel();
        assert_eq!(
            work.as_mut().poll(&mut cx),
            Poll::Ready(Err("cancelled".into()))
        );
        drop(work);

        let (unexpected, calls) = mpsc::channel();
        for _ in 0..100 {
            let next = reader();
            let called = unexpected.clone();
            let mut retry = Box::pin(next.run(next.read_credential(
                Some(entry.clone()),
                move |_| {
                    called.send(()).unwrap();
                    Ok(())
                },
            )));
            assert!(retry.as_mut().poll(&mut cx).is_pending());
            next.cancel();
            assert_eq!(
                retry.as_mut().poll(&mut cx),
                Poll::Ready(Err("cancelled".into()))
            );
        }
        assert!(JOBS
            .lock()
            .keychain_gate(entry.clone())
            .unwrap()
            .try_lock()
            .is_err());
        for other in [None, Some(format!("{entry}-other"))] {
            assert_eq!(block_on(reader().read_credential(other, |_| Ok(2))), Ok(2));
        }
        release.send(()).unwrap();
        assert_eq!(
            block_on(reader().read_credential(Some(entry), |_| Ok(3))),
            Ok(3)
        );
        assert!(calls.try_recv().is_err());
    }

    #[test]
    fn blocked_keychain_entries_are_bounded_and_reusable() {
        let mut jobs = Jobs::default();
        let mut held: Vec<_> = (0..MAX_JOBS)
            .map(|i| jobs.keychain_gate(i.to_string()).unwrap())
            .collect();
        assert!(Arc::ptr_eq(
            &held[0],
            &jobs.keychain_gate("0".into()).unwrap()
        ));
        assert_eq!(jobs.keychain_gate("next".into()).unwrap_err(), "busy");
        held.pop();
        assert!(jobs.keychain_gate("next".into()).is_ok());
    }

    #[test]
    fn cancellation_is_bounded_isolated_and_stops_before_an_effect() {
        let mut jobs = Jobs::default();
        let key = |window: &str| (window.to_owned(), uuid::Uuid::new_v4().to_string());
        for _ in 0..200 {
            jobs.cancel(key("a"));
        }
        let id = key("a");
        jobs.cancel(id.clone());
        assert_eq!(jobs.early.len(), 128);
        assert_eq!(
            jobs.start(id.clone(), Scope::Read).err().as_deref(),
            Some("cancelled")
        );
        let a = jobs.start(id.clone(), Scope::Read).unwrap();
        let b = jobs.start(("b".into(), id.1.clone()), Scope::Read).unwrap();
        jobs.cancel(id);
        assert!(a.begin_effect().is_err());
        assert!(!b.cancelled.load(Ordering::Relaxed));
        assert!(b.begin_api_write().is_err());
        for _ in 0..3 {
            jobs.start(key("a"), Scope::Read).unwrap();
        }
        assert!(jobs.start(key("a"), Scope::Read).is_err());
        let id = key("c");
        let write = jobs
            .start(id.clone(), Scope::Write("host/1".into()))
            .unwrap();
        assert!(jobs.start(key("d"), Scope::Write("host/1".into())).is_err());
        assert!(jobs.start(key("d"), Scope::Write("host/2".into())).is_ok());
        write.begin_api_write().unwrap();
        jobs.cancel(id);
        assert!(!write.cancelled.load(Ordering::Relaxed));
    }
}
