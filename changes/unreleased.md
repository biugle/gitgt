# Unreleased

- Restore the most recently used open repository tab on startup and explicitly locate the refreshed HEAD after successful Pull.
- Show directory scan progress, offer import-only or import-and-open, and add project-list shortcuts to the active project title and path.
- Share a searchable, keyboard-operable project chooser from the tab + menu, project title and Git footer path; add group project submenus with Open all.
- Add keyboard branch selection, checkout and history location, and keep project choosers open beneath project context menus.
- Preserve Git's branch order in the sidebar while keeping current-branch and worktree indicators.
- Route every Pull entry point, including the Pull dialog, through the refreshed-HEAD locator; drain overlapping status/ref reads and land directly on the new row. Also target HEAD on first open in oldest-first mode and honor automatic update downloads after startup and manual checks.
- Keep project context menus inside the searchable project dialog, remove New group from the project + menu, and add safe group-deletion choices.
- Compact the searchable project picker, add a top-right close control, and merge group moves against the latest shared workspace to avoid stale-group errors.
- Add the Blame hover timestamp, compact the project title, keep one clickable project path in the Git footer (41vw maximum) and truncate long top status messages with full hover text.
- Route every current-HEAD change through the shared post-refresh locator, including Pull, commit, Reset, Cherry-pick, Revert, Checkout, merge/rebase and Git-flow; recover targets excluded by the active search/scope and open oldest-first history at HEAD.
- Default a repository with no saved history-order preference to oldest-first and open directly on current HEAD; preserve existing per-repository order choices.
- Disable auto-capitalization and correction for project, group, worktree, branch, tag, remote and Git-flow names so edits preserve the user's exact casing.
- Make branch-scope choices locate their explicit destination: All/Related/Current go to worktree HEAD, a selected local branch goes to its tip, and search recovery keeps that chosen scope.
- Route SHA, reference, scope and post-operation history jumps through one cancellable locator and ordered filter-candidate planner; preserve explicit scope and unrelated filters, and apply a relaxation only after finding the exact target.
- Add Open repository to the native File menu and project-title context menu, both using the searchable project switcher.
