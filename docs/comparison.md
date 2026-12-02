# Git GUI capability review

This review compares the installed SourceTree macOS UI with current GitGT source. SourceTree menus
were read without repository mutations. It is a capability/design review, not a claim that every
platform or operation has been executed. The five selected additions below are implemented in this release. Other proposals remain excluded by the user’s scope decision.

## Covered core workflows

| Area                   | GitGT                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| Repository acquisition | Open, clone with source validation, initialize, scan, recents                                   |
| Working copy           | Staged/unstaged lists and trees, multi-selection, stage/unstage/discard/delete/ignore           |
| Review                 | Text split/unified diff, image/SVG comparison, blame, path/content copying                      |
| History                | Paged graph, refs, search, date/scope/source filters, commit detail and navigation              |
| Branches/tags          | Create, checkout, rename/delete, fetch, tracking counts, tag browsing and Add/Remove            |
| Integration            | Merge/rebase/cherry-pick/revert/reset, interactive contiguous squash, continue/skip/abort state |
| Conflicts              | Current/incoming/both, per-block or remaining blocks, fingerprints and actual index refresh     |
| Stashes                | Create/browse/apply with optional removal, file diff                                            |
| Nested repositories    | Submodules and subtrees with guarded native Git operations                                      |
| Tools/configuration    | Custom Actions, folder/terminal/remote opening, identity/SSH/signing/common Git preferences     |

GitGT additionally provides two-row grouped/pinned repository tabs, worktree reopening/maintenance,
optional separate windows, inactive view reclamation and independent appearance/portable application settings.

## Selected additions and excluded proposals

| Capability visible in SourceTree                             | Current GitGT boundary                                                              | Value / cost                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Log Selected                                                 | Implemented: paged rename-following history with historical-path diff               | High value for finding when a file changed; medium implementation and paging/rename complexity      |
| External Diff / external merge tool                          | Internal previews and block resolution; no configurable external tool integration   | High value for complex merges; medium path/template/exit-state validation work; previously deferred |
| Create Patch / Apply Patch                                   | Partial staging exists; no patch file exchange UI                                   | Useful offline review; medium preflight/path/conflict boundary work; previously deferred            |
| Mark Resolved / Mark Unresolved                              | Implemented: marker-checked manual marking; regenerate markers remains available    | Useful after editing externally; medium marker/index/binary safety work                             |
| Git LFS initialize, track/untrack, pull/fetch/checkout/prune | Implemented: optional initialization, track/untrack, fetch/pull/push/checkout/prune | Useful for asset repositories; medium extension availability/output/error handling                  |
| Archive selected commit                                      | No selected-commit ZIP/TAR export                                                   | Small implementation with destination and submodule boundary decisions                              |
| Create Pull Request                                          | View Remote exists; no provider-specific compare/PR shortcut                        | Small for browser-only providers; larger for authenticated provider APIs                            |
| Git flow wizard                                              | Implemented: local feature/release/hotfix wizard with resumable plans               | More scope and configuration; suitable only for teams using that workflow                           |
| Quick Look                                                   | Implemented: explicit bounded macOS system viewer                                   | Small platform-specific convenience; does not improve all three platforms                           |

## Design refinements adopted in this release

Branch labels share the history lane hue, with emphasis retained through fill, border strength and
weight. Current/HEAD remains strongest, followed by local branches, remote HEAD, remote branches and
neutral tags. Long labels use bounded middle ellipsis and complete tooltips; branch refs never enter
+N. Ahead/behind remain separated. Navigation and state-dependent menu enablement stay independent
from unrelated filters and mutations.

Large histories use bounded pages and virtual rows instead of retaining unlimited DOM/data. This is
an explicit resource boundary; target location queries preserve navigation to commits beyond a retained
page. Manual OS/installer/update acceptance is reported separately from source checks.
