# Changelog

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
