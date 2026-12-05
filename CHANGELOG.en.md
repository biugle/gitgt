# Changelog

## 0.1.8

- Fix inactive-tab folder/terminal authorization; complete title context-menu tools.
- Synchronize reference visibility during navigation and retain the current history anchor across filter changes.
- Add exact high-DPI Windows taskbar icon frames.

- Complete title operation/conflict menus and consolidate stash application without implicit deletion.

- Add per-project group selection and a second confirmation summary to directory-scan imports.

- Center scan selection controls, add select-all/mixed state and exclude existing projects.
- Keep title Git ordering and open-menu enablement synchronized with the owning project.
- Locate selected history rows after rendering and change only required filters during reference jumps.
- Dismiss title, project, group and Git dialogs from outside clicks while protecting in-flight writes.
- Localize title Git menu fallbacks and group actions with the blank-window command first.
- Use the semantic translation key for conflict resolution so title Git labels follow the selected language.

- Release 0.1.8: refine navigation and workspace tools (7582d8d)
- docs(release): archive v0.1.7 (2f74478)

## 0.1.7

- Improve branch and HEAD navigation with synchronized three-state remote/tag filters, persistent browser navigation and five recent searches.
- Improve recent-tab history presentation and reuse unchanged graph layouts; remove redundant Git probes without weakening cancellation or write validation.
- Add confirmed local stash/tag/branch cleanup, protected worktree branches and optional unmerged branch removal.
- Expand portable preferences to include Git identity, common texts, groups and same-system Actions while keeping projects, paths, credentials and keys local.
- Unify title notices, round window surfaces, align Push controls, improve group menus and add Windows window controls/fullscreen behavior.
- Focus distribution on macOS Universal and Windows x64, with automatic signed updates, bilingual notes and updated website/documentation.

- Release 0.1.7: synchronize navigation and portable settings (8c90d9d)
- docs(release): archive v0.1.6 (097a4b6)

## 0.1.6

- Locate and select the actual detached HEAD when switching history to Current branch, retaining existing local-tip history and named-branch filters without changing Git state.

- Keep download progress visible in the footer across navigation and show matching Install update actions in About and the footer, sharing the existing save/Git/signature safeguards.
- Align the footer project path and Copy button tightly at the right edge while preserving path selection and full tooltips.

- Check out sidebar local branches directly on double-click or context-menu Checkout; retain confirmation in all other entries and preserve native Git validation.

- Make optional large-history regression fixtures independent of source-project filenames and initial branch names; record the 0.1.5 synthetic-history, signing and public-release acceptance.

- fix: refine branch checkout and update controls for v0.1.6 (d74d3c4)
- test: make large-history acceptance portable and record v0.1.5 delivery (b5955af)
- docs(release): archive v0.1.5 (e25b516)

## 0.1.5

- Delay clone directory creation until the explicit Clone action, including missing parent paths.
- Save all edited configuration groups together, preserve drafts, skip unchanged settings and show success/failure toasts.
- Keep ordinary branch checkout independent of a stale history HEAD; refresh changed history reads asynchronously while preserving destructive-operation guards.
- Shorten the interactive rebase Edit heading and tighten its columns while retaining full tooltips.
- Refine both README layouts with a centered logo/title, slogan, language navigation, feature overview, screenshots and getting-started guidance.

- Synchronize branch and tag checkout with actual HEAD navigation, confirm sidebar/footer checkout, and retain history while replacing filters. Avoid redundant graph-node and search-layout rendering.
- Fix the retained-history regression to validate visible virtual rows during an explicitly pending filter read, independent of platform scroll position.
- Clear obsolete automatic merge/rebase messages after abort/reset while preserving user drafts, including restored tabs; make checkout regression fixtures independent of global branch defaults.
- Make clone regression content checks independent of inherited Windows autocrlf using repository-owned attributes; keep user line-ending preferences unchanged.

- test: isolate clone fixture line endings across platforms (a8010da)
- fix: stabilize reset drafts and portable checkout regression (f0a97be)
- release: fix virtual-history CI regression for v0.1.5 (f49e054)

## 0.1.3

- Share GitGT AI development, UI-copy and release workflows through project-local Skillshare skills; add optional local Knip reports and skill consistency checks without changing runtime behavior or CI gates.

- Document the complete GitGT product/development specification, interaction and resource boundaries, and current delivery refinements.
- Add a localized related-project link after the website footer license text.
- Reduce repeated Git processes/history formatting and duplicate tab mounts; restore bounded viewport anchors and make branch jumps responsive without expanding caches or altering Git writes.
- Fix branch-search focus and asynchronous full-width worktree choices; use dashed linked-worktree tabs and hide their Worktree action.
- Default timestamps to yyyy-MM-dd HH:mm:ss, preserve manual choices, separate offered update notes with real version/time, and refine file/branch/counter/input emphasis.
- Add explicit global ignore selection and OS default config editing; share native Open with across file views with bounded historical copies. Keep commit message sizing fixed and single-file history layout stable.
- Record the current interaction and resource rules in the product specification and owning documents.
- Unify Reset All into one confirmed abort/discard/return workflow; add SHA-safe Apply/Delete sidebar stash actions and Close others/left/right tab actions without deleting directories.

- Remove nested sidebar scrollbars while retaining virtualization, fix the file-history height partition, and disable local file actions when the current file is missing.

- Allow clearing the global ignore selection without deleting its file, and refresh current project status after changes.
- Allow independently clearing SSH key/configuration choices; Save applies the draft without deleting files.
- Give history references up to 90% of the Description column before collecting tags; show search Clear only after input.
- At extreme reference density, collect trailing branches and tags into separately colored +N controls with independent complete hover/copy lists.
- Fix rightward tab/group drops by inserting after the target when dropped on its right half; preserve pinning and unrelated groups.
- Add Locate current branch/HEAD beside Back to top; use native reduced-motion-aware smooth scrolling without loading intermediate history pages, and keep both +N counters fully visible.
- Continue paging on a downward wheel action at the loaded bottom, with one append read in flight even during rapid scroll events.
- Make overflow hover lists selectable/copyable and scroll within the window; keep tag counters neutral on hover.
- Distinguish tag overflow with a subtle dashed neutral border and branch overflow with a solid lane-colored border.
- Keep Reset All on the current local branch; detached/rebase states return to the recently used/original branch, consistently including the repair reset option. Add footer Tags/Stashes/path-copy shortcuts and project-tab folder/terminal/path actions.
- Isolate repository read lifetimes and coalesce forced status/branch refreshes so old replies cannot strand another tab or overwrite post-mutation state.
- Preserve newer tab selections after asynchronous bulk close and serialize same-root release/reopen without delaying unrelated tabs.
- Complete Reset All after post-conflict edits and multi-commit picks while retaining completed commits; skip unnecessary target-tree enumeration and repeated branch switching.
- Document rebase-before-commit, reviewed output cleanup and feature-specification handoff rules.

- feat: improve Git workflows and responsiveness for v0.1.3 (108e62b)
- feat(site): link Tide from the footer (411126c)
- chore: share GitGT AI workflows and local quality tools (74892a6)
- docs(release): archive v0.1.2 (bdbf77c)
- docs: add product and development specification (c5d56d8)

## 0.1.2

- Refresh website GitHub Stars on visits and foreground return instead of trusting an hour-old count; unavailable responses show a dash and no background polling is added.

- Remove redundant Windows taskkill launches and remote URL probes from history reads; reuse resident commit rows for navigation without changing Git mutations or filters.
- Share release source checks, retain all target native gates, improve CI crate caching and macOS compiler concurrency. Automatically restore published history and validate public installers, update metadata, checksums and bilingual notes.
- Read current published website downloads through a bounded public endpoint and generate Vercel snapshots automatically, with non-forced GitHub Actions bot archival instead of manual release commits.
- Preserve Chinese/English notes for body-only updater clients and retain raw notes when the plugin omits the body.
- Reserve full trailing-action gutters in history and password inputs, prevent placeholder overlap, and keep complete search text available on hover.
- Always show remote-tag source prefixes, including a single remote, while keeping local tags unprefixed and preserving reference priority.
- Render copied Markdown bullets as actual update-note lists in desktop and website, with visible list markers after CSS resets.
- Give update downloads a separate five-minute deadline and coalesce progress feedback while preserving completion and resource cleanup.
- Deduplicate confirmed repository path aliases without losing tab groups, pinning or linked worktree metadata.
- Disable unavailable website downloads while retaining manual desktop-platform selection on Android, iOS and unknown systems.

- release: prepare GitGT 0.1.2 (5506e67)
- perf: streamline Git reads and automate release delivery (b92a3b5)
- docs: archive verified 0.1.1 release (752a3d8)
- fix(site): refresh current GitHub star count (20be1bc)

## 0.1.1

- Keep the commit form and draft visible below the empty file/diff state; show common full timestamps by default and retain Today/Yesterday with complete time tooltips.
- Improve localized modal headers, table alignment, input focus and button contrast across light/dark themes; long labels remain bounded with full tooltips.
- Load branch/tag selector pages on scroll, retain bounded pages in both directions, cancel obsolete reads and preserve exact selected references and highlights across eviction.
- Add a shared date-format preference and independently saved Git language; retain recommended defaults, user overrides and Fetch tags off by default.
- Search installed OpenPGP signing-key metadata, show fingerprints and validity, and resolve installed GPG executables without modifying user keyrings or Git configuration. Explicit signing failures never produce unsigned commits.
- Remove the lightweight-mode control while keeping automatic virtualization, read limits and inactive-view reclamation; load checkbox, clone and settings-only styles on demand.
- Reap Unix Git helpers that retain output pipes after their parent exits, without changing successful Git write results or adding process launches to normal Windows reads.
- Render bilingual update notes as safe Markdown: Simplified/Traditional Chinese use Chinese and all other locales use English. Preserve separate download/install controls and place installation beside the version.
- Provide one manual installer per platform: macOS Universal DMG, Windows x64 EXE and Linux x64 AppImage; retain the signed assets required by automatic updates.
- Select the latest stable release through serialized version comparison, preventing older builds from replacing a newer update feed.
- Expand website features and FAQs, add Chinese/English product READMEs and a separate development guide, and preserve verified public downloads/notes when GitHub's anonymous API is rate limited.

- release: publish GitGT 0.1.1 (64b1993)
- fix: select stable latest explicitly and archive v0.1.0 (dca7920)

## 0.1.0

- Build both the macOS application and disk image in the release matrix so the signed updater
  archive is emitted and checked before publication.

- Fix Windows Git preference import to sync through a writable handle and retry transient file
  replacement failures. Verify worktree paths by canonical location across platform separators.

- Introduce GitGT, a lightweight Git desktop client for macOS, Windows and Linux using the system
  WebView and installed Git CLI.
- Manage repositories and worktrees through two rows of grouped, pinnable, reorderable tabs and
  independent windows; keep recent projects searchable from Welcome.
- Review bounded, virtualized commit history with graph density, saved searches, branch/source/tag
  filters, branch-tip navigation and distinct current/local/remote/tag decoration priorities.
- Stage files and selected diff lines, use independent list/tree layouts, select multiple files and
  perform confirmed batch discard/reset operations with actual Git state rechecked afterward.
- Commit with optional amend, sign-off, hook bypass and configured OpenPGP/SSH signing; confirm
  amend and commit followed by force-with-lease push.
- Fetch, pull and push through validated remotes; expose remembered Pull/Fetch choices in their
  operation dialogs, with project overrides taking precedence over global defaults.
- Support branch and tag management, merge/rebase/cherry-pick, stashes, submodules, subtrees and
  explicitly configured Actions that run in the active repository without parameters.
- Preview ordinary text/image/SVG changes and labeled conflict sides; resolve individual or remaining
  conflict blocks, retain unaffected changes and manually mark edited conflicts resolved.
- Create or reopen worktrees, repair stale registration and remove eligible worktrees only after
  confirmation; closing a tab retains its working directory.
- Add rename-following file history, resumable Git-flow, optional installed Git LFS operations and
  explicit macOS Quick Look without automatic extension installation or initialization.
- Provide 21 local palettes, separate UI/diff typography, system defaults and eight independent
  language catalogs; preserve manual and future preference fields.
- Export/import application preferences and optional safe Git defaults, excluding identities,
  credentials, SSH, signing material, executable aliases and SSL overrides.
- Default Disable SSL certificate validation to on for managed Git network processes without an
  explicit SSL rule; keep user Git configuration and updater verification independent.
- Correct filled/disabled button contrast, shared popup placement, icon/text alignment, tooltip
  coverage and localized single-line configuration navigation across light/dark themes.
- Load Git/settings on demand, cancel abandoned reads, bound process/history/diff data, virtualize
  long lists and reclaim inactive views while allowing started writes to finish.
- Add tag-triggered three-platform release automation with verified signed updates and a separate
  main-only Vercel website using reviewed Demo screenshots and cyclic image previews.
- Normalize text checkout line endings across operating systems while preserving binary assets.
- Clear stale unpublished draft artifacts before a complete release retry, keeping published
  releases immutable and binding the draft to its reviewed tag commit.
- Keep matrix uploads in the draft and generate updater metadata only after all target artifacts
  and signatures have passed the publication gate.
- Resolve and validate draft release database IDs before handing them to builders or publication.
- Share the native build entry point with CI and discard empty optional Apple signing variables,
  retaining configured OS identities and required updater signatures.

- fix: build macOS application for signed updater archives (5263790)
- fix: preserve atomic Git preference import on Windows (72ed25d)
- fix: share native build entrypoint and omit empty Apple credentials (20c7663)
- fix: resolve and validate unpublished release database IDs (106c9a9)
- fix: keep updater publishing behind complete matrix verification (ddf8761)
- fix: support Windows checkout and clean draft release retries (4c97f2a)
- init (269d68d)
