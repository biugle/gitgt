# Git regression workflow

Native tests create disposable repositories and verify actual Git objects, index entries, working files
and process cleanup. They never use a user repository as a mutation target or push to a real remote.
The complete local source gate runs `pnpm verify:local`; actual OS windows, installers and signed upgrades are
separate acceptance checks. Current results and their limits are in [verification](../docs/verification.md).

## Optional large-history regression

[git-acceptance-prepare.py](../scripts/git-acceptance-prepare.py) creates an independent local bare mirror
and test worktree. It preserves selected source history, refs, index and changed files, restricts writes
to an owned local file remote, disables inherited hooks and compares the source before/after preparation.
Only explicitly requested source paths are read. Test fixtures are removed by their owning cases.
The tool prints the fixture root under `.local-acceptance/` by default. Run `pnpm clean:local` immediately
after the optional cases finish to remove that fixture and temporary scripts/captures. Prepare fixtures
after the acceptance session starts. If an explicit `--scratch` outside the project is used, remove
that owned fixture root after testing.

```sh
rtk proxy python3 scripts/git-acceptance-prepare.py /absolute/path/to/repository
rtk proxy env GITGT_ACCEPTANCE_ROOT=/path/printed/by/the/prepare/tool pnpm test:rust -- ds_web_ --ignored --test-threads=1
```

The five legacy `ds_web_*` test names are stable developer selectors, not product identifiers. They
require a large fixture with at least 5000 refs and 1900 tags, and remain ignored in the normal gate.
Use an authorized repository or a synthetic fixture that meets those conditions. Individual cases
exercise bounded history/tag pages, staging/selected lines, commits and stash, branch/tag mutations,
rebase/recovery, conflicts, worktrees, cancellation and resource limits.

The branch-filter case reads the prepared fixture's actual current branch. Recovery and worktree
cases commit their own small baseline text file inside each disposable copy; they require no
source-project filename or initial branch name. A synthetic 1000-commit / 5002-ref / 2001-tag fixture
passed all five cases with its prepared branch named `main`. These explicitly enabled cases remain
separate from the ordinary native gate and do not change production Git behavior.

Record the exact test counts, Git state and environment. Private source paths, branch names, file lists,
object fingerprints and original desktop captures belong in ignored local acceptance artifacts;
publish only Demo images and non-sensitive aggregate results. Never reset the source to an old baseline
or treat a concurrent user edit as a test failure to repair.
