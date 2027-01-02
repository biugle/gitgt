# Unreleased

- GitGT License 1.0 allows free workplace use of the official client and attributed noncommercial reuse. Commercial redistribution and integration require prior written authorization. Earlier MIT grants remain valid.

- Enable the optional single-file editor in General. Choose Edit project file beside the file filter or from the empty status page. Open worktree files and Git, SSH, ignore and application settings in a large dialog. The header shows the file type and extension and provides a save icon, Undo, Redo and Find. The footer keeps Save beside Close. When closing a modified file, choose Save, Don’t save or Cancel. Switch highlighting beside the file format. Clicking the backdrop leaves the editor open. Click the eye and file name or path to edit Git and SSH configuration files. In About, click the preferences path or `error.log` marked with an eye. Turning the editor off restores the original actions. File selection and path changes still work as before. The editor loads on first use and supports multiple cursors.
- Edit UTF-8 project files and supported Git and SSH configuration files up to 16 MiB and 500,000 lines. The editor pauses highlighting for large files and long lines. App preferences retain their 128 KiB limit and the error log retains its 2 MiB limit.
- Expand Replace in the Find bar or press Cmd+Option+F on macOS or Ctrl+H on Windows. Match case or whole words, replace one or all matches, or leave the replacement empty to delete them. Cancel a scan in progress or undo Replace all in one step.

- Connect Gitea accounts, including self-hosted installations under a subpath. Review and merge PRs, read issues and export source. Gitea Blame requires a local copy.
- Use the same diff menu in local and hosted comparisons. Word Diff highlights changed words. In Side by side, arrows show the current layout. Click to switch between columns and stacked panes. The tooltip names the next action. Flow Diff connects compact columns with colored ribbons.
- Follow one-sided additions and deletions across columns or stacked panes with a theme-aware dashed line per block. In Flow Diff the line extends from the ribbon tip.
- Open with in interactive rebase previews opens the file at the selected commit.
- Turn on Three-way comparison in the conflict toolbar to inspect Base, Ours and Theirs while resolving conflicts.
- Git settings → Preview can expose a syntax highlighting button, hidden by default. Activate it separately in each preview.

- Watch the GitGT demo in the website’s **Video demo** tab or open it on Bilibili. The player loads only when selected and stops when you return to screenshots.
- Both READMEs now link common tasks to short examples, including fixing a bug in a separate worktree and staging a few lines. Expand each guide for details.
