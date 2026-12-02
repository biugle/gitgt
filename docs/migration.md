# Migration sources and scope

This project starts from the supplied Appbox platform shell and Tide's desktop UI and Git domain.
The user requested Tide's existing Git behavior and visual conventions to be preserved before
optimizing them. Source checkouts are references and remain unmodified.

| Source              | Carried into GitGT                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Appbox              | Tauri shell, settings/schema compatibility, language, native chrome, signed updater, atomic persistence, independent website and release tooling                               |
| Tide UI             | Compact desktop/settings layout, 21 local UI palettes, shared color properties, packaged code/diff font choices and separate UI typography                                     |
| Tide Git            | Repository status/index, diff/staging, commits/options/identity, branches/merge/rebase/reset, history graph/ref filters, remotes, stash, tags, repository Git settings/actions |
| SourceTree captures | Welcome repository creation/grouping, Git toolbar, left navigation, dedicated file state layout and commit author interaction                                                  |
| GitGT extension     | Two-row group/tab management, independent repository windows, worktree management/reopening, list/tree file layout, graph density                                              |

The Tide editor, AI/providers, editor language services, terminal sessions, unrelated file explorer and task system are excluded. Necessary small helpers are copied into feature/native boundaries and do not import those domains. The system terminal button launches a user's terminal and is separate from an embedded editor terminal.

Palette migration retains UI colors and preview metadata, not editor, CodeMirror or terminal theme
adapters. Five font families reuse local source font assets with their OFL notices; Consolas and system
families remain installed-font choices. Original GitGT branding does not copy Tide's mark.

Preserved behavior and added limits are recorded by source owners and actual acceptance results in [verification](verification.md). This document describes scope; it is not a claim that every platform test or signed upgrade has passed.

The Tide status-bar `BranchMenu.tsx` is also migrated and adapted to GitGT workspace ownership,
remote-only browsing and the existing typed Git mutation/confirmation boundary. Its search/grouping
behavior is retained; editor-specific global overlay state is not introduced.

The bundled file-type atlas in `src/features/git/lib/file-icons.json` is a static snapshot of
Material Icon Theme 5.40.0 from the supplied source project's generated atlas: 211 symbols, 150
extensions, 51 special filenames and 55 folder names. It retains each symbol's original view box,
uses one SVG sprite per active Git view and has no runtime icon/editor dependency. Its MIT license
is shipped in `public/licenses/MaterialIconTheme-MIT.txt`. The earlier minimal glyph atlas has been
replaced; no material-icon-theme package or supplied checkout is needed to build or run GitGT.
