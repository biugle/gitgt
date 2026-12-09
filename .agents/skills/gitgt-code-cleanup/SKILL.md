---
name: gitgt-code-cleanup
description: Analyze unused GitGT files, dependencies and exports with Knip, and perform proven behavior-preserving cleanup when the user requests it or authorizes a full Knip/release pass.
---

# GitGT code cleanup

Read root `AGENTS.md`, `docs/architecture.md`, `docs/code-standards.md` and the affected domain.
Use repository-relative paths from the root, independently of this skill's synchronized location.
Start with the user's scope and current diff. A report-only request is read-only. An explicitly
authorized Knip pass (including a release flow) also authorizes behavior-preserving cleanup when
call-site and contract evidence clearly proves a finding is unused. Ask only when ownership, compatibility,
runtime reachability or intended behavior cannot be determined.

Run `rtk proxy pnpm report:unused` for an advisory report or
`rtk proxy pnpm check:unused` for a strict unused-code gate. Knip covers JS/TS source, tooling and
dependencies. It does not prove Rust reachability or the safety of deleting native IPC handlers.

For each candidate, inspect actual callers, dynamic imports, locale registries, workflow invocations,
Vite/public HTML entries, Tauri command registration, JSON included by Rust and migration contracts.
Use `rtk rg` and focused reads. A finding alone is not proof; preserve future preferences, compatibility
aliases, licenses and source records required by the product. Remove a candidate autonomously only when
the evidence is clear and the change preserves observable behavior and project contracts.

Do not run Knip `--fix` or `--allow-remove-files`. Remove confirmed dead code manually at its owner,
including imports/tests/docs that became obsolete. Preserve observable behavior and bounded reads.
Do not add blanket ignores, mark every source file as an entry or increase budgets to obtain green.
Document any necessary narrow exclusion in `docs/ai-workflow.md` with its real caller.

After edits, run focused checks and the unused report again. Complete `rtk proxy pnpm verify` when
requested or required for the release flow. Report removals, retained candidates with their reasons,
checks and remaining findings. Update the owning docs and unreleased summaries.
