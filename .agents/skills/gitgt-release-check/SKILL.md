---
name: gitgt-release-check
description: Perform GitGT release preflight when the user requests 发布前检查, release check or packaging readiness, and as part of an authorized release. Check version, notes and release contracts, then complete source verification.
---

# GitGT release preflight

Read root `AGENTS.md`, `docs/releases.md` and `docs/ai-workflow.md`. Resolve paths from the repository
root. This preflight does not commit, tag, push or publish, and does not run `release:prepare` merely
to inspect readiness. Product versions remain owned by `app.config.json`.

Inspect branch, status, staged/unstaged/new files, in-progress Git operations, product metadata and
local semantic tags. A dirty tree is reviewable: identify the current task's changes and unrelated
edits rather than requiring a commit just to run checks. Final tagging requires a clean tested commit.
When version is unnamed, inspect the configured version; report whether it is valid and newer than
known release tags. Do not silently change it or pretend local tags establish remote state.

Compare the feature changes since the previous release against `README.md`, `README.en.md`,
`docs/spec.md`, the affected domain documents and all eight `site/src/messages/` catalogs.
Check entry points, defaults, required setup and limitations against the implementation. Fix missing
or stale product descriptions before tagging and verify the site build and language checks.

Review both `changes/unreleased.md` and `changes/unreleased.zh.md` against the actual change range.
Require meaningful Chinese and English notes, correct product/repository/updater metadata, and the
existing tag-only macOS/Windows/Linux draft, signature and public-metadata workflow. Do not print signing secrets
or require private signing material for local source verification.

On an explicit local preflight/release request, run `rtk proxy pnpm check:ai`, then complete
[source verification](../gitgt-verify/SKILL.md) once. Reuse unchanged successful results from the
current session. AI consistency and Knip are not included in Actions, `check` or `verify`.
Existing unused candidates are reported, not automatically removed. Installer and signed-upgrade
acceptance need the actual targets. Merely mentioning a possible release starts no checks.

If the user has expressed release intent and the current work touches visible UI, offer one scoped
UI review before final publication: name the affected surface and explain that it checks consistency
and copy. Do not start it until accepted. Continue independent technical preflight while awaiting an
answer. Declining or not requesting the optional pass does not block technical readiness. If already
accepted, declined or completed in this session, preserve that decision and do not ask again.

Report source results, version/notes readiness, unused candidates and remaining OS/signing acceptance.
When the user authorizes release, continue with [gitgt-release](../gitgt-release/SKILL.md).

Adapted from Tide's `release-check` workflow at snapshot
`4a176088a498da05714e81bd75831644765f9a68`; its commands and version authority were replaced for GitGT.
