#!/usr/bin/env python3
"""Create disposable, local-only history and Worktree fixtures. Print the new temp directory."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


def history_stream():
    """Fixed timestamps, author and file bytes keep the same SHA targets on both desktops."""
    records = []

    def commit(mark, message, parent, path="sequence.txt", branch="main", others=()):
        content = f"fixture {mark}"
        records.extend([
            f"commit refs/heads/{branch}",
            f"mark :{mark}",
            f"committer Graph Fixture <fixture@example.invalid> {1600000000 + mark * 600} +0000",
            f"data {len(message)}",
            message,
        ])
        if parent:
            records.append(f"from :{parent}")
        records.extend(f"merge :{other}" for other in others)
        records.extend([f"M 100644 inline {path}", f"data {len(content)}", content, ""])

    for index in range(1, 1001):
        commit(index, f"Graph sample {index:04d}", index - 1)
    for index in range(1001, 1025):
        lane = f"{index - 1000:02d}"
        commit(index, f"Fan {lane}", 1000, f"lanes/{index}.txt", f"lane/{lane}")
    commit(1025, "24 lanes converge", 1001, others=range(1002, 1025))
    commit(1026, "Deep target", 765, "reference.txt", "deep-branch")
    commit(1027, "Worktree tip", 869, "worktree.txt", "linked")
    commit(1028, "Main showcase", 1025, "current.txt")
    return ("\n".join(records) + "\n").encode("ascii")


def populate(root):
    hooks = root / "no-hooks"
    hooks.mkdir()
    # Do not inherit GIT_DIR, alternate indexes, URL rewrites, templates or hooks.
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("GIT_")}
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, GIT_DEFAULT_HASH="sha1",
               GIT_ALLOW_PROTOCOL="file", GIT_TERMINAL_PROMPT="0", GIT_TEMPLATE_DIR=str(hooks))

    def git(directory, *args, data=b""):
        process = subprocess.run(
            ["git", "-C", str(directory), *args],
            input=data, env=env, check=True, stdout=subprocess.PIPE, timeout=30,
        )
        return process.stdout.decode("utf-8").strip()

    def configure(repo):
        for key, value in [
            ("user.name", "Graph Fixture"), ("user.email", "fixture@example.invalid"),
            ("commit.gpgsign", "false"), ("tag.gpgsign", "false"), ("core.hooksPath", str(hooks)),
            ("protocol.allow", "never"), ("protocol.file.allow", "always"),
            ("maintenance.auto", "false"), ("gc.auto", "0"), ("core.autocrlf", "false"),
        ]:
            git(repo, "config", "--local", key, value)

    source = root / "source"
    for repo in (source, root / "empty"):
        repo.mkdir()
        git(repo, "init", "-q", "-b", "main")
        configure(repo)
    git(source, "fast-import", "--quiet", "--date-format=raw", data=history_stream())
    git(source, "read-tree", "-m", "-u", "HEAD")
    git(source, "tag", "deep-target", "deep-branch~200")
    for name in ("origin.git", "alternate.git"):
        git(root, "clone", "-q", "--bare", "--no-hardlinks", str(source), name)
        git(root, "--git-dir", name, "remote", "remove", "origin")
        git(root, "--git-dir", name, "config", "core.hooksPath", str(hooks))
    for name in ("history", "secondary", "shallow"):
        extra = ["--depth", "3"] if name == "shallow" else []
        git(root, "clone", "-q", "--no-hardlinks", *extra, (root / "origin.git").as_uri(), name)
        configure(root / name)
    history = root / "history"
    git(history, "remote", "add", "alternate", str(root / "alternate.git"))
    git(history, "fetch", "-q", "alternate")
    for branch in ("deep-branch", "linked"):
        git(history, "branch", branch, f"origin/{branch}")
    git(history, "worktree", "add", "-q", str(root / "linked"), "linked")
    git(history, "worktree", "add", "-q", "--detach", str(root / "detached"), "main~310")
    (root / "linked/worktree.txt").write_bytes(b"dirty copy\n")
    (root / "linked/untracked.txt").write_bytes(b"draft sample\n")

    # Only source has the high ref count required by the opt-in acceptance tests.
    commits = git(source, "rev-list", "main").splitlines()
    updates = [
        f"create refs/{prefix}{n:04d} {commits[n % len(commits)]}"
        for prefix, count in (("tags/v", 2000), ("heads/b/", 3000))
        for n in range(count)
    ]
    git(source, "update-ref", "--stdin", data=("\n".join(updates) + "\n").encode("ascii"))
    git(source, "pack-refs", "--all")
    rows = git(history, "log", "--date-order", "--all", "--format=%H %P")
    status = {name: git(root / name, "status", "--porcelain")
              for name in ("history", "linked", "detached", "secondary", "empty")}
    targets = {name: git(history, "rev-parse", name)
               for name in ("main", "linked", "deep-branch", "deep-target", "main~310", "main~1")}
    manifest = {
        "source_ref_count": len(git(source, "for-each-ref", "--format=%(refname)").splitlines()),
        "source_tag_count": len(git(source, "tag", "-l").splitlines()),
        "gui_history_count": len(rows.splitlines()),
        "history_digest": hashlib.sha256(rows.encode()).hexdigest(),
        "gui_targets": targets,
        "worktree_status": status,
    }
    if (manifest["source_ref_count"] != 5028 or manifest["source_tag_count"] != 2001
            or manifest["gui_history_count"] != 1028
            or len(git(history, "log", "-1", "--pretty=%P", "main~1").split()) != 24
            or git(source, "status", "--porcelain")
            or [name for name, changes in status.items() if changes] != ["linked"]
            or git(root / "shallow", "rev-parse", "--is-shallow-repository") != "true"):
        raise RuntimeError("Unexpected synthetic Git history or worktree state")
    (root / "gui-fixture.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


if __name__ == "__main__":
    destination = Path(tempfile.mkdtemp(prefix="gitgt-graph-regression-")).resolve()
    try:
        populate(destination)
    except BaseException:
        shutil.rmtree(destination)
        raise
    print(destination)
