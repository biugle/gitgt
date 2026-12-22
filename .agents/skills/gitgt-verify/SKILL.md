---
name: gitgt-verify
description: Complete GitGT's source gate when the user asks to verify, check, 校验 or 验证, or as part of an authorized release. Fix local failures without weakening contracts and report unrun target-environment acceptance.
---

# GitGT verification

Read root `AGENTS.md`, `docs/code-standards.md` and `docs/verification.md`. Resolve all project paths
from the repository root. Inspect status and the current task diff, preserving unrelated edits.

Run `rtk proxy pnpm verify:local` sequentially. It cleans local acceptance outputs and verified Dev
installations before and after the unchanged `pnpm verify` source gate. `package.json` is the command source: this gate includes
formatting, TypeScript, frontend/script tests, runtime/workflow contracts, Rust format/check/tests,
desktop build/budget and website build/budget. A complete request must not be reported passed after
only a partial gate. AI-specific checks and Knip are local opt-in commands; they are not part of
`check`, `verify` or Actions.

Fix root causes within scope; never weaken checks, remove meaningful tests or broaden ignored paths.
Rerun the failed stage after fixing it. Complete the remaining stages and rerun earlier stages only
when the fix affects them. Do not run Rust and TypeScript gates concurrently or repeatedly rerun an
unchanged successful gate. Stop and report external blockers such as unavailable target dependencies.

When the user requests AI-rule/unused-code checks, also run `rtk proxy pnpm check:ai` locally.
Knip findings are advisory candidates; report their count and category. A successful report with
findings is not a claim of zero unused code. Knip execution/configuration errors are failures.

Browser/native GUI, installers, target OS acceptance and signed two-version upgrades are separate.
Run them only within the user's requested scope and actual environment. Update verification records
with what was really exercised; never copy reference-project or earlier-version results as current proof.
Verification does not authorize version bumps, commits, tags, pushes, publication or app installation.

The staged verification approach is adapted from Tide's `release-verify` workflow at snapshot
`4a176088a498da05714e81bd75831644765f9a68`; GitGT's existing full gate remains authoritative.
