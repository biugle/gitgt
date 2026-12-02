# Verification

GitGT checks its own implementation. Prior results from source projects do not establish GitGT
acceptance. This record separates source gates, actual Git behavior, OS UI and package integrity
from unrun installation and upgrade checks.

## Complete source gate

Run `rtk proxy pnpm verify`. It executes formatting, TypeScript, frontend/script tests, runtime
contracts, Rust formatting/check/tests, desktop production build/budget and website build/budget
sequentially. Do not run Rust and TypeScript gates concurrently.

The latest completed local gate on 2026-12-03 passed 61 frontend suites / 207 cases, 25 script cases
and 156 native cases. Five explicitly enabled large-history cases remain ignored in the ordinary
gate. Earlier runs exercised them in an isolated authorized large-history copy; they are not counted
as part of the latest 156 passing cases. The first-release regression also reran all five successfully
against an isolated 7438-ref / 1951-tag copy, without mutating the source repository. Private raw logs
remain outside published source.

| Resource                      | Measured bytes | Approved ceiling |
| ----------------------------- | -------------: | ---------------: |
| Desktop startup JS/CSS gzip   |         32,691 |           32,768 |
| Complete desktop JS/CSS gzip  |        363,542 |          524,288 |
| Website JS/CSS gzip           |         38,369 |           49,152 |
| Six reviewed Demo screenshots |        514,234 |        1,048,576 |

These are compressed resource sizes, not process memory measurements. Re-run the production gate
for the exact release commit; CI runs it on every release target before publication.

## Actual Git regression

Native tests use disposable repositories and owned local remotes. They check resulting objects,
refs, index entries and working files, rather than merely checking command construction.

| Area                | Exercised behavior and boundaries                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| History             | Paging, filters, ordering, exact branch-tip location, ref priority/ellipsis, excessive refs and bounded retained pages                                                                     |
| Files and commits   | Stage/unstage, selected-line patches, stale-preview refusal, batch operations, sign-off, author overrides, amend, hooks and configured signatures                                          |
| Branches and tags   | Local/remote checkout, editable tracking branches, rename/delete, tag create/remove, local bare pushes and lease failures                                                                  |
| Pull/Fetch          | Reference defaults, selected merge flags, actual two-parent merge logs, pruning, tag retention, safe conflicting-tag failure and remembered project overrides                              |
| Stashes and rebase  | Apply/pop/delete, stale stash SHA, conflicts preserving stash, cherry-pick, interactive multi-selection squash and operation recovery                                                      |
| Conflicts and reset | Per-block current/incoming/both, remaining-block resolution, ordinary surrounding diff, CRLF/diff3, deletion/executable/binary variants, manual resolution and stale destructive preflight |
| Worktrees           | New/existing branch modes, occupied/locked/open worktree refusal, retained directories on tab close, repair/prune and confirmed deletion                                                   |
| Optional tools      | Rename-following file history, resumable feature/release/hotfix Git-flow, installed local LFS object operations and explicit Quick Look process cleanup                                    |
| Resources           | Abandoned read cancellation/reaping, classified output limits, streaming reset fingerprints, write completion after disposal and inactive-view reclamation                                 |
| Configuration       | Atomic persistence, future fields, safe transfer allowlist, inherited project/global values, extended Git modes and no writes for untouched defaults                                       |

Git LFS is optional. Acceptance used an installed extension and initialized only disposable repositories;
application startup and opening the LFS dialog neither install nor initialize it. No regression pushed
refs to a user remote or reset a user repository. Large-history preparation and privacy boundaries are
in [the regression workflow](../changes/git-acceptance.md).

The user-selected Disable SSL certificate validation default is on for managed Git network processes
without an explicit rule. Tests verify child-only defaults, explicit global/local/URL SSL precedence
and unchanged Git files. Updater HTTPS and package signatures remain independent.

## UI and lifecycle acceptance

Actual macOS acceptance used a newly packaged GitGT with only invented Demo commits, paths and authors.
English/Default Light and Chinese/Default Dark views exercised history, staging and conflict previews,
branch navigation, selected lines, input copying, shared popups, configuration groups and normal/filled/
disabled actions. Pull/Fetch dialogs closed after successful operations without a redundant prompt;
reopening Fetch retained the chosen options. All 21 palette primary/destructive normal/hover pairs
pass contrast tests. Checkbox/icon/file-text grids and single-line configuration navigation were checked.

Frontend regressions cover 5000-row virtualized keyboard navigation, selection scope, A→B→A late reads,
hidden/show draft retention, deferred reclamation during writes/dialogs and unchanged snapshot reuse.
An explicit external edit retaining the same Git M status reloaded after Refresh. These checks exercise
specific resource boundaries; they cannot establish the absence of every possible memory leak.

Development and production previously ran simultaneously with distinct bundle/configuration/WebView
identities. Development updates stayed disabled. Quick Look started an owned historical-file preview;
application exit reaped the child and removed its directory. The system preview's contents were not
visually inspected by automation.

Current user preferences were restored byte-for-byte from a persistent private backup after the latest
normal exit. Global Git configuration hashes were unchanged. Temporary fixtures and superseded build
outputs were removed, and the current standalone App was relaunched for human acceptance.

The independent website exercised desktop/mobile and light/dark layouts, English/Chinese/French copy,
actual Demo screenshots, looping previous/next navigation, retained zoom and one active image. The
unpublished state stayed honest, and resize-burst regression passed without console warnings. Screenshot
capture and encoding do not alter UI contents; only reviewed Demo WebP images enter source.

## Local macOS packages

The current macOS Universal App and DMG built for x86_64 and arm64. Complete local ad-hoc App signature,
DMG checksum, read-only mounted signature, matching binary and Applications link passed. The actual
updater archive verified against the configured project public key using the updater's existing
minisign verification library and a fixed-size streaming buffer. Local ad-hoc signing verifies
integrity; it is not Apple Developer ID signing or notarization.

Observed small-Demo native RSS varied around 60–80 MiB, excluding WebView helper processes. Do not
report it as total application memory or infer a fixed saving. Footer sampling explicitly reports
native RSS and pauses when hidden/unfocused. Local raw measurements and package hashes stay in ignored
acceptance artifacts, which never enter installers or published source.

## Release acceptance boundaries

A pushed version tag builds macOS Universal, Windows x64 NSIS and Linux x64 AppImage/deb. Publication
waits for every target and verifies all updater signatures before creating a single manifest.
The [v0.1.0 release workflow](https://github.com/biugle/gitgt/actions/runs/46933590122) passed preparation,
the complete source gate and packaging on all three targets, then verified updater signatures and
published the [release](https://github.com/biugle/gitgt/releases/tag/v0.1.0) from commit `5263790`.
The downloaded public installers matched SHA256SUMS and download metadata; the macOS, Windows,
AppImage and deb updater signatures also verified locally with a fixed 64 KiB streaming buffer.
The Universal application contains x86_64/arm64 and its complete ad-hoc signature verifies. The
stable updater feed returns HTTP 200 and version 0.1.0 after explicitly setting the Latest label.
The public DMG checksum and read-only mounted signature passed; its binary matches the updater
archive and its Applications link is present. The prior process exited normally, and the verified
public application launched visibly with the user's saved preferences. Its actual native update
check returned “You are up to date.” The local website displayed version 0.1.0, all four installer
links and their SHA-256 values. The application is left on Welcome for human review.
The first legacy-label publication exposed a missing Latest designation; the next-release workflow
now serializes explicit semantic selection, with a regression for initial/newer/slower-older versions.
Those selection tests do not claim a second release or a real two-version upgrade was performed.

Windows/Linux interactive installers, Intel macOS GUI, Developer ID/notarization and an actual signed
two-version upgrade have not been exercised locally. A first release cannot by itself demonstrate a
real previous-to-next upgrade. CI build completion is separate from manual target-OS installation
and GUI acceptance. Never describe those unrun checks as passed.
