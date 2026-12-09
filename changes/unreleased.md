# Unreleased

## Git

- Pull now uses Git's native pull operation for the selected remote and branch, including ahead-and-behind histories.
- Merge confirmation exposes “Commit merged changes immediately” and “Include source commit messages”; defaults follow project-over-global Git settings and each choice applies to that operation only. Merge and Rebase honor repository hooks, never push implicitly, and keep failed operations available for recovery.
- Default Push uses the checked-out branch's explicit upstream refspec rather than implicit `push.default` matching; direct Rebase no longer inherits the Pull-only `pull.rebase=merges` mode.
- Fetch keeps source-specific remote-tag caches, skips tag transfer by default and preserves local-only or conflicting tags when enabled.
- Branch and tag dialogs distinguish local and remote entries, support loaded-row selection and guarded remote deletion.
- Reference filters use compact labels, tag sources are clearer across multiple remotes, and tag refresh sits before filtering.
- Push destinations use a searchable remote-branch picker while preserving same-name first pushes.
- Improve checkbox contrast in all registered themes and align tag deletion controls with the list.
- Give typed input text the primary theme foreground and medium weight while keeping placeholders muted; use danger text for remote/force delete choices without coloring Push Tags.
- Oldest-first history reloads from the beginning of the active query instead of reversing only retained pages.
- Make the full Date column header toggle newest/oldest sorting and open a right-click menu with the current order checked; newest first remains the default. Show graph density as three distinct icons after Show tags.
- Put remote source before branch scope and compact the search/action controls as windows narrow, preserving horizontal scrolling below their minimum widths. Toolbar buttons shrink their widths and gaps while keeping icon size, label size and icon-to-label spacing unchanged.
- Standardize no-color Git output and Unicode path display per invocation while keeping the user's configured credential helper untouched.
- Bound filter selector widths across history, branch and tag views; selected values truncate with a full shared tooltip while menu options remain readable.
- Emphasize deletion counts and keep selected branch/tag names in bounded scroll regions; omit Current branch from Tag deletion confirmation.
- Put Stash cleanup beside the dialog close action and require an explicit stash selection before Apply. Branch row deletion reuses the shared guarded dialog; one local-tag delete now offers an unchecked remote-tag option in confirmation.
- Keep enabled context-menu rows on the pointer cursor and disabled rows on not-allowed, including keyboard-highlighted rows.
- Add an on-demand per-project command history from the Git menu, project-title menu and workspace status bar. Show the latest 30 user-initiated Git operations, excluding UI refreshes, their silent reads and scheduled background fetch. Use the configured date format, a compact operation badge and denser output styling; place the highlighted history entry above Git configuration in both menus. Cap and redact recorded process data.
- Distinguish the comfortable history density with a line-spacing icon instead of the fullscreen icon.
- Remove confirmed unused path helpers, stale exports and orphaned header controls without changing active workflows.
- Make disposable Git tests return to the branch Git actually initialized, so CI does not depend on the runner's `init.defaultBranch`.
