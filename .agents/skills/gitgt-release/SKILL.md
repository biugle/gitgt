---
name: gitgt-release
description: Execute GitGT's existing release flow when the user explicitly requests release, 发版 or 发布版本. Prepare the version and bilingual notes, verify, commit only the release scope, tag and push to trigger the selected release workflow.
---

# GitGT release

An explicit request to release authorizes the necessary version preparation, scoped commit, new tag
and push. A question about releasing, future intent or a preflight request does not authorize those
mutations. Read root `AGENTS.md` and `docs/releases.md`; resolve paths from the repository root.

## Establish the release

Inspect branch, status and in-progress Git operations. Release from `main` only; stop and explain
recovery on another branch or during merge/rebase/cherry-pick/revert. Identify the requested changes
including new files and preserve unrelated work. If unrelated edits cannot be separated safely,
finish read-only preflight and request the necessary scope decision before staging.

Validate `origin` against `app.config.json.repository`; query/fetch remote branches and tags with
explicit ref arguments. Do not overwrite local tags. Check whether main is behind or diverged from
origin/main; stop with recovery instead of rebasing or rewriting someone else's work automatically.

The user's version wins. Otherwise use `app.config.json.version` when it is newer than the highest
published/local/remote semantic tag; if already released, propose the next patch and announce the
selected version. Validate with the existing version helpers. Refuse reuse/downgrade or an existing
target tag. Published tags are immutable.

## Prepare and verify

Use the local verification lifecycle and run `pnpm clean:local` immediately before commit/push.
Release verification and packaging use independent runners; keep signing secrets and packaging artifacts
within the release jobs.

Ensure the actual scope is described in both unreleased summaries, then run
`rtk proxy pnpm release:prepare <version>`. This existing script owns metadata synchronization;
it also validates the complete bilingual notes and reserves 512 characters for the release commit
before changing version files. Shorten either summary if that preflight fails. Do not copy Tide's
tag-stamping scheme or manually maintain additional version sources.

Follow [gitgt-release-check](../gitgt-release-check/SKILL.md). A UI pass is optional and requires
acceptance; do not wait for it to perform technical checks. If this session already completed the
full gate on identical source/config/dependencies, reuse that evidence; otherwise complete it once.
Fix local blockers. Never bypass hooks or source/signature gates. Missing credentials or external
runner failures stop the affected release step with a concrete recovery action.

## Commit, tag and push

Review the exact release diff and stage explicit paths or hunks belonging to this release. Do not
use `git add -A` to absorb unrelated edits. Use a concise subject describing the change. Skip an
empty commit. Confirm the release commit contains the tested source and the tree is clean; inspect
any new edits before proceeding. Do not amend other commits or use `--no-verify`.

Recheck the target tag remotely, create only `v<version>` on the tested commit, and push `main` and
that one tag atomically using explicit refspecs. Never use force, `--tags`, `--follow-tags`, move/delete
tags or create a GitHub Release manually. The selected workflow owns draft, all three target builds,
signature checks, publication and metadata archival. If the tag workflow fails before creating a
draft, a user-authorized manual dispatch on the fixed main workflow may start or resume that existing
unpublished tag after the same preflight. It builds the exact immutable tag commit and refuses
published versions; never move the tag to retry.

Verify remote main/tag commit identities and report the workflow link. Follow its completion when
requested; failures after publication must not delete or republish the immutable version. If a push
fails, retain the local commit/tag and report the exact retry refspec after checking remote state.
Do not claim an installer, signed upgrade or target GUI passed merely because CI built it.

Adapted from Tide's `tide-release` workflow at snapshot
`4a176088a498da05714e81bd75831644765f9a68`; scope handling, version preparation and CI ownership are GitGT-specific.
