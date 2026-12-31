//! Isolated repositories only; never writes the user's global configuration.
use std::{
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
pub struct TestRepo {
    pub root: PathBuf,
}
impl TestRepo {
    fn isolated(prefix: &str) -> Self {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "{prefix}-{}-{stamp}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&root).unwrap();
        Self {
            root: crate::paths::canon(&root).unwrap(),
        }
    }
    // Never rely on the receiving repository accepting writes to a checked out branch.
    pub fn bare_remote() -> Self {
        let repo = Self::isolated("gitgt 远端");
        repo.git(&["init", "--bare", "-q", "-b", "main"]);
        repo
    }
    pub fn new() -> Self {
        let repo = Self::isolated("gitgt-git-extension");
        repo.git(&["init", "-q", "-b", "main"]);
        for (key, value) in [
            ("user.name", "GitGT tests"),
            ("user.email", "tests@example.invalid"),
            ("core.autocrlf", "false"),
            ("core.ignorecase", "false"),
            ("core.hooksPath", ".git/no-hooks"),
            ("commit.gpgsign", "false"),
            ("tag.gpgsign", "false"),
        ] {
            repo.git(&["config", "--local", key, value]);
        }
        repo
    }
    pub fn path(&self) -> &str {
        self.root.to_str().unwrap()
    }
    pub fn git(&self, args: &[&str]) -> String {
        let (ok, text) = super::git::run_text(self.path(), args).unwrap();
        assert!(ok, "git {args:?}: {text}");
        text
    }
    // Git 2.51+ rejects creating overlapping remote names with "remote add".
    // Older repositories still contain the same URL and fetch configuration.
    pub fn configure_legacy_remote(&self, name: &str, url: &str) {
        self.git(&["config", "--local", &format!("remote.{name}.url"), url]);
        self.git(&[
            "config",
            "--local",
            &format!("remote.{name}.fetch"),
            &format!("+refs/heads/*:refs/remotes/{name}/*"),
        ]);
    }
    pub fn write(&self, name: &str, data: &str) {
        std::fs::write(self.root.join(name), data).unwrap();
    }
    pub fn commit(&self, message: &str) -> String {
        self.git(&["add", "-A"]);
        self.git(&["commit", "-qm", message]);
        self.git(&["rev-parse", "HEAD"]).trim().into()
    }
}
impl Drop for TestRepo {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}
