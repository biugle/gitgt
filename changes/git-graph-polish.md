# Git graph polish: replay and evidence

For the current delivery decision and unrun checks, see the [review index](../docs/git-graph-review/README.md).

**2026-12-14 · Historical checkpoint, not accepted at the time.** [Execution spec](../docs/git-graph-geometry-polish-spec.md) §6–8.
Only a result tied to its fixture and target counts. A source or browser check cannot clear a desktop
row. Windows x64 is unavailable (confirmed by the user); no commit or push until all applicable rows,
including visual and performance gates, pass. Installer, publication and signed two-version upgrade:
**不适用** to this source change. Never mutate a real repository for acceptance.

- B01 **通过** · Clean tracked `main`; `git pull --ff-only origin main` advanced
  `6e6ccf9` → `c27886ff8180c1e85006a567b66aeec6dd0991af`; `git pull --rebase origin main`
  then reported up to date before edits. Existing untracked IDE files excluded.
  Host: macOS 27.2.1 arm64, SDK 27.2, Git 2.54.0 (Apple), Node 24.22.3, Corepack pnpm 10.20.0,
  RTK 1.3.0, isolated Rust 1.100.1. Tooling hashes were checked against the RTK release
  and Rust manifest (including arm64 and x86_64 standard libraries). When the Cargo index
  stalled, 523 archives were checked against the existing Cargo.lock SHA-256 values and used
  from an external directory. No lockfile change or global install. Having both standard libraries
  does not certify Universal behavior or Windows.
- B02 **失败 → 通过** · Prettier found three table-alignment lines in the execution spec.
  After whitespace-only repair, scoped Prettier and `git diff --ignore-all-space --exit-code`
  on the spec passed. No scope change.

- B03 **通过** (baseline sync only). V1 and V2 target B01. The V2 task-only patch SHA-256 is
  `8dca24cbe94845a75e12c6c5f9a375b3ca375d0687fbcb2e56562c27bd4c4564`.
  Remote main advanced during review. Fast-forwarded to
  `accdd6282d6dfa4657c636092c646249b58db07f`; upstream already had the B02 alignment.
  Integrated the unrelated release paragraph in `docs/spec.md`. Upstream changed workflow
  policy, script tests and docs, not app sources, Rust, lockfiles, package or asset budgets.
  Recheck the updated tree; do **not** apply a B01 checkpoint patch on top of B03.

## Replay order

Use a fresh, isolated Dev profile on each OS. Record versions, revision plus any worktree diff,
and the exact start/end state. Keep only aggregates in this file; no private captures or user data.
Use the same fixture on both hosts and for baseline and candidate. Start a fresh copy before each
destructive scenario. Run commands sequentially at repository root; do not overlap Rust and TS gates.
The local AI review is opt-in, **not** a new dependency of ordinary verification.

```sh
# macOS shell. For the second platform use the Windows section instead.
set -e
fixture=$(rtk proxy python3 scripts/git-graph-regression-fixture.py) || exit 1
rtk proxy python3 scripts/git-acceptance-prepare.py "$fixture/source"
# Set GITGT_ACCEPTANCE_ROOT to the absolute "root" printed above, not the source or GUI clone.
rtk proxy env GITGT_ACCEPTANCE_ROOT="/replace/with/printed/root" cargo test --manifest-path src-tauri/Cargo.toml ds_web_ -- --ignored --test-threads=1
# Unix only, with gpg and gpgconf available:
rtk proxy cargo test --manifest-path src-tauri/Cargo.toml openpgp_commit_and_key_metadata_use_only_an_isolated_keyring -- --ignored --test-threads=1
# Once per accepted input, not in addition to checks these already include:
rtk proxy pnpm check:ai
rtk proxy pnpm verify
rtk proxy pnpm app:dev
```

On Windows use x64 Native Tools (MSVC + Windows SDK), WebView2, the pinned pnpm and a
supported Node. Check `cp.exe` on the test process PATH: the five opt-ins invoke `cp -R` outside
macOS. Follow the [Windows checklist](../docs/windows-performance-checklist.md); never substitute
a cross-build or CI. `app:dev` launches the desktop, not the website.

F01 builds a 1,000-commit chain, 24 children joined at one node, an extra tip and two deep
branches. The generator writes `gui-fixture.json`. Verify 1,028 commits, 5,028 refs and 2,001
tags on `source`; the high-count refs are added **after** cloning. Compare the prepared
`source-before.json` and `source-after.json`, HEAD and status. Check the first 600 rows in N01 before accepting
[the native outputs](git-acceptance.md). The GUI uses `history` (two local bare remotes),
`linked` (dirty attached), `detached` (clean), `secondary`, `shallow` and `empty`.
Compare the ordered SHA/parent list with `git log --date-order --all --format="%H %P"`
in the GUI clone. Use the manifest's `main`, `deep-branch`, `deep-target`, `linked`
and `main~310` as expected jump targets, not a row number or text match.

On macOS a second generation, including invalid inherited Git directory and protocol overrides,
produced the same manifest and 5,028 refs. Strip whitespace from both ends of the
complete Git output before hashing the UTF-8 bytes (including the root row’s trailing
space in the strip, but leaving intermediate rows intact). The history SHA-256 is
`aca22feeadaac66092672458832f2fb263b97e701e583a4aeaf706d05b49eb95`.
Synthetic targets: main `09b10811`, octopus `0e7fd338`, linked `159db5ac`, detached
`6edbed28`, deep branch `096d2de3`, tag `bb7a04ed`. Using `--branches --tags --remotes`
in `history`, the expected newest/oldest 1-based positions are main 1/1028, octopus 4/1025,
tag 463/566 and detached 336/693. Exclude the marker. Row one changes `current.txt`
(`+fixture 1028`).

### Windows x64: replay without a pushed branch

Start a fresh **x64 Developer PowerShell**, with Git for Windows (including `cp.exe` for
the opt-ins), WebView2, Rust MSVC, Python 3, RTK, Node and Corepack. Use a short disposable
path on a host with no existing GitGT Dev profile. First verify the task-only patch digest
against the independently supplied SHA-256 and review its file list. The patch must include
the four new files below; a regular tracked-only diff is incomplete. Never apply it over a
developer worktree. No download, push, global config change or installation of an app is required
to transport this change.

```powershell
# Replace the two input paths. Stop on every nonzero external exit.
$source = 'C:\input\gitgt'  # local clone already containing the baseline
$patch = 'C:\input\gitgt-polish.patch'
$base = 'accdd6282d6dfa4657c636092c646249b58db07f'
$qa = Join-Path $env:TEMP ("gitgt-qa-" + [guid]::NewGuid().ToString('N'))
Get-FileHash -Algorithm SHA256 $patch
rtk proxy git apply --stat $patch
rtk proxy git -c core.autocrlf=false clone --no-local --no-checkout $source $qa
if ($LASTEXITCODE) { throw "Clone failed" }
Set-Location -LiteralPath $qa
rtk proxy git -c core.autocrlf=false switch --detach $base
if ($LASTEXITCODE) { throw "Baseline unavailable" }
rtk proxy git apply --check $patch
if ($LASTEXITCODE) { throw "Patch does not match baseline" }
rtk proxy git apply $patch
if ($LASTEXITCODE) { throw "Cannot apply patch" }
rtk proxy git diff --check
rtk proxy git status --short --untracked-files=all
```

Check all files against the supplied manifest before building. For paired P01 use a second clean
disposable clone at the same base without applying the patch. Build both with the locked dependencies
and identical environment. Run from the patched repo, not a packaged installer:

```powershell
rtk proxy node --version
rtk proxy corepack pnpm --version
rtk proxy rustc -Vv
rtk proxy git --version
Get-Command cp.exe,link.exe,rc.exe
rtk proxy corepack pnpm install --frozen-lockfile
$fixture = rtk proxy python scripts/git-graph-regression-fixture.py
if ($LASTEXITCODE) { throw "Fixture failed" }
$record = rtk proxy python scripts/git-acceptance-prepare.py (Join-Path $fixture source)
if ($LASTEXITCODE) { throw "Preparation failed" }
$env:GITGT_ACCEPTANCE_ROOT = ($record | ConvertFrom-Json).root
rtk proxy cargo test --manifest-path src-tauri/Cargo.toml ds_web_ -- --ignored --test-threads=1
if ($LASTEXITCODE) { throw "Opt-in regression failed" }
rtk proxy corepack pnpm app:dev
```

Observe G01–G15 and M01–M20, F11/restore and taskbar activation, native menus, keyboard,
DPI, locale, system mode, long paths and the process tree through close. Use separate clean
fixtures for mutation runs. Do not repeat an unchanged successful AI/source gate solely to launch
a second host. Record any required target-specific gate separately.

### Files under review

- Navigation: `src/features/git/components/GitGraphView.tsx` and new
  `GitGraphNavigation.test.tsx`. Geometry: `src/features/git/lib/gitGraphLayout.ts`,
  new `gitGraphGeometry.test.ts` and `src/features/git/components/GitGraphView.test.tsx`.
- Color and paint: `src/theme/graphPalette.ts`, `src/theme/palettes.ts`, `src/styles.css`,
  `src/features/git/git.css`, `gitGraphColors.test.ts` and `GitRefBadges.test.tsx` under their
  graph owners. Preserve the same geometry when comparing light and dark palettes.
- Local tooling: root `.gitignore` excludes `/.idea/` without changing existing local files.
- Build gate: `package.json` and `scripts/build-profile.test.mjs`.
- Regression: new `scripts/git-graph-regression-fixture.py` and `changes/git-graph-polish.md`;
  `docs/verification.md`. Contracts and notes: `DESIGN.md`, `site/DESIGN.md`, `docs/spec.md`,
  `docs/git.md`, `docs/git-graph.md`, `docs/performance.md`,
  `changes/unreleased.md`, `changes/unreleased.zh.md`.

## Coverage ledger

Each row is one replay group. Apply applicable empty, loading, disabled, success, cancel, failure,
conflict, recovery and close/switch states. For writes check the actual index, files, refs and
persisted preferences after refresh or restart. Recheck destructive confirmation before **and**
after cancellation. Record build, action, observed terminal state and evidence ID for each pass.
A mixed or incomplete group cannot be marked passed. **未运行** in G/M means the full native
flow is outstanding even if its unit, component or Git test ran.

### Fixture and explicit opt-ins

| ID  | Owner             | Required evidence                                                                                                                                        | Mac  | Win x64 |
| :-- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :--- | :------ |
| F01 | Fixture + prepare | 1028 commits/5028 refs/2001 tags, no user data or network, 24-way octopus, two remotes and two linked worktrees; compare source manifest, SHA and status | 通过 | 未运行  |
| N01 | git_acceptance.rs | graph pages 0/200/400 600 unique, current+branch, lightweight 100, SHA search, tags 200                                                                  | 通过 | 未运行  |
| N02 | git_acceptance.rs | status/staging/selected lines/stale patches, signed off/amend, stash, branch+tag lifecycle                                                               | 通过 | 未运行  |
| N03 | git_acceptance.rs | rebase, reset soft/mixed/hard, recovery refs, dirty/stale rejection                                                                                      | 通过 | 未运行  |
| N04 | git_acceptance.rs | merge conflict both/deleted/rebase sides, unresolved index guards                                                                                        | 通过 | 未运行  |
| N05 | git_acceptance.rs | create worktrees, main/lock/open/dirty/stale guards, rename/independence/cleanup                                                                         | 通过 | 未运行  |
| N06 | git_signing.rs    | isolated OpenPGP key metadata, signing/verify, invalid-key error and recovery                                                                            | 通过 | 不适用  |

N01–N05 **通过** on arm64 macOS with F01; five independent, single-threaded `ds_web_`
tests passed in 13.56 s. They were explicitly enabled after the six skips in V1 verification.
N06 **通过** on Unix in 4.57 s, using isolated GnuPG 2.5.24 from a SHA-verified conda-forge
archive. Temporary agent and keyring, no personal keys or system install. The test is Unix-only;
Windows signing in M06/M17 is still required.

### Graph and location

| ID  | Owner                                        | Required evidence                                                                                                                                               | Mac    | Win x64 |
| :-- | :------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----- | :------ |
| G01 | git_graph.rs + gitGraphLayout                | Git date-order/parents vs rendered rows, empty/root/linear/shallow/missing, ascending/descending, 22/28/36, first tip no stub                                   | 未运行 | 未运行  |
| G02 | gitGraphLayout + GitGraphView                | Split, merge, octopus, nested & recycled lanes, duplicated SHA and overlays to HEAD/other; 24 simultaneous paths, 64-limit omissions, alert                     | 未运行 | 未运行  |
| G03 | gitGraphColors + GitRefBadges + graphPalette | 21 themes, custom, 20-color cycling & retained identity; names/tooltips/priority, branch/tag +N, ahead/behind, clipboard                                        | 未运行 | 未运行  |
| G04 | GitGraphView + RefVisibilityCheckbox         | All/Current/branch/Related, 0/1/2 sources, tag+remote tri-state single/double/keyboard, long names, persistence                                                 | 未运行 | 未运行  |
| G05 | GitGraphView + saved-searches                | search by SHA, text/filter, cancel/clear/empty/history/saved 5, enter result jump, transition retains rows/paths/styles while loading                           | 未运行 | 未运行  |
| G06 | GitWorkspace + GitRepositoryDialog           | local sidebar click/preview vs checkout double-click, remote & local branch picker jumps, hidden badges, nonresident and branch tip fallback                    | 未运行 | 未运行  |
| G07 | GitTagsDialog + GitBlameView + GitGraphView  | tag/remote tag, blame committed or working line, parent link, status-follow, explicit external and missing-target jump, minimal expansion                       | 未运行 | 未运行  |
| G08 | GitGraphView + gitGraphState                 | Sort toggle and menu, selected visible offset, offscreen center, no selection incl `*`, filter change tip tail, pending jump precedence                         | 未运行 | 未运行  |
| G09 | GitGraphView + git_graph                     | First/middle/end page, prepend offset, trim/continuation >10000 seed cap, deep nonresident lookup, user vs programmatic scroll, top direct                      | 未运行 | 未运行  |
| G10 | GitGraphView + gitGraphFiles                 | Immediate summary → SHA/parents switch → full body/all refs → paged list/tree, path, inline/split diff; rapid selection isolation, copy                         | 未运行 | 未运行  |
| G11 | GitGraphView + GitHistoryDialogs             | Row actions checkout/local/remote tip ambiguity/detached, copy visibility vs details, branch/tag, reset/rebase/recovery actions                                 | 未运行 | 未运行  |
| G12 | GitGraphView + gitRefresh                    | Refresh after Fetch/Pull/checkout/merge/rebase/status/ref changes, working marker, tracked/dirty/new/detached; check disk and refs                              | 未运行 | 未运行  |
| G13 | GitGraphView + gitGraphState                 | Two repos/multiple windows, linked worktree Current→main tip/return, HEAD unchanged, scope restore, no leaking position, handoff disposal                       | 未运行 | 未运行  |
| G14 | GitGraphView + native                        | Loading/no result, stale & late reads, timeout, cancellation, graphChanged recovery when busy, switching/closing/reclaim, graph error isolation                 | 未运行 | 未运行  |
| G15 | GitGraphView + VirtualList                   | Drag Graph, files and detail boundaries, sticky header/Description clip, narrow/default dimensions, zoom 1x/Retina, focus/selection/hit targets, reduced motion | 未运行 | 未运行  |

### Desktop

| ID  | Owner                                               | Required evidence                                                                                                                                            | Mac    | Win x64 |
| :-- | :-------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :----- | :------ |
| M01 | workspace-shell + workspace-scan                    | Welcome/recent 6+search, open/create/clone/cancel/error, scan/select group/review/import, alias dedup                                                        | 未运行 | 未运行  |
| M02 | workspace + workspace-worktrees                     | Groups and pinned tabs, drag insertion and context menus, close left/right/others, metadata rename/move/delete, distinct directory confirmation              | 未运行 | 未运行  |
| M03 | window-lifecycle + title-menu + window-controls     | Native title, blank and grouped windows, hide/activate, restart/quit/last-close, OS pickers, Mac Dock or Windows F11/taskbar, idle process cleanup           | 未运行 | 未运行  |
| M04 | updates + shell-errors + error-log-api              | Version/About, updater interlocks/disabled dev/no install, localized failure, Reason/Details, close/copy/reload and bounded logs                             | 未运行 | 未运行  |
| M05 | GitFilesPage + gitStatusEqual                       | Untracked/staged/conflict list/tree, multiselect contexts, stage/unstage, delete/discard/ignore, stale/refresh and nested protections                        | 未运行 | 未运行  |
| M06 | GitCommitHistory + gitIdentity                      | Default Push per repo, option borders and force-with-lease confirm, message history/draft, blank/nonblank/amend/hooks/author/signing/error/continue          | 未运行 | 未运行  |
| M07 | GitPatchPreview + gitLineSelection + gitImages      | Unified/split/scroll/text copy, selected-line stage & undo, rename file history, binary/images/SVG/size limits, missing file and Mac Quick Look              | 未运行 | 未运行  |
| M08 | GitConflictPreview + conflictDiff                   | Each block ours/theirs/both and batch, stale fingerprint, binary/deletion, mixed remove/discard semantics, resolve/continue/abort                            | 未运行 | 未运行  |
| M09 | BranchMenu + GitRepositoryDialog + GitCleanupDialog | Search/local tree/remote modes, branch creation, track/checkout/rename/delete, merged guard/current/worktree protections and 100+ preview                    | 未运行 | 未运行  |
| M10 | GitTagsDialog + GitTagSyncDialog                    | Tag page/filter/source, create/checkout/delete, explicit remote push/delete, sync preview changed fingerprints and cancellation                              | 未运行 | 未运行  |
| M11 | GitOperationDialogs + gitRefresh                    | Local remote Fetch/Pull/Push options/upstream refspec, cancellation, concurrent write guard, command errors, refresh UI vs actual HEAD                       | 未运行 | 未运行  |
| M12 | GitHistoryDialogs + GitRepairDialog                 | Merge/Rebase direction/options/hooks, cherry-pick, interactive rebase/squash, undo/reset, recover original tip, skip/abort and repair                        | 未运行 | 未运行  |
| M13 | GitStashBrowser + gitStashActions                   | Stash create/list/preview/apply retained, previous, delete/clear by SHA, conflict guard and empty state                                                      | 未运行 | 未运行  |
| M14 | workspace-worktrees + git_repositories              | New/existing branch worktrees, paths and grouping, reopen/repair/prune/close vs explicit deletion, locked/occupied/stale/dirty guards                        | 未运行 | 未运行  |
| M15 | GitOptionalTools + GitDialogs                       | Submodules init/update/sync/remove, subtree pull/push/split/remove, flow setup feature/release/hotfix and conflict, LFS disabled/init/tracking/objects/prune | 未运行 | 未运行  |
| M16 | GitCommandHistoryDialog + GitShellDialogs           | Actions presets/confirm/result, manual vs background records, 99 cap, expand/filter/copy, tool authorization for inactive tabs, folder/terminal/remote       | 未运行 | 未运行  |
| M17 | GitSettings + GitSettingsBatch + GitSshSettings     | Local/global prefs and draft save/failure, identity/signing, SSH/ignore pick+clear, partial config import/export, safe portable fields                       | 未运行 | 未运行  |
| M18 | configuration-runtime + settings + palettes         | Date/language/Git locale persistence, independent palettes+fonts, unknown settings/import preview/backup and corrupted read recovery                         | 未运行 | 未运行  |
| M19 | tooltip + input-focus + checkbox + dialogs          | Modal dismiss vs in-flight, focus/navigation/IME, accessible labels, pointer/text, long translations, zoom/minimum window and 21 theme contrast              | 未运行 | 未运行  |
| M20 | performance + disposal                              | Cold/warm launches, switching/close, Git/native vs layout vs paint vs automation, five rounds each host, resource and process lifetime                       | 未运行 | 未运行  |

## Graph, navigation and measured limits

**V1 checkpoint, not final acceptance.** `gitGraphLayout.ts` SHA-256
`9226eb12e7cb731f2bd8ec4137ac95d9bde590044e0a35bc30fc90654d350c47`. D02–D06 and P02
describe this candidate. Do not transfer these results to a different implementation.

The baseline has no standalone graph demo command. For its executable examples, use A05:
`gitGraphLayout`, `gitGraphState`, `gitGraphFiles`, `gitGraphColors`, `GitGraphView`,
`GitWorkspace`, `BranchMenu`, related shell, history and reference tests; the Rust graph
tests; and the preparation script test. N01–N05 are separate. The website's two static
history illustrations are not executable scenarios. New examples: F01, D01–D06 and X01–X03.

- D01 **通过** (trace only) · The two private examples were traced by lane only. In the full view, 20 → 14 → 12:
  incoming lanes 4/7/10/12/13/15, then 7/12 after the first compaction. In the close-up, 29 → 20:
  5/7/9/11/12/13/19/20/28. All meet lane 0; surviving tracks compact on that same row.
  Use invented SHA labels. Keep all unmarked paths, row order, labels, widths, color inheritance,
  node radii 3/4, stroke 1.5, lane centers `22 + 11 × lane` and row heights 22/28/36 CSS px.
  Compare matching density, direction, viewport, column and scroll position side by side.
- D02 **通过** (source only). `corepack pnpm exec vitest run --maxWorkers=1` on
  `src/features/git/lib/gitGraphGeometry.test.ts` and `gitGraphLayout.test.ts`: **43/43**.
  Zero-based seeds in the two marked-join cases, grid 0–63, both directions, all three heights,
  nested 24/64 with continuation, viewport cuts, repeat targets, baseline and overlays. Read
  [the graph invariants](../docs/git-graph.md). Check actual DOM paths separately in G02.
- D03 **通过** (comparison generated, not visual acceptance). Render the same `GraphLayer`
  to static SVG using the two continuation seeds. Compare fixed 0.38, global 0.30, the spec's
  `0.26+0.12H/(H+D)` and the local bundle profile in the working tree. Keep a 5→9 isolated
  bend before the first join. AppKit enlarged the SVG; it does not measure native WebView paint.
  At mid-curve the centerline spacing projected onto the common normal of two parallel paths
  is `11 / hypot(1, D / (H × (1−ρ)))`, **not** a minimum across all pairs. At H=28 CSS px:

  | Lateral shift | 0.38 | Global 0.30 | Spec candidate | Local bundle |
  | :------------ | ---: | ----------: | -------------: | -----------: |
  | 66 px         | 2.80 |        3.13 |           3.15 |         3.26 |
  | 88 px         | 2.13 |        2.39 |           2.43 |         2.53 |

  Global adjustment moves the isolated bend. The local profile retains it and opens the compact
  (H=22, D=88) midpoint gap from 1.68 to 2.02 px versus 1.94 for the spec candidate. The
  tradeoff is tighter shoulders. These metrics do not establish subjective preference or rank.

- D04 **失败** · V1 was not accepted visually: a track compacting over successive rows
  returns to a vertical tangent at each intermediate boundary. In particular, the user’s
  white guide across **11 → 8 → 7** calls for one orderly sweep, not separate bends
  that stop between rows. Matched native 1× and high DPI checks
  across both WebViews remain **未运行**.
- D05 **通过** (V1 differential check). Compare both anonymous examples, linear/parallel
  1/24/64 × 100 rows, nested 24/64, dirty 63/64/65, plus 16 synthetic 52-node DAGs. The DAG
  generator starts at `0x81371`, advances unsigned 32-bit `s=1664525s+1013904223` and uses
  `next(n)=s%n`. Except at the final node, choose `next(5)==0 ? next(7)+2 : 1` parent indices
  `i+1+next(min(24,51−i))` and deduplicate in order. Across both sorts × filtered/unfiltered
  × all heights (312 cases, 15,072 rows): 315,924 paths identical; 41,736 changed only the
  two control-point Y coordinates, with all metadata and other path tokens unchanged.
  In eight overflow layouts remove only the X03 invalid edge from the old result before comparison.
- D06 **通过** (F01, command line + layout, G01/G02/G09). Compare
  `git log --date-order --format="%H %P" <scope> --` to `git rev-list --date-order --parents <scope> --`.
  All = `--branches --tags --remotes` (plus HEAD on detached); Current = HEAD (plus `--branches`
  on detached); branch = `refs/heads/deep-branch`. Use history (all three), linked and detached
  (All and Current), secondary and shallow (All), in both orders. Replay the ordered SHAs and
  parents in the base and candidate for all heights. 18 cases, 15,656 rows, 15,916 edges including
  working links, 129,597 segments (1,794 bends changed, endpoints stable), 432 bounded viewports,
  260 seeded 100/200-row pages. Peak 27 lanes. Not a native renderer or original-app comparison.
- X01/X02 **失败 → 通过** (isolated DOM only, G05/G07/G08). Baseline pending search hid a
  dirty marker while its SVG stayed resident. A jump to `*` from uncommitted blame selected an
  invisible row without leaving scroll offset 595. Nine regressions plus ten previous mounted
  cases passed in an isolated candidate. Include whitespace, both orders, active/restored search,
  clean after a pending jump, marker at 15 px during a tag change, and preservation of the same
  SHA's viewport offset when the marker disappears (595 → 567 at 28 px). On the Mac checkout,
  `rtk proxy pnpm exec vitest run src/features/git/components/GitGraphNavigation.test.tsx --maxWorkers=1`:
  2/2 in both orders, real mounted blame/graph components with mocked native IPC.
- X03 **失败 → 通过** (in-memory layout, G02). In branch scope with dirty HEAD, reserve the
  branch tip on lane 0 and give it parents p0…p63. Let p0 point to q and HEAD. HEAD is omitted
  while all lanes are full; the working connector then tried to draw sentinel lane 64, raising
  `Invalid graph lane`. After the fix an independent Node layout replay with 63 and 64
  parents × 22/28/36 passed all six cases. 63: retain one connector ending in lane 63.
  64: retain the marker and warning, no fabricated route. The durable test adds 65 parents.
- P01 **未运行** · On each target run at least five matched cold and warm rounds per build.
  Use 1440×900 and the 900×600 minimum, 1× and high DPI, same data, profile, locale and theme.
  Time launch → welcome → open → first Graph → filter/jump → scroll → details/diff → switch
  repository, worktree and window → close. Separate Git/native/IPC, layout, React/SVG, actual
  paint and automation capture. Log host load, WebView version, process count, CPU, working set
  and private memory (WebView2 descendants included). Report median and p95. Investigate noise;
  reject repeatable Graph regressions ≥10% and other key paths outside noise.
- P02 **通过** (Node microbenchmark only). Apple M1 Pro arm64, Darwin 27.2.0, Node 24.22.3,
  one-minute host load 10.83 → 11.43. Use `node --expose-gc`; transpile each layout module
  via TypeScript `transpileModule` targeting ES2022. Compare `git show c27886f:src/features/git/lib/gitGraphLayout.ts`
  with the working file. Use identical 1,000-row newest-first arrays, 28 px rows, viewport
  `[489,511)`. For linear and parallel, fork 1 or 24 arms, advance arm `(row × 7) % armCount`
  until one row per arm plus the final join remains. For nested, repeat `nestedJoins` from
  the geometry test with fresh SHA prefixes and truncate at 1,000. No search or continuation.
  Time `layoutGitGraph`, `graphRowPathsByRow` (same baseline rows), `graphVisiblePaths`
  (prebuilt buckets, no working marker) independently. Alternate order, collect GC before
  timing, 8 warmups + 21 measured rounds per phase. Use mean of 100 viewport calls or 8
  linear layout/path calls per round, otherwise one call. Nearest-rank p50/p95 ms, baseline → local:

  | Input       | Paths / visible (base) | Layout                            | Path creation                     | Viewport                      |
  | :---------- | ---------------------: | :-------------------------------- | :-------------------------------- | :---------------------------- |
  | Linear      |             1,998 / 46 | 0.6271/0.7536 → 0.6240/0.6834     | 0.5674/0.8287 → 0.2522/0.3938     | 0.0033/0.0112 → 0.0033/0.0053 |
  | Parallel 24 |           24,998 / 598 | 5.4445/5.8778 → 5.3014/6.3175     | 7.4430/7.9158 → 3.3881/4.2072     | 0.0138/0.0221 → 0.0140/0.0236 |
  | Nested 24   |           21,369 / 488 | 6.5545/7.1769 → 6.4987/7.3409     | 7.5787/9.7338 → 3.1697/4.5766     | 0.0170/0.0332 → 0.0175/0.0199 |
  | Nested 64   |         60,051 / 1,484 | 25.7981/54.1114 → 20.9071/41.4285 | 22.1880/30.7782 → 10.3619/19.4299 | 0.0572/0.1096 → 0.0561/0.1082 |

  No measured p50 or p95 regression ≥10% here. The 64-lane layout tail is noisy; do not
  extrapolate to frame latency, memory or native responsiveness. Repeat on a quiet host for P01.

**Standalone replay** (not shipped). For the frozen inputs only, the companion
`gitgt-graph-replay.zip` is 33,205 bytes, SHA-256
`d31470e2e309b69fa39f2717343df5a46d61f0ac20445ae7d6fbf44869c05a57`. Review the
archive before use. From the trusted GitGT root, set `D` to the extracted replay directory.
`node "$D/compare.cjs"` reproduces D05. `node "$D/plate.cjs" final` and
`node "$D/plate.cjs" variants` reproduce D03. `node --expose-gc "$D/bench.cjs" 21` reproduces
the P02 procedure, not exact host timings. The extracted comparison, SVG bytes, benchmark
counts and percentile calculation were checked; the timed run was not repeated.

- P03 **通过** (V1 desktop asset size). Extract a fresh `git archive c27886f`, run
  `rtk proxy pnpm install --offline --frozen-lockfile --ignore-scripts`,
  `rtk proxy pnpm exec vite build` and `rtk proxy node scripts/budget.mjs`. Same host and
  tool versions; identical pnpm lock, Vite config, app config and budget script. Initial
  gzip 37,584 → 37,576 bytes (−8); total 436,898 → 437,148 (+250, 0.057%). Both had
  the large-chunk advisory. The isolated baseline archive and outputs were removed.

## V2: continuous turns

- D07 **通过** (source geometry only). `gitGraphLayout.ts` SHA-256
  `225485ace5b9342fb64e9d8d02c6a39f7af31159a1112b4dc5283ceeab98ef0c`. The later
  white-guide requirement supersedes the vertical endpoint and common smoothstep rule
  of §5 (items 2–3) **only at artificial interior cuts**. Real nodes, isolated turns and joins
  with vertical runs keep vertical tangents. See [the exact seam rule](../docs/git-graph.md)
  for matching, bounded handles and the Bernstein gap proof. Replayed D04 with unchanged anchors. In
  20 → 14 → 12, five paths continue (11→8→7, 14→9→8, 16→10→9, 17→11→10, 19→13→11)
  and two end at a real node (9→7→0, 18→12→0). `corepack pnpm exec vitest run --maxWorkers=1`
  on the geometry/layout tests from D02 plus the mounted GitGraphView and GitGraphNavigation
  suites passed 56/56 on arm64. Includes an isolated page without a neighbor and a combined
  three-row sweep in both directions at all heights. At 28 px, lane 11→8→7 follows
  `M 143 84 C 143 91.494 117.36 104.506 110 112` and
  `M 110 112 C 101.486 120.669 99 131.331 99 140`. For 16→10 and 17→11 in that
  same row the midpoint normal projection is 3.438 px (V1 3.264, baseline 2.798).
- D09 **通过** (V2 differential). Same 312 cases and 357,660 paths as D05 vs c27886f:
  315,360 identical; 42,300 changed only controls. Of these, 11,592 carry seam velocity
  including overlays. 5,688 matched non-overlay seams; maximum slope error 0.0001872,
  minimum adjacent through-track control gap 1.58 CSS px (not a minimum normal distance).
- D08 **失败** · The user marked two remaining kinks in V2: teal 9→7→0 and pink
  18→12→0. The intermediate slopes match, but both accelerate into a half-row arrival
  (14 and 24 lanes per row on average versus 2.5 at the seam). This is not visual approval.
  Evaluate these two cuts independently from the five through tracks in D07.

**V2 replay only.** `gitgt-graph-sweep.zip`, 16,981 bytes, SHA-256
`9f6d8445c28174d97c95d1b40ffcae465b7b3ac3a7556d3ccefe382cbefe9b4c`.
Set `D` to the reviewed V2 extraction directory, not the V1 package. From the matching
checkout, use `node "$D/compare.cjs"`, `node "$D/plate.cjs"` and
`node --expose-gc "$D/bench.cjs" smoke`. For measurements replace `smoke` with
`21` or `viewport`. The extracted package and comparison results were checked.

- P04 **未运行** (V2 final performance acceptance). The Node comparison used the
  same matrix as P02, load 19.60 → 20.57, 8 warmups + 21 measured rounds. Median / p95
  in ms, c27886f → V2. These data are not OS rendering timings.

  | Input       | Layout                            | Path creation                     | Viewport                      |
  | :---------- | :-------------------------------- | :-------------------------------- | :---------------------------- |
  | Linear      | 0.5928/0.6876 → 0.5964/0.6854     | 0.6753/0.8304 → 0.3545/0.4601     | 0.0033/0.0053 → 0.0034/0.0134 |
  | Parallel 24 | 6.0118/8.4092 → 5.8053/9.9373     | 8.1126/9.3665 → 4.3202/6.0260     | 0.0183/0.1034 → 0.0211/0.0436 |
  | Nested 24   | 7.1505/8.6796 → 6.7944/8.8296     | 7.8619/9.4583 → 4.1221/4.8677     | 0.0180/0.0292 → 0.0192/0.0395 |
  | Nested 64   | 13.9172/16.5569 → 13.6125/16.3210 | 21.8325/26.3182 → 11.8323/17.3573 | 0.0712/0.1204 → 0.0646/0.1535 |

  Path construction medians were lower in all four rows. The 24-way parallel viewport
  median rose 15.3% (0.0028 ms) in that round. Several tails also exceeded 10% under load.
  Separate `node --expose-gc "$D/bench.cjs" viewport` replay: 1,000 calls per sample,
  load 21.69 → 21.40, same four inputs and order. Median/p95:
  0.0013/0.0020 → 0.0013/0.0037; 0.0143/0.0178 → 0.0138/0.0161;
  0.0172/0.0218 → 0.0177/0.0187; 0.0561/0.0607 → 0.0569/0.0672.
  Of 21 paired samples per input, 6/2/2/3 exceeded +10%; median paired changes
  were 0/−0.3/+0.5/+1 µs. The elevated parallel median did not reproduce. The linear and nested-64 viewport p95 increases
  still exceed 10%. The high host load prevents attributing or dismissing them. Repeat on
  a quiet host before signoff; P01 still requires real-OS measurement.

## V3: follow-up checks

- D10 **通过** (V3 geometry sample, not visual approval). Layout SHA-256
  `a66b9d4c2ffb6a29e508623f11e50eff806abc486f87cb5c665f7703e6c0b61b`. The lower-right
  panel’s fifth lane from the right is purple (#e040fb), 15→0. At height 28 the maximum
  initial curvature radius of a single cubic with vertical ends, span 165 and the old
  half-row handle constraint is below 0.446 CSS px. The measured radius was 0.096 in
  V2 and 3.036 in V3. On 16–19 the adjacent pair centerline distance estimates were
  3.459, 3.528 and 3.140 px (smallest 2.514 at height 22). These are local observations,
  not a global spacing bound.
- D11 **通过** (two join rows). For all seven continuing tracks in D07, including D08’s
  arrivals, the measured absolute curvature jump was at most 0.00008. A 720-step
  equal-height comparison in both orders at all three densities showed no new crossings
  (40 and 16, respectively, for the two rows). Also check a broken right-hand match:
  the entire paired profile must fall back together. The D07 command reran in the
  updated checkout: 57/57 tests passed, including this fallback.
- D12 **未运行** (final visual acceptance). In response to the later annotations, the new
  [paired-turn rule](../docs/git-graph.md) replaces §5’s symmetric ratio and shared
  smoothstep **only for eligible bundles**. The wide first fan uses two tangent cubics in
  the same SVG path, not the original single cubic. Compare with the single-cubic V2
  control under identical conditions. Do not mark the original formula as universally
  satisfied. Node, lane coordinates, path count, target and order remain mandatory.

## Desktop and website appearance

- MAC-1 **通过** (baseline smoke only, not the complete G/M groups). In an isolated arm64
  archive, start `pnpm app:dev -- --no-watch`; Tauri debug app bundle, development overlay,
  ad hoc test identity and local-only Git. Confirm the same binary before signing. On
  WKWebView with loopback port 1430, use the native picker from Welcome to open F01
  `history`. Saw the initial 200-row page, 24-lane join, main `09b10811` details and
  `current.txt` (`+fixture 1028`), then quit. Concurrent work rules out clean timings.

- MAC-2 **通过** (V1 sample, G05–G10/G12–G13 and M01/M05/M07/M14 in part). Open recent
  `history`, follow main → `0e7fd338` (24 parents) → #24 `3e055bce` and `lanes/1024.txt`;
  extend 0–200 to 0–400. Search `bb7a04ed` (two matches); select exact, auto-clear to 400–600
  at #463. Reverse to #566, page back and extend, refresh with selected diff `565→566`
  offscreen. Locate current at 1000–1028, go to top (0001), reverse. Open dirty linked
  `159db5ac`, inspect untracked and file history, use Current → sidebar main → locate current;
  `*` diff survives reverse and linked → history → linked. No native timing inference.
- MAC-3 **通过** (V1 WKWebView sample, G03/G05/G07/G09/G10/G15). On linked in ascending
  order search `Graph sample 05`; uncommitted Blame clears the query, reveals `*` and shows
  the dirty diff. From resident 1000–1028 it still reaches `*`. In history, search
  `Graph sample 0566`, clear to 400–600 at `bb7a04ed`; unified/split diff and committed Blame
  agree. Keyboard selection of alternate hides origin badges but not details. Compact, relaxed
  and default retained main with 32/25/28 mounted rows. Git status unchanged in both checkouts.
- MAC-4 **通过** (V2 arm64 WKWebView sample). Use the companion `marked-joins.py`
  disposable fixtures. In sweep20 search `03dd95e5`; A sits between arm19 and B. The
  11→8→7 path continues across the boundary. Select B `9edce69e`, inspect `sample.txt`
  C→B in both orders and refresh. In sweep29, A `53b474d0` was visible with all 29 lanes
  and B→A diff. This does not resolve the two visual defects in D08.
- MAC-5 **通过** (V2 F01 sample). Alternate → origin → All, 24 parents, 0–200 → 0–400.
  Search `bb7a04ed` → 400–600. Reverse, refresh, visit linked and return: 0566 centered,
  diff 565→566. Opening deep-target from the first page and closing the picker returns
  to the same SHA on 400–600. Linked Current at 800–870 → sidebar main at 1000–1028
  (All) → locate current back to `159db5ac`. Blame `*` from filtered linked history reveals
  the dirty diff on 0–200 ascending. The D06 CLI replay counts matched. Two more Git
  fixtures × two orders × three densities: at 28 px the two 11→8→7 tangents measured
  −0.982119 and −0.982120 in serialized coordinates.
- MAC-6 **通过** (V2, G01/G07/G09/G12/G13 subset). Detached locate HEAD opened
  `6edbed28` in 200–400 with 692→693 diff. Empty repo showed 0–0, disabled Locate, no hits.
- MAC-7 **通过** (V2, G12 and M01/M05/M07/M09/M11/M13/M16/M18 subsets). In a fresh clone
  with one local file remote, stage/unstage `current.txt`, stash, double-click checkout
  `096d2de3` then main, fetch and pull. Verify history and reflog against status. Stash preview
  and apply retained the entry; cancel deletion, close and reopen through recent: still one
  stash, dirty file. Switched system appearance to Default Dark and inspected sweep20 B.
- MAC-8 **通过** (V2, G15/M04/M18/M19 subset). Dev update switch disabled. Simplified
  Chinese → English → Traditional Chinese → Simplified Chinese in Default Dark: reopen
  sweep20 on B `9edce69e` with `sample.txt`. Drag Graph 251 → 191 px and click the A node
  on the SVG: selected `03dd95e5`. Restore 251 px and confirm A and parent `9edce69e`.
- VIS-1 **通过** (source only). Node 24.22.3 `--experimental-strip-types`, WCAG contrast on
  registry and `graphLanePaletteCssVars` / `gitLaneForeground`. All 126 text pairs
  (21 × foreground/muted × background/panel/alternate) passed 4.5:1; minimum Dracula muted
  #97a1c2 on #343746 at 4.60031. Across 21 built-ins and 12 custom backgrounds
  (#000000, #fff, #091b21, #d3c8b1, #edffe1, #656565, #888, #676691, #ae5678, #63bcfc,
  #23b351, #1c2636), minimum ratios: 396 lanes 3.00077, 396 badge labels 4.66390, 33 action
  blues 4.50026. Not evidence of on-screen contrast, clipping, focus or native rendering.
- VIS-2a **通过** (supplementary, temporary jsdom suite, isolated baseline). Single-worker
  Vitest 5.1.2: 17/17 with real `site/src/main.ts` and site config, eight locales × mocked
  Mac/light or Windows/dark/reduced motion, plus one iPhone UA. Four nav targets, 10 feature
  rows, 6 FAQ toggles, 6 screenshots with keyboard/focus/loop/pause, OS preference, two mocked
  checksum copies, notes, three themes, 503 fallback/retry and manual OS retained across locale
  switch. Reset modules/storage and dispose after each run. Mock Stars=4, downloads from
  `site/published-release.json` (first mobile response 503), other fetches 503. This temporary
  suite is not part of the checked-in site tests or a real device run.
- VIS-2b **未运行** · Real browser responsive layouts, focus/zoom, motion and pause on
  hidden/offscreen/hover/reduced motion.
- VIS-3 **未运行** (full public flow). Twelve local HTTP checks returned 200 and Stars returned
  4; release API initially returned 503. Snapshot 0.1.9 showed DMG/EXE. No inference of a
  successful binary download or real clipboard operation.
- VIS-4 **通过** · Corrected website design notes against `featureOverview` (10 rows) and
  `site/src/github.test.ts` (unavailable Stars: dash). Corrected desktop history design cap to 99
  per `GitCommandHistoryDialog`, its test and the product spec. Documentation only.

## References R01–R07 (public material: 通过)

On 2026-12-14 the target apps and VS Code Git Graph extension were not installed on this host.
These are public examples, **not** captures of the same 24-lane fixture or evidence of rank.
No drawing algorithm or control points are inferred. Versions were not shown unless noted.

- R01 [Sourcetree Log/History](https://support.atlassian.com/sourcetree/kb/viewing-log-history-of-a-repository/):
  small turns in the row-aligned history; follow a branch or tag into the selected commit, details and diff.
- R02 [GitKraken Desktop](https://www.gitkraken.com/git-client): continuous colored paths coexist with
  annotations and a highlighted commit; inspect the node and its parents together, not in isolation.
- R03 [Fork](https://git-fork.com/): compact lanes leave room for subjects and the neighboring file view;
  inspect transitions at normal width before enlarging the graph.
- R04 [SmartGit visual history](https://www.smartgit.dev/features/visual-history/): vertical runs and
  short changes of direction read as tracks separate from labels, even on selected rows.
- R05 [Tower](https://www.git-tower.com/) (Mac 18.5 / Windows 16 listed),
  [history help](https://www.git-tower.com/help/guides/commit-history/display-commits/mac):
  distinguish sorting from branch shape. Keep GitGT's date order even when another ordering could
  straighten a lane. Documentation only; the referenced product images did not render in this review.
- R06 [VS Code Git Graph](https://marketplace.visualstudio.com/items?itemName=mhutchie.git-graph),
  [style examples](https://github.com/mhutchie/vscode-git-graph/wiki/Extension-Settings):
  rounded vs angular transitions make the same junctions feel different; compare tangent continuity
  while leaving nodes, labels and spacing fixed.
- R07 [GitHub Network](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/understanding-connections-between-repositories):
  its horizontal timeline distinguishes fork owners; compare ancestry traceability, not row layout.

For GitGT compare parent identity, separation during compaction, tangent continuity, visible parallel
paths at 24+ lanes, and harmony with adjacent labels. None of the references measures these at our
exact data, theme, density and viewport. A fair matched reference comparison remains **未运行**; no industry rank is established.

## Local workflow, boundaries and artifacts

- A01 **通过** · Root rules and domain contracts own behavior. Claude and Cursor point back to them.
  The six `gitgt-` workflows are scoped: `ui-review` and `ui-copy` require opt-in, `code-cleanup`
  distinguishes report-only from authorized cleanup, `verify` runs source gates, `release-check`
  checks readiness, `release` needs separate publication authority. Neither a report nor preflight publishes anything. No automatic Knip fixes:
  classify real callers before any permitted cleanup. All six managed names and 15 SHA-256 file hashes
  matched the tracked Codex manifest. No Skillshare executable found. No skill edits: Skillshare dry-run/sync **不适用**. The wrapper
  compares all three copy targets before writing and checks Codex after sync; only the portable manifest,
  tracked Codex copy, authored sources, licenses and source references belong in version control.
  The sync wrapper seeds a local manifest before invoking the optional CLI. On interruption
  inspect the targets against the portable hashes before retrying; never force a local overwrite.
- A02 **通过** · package script graph: local check:ai → skills:check → report:unused (pinned Knip
  6.50.0, advisory). Separate from verify → check (Prettier → locale parity → app/site tsc →
  Vitest + Node tests → runtime/workflow checks) → Rust fmt/check → Rust tests → desktop build/budget →
  site build/budget. Baseline verify repeated desktop `tsc --noEmit` via typecheck and build.
  Verification now calls `build:assets` after typecheck while standalone build still checks types
  before the same Vite and budget steps. The build-profile test expands both command chains and
  requires exactly one ordered desktop check, bundle and budget in each. No additional static
  dependency scanner is configured in those scripts. A read-only expansion compared the two
  package manifests: build (3), check (7), check:ai (2) and site:build (3) steps unchanged;
  verify 16 → 15, dropping only the second desktop tsc. This checks orchestration, not execution.
- A03 **通过** (B01 only) · Static workflow inspection plus 12 in-memory negative fixtures against
  scripts/check-workflows.mjs: missing build/signature, publication, public metadata, archive prerequisites
  or wrong site build command were rejected. Only `release.yml` is active on `v*` tags. CI source is
  read-only; prepare, matrix uploads and publication need contents write. Draft runs serialize by ref;
  publication serializes across tags. Public probes allow three attempts with a 15 s deadline each.
  Failed archive ref updates retry up to three times without force. No custom workflow job timeout;
  unfinished drafts and a post-publication archive failure are distinct recovery cases.
  Templates remain inactive; Vercel builds site-dist only on main. No live actions exercised.
  To repeat, call `checkWorkflowTriggers` with in-memory copies, replacing one token at a time
  in the release YAML: `needs: [prepare, build]`, `verify-updater-assets.mjs`,
  `needs: [prepare, source]`, `group: release-publication`, `node scripts/select-release-latest.mjs`,
  `pnpm check:rust`, `pnpm test:rust`, `node scripts/verify-public-release.mjs`,
  `name: Restore published history`, `archive-release-bot.cjs`, `actions/github-script@v7`.
  Finally use unmodified YAML with `vercel.json`'s build command set to `pnpm build`. Expect
  each call to throw, without dispatching any jobs.
- A04 **通过** · `rtk proxy pnpm check:ai` exited 0. Metadata, references and Codex copies
  matched for all six skills; Knip 6.50.0 reported no candidates. No ignore change or deletion.
- A05 **通过** (V1 source only) · `rtk proxy pnpm verify` exited 0. Formatting and i18n
  (5 groups, 8 languages, 1,126 entries), both TS projects, 103 client files / 429 tests, 44
  Node script tests, runtime/workflow checks, Rust format/check and 220 tests passed. Six
  ignored native cases are tracked separately as N01–N06. Vite's native config loader and
  large lazy chunk were advisory. Five runtime dependencies, limit five. Gzip bytes (V1 / cap):
  desktop initial 37,576 / 39,936, total 437,148 / 524,288; site 44,495 / 49,152 plus
  screenshots 484,630 / 1,048,576. Website runtime, configuration and lockfile match baseline.
- A06 **通过** (V1 built files only) · Walk both production output directories. There were no
  symbolic links, maps or matches in case-insensitive path and byte searches for 19 markers:
  the six skill names, `.skillshare`, the three `.agents`, `.claude`, `.cursor` skills directories,
  `AGENTS.md`, `SKILL.md`, `knip@6.50.0`, `check-skills.mjs`, `gitgt-graph-replay`,
  `gitgt-graph-regression`, `git-graph-polish.md`, `git-graph-regression-fixture.py` and
  `VITE_ERROR_BEACON`. Desktop `dist`: 122 files / 2,974,509 raw bytes including six licenses. All 14
  non-HTML/JS/CSS assets (eight fonts and six licenses) match baseline byte-for-byte.
  Website `site-dist`: 20 / 607,520 including six WebP images. Not an installer audit.
- A07 **未运行** (final inventory pending). Keep the reproducible generator, portable skill
  manifest, authored skills, licenses and synchronized checked-in copies. No skill output
  was generated. Exclude IDE data, installed dependencies, Dev profiles, compiler caches,
  build trees, `site/.generated/`, logs, code archives and test-only reports. The
  superseded evidence draft, isolated Vite baseline, website test archive, anonymous plate
  workspace and private screenshot working copies were removed after use. Keep reviewed
  synthetic replay evidence outside the product. Before deleting any remaining test fixture
  or build, verify its exact owner, running process and reviewer first.

- A08 **通过** (V2 checkpoint only). `rtk proxy pnpm check:ai` passed for all six
  skills and Knip 6.50.0 reported no candidates. `rtk proxy pnpm verify` exited 0:
  103 client suites / 430 tests, 44 script tests, 220 Rust tests plus six ignored cases
  explicitly passed separately on the same Rust tree. Desktop initial / total gzip
  37,576 / 437,377 bytes (−8 / +479 vs P03 baseline), site 44,495 and screenshots
  484,630 bytes. A06 rescanned 122 files / 2,975,048 bytes in desktop and 20 files /
  607,520 bytes in website; no marker, symlink or source map. Website output unchanged.

- A09 **通过** (B03 local workflow static checks only). Normal releases still need `v*`
  tag pushes. The new explicit `workflow_dispatch` path requires an existing unpublished
  draft and the tag. It cannot create a new release. Prepare resolves that tag's commit,
  checks the draft ID/state before replacing draft assets and sends the immutable SHA to
  source, build and publication checkouts. Both paths serialize by tag. The native launcher
  uses `pnpm exec node`. No skill, routine CI or template was activated by this task.
  In memory, `checkWorkflowTriggers` accepted actual YAML and rejected all 20 variations:
  repeat A03, then individually remove the source SHA output, tag override for preflight,
  tagName handoff, normal draft creation and each of three SHA checkouts; finally insert
  draft creation into manual recovery. No remote action, tag or draft was exercised.

## Defensive review

- S01 **通过** (static geometry review, not OS acceptance). The edge carries its own parent SHA,
  lane and color even if another parent is omitted. `graphLaneX` rejects noninteger/out-of-range
  lanes. Row height and total height must be nonnegative safe integers. The path builder uses
  numbers and fixed path commands, not commit text or ref names. JSX keeps labels as text.
  `GraphLayer` omits overflow nodes and uses a non-interactive clipped SVG. It memoizes row
  buckets by layout, order and height. Scrolling selects intersecting paths in the viewport
  and one boundary row on each side; overlays reuse geometry.
- S02 **通过** (static boundary inventory). Trace `GitGraphView` → `ipc.ts` →
  `commands/git_graph.rs`. Page, locate, branch tip, details and files check window grants.
  Diff (also file history, stash and history dialogs) and blame use an open-root grant plus path
  containment rather than a window-specific root grant. This pre-existing distinction has not
  been changed; cross-window compatibility still requires G13. Git arguments are passed as data.
  Read jobs are window-keyed, replaced jobs are cancelled and guards remove only their own job.
  Check the shared limits in `gitUiLimits.json`: 8 read jobs per window, 30 s read timeout,
  64 KiB stderr, 3 resident pages, 200/100 rows. `stream` drains bounded captures and joins
  readers; check process descendants separately on each OS, especially after early exit.
  `state.rs` serializes Git writes. `preferences.rs` guards bounded writes via a synced temporary
  file and rename. No added shell entry, capability, dependency, settings key or locale string.
- S03 **通过** (static navigation and fixture review). Resident pages own pending row styling;
  separate generation, file keys and selected SHA guard late replies. Explicit `*` bypasses
  SHA lookup, including tab restoration. Search input, Clear and saved search share invalidation.
  Effects cancel reads and remove timers, jump and preview listeners. One-shot handoffs check
  root, query signature and age (<30 s); at most two entries share one quarter of the page byte
  budget. The generator creates its own temp directory, strips inherited Git environment,
  uses local file remotes and removes its output on failure. The command history cap in DESIGN
  now agrees with the runtime. Real close/cancel and process cleanup still require G14, M03 and P01.

- S04 **通过** (V2 static review only). `graphSweep` matches adjacent resident tracks
  by the shared lane and color; it excludes outgoing parents and the working connector.
  Per-row maps and temporary sets are bounded by active lanes, and discarded after path
  generation. Shared overlays reuse the same `d`; a lone or unloaded neighbor cannot
  create an extra segment. Only rounded numeric handles change. The build-profile test
  inspects scripts as strings, never executing the embedded commands.

- S05 **通过** (V3 static review). The paired solution uses bounded lane maps, positive
  denominators and a whole-group fallback. Shoulder progress is normalized to group span,
  serialized to fixed SVG commands and mirrored for ascending rows. No additional listener,
  background job, file read, network or IPC. Offscreen reuse and actual memory still require
  native testing.

### V3 final-code evidence (12:23 local)

- A10 **通过** · On `accdd6282d6dfa4657c636092c646249b58db07f` plus the recorded V3
  changes, `rtk proxy pnpm check:ai` and `rtk proxy pnpm verify` both exited 0.
  Six skills matched; Knip reported no candidates. Prettier, i18n (5 catalogs, 8 languages,
  1,126 entries), both TypeScript projects and runtime/workflow checks passed.
  Vitest: 103 files / 431 tests; Node: 44 tests; Rust: 220 passed, 6 opt-ins ignored by default.
  N01–N06 were separately executed on the unchanged Rust sources on this Mac.
- A11 **通过** · Desktop gzip: 37,582 / 39,936 startup, 438,041 / 524,288 total.
  Website gzip: 44,495 / 49,152; screenshots 484,630 / 1,048,576.
  The V3 output scan checked 122 desktop files (2,976,637 raw bytes) and 20 website files
  (607,520); 19 AI/developer-artifact indicators had no matches, no source maps or symlinks.
  These are source/build checks, not native paint, product installation, or published-site acceptance.
- MAC-9 **通过** (scoped native behavior only) · Reopened an isolated arm64 GitGT Dev Tauri
  debug bundle with the V3 renderer, layout SHA-256
  `a66b9d4c2ffb6a29e508623f11e50eff806abc486f87cb5c665f7703e6c0b61b`.
  In WKWebView, the real `sweep20` repository displayed the continued seams and rounded
  broad curve, with no visible tear; some narrow arrivals still overlap near their shared
  node. A/B parent/detail and the selected diff stayed consistent after both sort directions
  and refresh. `sweep29` was checked as the unchanged visual control; the judgment is not a
  pixel comparison. The larger fixture located a result at 400–600 with its 565 → 566 diff,
  then switching to linked HEAD and back retained the selected page and detail.
  This does not cover the full Mac GUI matrix or the Windows target.
- A12 **未运行** (user acceptance; see D12) · Shared the V3 diagram for visual feedback; this does not
  establish approval or change the current code. More aggressive spacing proposals, if previewed,
  are separate visual experiments. Native performance/paint and complete cross-platform acceptance
  were not verified. Do not stage, commit, push or release these changes.

- C06 **通过** · Removed the audited desktop/site build output and the detached Dev bundle,
  its test-only profile, disposable Git fixture roots and temporary GnuPG environment after use.
  Kept the project sources, useful dependency/compiler caches, fixture generators and
  necessary comparison/replay evidence. The production app and existing IDE files were untouched.

### Compact row-aligned bends (14:00 local)

- B04 · Compare with the in-progress V3 renderer, not the design-only mockup. The local
  starting commit is `accdd62`; read-only remote check returned `d2bb8a8` for `main`.
  Keep this iteration on the current developer worktree. Do not combine its screenshots or
  test evidence with a later rebase.
- D13 · Use the leftmost commit row as a visual reference and aim for the next midpoint
  or commit row for the second turn. Keep the middle segment straight and reserve the short
  Bézier pieces for tangency at the corners. This is a preference, not permission to move
  nodes, cross unrelated lanes, or change parent-edge identity. Use the same fixture,
  theme, zoom, date order and viewport before/after.
- A13 **通过** · 4 个图形/定位测试套件 58/58。覆盖 10、20、29 lane 回放、提交行对齐、
  升降序镜像、相邻切片端点、颜色/节点身份和缺失驻留行。首次测试捕获 0.0005px
  对称舍入误差，改为共享偏移只舍入一次后复测。几何源码 SHA-256：
  `a889232108b7d50e4caf845235d31d7ca1481805eb10aee9138b4aee67b960f2`。
- D14 · 用当前 GraphLayer 与 V3 几何在同一匿名 fixture、28px 行高、One Dark
  下渲染对照。不是 Tauri 全窗口实拍，不替代 macOS/Windows 验收。
- A14 **通过**（源码与产物）· 同一渲染源码通过 AI 检查、格式、i18n、TypeScript、
  103 套件 / 432 Vitest、44 Node 检查和构建预算。首次 `pnpm verify` 在 Rust
  启动处遇到 rustup 无默认版本。改用此前验证的隔离工具链，在逐字比较 `src-tauri`
  源码（排除 target）和 `app.config.json` 后复用同输入的 Rust 快照重跑：220 通过、
  6 项默认跳过；这 6 项在 V3 时对相同 Rust 源码通过，本轮未重跑。当前工作树的
  桌面/网站构建均通过；桌面 gzip 首屏 37,576 / 39,936，总计 438,000 / 524,288；
  网站 44,495 / 49,152，截图 484,630 / 1,048,576。检查 122 个桌面产物和 20 个
  网站产物，无源码映射、符号链接或 AI 指令文件。
- S06 **通过**（几何抽样）· 336 个矩阵样例加 720 个固定种子样例：17,508 行、
  433,546 条路径。205,240 次同组比较中，发生的顺序反转均与端点方向一致，未见意外交叉。
  圆角与斜直段的最大切线差 0.000256 弧度；对照 SVG 可逐字重放。抽样不覆盖全部 DAG。
- P03 **未通过验收** · 21 轮 Node 微基准（并发负载较高），64 lane 区域 P50
  10.42 → 11.36 ms，20 lane 汇入 P95 4.90 → 5.75 ms；不能替代原生绘制/滚动测量，
  不从此数据得出无回归结论。原始样本、截图和重放脚本同包保留。
- C07 **通过** · 扫描完成后移除本轮临时构建产物，保留回归文档与截图重放材料。
- W02 **未运行** · This iteration does not clear Windows x64, full native matrix or
  native paint/performance acceptance. No staging, commit or push.

### Compact-band follow-up (14:31 local)

- D15 · Compare only rows 01 and 02 from the earlier plate. For an equal-width packet
  moving at most three lanes beside consecutive arrivals, share the fan's start line
  and finish halfway to the next commit. For two paired joins, start the aligned
  transfers on the first fan's line; keep real arrivals at their respective commits.
  Clip the shared slope at the exact common coordinate without moving logical lanes.
  The third panel was a zoom of the second, not an independent fixture; the 29-lane
  fourth fixture is outside this pass.
- S07 · 336 matrix cases plus 720 fixed-seed cases: 17,508 rows and 433,546 paths.
  Among 264,010 curve-pair comparisons (including 58,770 cross-group), no crossing
  beyond those required by the endpoint order was observed. All 12 variants of the
  fourth fixture retained exactly the same paths. This is not a proof over every DAG.
- A15 **通过** · 4 个定向套件 59/59，候选 SVG 用工作树逐字重放一致。几何源码 SHA-256：
  `37929d182d4c7fd9d3aa5c5a49b1a3eb978f1ff92e56e3c18e6a0400bb344652`。
- A16 **通过** · 当前工作树 `pnpm check` 与桌面构建通过；103 套件 / 433 Vitest、
  44 Node，桌面 gzip 首屏 37,582 / 39,936，总计 438,149 / 524,288。扫描无源码映射
  或符号链接，清理本轮构建目录。Rust 和网站输入未变，未在本轮重复运行。
- W03 **未运行** · Windows, native performance and full desktop acceptance remain open.
  Do not stage, commit or push.

### Twenty-color theme follow-up (14:42 local)

- D16 · Blue, yellow, green and purple lead the twenty-slot cycle; red comes last.
  Keep logical color ownership, geometry and reference semantics unchanged. Tune
  separate daylight/charcoal seed tones, fit the least favorable normal/hover/selected
  surface at theme application, and keep the existing independent action blue.
- A17 **通过** · 8 focused suites / 70 tests. All 21 registered themes cover all twenty
  slots and wrap, darkest/lightest row states, branch ink and theme switching.
  Contrast follows the 3:1 graphic / 4.5:1 label targets. Check simulated CSS row blends,
  not visual parity on every OS. Perceptual separation tests on adjacent slots along the
  cycle do not imply every color is distinct under every color-vision condition.
- S08 **通过**（独立 sRGB 混色模型）· 普通背景最低 3.81169:1；含悬浮和选中
  最低 3.09617:1。当前、本地、远程 HEAD、普通远程徽标文字最低分别为
  4.60008、4.77788、5.01030、5.19660:1。相邻色最小 OKLab 距离 0.15173，
  第 20 到第 1 色为 0.28591。对照图使用同一开发版 GraphLayer 的单线、四线及
  24 线匿名历史，覆盖 One Dark Pro 和 Default Light，未冒充原生窗口实拍。
- A18 **通过** · AI 检查、格式、国际化、TypeScript、前端及脚本测试、桌面构建通过。
  gzip 首屏 38,162 / 39,936，总计 438,768 / 524,288。扫描无源码映射或符号链接，
  已清理本轮构建目录；几何源码、Rust 和网站源码未动。
- W04 **未运行** · The color pass does not clear either OS's remaining GUI, performance
  or visual acceptance. Do not stage, commit or push.

### Ordered palette and multi-scenario demo (15:00 local)

- D17 · Keep twenty slots; the first five are blue, purple, green, yellow and cyan.
  Dark purple is separated from its neighboring blue without altering the remaining
  fifteen hues or action blue. Preserve the same palette on both sides of the
  geometry comparison so the user can judge line shape separately from color.
- A19 **通过** · 9 targeted palette/badge tests: all 21 themes, custom surfaces,
  first paint, cycle wrap and independent action blue. Minimum neighboring/wrap
  OKLab distance 0.1474; minimum line contrast 3.096:1, current badge text 4.60:1,
  other badge text 4.77:1. This is not a color-vision or native display claim.

- D18 · For an eligible paired join, give the lower fan drawing-only positions by relative
  rank between its neighboring surviving tracks. Delay its turn until the upper commit,
  then ease into the existing straight approach to the lower true node. The logical lane,
  node, parent, color and row bucket ownership do not move. If the projected spacing is
  too narrow, keep the previous routing.
- S09 **通过**（独立抽样）· 1,056 个几何样例，17,508 行、433,546 条路径；
  610 条延迟汇入（含覆盖线共 1,244 个路径变化）。检查 264,010 对关联路径，仅有
  端点顺序要求的 38,985 次交叉。另检查 60 次分段拼合、2,316 个单行视口及 303,288
  条路径元数据。此抽样不等于对全部 DAG 的证明。
- A20 **通过** · 几何、布局、配色、GraphView 与定位 5 组 65/65；源码检查、AI
  门禁和桌面构建通过。桌面 gzip 首屏 38,159 / 39,936，总计 439,124 / 524,288。
  未发现源码映射或符号链接；已清理本轮构建。几何源码 SHA-256：
  `27a0c6876ac43c7bc6ec1cba62f671ced42dae11c028063341dda0f6f3977b5b`。
- W05 **未运行** · 原生性能、Windows 及完整桌面验收仍未清除；不暂存、提交或推送。

### Direct-slant and softer light palette follow-up (15:19 local)

- D19 · Keep the preferred direct-crossing shape. Match the shorter upper approach
  to a group slope when spacing permits, using straight lead-in length and short
  tangent shoulders rather than an extra diagonal bend. Use real endpoints and a
  bounded fallback; never encode fixture lane IDs.
- A21 **通过** · Light color seeds refined without changing the first five slots,
  dark seeds, geometry or action colors. Average OKLab chroma goes from 0.1390
  to 0.1172. Across 21 themes, minimum line contrast including hover/selection
  is 3.09818:1; current branch label 4.58798:1, other branch labels at least
  4.81096:1. Minimum adjacent/cycle delta 0.14737. Targeted palette/badge suites
  3 groups / 10 tests, plus format and whitespace checks. The actual GraphLayer
  comparison uses Default Light, Catppuccin Latte and the eye-care theme.

- S10 **通过** · 对照初始直接斜穿（`37929d18`），1,056 个样例、264,010 对轨道
  未见额外交叉，60 个页拼接与 2,316 个单行视口通过；仅候选扇束改变。
  28px 行高样例的两条入线角差 10.14°→5.20°；距真实汇入点两道处法向距离
  在 22/28/36px 行高约为 1.57/2.03/2.60px，更近处按真实拓扑汇合。
- A22 **通过**（定向）· 5 个图形/定位等测试文件 65/65。离线 HTML 核对
  7 个控件、10 个旁例、38 个 SVG，无脚本或外链；对照两版用同一新色板。
  Mac 负载较高，本轮未重复全量源码、原生性能或 Windows 检查。未提交和推送。

### Accepted visual candidate and layer audit (15:35 local)

- D20 · User approved the direct-slant demo and softened light colors, not the release gates.
  The offline HTML, comparison image, replay scripts and raw geometry measurements are archived
  in `gitgt-angle.zip`, SHA-256
  `4f14f4bcadd5a8a7ef43bd7e632e37758fc4656f8d8a955752c91ccba2059821`.
- S11 **通过**（图层/离线）· 38 个 SVG 共 2,224 条路径、154 个节点。6 条工作树底线、
  2,146 条普通线、72 条精确共享覆盖；所有覆盖与对应基线同 `d`、颜色、线宽及虚实。
  层序工作树底线、普通父边、共享覆盖、真实节点；无内容溢出 Graph 列。新增回归
  覆盖短竖段拼接、三档密度、双向排序和单行裁切；几何单组 12/12。
- W06 **未运行** · 静态 SVG 与代码证据不等于原生窗口、真实缩放或双平台验收。

### Commit-grid shoulders and integrated verification

- D21 · The visible shoulder is the point where the diagonal transition meets its
  vertical lane, not the middle of the fillet. For eligible edges from the same
  visible commit, select one shared shoulder level for the entire directional
  group. The target levels are commit centers and exact adjacent-row midpoints.
  The upper and lower groups are independent. This keeps the alignment meaningful
  when sort order mirrors the drawing, rather than tying it to a fixture or pixel.
- D22 · Preserve straight runs between turns. Group alignment never takes priority
  over the actual parent, lane, node, viewport junction or confirmed background
  path. Explain rejected alignment in terms of the geometric constraint, and
  show an example; do not silently shift individual edges to cosmetically align.
- S13 **通过**（定向）· 两组贝塞尔接头共用半行高度和组级半径；28 px 图例的
  绿色偏差从 9.5 px 降至 0。1056 个样例共检查 264,010 对路径：保留 38,985 个
  必要交叉，无新增交叉；60 个分页切片、2,316 个单行视口、既有 29 道例逐条检查。
  核心布局、几何两套件 49/49；演示由实际 GraphLayer 生成，对齐参考虚线只出现在截图。
- D23 · Add a separate obstacle comparison to the demo: an unrelated commit's
  marker is a clearance disk, not a target or new merge. Preserve the true
  endpoints and common shoulders. Compare straight crossing with a bounded,
  tangent-continuous local detour; do not make unrelated lanes curve unnecessarily.
  The prototype does not establish that such detours are enabled in the app.
  The scoped SSR comparison checked 38 renders. For the 20-lane paired example,
  non-target ink clearance lower bounds are 15.36 / 20.158 / 25.92 CSS px in the
  three row densities, the same for either order. The separate detour samples
  (center, tangent, two separated obstacles, or clear) leave at least 2.01 CSS px
  in the sampled collision cases. Too little length or competing obstacles fail
  closed in the demo instead of moving a node, with no new product routing.
- A23 **通过**（中间集成，不是最终版本）· 在远端基线 `352569e` 的隔离工作树运行
  `pnpm check:ai` 和 `pnpm verify`：103 个 Vitest 套件／436 项，45 个脚本测试，
  Rust 220 项通过／6 个 opt-in 未运行。后续几何及行为修复完成后重新核验最终快照。
- S12 **通过**（已复现并修复）· 过期定位结果曾在取消后再发 Native 请求；
  正、倒序同一延迟响应测试均从失败转为通过。工作树差异请求可取消；草稿筛选
  不再接续旧页或污染分页缓存。磁盘与跨平台行为仍由原生回归单独验证。

- N07 **通过**（G09 原生取数子项）· 用未改动的生产 `git_graph.rs` 回放 10,201 个
  真实提交及独立长标题仓库。普通/轻量、正/倒序、分页/精确定位共 48 个观察点；
  校对 SHA、父序、页偏移、hasMore、total、layoutSeed 序列化、Git trace 调度。
  10,000 条上限后跳过重放；字节临界分别是 2,259→2,260 和 1,129→1,130 条。
  没有 WebView、渲染、选中状态或 Windows 证据，不能替代 G09 完整验收。
- A24 **通过**（列宽契约）· 基线中 Description 已达最小时会阻止 Graph 扩宽。
  Graph 主动拖改只限制自身宽度；未改变默认、其他列或缩窄裁切。先复现后修复，12/12。

- P07 **通过**（预算工具回归）· Desktop 首屏曾漏计 `theme-boot.js`，少计
  904 B。按产物索引计入、去重并拒绝文档中的无效路径，预算上限不变。
  测试覆盖首页与懒加载、路径边界、启动和总量上限。最终 gzip 大小随最终产物复测。

- P08 **通过**（定向等价；原型微基准）· 种子和已翻页前缀只推演 lane、颜色和截断，
  不再生成不会显示的行或边。2,200 行 × 64 道的同输入原型：140,800 条临时边归零，
  P50 26.16→10.59 ms；保留产物的堆采样 11.995 MB→3.544 KB，不是进程 RSS。
  正倒序、过滤、合流着色、空输入和截断等价；4 个定向套件 51/51。
  高负载下的合成样本，不替代最终原生性能基准。

- VIS-2c **通过**（站点构建 Chrome 抽样）· 宽度 390／768／1440，深浅色和
  reduced motion 环境下查看 FAQ、下载快照、键盘打开截图并操作下一张、
  缩放、Esc 恢复焦点、主题切换及页面横向边界。只访问隔离本地站点，外部请求模拟
  503；确认 DMG/EXE 地址显示，不等同公共网络下载、真机移动端或 Windows WebView2。

- A25 **通过**（本轮候选源码，远端基线 `352569e`）· 同高绘制、页面生命周期和
  lane-only 前缀回放同一份实现通过 `pnpm check:ai` 和 `pnpm verify`。
  104 个 Vitest 套件／439 项、46 个脚本测试、220 个 Rust 测试通过。桌面 gzip
  首屏 39,069 / 39,936 B（含主题引导 904 B）、总量 439,884 / 524,288 B；
  官网 44,495 / 49,152 B、截图 484,630 / 1,048,576 B。
- N08 **通过**（五个原生 opt-in）· 重跑真实 Git 冲突/变基两侧、图分页与过滤及标签、
  工作树边界、变基和重置恢复、状态与提交/暂存/标签/分支。五项均通过；第六项
  OpenPGP 仅有此前隔离测试结果，本轮主机未找到 GnuPG，不把历史结果算成当前复跑。
- C08 **通过**（验收材料）· 隔离基线生成候选补丁，`git apply --check` 干净应用，
  逐个文件 SHA-256 与候选匹配。未暂存、提交、推送或覆盖原工作树。实验绕线仅在独立
  demo 归档，不属于产品补丁。

- D24 · Overall UI accepted. A final usability pass keeps the eight-character commit ID in the
  grid and shows the full SHA on hover. No lane, column default, focus order or copy behavior
  changed. Saved the accepted design and both offline examples in [docs/git-graph-review](../docs/git-graph-review/README.md)
  as Markdown, HTML and SVG only. Network resources and scripts are absent from the two HTML previews.
- P09 **未通过性能验收** · 两轮 Node 和实际 WKWebView 合成对照：构桶中位数更快，
  2,200×64 前缀保留对象显著减少，整体同步滚动 p50/p95 均为 3/7 ms。
  但 64 道布局 p95 两轮超过 10%，单场景滚动也出现尾部超线；系统 CPU 空闲约 15%／6%。
  不把超线归因于噪声而忽略，也不把合成 FCP 当成交互到屏幕的测量。复测须更低负载、
  更多有效配对，且补齐真实原生流程。详见[性能 A/B 台账](../docs/git-graph-review/git-graph-ab-evidence.md)。
- MAC-10 **未通过全量验收** · 现候选的独立 arm64 Tauri Dev 已编译并启动。进程无法注册前台窗口，
  自动化只识别到原安装版而不是测试实例，未在原安装版上代测或改动用户仓库。该项只记录启动结果，
  不算当前候选原生交互或 Universal 安装通过。

- A26 **通过**（终稿源码和文档）· 嵌入 SHA 悬停提示及 `docs/git-graph-review/` 后，再在
  `352569e` 隔离候选通过 `pnpm check:ai` 与 `pnpm verify`：439 前端、46 脚本、220 Rust
  测试，桌面首屏 39,067 / 39,936 B、总量 439,861 / 524,288 B，官网预算不变。
  两轮 A/B 测的是 tooltip 前的精确树；最终图层、布局和配色的代码与这两轮对应输入一致。

## Delivery

- W01 **未运行** · No Windows target. No inference from another host, package or prior acceptance.
- Z01 **未运行** · Once all checks pass, pull with rebase, compare the accepted tree again, review
  each hunk, group by owning domain and keep geometry plus its direct tests/docs last. If content
  changes, revalidate. Confirm the accepted tree and actual remote target before any push.

## 2026-12-14 integrated follow-up

The platform and tool availability above was recorded **at each checkpoint**. For this follow-up,
C is the 352569eb-based [612-file input](../docs/git-graph-review/git-graph-acceptance.md)
(`41a4a53d…`), not the earlier 612-file B (`0fe24b83…`). Windows “整合 B” and “最终 B” mean C.
Twelve more Markdown records brought the snapshot to 624 files (`58048277…`) **before these edits**.
These hashes identify file manifests, not commits. No earlier pass certifies a changed input.
C supersedes D12’s two-cubic study: ordinary turns use a cubic; eligible diagonals have quadratic
fillets. Its twenty-color cycle starts with blue, purple, green, yellow and cyan.

- INT-01 **通过** · Mac SRC-C / AI-C and N01–05: the 612 inputs match the verification workspace;
  the three logs and ten attached report digests match the acceptance record. [Windows
  W-B01–05](../docs/git-graph-review/git-graph-windows-integrated-source.md) covers its own
  check and native tests, not a second full verify. N06 **未运行** on C: no local GnuPG.
- INT-02 **通过** · The 624-file snapshot matched exactly: 612 source entries + 12 reports, no
  extra files, symlinks or empty directories. All 231 relative Markdown file references resolved
  (not anchors or network URLs). The two HTML studies contain 38 and 8 inline SVGs respectively,
  no scripts or external dependencies. The obstacle study is a demo only.
- INT-03 **通过** · Both skill trees match all 15 manifest hashes across six skills. The active
  release workflow and Vercel config passed `checkWorkflowTriggers`; 33 in-memory variants were
  rejected (26 single omissions, three checkout references, manual draft creation, three site
  overrides). No workflow was dispatched. Both C production outputs had zero maps, symlinks
  or hits on the A06 markers plus nine QA, local-path and demo markers: desktop 122 files /
  2,986,490 B including six licenses; site 20 files / 607,520 B. This is not A07 cleanup sign-off.
- INT-04 **通过** · Across 21 built-in palettes, 126 foreground/muted × content/panel/alternate
  comparisons meet 4.5:1; minimum 4.6003:1 (Dracula muted on panelAlt). Token math does not
  replace native checks of custom colors, clipping, keyboard focus or DPI.
- INT-05 **通过** (individual cases only) · [Mac arm64](../docs/git-graph-review/git-graph-mac-arm64-integrated.md)
  checked 24-way history, selection, parent, diff and column resizing. At 23:09 UTC+08 the uninstrumented
  Windows x64 Dev (`64812a66…`, 125%) completed W-UI01–05, W-NAV01–04 and W-TXN01–08:
  windows/F11, three densities, linked and detached navigation, local Git writes and cancellation.
  Temporary refs and index were inspected. No GitGT process or associated
  WebView2 process remained at the exit check.
  Record: `GitGT-Windows-Integrated-Native.md` (UTF-8, one final LF), SHA-256
  `c22e7cc2c80c51d218da9a94c8f7a8794bd8c023811c765c8227674a0db5117e`.
- INT-06 **失败** · Mac arm64 Dev (`0cddc90f…`) MAC-N01, G10/G12: after checkout, the same
  selected SHA lacked HEAD in its detail labels even after refresh; reselecting restored it.
  After Fetch, moved remote refs remained on the old detail. The on-disk refs were correct.
- INT-07 **通过** (listed actions only) · MAC-N02–08: empty/shallow history, 64 vs 65 parents,
  linked navigation without checkout, detached ordering and paging, merge-parent diffs, blank
  message confirmation and repeat cancellation, direct nonblank commit, Pull/Merge/rebase,
  local tag and worktree creation, tab closure, three densities, English and Chinese. All 21
  palette choices were observed; one required a retry. Recheck that and the background window
  that was blank until raised or switched. Record: [redacted follow-up](../docs/git-graph-review/git-graph-mac-native-followup.md), SHA-256
  `345727a692d921604efa6a5e09c45eb25c8be816606a2801b84898b8ae0c954e`.
- INT-08 **通过** (listed actions only) · Windows x64 Dev (`64812a66…`) W-PC01–04/07–08:
  restart, clean exit check at 23:40:33 UTC+08, blank-message reauthorization, ordinary push
  to a local bare repo with force cancelled, 21 palette slots, row selection and keyboard
  location in a 24-lane history, rejecting an occupied worktree and retrying on another branch.
- INT-09 **未通过** · W-PC05: all eight settings choices changed, but native menus were still
  English after switching to an uncached non-English locale. W-PC06: ten tabs and the selected
  dark palette, language and density survived restart. One capture showed a light title bar
  with white text; cause **待核**. Neither observation certifies the next build. Record:
  [redacted follow-up](../docs/git-graph-review/git-graph-windows-native-followup.md), SHA-256
  `c3fc17b8af85862eccf0fceb0cfbba200518974181ce4b67db2a02475f718f39`.
- [MAC-REF-01](../docs/git-graph-review/git-graph-mac-ref-proof.md) **通过** (component regression only) · On C, the new checkout test first failed
  on a missing HEAD. C+refs changes only `GitGraphView.tsx` and its component test; its 612-file
  manifest is `1657d939ab383bae54551b73311ce67e2213b1c31af7c973b13055c6b302b47b`.
  The reference snapshot includes HEAD, branch, refs before display filtering and remote sources.
  Reload labels on snapshot changes without losing the selected parent or diff. Prettier,
  `tsc --noEmit` and four focused Vitest suites (78/78) passed, including Fetch, refresh,
  copy, stale replies and avoiding duplicate reads on scroll. This does not close MAC-N01:
  rerun native checkout, ref moves, tag changes and refresh on the actual integrated build.

**Not accepted.** [Open checks](../docs/git-graph-review/git-graph-open-gates.md) remain per platform.
The user waived physical Intel hardware only (not run, not a pass). A diagnostic Git path is
not default Rosetta acceptance. The Mac A/C refresh study changed the frontend only; Windows v3's
40 completed interactions and frame callbacks do not establish physical paint or comparable memory.
Keep P09 and M20 open; G01–15 and M01–19 require per-entry closure, not a blanket pass.
Website build/smoke, static review and a clean snapshot do not replace website acceptance, final
diff/ownership review, A07 cleanup or Z01 synchronization and revalidation.
