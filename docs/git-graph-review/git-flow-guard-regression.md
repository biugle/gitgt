# Git-flow guard messages | 2026-12-15

Git-flow correctly refused unsafe actions, but four parameterless error codes fell through to
`common.unknownError`. The patch supplies all four messages in en, zh-CN, zh-TW, ja, ko, ru, fr and es.
Only eight catalogs, their regression test, `docs/git.md` and `changes/unreleased.md` changed
(11 files, +71/-0). No Git command, file guard, IPC payload, persistence or timeout changed.

## Native causes

All line references below are in `src-tauri/src/commands/git_flow.rs` on the tested snapshot.

- `git.operationActive` (134): `clean` sees an active operation before initialize, start or finish/resume.
- `git.dirtyWorktree` (141): the same guard sees staged, unstaged, untracked or conflicting files.
- `git.tagExists` (325, 378): a requested tag exists before creating a plan, or the existing tag
  resolves to a different commit when applying the plan. A matching tag during resume is not an error.
- `fs.symlinkUnsupported` (149): `plan_path` refuses a symbolic link at `gitgt-flow.json`, including
  during an information read. This shared message asks users to check the path and file type; it does
  not assert that every caller found a link or suggest bypassing the guard.

`AppError::c` in `src-tauri/src/error.rs` supplies no parameters. In `src/features/git/`,
`components/GitFlowDialog.tsx` reports read errors directly and writes through `store/git.ts`'s
`branchMutation`. Both reach `lib/gitErrors.ts` → `lib/ipc.ts`'s `errorText`. The existing
`operationInProgress` message requires an operation name; merge/pull messages describe different actions.

## Checks and limits

- Source: 12/12 direct static error codes in Git-flow have parameter-free text in each locale.
- Isolated React probe: real wizard, mutation handler and error dialog; simulated IPC, confirmation
  and refresh. All 32 language/error cases showed the generic error before and the correct text after.
  The probe also checked English fallback, language loading and that extra native data stays hidden.
- Vitest: 2/2 original-behavior probes, then 15/15 patched checks (13 repository tests plus two
  temporary probes). The probe is not in the patch. Run the four repository suites under
  `src/features/git/`: `i18n/catalogs.test.ts`, `i18n/literal-keys.test.ts`,
  `components/GitOptionalTools.test.tsx` and `components/GitErrorDialog.test.tsx`.
- The i18n check passed (5 catalog groups, 8 languages, 1,137 source entries); Prettier passed on
  all 11 files. These checks do not replace native OS acceptance or full release checks.

## SHA-256 evidence

The original and replayed snapshots each matched all 627 listed source files. These hashes identify
the tested artifact and its manifests, not a future commit or any separately added evidence files.

```text
73ddea29bf364d247a2c3d8c42a9f901c9a1d8c49c5e8421572db4e6a6045314  F-timeout-627.sha256
73a573751427bd2e1447a8924af06262170f68caa4959dd081b11b362da6ea8a  git-flow-guards.patch
1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6  F-flow-627.sha256
fd2693a256f6a0150792a22ef05882b970b8001178accc09af1385f109c04e1b  flow-changed-11.sha256
```
