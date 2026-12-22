#!/usr/bin/env python3
"""Prepare an isolated local-only fixture; never write to the source repository."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def git(root, *arguments):
    return subprocess.check_output(
        ["git", "-C", str(root), *arguments],
        env=dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0"),
        stderr=subprocess.PIPE,
    )


def git_bare(root, *arguments):
    """Address an owned bare repository explicitly without weakening Git trust settings."""
    return subprocess.check_output(
        ["git", "--git-dir", str(root), *arguments],
        env=dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0"),
        stderr=subprocess.PIPE,
    )


def digest_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def snapshot(root):
    status = git(root, "status", "--porcelain=v1", "-z")
    modified = set(git(root, "diff", "--name-only", "-z", "HEAD").decode().split("\0"))
    modified.update(git(root, "ls-files", "--others", "--exclude-standard", "-z").decode().split("\0"))
    modified.discard("")
    index = Path(git(root, "rev-parse", "--git-path", "index").decode().strip())
    if not index.is_absolute():
        index = root / index
    refs = git(root, "for-each-ref", "--format=%(refname) %(objectname)")
    return {
        "source": str(root),
        "head": git(root, "rev-parse", "HEAD").decode().strip(),
        "branch": git(root, "branch", "--show-current").decode().strip(),
        "refsSha256": hashlib.sha256(refs).hexdigest(),
        "statusSha256": hashlib.sha256(status).hexdigest(),
        "indexSha256": digest_file(index),
        "files": {name: digest_file(root / name) for name in sorted(modified) if (root / name).is_file()},
        "refCount": len(refs.splitlines()),
        "tagCount": len(git(root, "tag", "--list").splitlines()),
    }, refs, index, modified


def prepare(source, scratch):
    source = source.resolve(strict=True)
    before, refs, source_index, modified = snapshot(source)
    if scratch.is_symlink():
        raise ValueError("Acceptance scratch directory must not be a symlink")
    scratch.mkdir(parents=True, exist_ok=True)
    base = Path(tempfile.mkdtemp(prefix="gitgt-ds-web-acceptance-", dir=scratch.resolve()))
    origin = base / "origin.git"
    repository = base / "repository"
    try:
        subprocess.run(
            ["git", "-c", "protocol.file.allow=always", "clone", "--mirror", "--no-hardlinks", str(source), str(origin)],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env=dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0"),
        )
        git_bare(origin, "remote", "remove", "origin")
        (origin / "gitgt-acceptance-no-hooks").mkdir()
        git_bare(origin, "config", "--local", "core.hooksPath", str(origin / "gitgt-acceptance-no-hooks"))
        git_bare(origin, "config", "--local", "protocol.allow", "never")
        git_bare(origin, "config", "--local", "protocol.file.allow", "always")
        repository.mkdir()
        if sys.platform == "darwin":
            subprocess.run(["cp", "-cR", str(origin), str(repository / ".git")], check=True)
        else:
            shutil.copytree(origin, repository / ".git", symlinks=True)
        for key, value in [
            ("core.bare", "false"),
            ("remote.origin.url", str(origin)), ("remote.origin.pushurl", str(origin)),
            ("remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"),
            ("protocol.allow", "never"), ("protocol.file.allow", "always"),
            ("user.name", "GitGT acceptance"), ("user.email", "acceptance@example.invalid"),
            ("commit.gpgsign", "false"), ("tag.gpgsign", "false"),
            ("core.hooksPath", ".git/gitgt-acceptance-no-hooks"), ("core.autocrlf", "false"),
            ("gc.auto", "0"), ("maintenance.auto", "false"),
            ("submodule.recurse", "false"), ("gitgt.checkSubmodules", "false"),
        ]:
            git(repository, "config", "--local", key, value)
        (repository / ".git/gitgt-acceptance-no-hooks").mkdir(exist_ok=True)
        git(repository, "reset", "--hard", "HEAD")
        for row in refs.decode().splitlines():
            name, oid = row.split()
            if name.startswith("refs/remotes/"):
                git(repository, "update-ref", name, oid)
        shutil.copy2(source_index, repository / ".git/index")
        for name in modified:
            original = source / name
            target = repository / name
            if original.is_file():
                if not original.resolve().is_relative_to(source):
                    raise ValueError("Modified symlink escapes the source repository")
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(original, target)
            elif not original.exists() and target.is_file():
                target.unlink()
        after, _, _, _ = snapshot(source)
        if before != after:
            raise RuntimeError("The source changed while preparing the fixture; no source restoration was attempted")
        (base / "source-before.json").write_text(json.dumps(before, indent=2))
        (base / "source-after.json").write_text(json.dumps(after, indent=2))
        (base / "refs.tsv").write_bytes(refs)
        manifest = {"root": str(base), "repository": str(repository), "origin": str(origin),
                    "head": before["head"], "branch": before["branch"],
                    "tags": before["tagCount"], "refs": before["refCount"],
                    "modifiedFiles": sorted(before["files"])}
        (base / "manifest.json").write_text(json.dumps(manifest, indent=2))
        print(json.dumps(manifest, indent=2))
        return base
    except BaseException:
        shutil.rmtree(base)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--scratch", type=Path, default=Path(__file__).resolve().parents[1] / ".local-acceptance")
    options = parser.parse_args()
    prepare(options.source, options.scratch)
