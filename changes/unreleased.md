# Unreleased

### Reliability fixes

- Reset checks paths restored at each step to protect ignored files and retained untracked files. Retry a failed file page in history without losing the preview.
- Configuration transfer remembers whether to include Git settings. Retry checks the original revisions after a failed environment import.
- Restored the Gemini gradient star. Redetection clears stale connection results. Fixed late sends after cancellation and incorrect success messages for rejected AI requests or model changes.

### History and code search

- **Code search** finds commits that changed how often a string occurs in a file. Toggle `.*` to match added or removed lines by regex. Scanning starts only when you press Enter or click **Search code**. Results load ten at a time, newest first. Cancel at any time.
- Both search modes show progress beside the input and keep previous results clickable. With filters unlocked, double-click a result to clear the search and locate the commit in the graph.
- Copy selected commits in display order with Command+C on macOS or Ctrl+C on Windows. Each entry includes its subject, full SHA, author and date. Fixed a macOS clipboard permission error with **Copy commit message only**.
- Right-click a commit to export its source as a ZIP up to 1 GiB. The archive respects Git’s `export-ignore`, excludes uncommitted changes and submodule contents, and keeps LFS pointers. Check progress, cancel or see the final outcome at the top left of the app.

### Comparisons and commit recovery

- Right-click a branch, local tag or commit and choose **Compare…**. You can also select two commits with Command or Ctrl and choose **Compare selected commits**. Switch between **Compare tips**, **Branch review** and **Compare working tree**, change revisions, swap sides or refresh in one read-only dialog.
- File changes and history load separately. **Compare tips** shows matching tips, containment or divergence. Click **Latest shared commit** to locate it in history.
- **Branch review** shows net changes on the right since the latest shared commit. **Compare tips** remains available for unrelated histories, multiple merge bases or a shallow clone missing its common ancestor.
- Unique commits appear in pages of up to 50. Longer lists keep the range, total and paging controls at the top, including first and last page buttons.
- Working-tree comparisons list untracked files separately. Leaving this mode restores the previous revision or prompts you to choose a branch, tag or commit. Reopening a comparison clears old searches and paging.
- Choose **Git → Recover a commit** to find a previous tip, including one before a reset, in the current worktree’s HEAD reflog, a local branch reflog or a GitGT recovery point. Check the subject and compare with HEAD, then create a local branch without switching branches or changing staged or working files. This cannot restore pruned objects or uncommitted changes.
- All three comparison modes and commit recovery offer Blame on demand for text files. It prefers the right side and uses the available side for deletions. Switch sides when both have the file. Uncommitted lines are marked. Failed reads can be retried.

### Remotes and branch sync

- Add, rename, edit or remove project remotes in **Configuration → Remotes**. Click **Remote** to open the repository website or choose a name if there are several. Select sources separately in Push and Pull. Check affected local branches before renaming or removing a remote. Removal leaves local branches and the server repository intact.
- Deleting or renaming a remote branch requires a single push URL. After a push, GitGT updates both tracking settings together.
- See which local branches track a remote. Configure separate fetch and push URLs, including multiple push addresses. Matching addresses appear together. Test read access without updating refs. This does not verify push permissions. Special configurations and URLs with hidden credentials are read-only in the editor.
- Right-click a local branch and choose **Set upstream…** to set, change or remove tracking without checking it out or pushing. Choose a fetched remote branch. Push and Pull use the server branch name even when custom fetch rules rename its tracking ref.
- Hover over ↑ or ↓ in the sidebar to preview commits unique to the local branch or its upstream. Select a commit to locate it in history without fetching or switching branches.
- Preview the source and target before confirming Push or Pull. Push counts selected branches even when search hides them. Hover to see the first five mappings. The preview identifies all-tag pushes and multiple addresses. Two local branches cannot target the same branch. Tag selection is disabled without local tags.
- Push lists and rechecks all destinations on the chosen remote. Git pushes to every address, so some may succeed while others fail.
- Switching to a branch without an upstream or removing tracking restores the dash in **Push changes immediately**. Commits stay local until you opt in. If the upstream or target changes before the first push, GitGT keeps the commit and opens Push for review. It preserves tracking set during transfer.
- Refresh inside Push or Pull fetches only the selected remote. Push keeps valid manual mappings and clears force and tag choices. Reselect a branch if it disappears. If Pull switches local branches, it rechecks the fetch URL before transfer.
- Push renamed local branches under their new name from the destination menu or by toggling **Track** off and on. The commit editor updates the push target. Pull prefers the upstream if no same-name branch exists.
- Push, Pull and the graph filter follow remote renames made in GitGT. Removing the selected remote requires a new choice in Push or Pull and resets the graph to all sources. Changing the filter leaves sync targets alone.
- Branches and tags from nested remotes such as `team` and `team/fork` stay distinct. Operations that could change another remote’s refs are blocked. Changing the fetch URL clears only the affected remote tag cache and keeps local tags.
- Open Tags in the sidebar and right-click a local tag to compare it. Pushing a tag at creation or later checks the actual destinations and preserves annotations. Different same-name tags cannot overwrite each other even on the same commit. A failed push keeps the local tag.
- Remote tag deletion verifies the tag object and requires one matching fetch and push URL. Deleting a local symbolic tag keeps its target. Preview tag sync again if the remote URL changes.
- By default, **Refresh** and double-clicking MeiMei update local status and fetch all remotes once, even with AI off. For local refresh only, disable **Fetch all remotes on refresh** in global or project Git Configuration.
- Single-remote Fetch uses the same remote for preview and execution. Background Fetch follows project settings, waits for pending index writes and refreshes local state even if only some remotes succeeded. Remote branch checkout recognizes remote names containing slashes.

### Diffs, conflicts and local changes

- Temporarily ignore whitespace in text previews without changing file lists or totals. Restore the full diff to act on individual lines or hunks.
- File history follows renames across pages. Retry failed text previews in file history and Stash. File status, commit history, file history and Stash load image comparisons directly, skipping redundant text diffs.
- The Merge dialog estimates conflicts between committed revisions in the background. Expand the count to see up to 20 paths, or merge immediately. Temporary objects are cleaned up even on cancellation.
- See the unresolved block count for the current text file. Jump to the previous or next conflict across filtered files without editing or staging anything.
- Batch actions affect only selected files matching the current section and filter. When a file replaces a folder or vice versa, status and history show both changes. File previews exclude changes inside the folder. Stage and Unstage identify any additional paths you must select before changing the index.
- Switching to a missing branch leaves same-name files untouched. Undo stops if a shallow clone lacks the parent commit, keeping the branch and local changes intact. Fixed operations involving same-name branches and tags or special characters in conflict and nested repository paths.

### Local AI Agents

- Connect **Antigravity CLI** through `agy acp` with your existing sign-in. Choose an available model and its reasoning level. This Agent currently does not support GitGT custom providers. GitGT detects Antigravity CLI and Gemini CLI separately. Agent icons have been corrected.
- **DeepSeek Harness** (`dsh`), the **ZCode** Agent CLI (`zcode`) and **Pi** (`pi`) now use their local CLI settings in GitGT. Custom endpoints in GitGT are unavailable for these three Agents.
- **Detect again** shows Agents while models load. Detection and requests use the same search order, with valid explicit CLI paths first. Codex defaults and reasoning levels follow the current CLI and ChatGPT account. Unavailable model choices stay saved with recovery guidance.
- In **Task models**, set the Agent, model source and reasoning effort for each of ten tasks. They inherit global settings by default. Reset one override or all of them. Connection tests use only the selected model. Custom providers list models from their own endpoint.
- Enable **AI operations** to inspect a repository, navigate or plan steps such as staging files, checking risk and drafting a commit message. Every write needs confirmation. The plan stops on a changed target, failure or high risk. Commit and push stay manual.
- **AI check** replaces **AI results and suggestions**. Pre-commit reviews focus on regressions in staged changes and keep low-risk feedback brief. Conflict reviews check imports, types and behavior and ask for confirmation when evidence is incomplete.
- AI branch comparisons use committed changes only and report identical content locally. Summaries, error explanations and Actions drafts focus on the selected task.
- Up to three AI tasks can run in parallel, one per worktree across windows. Chat takes priority and automatic commit drafts resume afterward. For partially staged files, drafts cover only staged changes. Retries keep the original task or project settings. Queued attachments stay with their messages.
- Replies start sooner. Stopping keeps received text, and resuming ignores stale replies. Closing chat search restores the worktree’s saved history. Completed exchanges are kept for a rolling three days by default, within size limits. Waiting tasks stop when you close a project or window or disable AI.

### Workspace, performance and website

- Workspace and ZIP export progress, results and cancellations appear at the top left of the app. The Actions editor and output viewer, Git settings and commit recovery show feedback in their own top-left headers. If an action continues after closing the editor, its result returns to the same project’s main window. Confirmations, logs and local loading indicators remain available.
- MeiMei’s thinking bubble stays visible during AI tasks. Double-clicking changes her expression. MeiMei and chat animations resume smoothly when interrupted. The glow follows the window border highlight. Search, previews and conflict navigation respect reduced motion.
- Fixed accidental actions during text composition, focus in nested dialogs and selection of disabled menu items. Long lists stay aligned when switching views or paging through history.
- Command history survives project switches and marks shortened output. Closing tabs preserves your latest project selection and saves the closure even if the next project cannot open.
- Comparisons page through files, read previews only for the selected file and cancel obsolete requests when the target changes. Large Git configurations load without stalling. Long file lists, model menus and error logs require less repeated processing.
- Dev and production keep settings and chat history separate and now also use distinct appearance caches and backup filenames. Cleanup checks which files belong to the Dev app or Windows updater.
- The website keeps screenshot previews, expanded FAQs and keyboard focus when download information or the platform changes. Existing downloads remain available while a newer release has no installers. Leaving the page cancels release requests. Failed requests release response streams and late GitHub Stars replies are ignored.
