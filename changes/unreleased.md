# Unreleased

### Remote repositories

- Choose **+ → Add remote group** to browse GitHub, Gitee or GitLab projects without cloning. Search the group home, switch projects from the title or change the visible tabs beside Home. GitGT saves your group and project choices and loads repository content on demand.
- In **Git Configuration → Auth**, switch between HTTPS, platform tokens and SSH without losing drafts. GitGT can identify SSH logins on trusted official hosts. Choose **Authorize** to open the provider’s token page, then paste and save the token in GitGT. Local push and pull credentials stay separate. A revealed token hides again when you leave or switch accounts. Connection tests use saved credentials when left blank. Entered values apply to the test only. SSH help explains key paths and agent status. Self-managed GitLab uses the instance’s token page.
- Filter GitHub repositories by owner, collaborator access, organization or selection. Load up to 200 repositories automatically, then page for more. Selections survive paging and filter changes. Look up an exact path on GitHub or Gitee, or search by name or namespace on GitLab. Private repositories may require organization approval or SSO. Public fallback is read-only. Expired credentials clear the project view, including during ZIP export and merge review.
- Open an imported local copy by matching its remote address or choose **Clone locally**. Browse history across branches, locate the tip, show tags on demand, copy commits and export a selected revision. View unified or split diffs, ignore paired whitespace changes and request Blame where supported.
- Read Issues and comments, including those on a fork’s upstream. Create branches, tags and pull or merge requests. GitGT checks the reviewed revision before merging. If it changes, review the new diff. Gitee handles approval, merging and ref deletion on its website. Closing a rejected merge review cancels the follow-up read without repeating the write.

### History, comparison and recovery

- Searching local history by SHA no longer includes a child just because its parent has the requested ID. Results, counts and navigation use the same fields.
- **Code search** finds commits that changed a string’s occurrence count. Enable `.*` for a regular expression on added or removed lines. Press Enter or click **Search code** to start. Results load ten at a time. Both search modes show progress and keep previous results available. The system no longer capitalizes a typed query on submission. History ranges count commits from 1. Locking remote filters dismisses the branch picker.
- Copy selected commits in display order with Command+C on macOS or Ctrl+C on Windows. Right-click a local commit to export up to 1 GiB of committed source as a ZIP. Git archive exclusions apply. Submodule content and local edits stay out, and LFS pointers remain pointers.
- Right-click a branch, local tag or commit to compare tips, review the right side since the latest shared commit or compare with the working tree. Select two commits to compare them directly. Page through unique commits, locate the shared commit and open Blame on either available side. Use tip comparison if a single common ancestor is unavailable. Unique commits load in pages of 50. Switching targets cancels obsolete previews.
- **Git → Recover a commit** finds earlier tips in local reflogs and GitGT recovery points. Compare with HEAD and create a branch without switching or changing local files. This cannot restore uncommitted changes or objects already pruned by Git.

### Staging, diffs and conflicts

- By default, GitGT checks each submodule before committing, including nested modules and untracked files hidden by display settings. Ignored files alone do not block a commit.
- File group headers can stage or unstage the group, confirm discard or select a staged group for context actions. They cover all matching paths, even in collapsed groups, regardless of row selection. Conflict and unknown groups have no batch controls.
- A filtered list now shows diffs and hunk actions only for matching files, even after switching projects. When a filter hides staged files, the commit button shows the total number included.
- Choose **List**, **Tree** or **Group** in file status and history. Groups collapse by change type and sort numbered paths naturally. Local repositories remember the staged, unstaged and history choices separately.
- Use **…** beside **Stage all** or **Unstage all** to act by type on filtered files, including collapsed rows. Both menus skip conflicts. Hover over a count or focus an item to inspect the paths. File buttons, drag and drop and batch actions recheck status before writing. Unstaging a copy keeps independent edits to its source.
- Discard requires confirmation. Restoring an unstaged edit keeps the indexed version. **Discard all except additions** keeps new files and copies. **Discard all changes** deletes matching new files and copies from disk, including untracked files.
- Ignore whitespace temporarily in text previews. Restore the full patch before applying individual lines or hunks. Navigate unresolved conflicts within the filtered files. Merge previews estimate conflicts in the background without blocking the merge.
- File history follows renames across pages. Image comparisons skip unnecessary text reads. File and directory replacements stay distinct. Fixed a crash when a subdirectory’s status included unrelated Unicode paths. Checkout and undo protect same-name files and shallow history. Reset checks paths before restoring them. If a later file page fails, retry it without losing the current preview.

### Remotes and synchronization

- On Windows, submodule and subtree commands preserve brackets in paths such as `module[1]`, even when `module1` also exists.
- Manage project remotes in **Configuration → Remotes**. Configure separate fetch and push addresses, test read access and inspect affected tracking branches. **Set upstream…** changes tracking without checkout or push. Hover over ↑ or ↓ to preview outgoing or incoming commits from local refs.
- Preview branch mappings and destinations before Push or Pull. A remote may have several push addresses and only some may succeed. Without an upstream, commits stay local until you opt in. If the first push target changes, GitGT keeps the commit and reopens Push for review.
- Push, Pull and history follow remote renames. Nested remote names stay distinct. Tag pushes preserve annotations and reject different objects under the same name. Remote tag deletion requires matching fetch and push addresses and verifies the tag object. After a local branch rename, choose the new name in Push. Refresh also reconciles local status when only some remotes respond.
- **Refresh** and double-clicking MeiMei fetch all remotes after refreshing local status by default, even with AI off. Disable **Fetch all remotes on refresh** globally or per project for local-only refresh. Refresh inside Push or Pull fetches just the selected remote.

### Optional local Agents

- Connect Antigravity CLI, DeepSeek Harness, ZCode or Pi through their installed CLIs. These four use their own provider configuration. Detection shows Agents before the model list finishes loading. **Task models** can override the Agent, model source and reasoning effort for each of ten tasks. On Windows, Detect again checks the current system and user PATH for local installations. A new scan clears the previous connection result.
- Enable **AI operations** separately to plan actions such as staging, checking risks or drafting a message. Each write needs confirmation. A changed target, failure or high risk stops the plan. You still commit and push manually. Staging approvals show change types and the source paths of renames and copies. GitGT rechecks the selection before writing.
- Pre-commit checks focus on staged regressions. Conflict checks review imports, types and behavior. AI branch comparisons use committed changes only. Selecting a file no longer includes unselected or sensitive files inside a same-name directory in another revision.
- Run up to three tasks across worktrees, one per worktree. Chat takes priority over automatic drafts. Partial staging limits drafts to the index. Stopping keeps received text and discards late replies. Completed exchanges are retained for three days by default, within size limits.

### Workspace and website

- Fixed blank views, lost editor focus and returning to the wrong page after restoring a window. Minimizing one window keeps the others usable. Opening projects or settings from native menus now affects only the intended window.
- Normal worktree deletion and submodule removal protect ignored files and edits hidden by Git index flags. Move local files out before retrying. Force deletion of a worktree still requires a separate confirmation and permanently removes these files.
- Removing a subtree preserves ordinary ignored files, checks nested submodules and clears its own registration. A leftover folder alone no longer brings the subtree back to the sidebar. Errors identify local changes and ongoing Git operations.
- Progress and results appear at the top left of the window or dialog that started the action. Fixed text composition, nested focus, long-list alignment and command history during project switches. Motion respects reduced-motion preferences. Retry restores only the window features that failed to start. Commit messages, templates and Action scripts keep the case you type.
- The website and both guides now illustrate local and remote workflows in light and dark themes. Website updates retain previews, expanded FAQs, keyboard focus and available download links. Dev and production have separate data. Settings transfers remember whether to include Git preferences and recheck the version after an environment import fails.
- The website loads only the icons it uses. Regenerating the logo leaves the application icon library untouched. Build and release scripts also work from directories reached through symbolic links.

### Verification

- Git tests now use isolated bare remotes and cover spaces and non-ASCII paths. Force-push tests check that a stale lease blocks the write and that fetching the new tip allows a retry.
