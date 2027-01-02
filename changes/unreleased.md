# Unreleased

- In Organize branches, switch the merge target and see upstream counts. Select all skips retained branches and follows your filters. Delete counts and removes merged picks. Force delete covers the full selection. Remote deletion is off by default and requires two confirmations.
- Lock linked worktrees or preview and confirm removal of clean, closed merged worktrees while keeping their branches. Recheck disk contents before saving or discarding edits.

- Drag selected files between Unstaged and Staged, including onto the destination header or empty space. Changing focus between rows or refreshing an identical file list keeps the drag active. Multi-file drags show a stack and the exact number of files being moved. Drop an unselected row to move it alone. Escape cancels and conflicts stay put.

- Enable the built-in editor to compare two or three texts from General or File status. General wraps the two file tools so both labels remain readable. Each pane has its own highlighting switch, on by default. Comparison and history titles retain the file suffix. Identical drafts show a larger accent message.
- Show file encoding defaults on under the editor. Turning either switch off skips extra format reads. Local previews show available encoding and line endings beside the filename. Hosted patches use the same controls and report unknown encoding when only a patch is available.

- On macOS, choosing Paste in the file editor or a manual comparison pane now pastes once without a second WebKit menu.

- Build Linux x64 DEB and AppImage packages separately with the manual Linux packages workflow. Linux upgrades are manual.

- GitGT License 1.0 allows free workplace use of the official client and attributed noncommercial reuse. Commercial redistribution and integration require prior written authorization. Earlier MIT grants remain valid.

- Edit a file or compare texts from the application menu, macOS menu bar icon or Dock. Right-click in the editor to copy paths or reveal the file. Open file or line history in File status, the graph and the editor. AI actions appear first. Find follows the editor filename. JSON drafts have separate Format and Minify actions. The editor keeps encoding, line endings, highlighting and JSON tools in the lower left. File status and commit history show encoding, line endings and the same highlighting control after the filename.

- Drop a repository folder to open it. With the editor enabled, choose a text file in General or drop it onto GitGT. Double-click the title to reveal it. Historical file menus can edit the current local file.
- Find and replace with regular expressions. Format JSON explicitly, then choose compact or formatted output on save. Inspect line history from the editor or the commit graph. The graph preview groups encoding and highlighting after the filename.
- Open or paste two texts, then add a third for a single aligned three-column comparison. Edit each draft with multi-cursor selection, regex search and replace, undo and JSON tools. Background clicks keep the dialog open.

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
