# Changelog

## 0.1.28

- Add GitHub, Gitee, GitLab and Gitea accounts through one shared flow from remote groups or platform tokens. Keep self-hosted GitLab and Gitea addresses, clear token drafts on destination changes, and restore the group name and same-account project selections on return.
- Align authentication platform choices to the left. Align remote read tests and cancellation to the right with results beside them.
- Open branch organization from four places: the sidebar branch heading, All branches and footer current-branch context menus, plus the Branch dialog header. Preserve filtered selection, protected branches and both deletion confirmations.
- With the built-in editor enabled, use the two footer icons after Stashes to compare text or edit a file through the existing actions. Complete tooltips also cover long branch names, empty preview titles and missing-remote messages.
- Refresh all four bilingual video cuts, platform support wording, frame timings and shot lists. Integrate branch/worktree cleanup and remote read tests into the teaching cut, and include the new footer tools.
- Publish macOS Universal, Windows x64 and Linux x64 AppImage/DEB packages from the same reviewed version. Linux upgrades remain manual.

- Polish workspace tools and release v0.1.28 (a81a129)

## 0.1.27

- Download GitGT for Linux x64 directly from the website. The homepage detects desktop Linux and offers the AppImage alongside the macOS DMG and Windows installer. The full release also includes an amd64 DEB. Compare the SHA-256 before installing and upgrade manually on Linux.
- Version tags now build all three platforms from the same commit. If an installer is missing or fails verification, publication stops before the draft goes live. The signed updater continues to cover macOS and Windows.

- feat(release): publish Linux x64 installers with macOS and Windows and restore direct downloads in v0.1.27 (2bc2757)

## 0.1.26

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

- fix: match native worktree paths and stabilize editor search verification for v0.1.26 (0a0d8a7)
- feat(git): organize filtered branches, lock worktrees and recheck local edits for v0.1.25 (9248cd5)
- fix(file-status): keep multi-file drags active across row focus changes and equivalent refreshes (c37bd5c)
- feat(editor): integrate text comparison and align file preview controls (3313542)
- fix(editor): dispatch native macOS paste once in editors and comparison panes (47e12cf)
- fix(file-status): make multi-file staging drags reliable and show the transfer count (0d3b0fe)
- site: link to LINUX DO in the shared footer (887e021)
- docs: describe Git commit graph rendering and line routing in both READMEs (bb34bab)
- docs: request credit for GitGT design ideas and illustrate key workflows (361e1ea)
- docs: clarify personal forks and attribution for GitGT and commit graph reuse (03dd846)
- feat: integrate editor and history tools, three-way text comparison and standalone Linux builds (791c86f)
- license: permit free workplace use and require authorization for commercial reuse (b588f79)
- feat(editor): add on-demand editing for project and configuration files (41857ec)
- feat(git): support Gitea and expand diff and conflict previews (c022389)
- feat(site): embed the GitGT video demo and organize guides by task (07788f8)
- style(docs): align video storyboard tables with Prettier (860d51b)
- docs: 归档 GitGT《一张小票》四版双语脚本与逐镜设计 (55f83c2)

## 0.1.24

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

- fix: isolate window commands and verify nested submodules for v0.1.24 (1aefb49)
- fix: protect local files during worktree and nested repository removal for v0.1.23 (82c93e8)
- fix: correct history matches, Windows submodule paths and release notes for v0.1.22 (8197f58)
- fix: protect Git selections and window state for v0.1.21 (4e5e4ef)
- feat(git): add batch actions to file group headers (27be579)
- feat(git): group files by change type and showcase the Rust architecture (a34e0f1)
- feat(git): preview affected files from batch menu counts (b53d563)
- feat(git): stage, unstage and discard files by change type (782d5c9)
- feat(git): add on-demand remote workspaces and shared history tools (52ff58d)
- docs: align GitGT guides, website and release notes with verified workflows (8d9a9e5)
- feat(git): add branch review, commit recovery and multi-remote workflows (f9288f2)
- feat(ai): support DeepSeek Harness, ZCode and Pi with local Agent safeguards (4cc1bf5)
- fix(ui): keep operation feedback in the owning window or dialog header (de4ec15)
- fix(settings): preserve Git transfer choices and retry failed environment imports (5e02bd0)
- chore(deps): update zbus and zvariant in the Rust lockfile (1d73469)
- docs: align guides and release notes with Git and workspace fixes (a93a60e)
- fix(site): preserve available downloads and release failed requests (de73898)
- fix(workspace): reconcile partial fetches and persist tab closures (c36f8f2)
- fix(git): protect index selections, branch switches and shallow undo (316c71d)
- docs: align Git and local Agent guides, release notes and website (a861484)
- feat: add Antigravity CLI and fix Agent and Git workspace regressions (766cf7b)
- feat(git): fetch all remotes on manual refresh by default (ebed6db)
- feat: add Git search and comparison tools and refine workspace motion (0439bb8)
- docs: describe conflict navigation and workspace fixes (c678471)
- fix(site): keep preview and focus when refreshing downloads (332de02)
- feat(git): navigate unresolved conflict blocks in the current file (1ab7730)
- fix(history): start commit message copies during the user gesture (816e3f9)
- fix(git): distinguish files from same-path directories in both trees (7511438)
- perf(git): skip redundant text diffs for image previews (63e0804)
- fix(ui): respect input composition and nested control focus (7043c23)
- refactor(ai): keep internal usage and preference types private (2ef166d)
- fix(git): preserve queued command history across project switches (501312a)
- fix(git): let renamed branches push under their new local name (e6e004e)
- feat(ai): add confirmed Git operations and per-task model selection (525e4ff)
- fix(ai): unify MeiMei double-click refresh and smooth interrupted motion (7c56b9a)
- fix(ai): clarify check actions and compare only committed branch differences (20f1944)
- fix(ai): focus review prompts on material changes and keep low-risk feedback brief (61d870c)
- fix(ai): isolate worktree jobs and resume interrupted commit drafts (be0a0c1)
- fix(ai): verify review findings and require confirmation for incomplete conflict evidence (a53fd2b)
- fix(ai): prioritize interactive turns and prevent stale streaming replies (0f1ae71)
- fix(ai): require pre-commit regression review and flag uncertain findings (80642fc)
- fix(ai): review merged conflict candidates for code regressions before applying (131288f)
- fix(git): align virtual rows during view changes and support native commit copying (f7de056)
- fix(ai): keep MeiMei thinking captions visible during tasks (b3ad759)

## 0.1.20

- Show the default double-star icon while AI controls load to avoid a solid color block.
- Add AoraBot attribution to MeiMei settings and the website, and link to GitGT issues in About.

- Batch resize updates per frame and keep recoverable WebView resize warnings from interrupting the workspace.

- Lock history filters beside Back to top to keep navigation within the current results. Blocked actions show a brief unlock hint in the title bar and via MeiMei. Unlock to restore automatic filter expansion.

- Separate AI summaries, branch comparisons and pre-commit risk checks. Preserve risk details and code examples, and keep color previews out of links.
- Keep quotes and attachments with queued messages. Use the latest Actions draft for follow-ups and resume the queue after an interruption.
- Refresh the website and README screenshots with commit suggestions and AI review.

- release: prepare 0.1.20 with reliable AI follow-ups and refreshed screenshots (bba3854)
- fix: show the default AI glyph before the conversation loads (e33520b)
- feat: credit AoraBot and link GitGT issues from About (4781f62)
- fix: batch resize updates and keep WebView delivery warnings nonblocking (ae198af)
- feat: lock history filters and hint when navigation is blocked (dc1ae1b)

## 0.1.19

- Detect local Agents automatically after enabling AI. On macOS, load missing CLI credentials from the interactive login shell and resolve Codex provider variables before testing or chatting.
- Show actionable, localized authentication errors without exposing credentials.
- Preserve scroll position and expanded prompts in AI settings. Keep MeiMei’s entrance smooth when AI is enabled mid-hop.

- fix: restore desktop Agent credentials and AI settings stability for v0.1.19 (25b45a7)

## 0.1.18

- Isolate tag verification, test Git configuration and temporary fixtures from signed release packaging. Clean generated outputs and installed Dev packages before and after local acceptance and verification.
- Open text conflicts in a focused block preview with expandable context, independent block choices and an ordered file resolution bar.
- Add opt-in local AI Agents with per-worktree conversations, commit suggestions, review, conflict assistance, custom model providers and Actions drafts.
- Raise the separate text-conflict preview limits and show unavailable previews in red.

- Refine AI controls, model discovery, multi-selection context attachments and compactable context usage.
- Dismiss AI conversations on outside click, keep confirmations accessible, configure context retention, and iteratively revise Actions drafts in chat. Hide project AI controls until an installed supported Agent is selected.
- Reduce repeated AI context and preserve recent decisions during recovery. Record actual commit draft, Actions, conflict and patch outcomes in each worktree session, reconcile streamed final responses and report missing usage.
- Suspend automatic AI requests and passive Git refreshes in inactive or hidden windows, revalidate cached drafts on return and preserve explicitly started AI tasks during temporary window hiding.
- Count only the current Codex turn's token usage when a resumed session replays earlier cumulative usage.
- Refine custom-provider editing with labelled fields, a shared service icon, a bounded scrolling selector, model rows and an independent connection test. Use theme success and danger colors for test results.
- Keep AI provider labels and generation hints compact at narrow widths, and localize AI accent previews and color validation.
- Improve AI conversation UX with streamed Markdown, expandable/searchable conversations, reply quoting, queued follow-ups, retryable failures and visible task scope.
- Add accent-colored summary conclusions and danger-colored risk banners to AI reviews, with single, multi-select and whole-history analysis.
- Simplify custom-provider testing with semicolon-separated deduplicated model IDs, multi-Agent compatibility and default-model testing. Show a blue detecting state for local Agent redetection.
- Mark AI tasks with an accent-colored bracketed label separate from context attachments, tint commit, file, branch, conflict and mixed attachments by semantic type, and add an AI results-and-suggestions action that reports applied changes, suggestions, risks and follow-ups.
- Refresh custom-provider capabilities after a successful test, remove explicitly unsupported Agents, merge discovered model IDs and show a subtle settings notice while retaining legacy provider fields.
- Mark conflict files directly when their text is already resolved but Git still reports them as unmerged.
- Add localized five-level pre-commit risk results, 0–100 AI summary scores, and conflict completion counts with confirmation status.
- Reuse the bounded commit context between preflight and Agent execution, shorten automatic commit suggestion debounce, and make the commit prompt follow recent project subjects and clearly identifiable issue IDs from the current branch without copying unrelated messages.
- Add MeiMei, an independently switchable, default-on companion powered by the locally bundled Aora Bot engine. MeiMei reacts to Git, AI and update progress, mirrors the chat portrait and offers a random greeting and gesture every 40 seconds while idle.
- Add theme-aware AI and loading animations, reduced-motion support and foreground-only rendering. Keep quoted replies readable above the composer and include them in queued messages.
- Reuse commit suggestions when staging changes without editing files. Resolve template IDs using the branch or an editable example matching the project convention.

- feat: refine AI conversations and MeiMei feedback for v0.1.18 (1dd8eb9)
- feat: add local AI Agent integration (e23c0a6)
- fix(git): raise conflict text preview limits (193dde7)
- fix(git): improve conflict preview and resolution (300220d)
- fix(release): isolate verification and local acceptance cleanup (c73a919)
- fix(ci): initialize native fixtures with a stable branch (a76091f)

## 0.1.17

## Desktop and reliability

- Add an optional macOS menu bar item with ten monochrome icon presets. Open projects, project terminals and project folders from the same deduplicated, active-first and recent-first list across windows. Reuse New Window, Clone, Open Local, Settings, Restart, Fullscreen, Update and Quit actions.
- Rename the known-repository chooser to “Open existing repository” in every supported language. Preserve literal ampersands in Dock project names, wait for native-menu translations, keep menu focus outlines visible at both ends, and unify the light-emphasis tone of the sidebar, today's commit dates and memory indicator.
- Check for updates at launch and when Settings opens; reuse successful checks for five minutes. Share one updater owner, signed payload, automatic-download preference and progress across windows. Wait for settings, Git and Actions tasks before install, quit or restart. Preserve downloaded data when preparation is blocked, release abandoned install barriers, ignore stale progress and retry unsaved settings with the latest edits. macOS removes the previous staged app after installation; Windows cleans only this app's stale updater temporary directories.
- Functional hardware acceptance on Apple Silicon Mac (M-series), Intel Mac and Windows was confirmed by the user on 2026-12-21. The verification record distinguishes that confirmation from subsequent source checks and signed installer/upgrade acceptance.

## Git history and graph

- Default unsaved history views to newest-first, retaining explicit oldest-first preferences. Both directions share real parent links, path identities and colors. Place the working `*` row at the newest end in lane zero, following the exact checked-out HEAD route even through a bounded middle-page seed; never attach it to a duplicate side-branch parent or fabricate a connection outside the query.
- Reclaim released lanes for surviving paths in order before allocating new outer parents. Align confirmed fan-in and compaction groups to the real commit grid using short shared shoulders (up to 1 CSS px) and straight spans, including interleaved arrivals, unequal shifts, single-arrival cases and adjacent forks. A clear, contiguous equal-shift group can share a short half-row cubic only after the mathematical spacing test. Other confirmed groups retain straight alignment; independent fan-ins use bounded shoulders and evidence-based clearance, and page edges use conservative routing. Generate the 20-color theme-aware palette only when Git mounts.
- Prevent page overlap after jumping to the bottom, deduplicate working paths in one pass, skip unused ref indices and oversized layout reads, and keep graph and history columns aligned across search, sorting and resizing. Double-click a search result to locate it in full history; unrelated detail-pane scrolling keeps the history context menu open.
- Show distinct committer identity and commit date only when they differ from author information, place parent references directly below the SHA, highlight the repository's effective author, and record message-only history rewrites. Distinguish current branches, all-branch scopes and remote sources with appropriate emphasis; improve the Chinese cherry-pick and branch-reset labels.

## Git changes and operations

- Group unified and split previews by actual patch hunks with line ranges. Each hunk switches between whole-hunk and its own selected-line actions; keep text copying and partial staging. Blame highlights changed lines in the complete bounded target file. Preview titles share aligned status markers, file icons, emphasized extensions and conflict indicators, including both-added and both-deleted files. Hide empty commit references. Tree lists align root folders with checkboxes and support deep horizontal scrolling; emphasize stage/unstage actions.
- Allow branch creation and checkout with compatible local changes, leaving overwrite checks to Git. Keep interactive rebase squash and branch updates within the confirmed scope even if autosquash or updateRefs is configured. Scope the recovery plan to Git's active rebase state so an external abort cannot leave it attached to a later rebase.
- Reconcile conflict content, index markers, refs and operation state after internal and external resolution. Queue repeated refreshes, ignore stale results and clear an outdated diff when its same-file refresh fails. Offer Mark as resolved when the content is ready but the index is unmerged. Keep independent Stash, Push, browsing and signing/push choices usable during paused operations, preserve drafts through another pause and push only after completion.
- Default Amend, Edit message, interactive rebase, Merge/Pull integration, Cherry-pick, Revert, Git-flow finish, Continue and Skip to a one-command empty hooks path. The continuation checkbox can explicitly opt out. New commits and pushes run their configured hooks by default. Trace2-confirmed blocking failures offer a single snapshot-checked retry for the originating commit/push or an explicit operation continuation; a failed independent push cannot continue or abort another operation. Preserve signing, identity, messages and force-with-lease protection.
- Add Commit, Checkout, Stash, Cherry-pick and Add tag Actions triggers, with a three-event limit and completion-aware branch matching. Compact the trigger editor, normalize branch input after one idle second, align fields and preserve pending trigger work across suspension. Release busy state on completion, invalidate stale Reset All previews and prevent old-project errors from replacing the active view. Record explicit local tag deletion attempts without keeping transaction input.
- Allow confirmed removal of open linked worktrees and clear associated tabs, recents and view settings in every window only after Git succeeds. Protect main, locked, stale and open nested projects; compare canonical and equivalent Windows path spellings to release matching views and reads. Explain Git's safe-bare-repository refusal without changing security configuration.

## Delivery

- Add the reusable clean-generated command for acceptance restarts. Remove generated desktop/site outputs, local preview archives and native bundle directories while retaining source, user data, manually stored artifacts and compiler caches.
- Synchronize the bilingual README, eight website locales, graph geometry, Git hook/recovery contracts, developer workflow and hardware verification records with the current source.

- chore(release): prepare v0.1.17 and finalize delivery review (fcdc85b)
- feat: add macOS menu bar and refine Git diff workflows (16c237b)
- fix(git-graph): align compact paths and refine uniform curves (e220fc5)
- fix(git): refine history details and honor rebase plans (4121ecd)
- Feat(git): fix some bug (bb99bb3)
- fix(git): restore conflict recovery and independent actions (ab00dbc)
- feat(graph): Polish history graph shoulders and stabilize context menus (d1f99a8)
- fix(updater): cancel preparation when its owning window closes (50ab94c)
- test(git): cover open worktree removal cleanup (b9a6971)
- fix(graph): anchor working changes to HEAD and align cubic lane shifts (0f49152)
- fix: bound history reads, retry pending settings and ignore stale update progress (42f7401)
- fix(graph): mirror worktree history and stabilize colors and merge geometry (d8056a5)
- fix: align history lanes, clean up removed worktrees and coordinate updates across windows (60f950a)
- fix: handle Windows worktree path aliases (7476ef9)
- Docs: update some diff (a4c72ac)
- fix(ui): refine history and action controls (d17ad13)
- docs(verification): record graph branch restart (5e07f27)
- docs(git): record graph and worktree delivery (d63c95d)
- fix(worktree): refuse removal while views remain open (ec73762)
- fix(graph): straighten safe lane routes (6b8680e)
- chore(graph): remove superseded review artifacts (f3f66e5)
- fix(git-graph): restore double-click search navigation (8d3b9e5)
- feat(graph): polish history geometry, lane colors and layout (89cc3cd)
- fix(ui): refresh live tooltips without losing formatted labels (35cdc79)
- fix(git): record explicit local tag deletion attempts (27e663b)
- fix(workspace): preserve native menu labels and explain Git open errors (44d3497)
- perf(build): avoid repeated type checking and verify asset budgets (8bb462f)
- docs(qa): archive graph review and replay evidence (6c3440f)

## 0.1.16

- Git Actions add event/project multi-select and semicolon-separated branch matching for `PUSH`, `PULL` and `FETCH` triggers; branch-name whitespace is trimmed on blur. Selections are bounded with actionable overflow feedback; manual prompts or serialized automatic runs and per-Action output overrides are supported. Enabled triggers expand advanced settings by default, and a help tip explains uniqueness and trigger scope. Manual prompt duration defaults to 10 seconds, accepts 1–99 seconds, and the field fits three digits. Actions and project environment settings are shared by a main project and its worktrees; renaming a project in GitGT changes only its label. The Actions dropdown appears only in the main workspace toolbar, including in history. Trigger prompts stay anchored to the Actions button and remain open on outside clicks until timeout or an explicit button, advanced settings scroll without compressing fields, and the output toggle no longer has a separate reset button. Branch context menus now offer Pull for local branches and Fetch for remote branches.
- Repository project, branch and path labels use the theme foreground color, and the footer command-history icon uses the theme accent.
- Actions show loading during every run and prevent duplicate execution from the toolbar or editor; scripts are stopped and reported as failed after 300 seconds. All input and textarea values use the primary theme foreground, and focusing populated text places the caret at the end while later clicks in the focused field keep their native placement.

- chore(release): prepare v0.1.16 (d4a70da)
- feat(git): add smart action triggers and input UX refinements (cd1b811)

## 0.1.15

- Actions now preserve a custom order, support per-action title colors, and include project and global environment variables. Project values override global values when scripts run.
- Configuration import/export includes Actions scripts and environment values. Environment values can be restored across platforms; scripts remain limited to matching operating systems. Project settings are shared by linked worktrees and projects with the same directory name, including projects added after an import.
- The output switch opens a compact live result dialog when enabled. External Actions menus run directly after confirmation, while running from the editor keeps it open. Every completed run also shows a short green success, red failure, or yellow stopped notice in the top message area, regardless of the output switch.
- The result dialog remains open until explicitly closed after execution finishes. Its log can be copied with one click or selected and copied as text. The output switch is saved immediately and included in cross-platform configuration import/export.

- feat: improve Git Actions workflow (578d928)

## 0.1.14

## Git

- Show interactive-rebase commits newest-first, preserve Git's replay order, and align move/squash/drop
  actions with visible squash groups. Generate an editable, cross-platform squash message in a stable
  SourceTree-compatible plain-text format. Open message editing on double-click and label plan
  restoration Reset in every locale.

- feat(rebase): improve newest-first plan editing (cfda038)

## 0.1.13

- Persist caught software operation errors across the shell, settings, Git and task flows in the local error log; keep Git command history and its normal output separate.
- Restore remembered group tabs, keep deleted-on-disk tabs selectable, and clear workspace references after successful Worktree removal, including tabs that were open at confirmation.
- Improve group management and deletion confirmation, add Copy project name, skip confirmation for All Branches Enter checkout, and locate HEAD when reselecting the current local branch.
- Tighten group/project selection and deletion dialog alignment, add emphasized scrollable group tooltips, soften history tracking-tag borders, outline Force push, accept the complete native menu label set, and keep recoverable warnings out of `error.log`.
- Keep Related branch history resilient to deleted upstream refs so one stale tracking config cannot abort the full history query or hide HEAD.
- Make group count tags pointer-ready, reuse a compact text-only confirmation for local folder deletion, fill the branch Delete action when Force delete is enabled, and make keyboard-opened repository/branch menus close on Left or Right while preserving Up/Down navigation.
- Redact all error-log write paths consistently and right-align group deletion count tags; Left-opened context menus focus the first enabled action.
- Give group deletion rows slightly more breathing room, place batch-deletion paths below project names, and center file-list status marks and icons while keeping path line height responsive to interface font size with a 1px optical lift.
- Keep the uncommitted graph route on the reserved current-HEAD lane when date-order history places that HEAD beyond the initial page.

- Add a tooltip-labeled history graph footer button before Load more to request the last matching history page directly and scroll to its end without loading intermediate pages.

- feat: finish workspace and graph workflows (8b68f21)

## 0.1.12

- Restore the most recently used open repository at startup. After Pull and other branch-changing operations, locate the refreshed HEAD; repositories without a saved order open history oldest-first at the current HEAD.
- Search for repositories from the tab menu, project title, Git footer and File menu. Use keyboard navigation, group submenus, directory scanning, and import-only or import-and-open flows.
- Improve project groups with safe deletion choices, a compact closeable picker and moves merged against the latest workspace state.
- Improve branch and history navigation with stable Git branch order, keyboard controls and precise commit/reference jumps across filters and date orders; keep Related filters when the target remote branch is already visible.
- Preserve typed capitalization for repository, group, worktree, branch, tag, remote and Git-flow names.
- Add timestamps to Blame hover details, compact the project title, keep one clickable Git footer path, and expose complete long status text on hover.
- Respect automatic update download preferences at startup and after manual update checks.
- Update the native JSON parser to a patched release so crafted input cannot trigger known deserialization failures.

- fix: harden JSON parsing and preserve remote history jumps (8e91c35)
- fix(git-graph): unify history jump filter recovery (ec607af)
- fix: close workspace navigation and history gaps (ed6372a)
- feat: add open repository menu shortcuts (b94a7bd)
- feat: improve workspace navigation and project flows (6abac72)
- fix(sidebar): preserve Git branch order (74d4e6c)
- fix(release): validate concise notes and run actions on Node 24 (b777d8f)
- fix(release): preflight notes and recover immutable tags (6ebfbd4)

## 0.1.11

- Make branch and worktree management safer: surface the current and worktree-used branches first, label local-only branches, and check worktree conflicts before checkout, rename, deletion, batch cleanup or Git Flow completion.
- Clarify first-push choices for branches without an upstream. Show a virtual destination until the push succeeds, keep Push and Track selections in sync, and preserve editable remote and branch targets.
- Generate shorter, timestamped worktree and branch names from validated input; show the generated destination as read-only.
- Fix project-tab drag sorting alongside group moves, and add direct Move left and Move right actions to project menus.
- Keep history navigation anchored to the selected commit when filters, date order or pages change. Improve graph lane stability, merge paths, overflow handling and loading feedback.
- Improve commit and recovery workflows with explicit confirmation for empty messages, safer conflict-file actions, clearer Git error details and a more useful command history.
- Reduce redundant Git work during repository activation and Fetch, and improve diff loading and process cancellation on Windows.
- Add background update downloads, a persistent local error log and easier access to recent projects. Improve contrast and branch indicators across themes.

- feat(git): refine branch and worktree workflows (d6b7273)
- fix(release): reuse existing draft metadata during recovery (352569e)
- fix(release): initialize Windows MSVC environment (e46839d)

## 0.1.10

- Bound commit-graph rendering to 64 active lanes and 64 parent edges per commit from shared limits. Keep each rendered edge attached to its actual parent SHA, avoid inventing ancestry when a limit is reached, and announce omitted graph paths. Reserve a search baseline only when its exact commit is present.
- Add a release source-gate check for all eight app and website locales. It catches missing locale files/keys, blank or draft copy, interpolation mismatches and obvious untranslated English sentences.
- Keep draft recovery checks and old-asset cleanup on the tag-based GitHub release CLI, avoiding numeric release-ID REST lookups that the Actions integration token rejected while retaining the existing-draft guard.
- Specify the complete graph ordering, lane allocation/reuse, pagination, overflow and viewport rules. Explain the cubic Bézier turns in the English/Chinese READMEs and all localized website feature descriptions, and document the Conventional Commit subject policy.
- Default local branches without an upstream to track the selected push remote while preserving existing tracking for other remotes. Enable after-commit Push by default and remember the user's choice per repository.
- Mark the commit action with a bold `(Push)` label in the button's contrasting foreground color when push-after-commit is enabled. Amend shows a warning-colored dashed border, Bypass commit hooks shows a danger-colored dashed border, and both selections split the border yellow on the left and red on the right. Use these markers only on commit actions, not active-operation continuations. Error-log field labels now use English `Reason` and `Details` while preserving the original error text.
- Keep normal foreground and secondary text readable in all 21 registered themes with at least 4.5:1 contrast on content, panel, and alternate-panel surfaces.
- Allow empty and whitespace-only commits after a localized confirmation; regular commits need no added confirmation, and only the confirmed native request opts into Git's `--allow-empty-message` behavior.

- Show immediate loading feedback in the Date header while newest/oldest order reloads, keep the resident commit rows and graph direction aligned, then fade the replacement in as one surface. OS or app reduced-motion settings disable the spinner and fade.
- Locate the selected commit SHA in the complete active query when switching newest/oldest order. Keep its screen position and pixel offset when visible; center it in the replacement page when it is offscreen. With no selected commit, preserve the first visible SHA; keep the Worktree row at the top only when no real commit is selected. A selected commit and pending explicit jumps take priority over the Worktree row anchor.
- Keep filter-query loading in the filter bar and hold resident rows, graph paths, and search styling together until replacement results arrive; then fade in the new view as one surface. Continue the loading state through a graph-change recovery while Git is busy, then retry around the same selected commit.
- Place a UI-font-sized accent ring spinner, vertically centered immediately before the remote-source filter. Its full track and linear rotation keep the loading cue continuous; graph replacements retain a brief group fade without moving lanes, and reduced-motion preferences disable both effects.
- Keep the selected commit as the anchor across repeated history-filter changes, preserving its screen position when visible and centering it after loading when offscreen. When a linked Worktree hides another local branch under Current or single-branch scope, reveal the main repository ref in All branches before locating its tip without checking it out.
- When a history filter excludes the selected commit, select and scroll to the exact current HEAD or chosen branch tip used as the fallback; oldest-first single-branch views must land on the tip even when it is the last row on the located page.
- Keep cross-filter jump intent until the replacement graph page contains and presents the target SHA as the selected row. A query response or filter change alone does not complete a jump, and stale results cannot clear a newer target.
- Keep every matched parent lane's existing stroke as its base. Carry the exact matched extra-parent lane's original color through the target SHA to its real node; never take the overlay color from the merge node's lane. Later joins stack only over shared segments. The working-tree-to-HEAD route keeps its muted base. These paint-only overlays leave SHA, parent edges, lane assignment and existing path colors unchanged.
- Reserve an absent initial baseline in lane 0 without drawing its placeholder; start the path only when a real commit or parent edge reaches that SHA. Keep the Worktree connector hidden until its HEAD is present in the first resident page.
- Show unhandled errors and failures inside the history graph in a centred dialog with localized time, source-kind and repeat-count badges, a copyable stack and a reload action; a drawing fault no longer takes down the repository view. A repository whose history has not loaded yet draws just the uncommitted marker instead of throwing.
- Add an automatic update download preference, on by default: the launch check fetches the new package in the background while installing stays a user action. Manual checks keep their existing behaviour.
- Record every captured error in a local `error.log` inside the app log directory, created empty at startup so it always exists. Each record stores time, type, reason and content, separated by three blank lines and bounded in size. Settings → About gains a secondary "View error log (error.log)" action that opens the file's folder and selects the file on macOS, Windows and Linux.

- Direct middle-page graph loads replay a bounded SHA/parent lane seed so their lanes match full-history placement in both date directions; oversized seeds keep the continuation boundary.
- Remove the graph column's fixed 240px width ceiling. Its default width now covers the widest active lane set while lane reuse keeps it tied to parallelism, not history depth.
- Validate Node, the pinned pnpm version, and the MSVC/Windows SDK before Windows Dev or packaging. Keep nested Tauri commands on the same Node runtime and resolve linker/SDK tools from the active Visual Studio environment.
- Show the selected history row's commit summary immediately, load full details and changed files concurrently, start the diff as soon as its file path is available, and ignore results from superseded selections.
- Batch current and parent blob-size checks into one Git request. A Windows `ds-web` sample reduced this preflight by about 145 ms; older Git versions retain the existing fallback.
- Reduce redundant Git process launches during repository activation and avoid locking the global toolbar for optional background Fetch.
- Skip unrelated working-tree status reads for explicit Fetch. Refresh history once required Fetch/Pull status and ref snapshots are current.
- Avoid starting Windows `taskkill` after an owned Git process has exited; suppress helper output while preserving cancellation of live process trees.
- Limit parallel Rust test execution to four threads on high-core Windows hosts; keep application read deadlines unchanged. Fix isolated acceptance-repository setup for strict `safe.bareRepository` configurations.
- Document Windows source-development prerequisites, PowerShell Node/pnpm paths, generated platform window configuration, and the official RTK source.
- Add a reusable Windows performance checklist covering source-Dev reproduction, latency/resource measurements, Git-state recovery, and disposable Fetch/Pull fixtures.

- History now loads earlier commits when scrolling upward, keeps the visible row anchored, and returns to the filtered newest page directly. Current-branch history follows actual HEAD and tracking changes from Git operations.
- Command history keeps the latest 99 project operations newest first and expands only the newest row on open. Title-row filters avoid a separate toolbar line. The default checked view allows multiple rows to remain expanded, with single-row and all-row modes available. Each row shows time, operation, a shortened command and a distinct success/failure/cancel/abort/other status; clicking the row toggles its detail, and the copy button copies the complete record. Execution details and error dialogs reuse the same record summary and terminal output style.
- Git error details offer a red Return and abort action only when an operation is still active and no unresolved conflicts remain. Clicking the explicit recovery action aborts directly without a second confirmation and closes the details after success; Close, Copy details and Return remain in that order.
- Branch and stash context menus now contain actions for the selected item only. Branch management menus share Jump to and single-branch actions; remote branch rename input uses light danger-red text and a subtle red border, while local branch fields retain the standard style.
- Opening the stash browser from a sidebar stash row now selects that entry; other entry points select the first entry, and Apply remains disabled for an empty list.
- Edit message and Git Actions dialogs no longer dismiss from backdrop clicks or Escape.
- macOS Dock context menus now show open projects and up to ten recent projects in flat sections, with truncated names available in tooltips and direct window navigation. The title menu adds a confirmed, fully quitting action.
- Commit graph placement now follows SourceTree's date-ordered view: the checked-out HEAD or selected branch tip reserves lane 0, and independent histories grow to its right. The uncommitted `*` row appears first on lane 0; its short muted connector follows the HEAD lane through intermediate rows and ends at the HEAD node, then parent paths resume their lane colors. It never affects commit-lane allocation. Reversing the visible date order preserves each SHA's lane; bounded pages restore compacted lane state and retain continuation markers. After a real node resolves paths, remaining lanes compact left in order, preserving path identity and color; moved tracks use one row-bounded cubic, with straight parallel lanes on the next row. Every parent edge keeps its real target SHA; an additional merge parent reuses the leftmost active lane already tracking that exact SHA, retains its color and avoids a duplicate lane. Unmatched parents use the leftmost free lane. Same-lane paths stay straight; dense merges share one aligned control-point profile instead of per-line offsets. The shared SVG keeps exact row boundaries, stays below the sticky header, draws viewport path buckets and clips to the Graph column. The requested twelve hues adapt to the active theme; branch badges retain lane colors and readable current-branch text, tags stay neutral, and ahead/behind retain independent semantic colors. Rebase confirmation stacks the current branch and base vertically, truncates long names with full-name tooltips and shows current branch + base → rewritten current branch while preserving the history-rewrite warning.
- Keep the existing twelve graph swatches and lane rules, with sky blue as lane 0; the other colors retain their prior relative order.
- All branches context menus show the icon-free “Delete other local branches” action. Git menus label the action “Reset previous commit” and place it immediately before “Reset All” in the shared and native menus.
- Merge/Rebase use short refs only when they resolve to the validated commit, keeping normal generated merge summaries free of internal `refs/heads/` prefixes without changing ambiguous-target behavior or raw command output.
- Conflicted file menus support confirmed Discard (keep current side, or the Rebase target side) and Remove. Mixed selections are scoped to the applicable file type, and batch conflict discard refreshes Git status after partial failure.
- Temporary author identity is scoped to the current project tab, leaves other projects and Git configuration unchanged, and is cleared when the tab closes. Its scope hint appears only in temporary mode.
- Commit details show all refs for the selected SHA as consistent light tags with a copy button; graph-row copy includes only labels currently visible.
- Cleanup confirmations now explain when the visible names are only the first 100 of the full candidate count; the verified operation still covers the complete set.
- Sync tags from the selected remote through the sidebar, footer, project title menu or application Git menu. Preview additions, local deletions and same-name target updates; verify the preview fingerprint before changing local refs, and never write remote refs.
- Add right-click to blank project and group strips, give All branches a single Delete other local branches action, and replace the ambiguous title-bar refresh glyph with a dedicated restart icon.
- Show omitted cleanup/tag names as a separate `+N` pill at the bottom of the list; its fixed-height interactive tooltip lists every omitted item on separate scrollable lines.
- Double-click the footer memory readout, or focus it and press Enter/Space, to refresh the native RSS sample immediately using the existing foreground and single-read guards.
- Refresh all six website and README product screenshots from the isolated fictional Demo in light and dark themes; keep the captured set within the 1 MiB image budget.

- chore(ai-workflow): remove redundant knip entries (1a42b57)
- feat(git-graph): prioritize blue lane color (c96ab3c)
- fix(release): restore the established tag workflow (eabc5dc)
- fix(release): use tag-scoped reads and REST writes (ae6227f)
- fix(release): route draft operations through GraphQL (d2bb8a8)
- fix(release): resume drafts with tag-based asset operations (baf5a84)
- fix(release): run packaging through pinned pnpm (accdd62)
- docs(git-graph): format refinement spec (fcc4491)
- docs(git-graph): add complete refinement spec (c27886f)
- docs(release): sync v0.1.10 rules and verification (6e6ccf9)
- fix(errors): use stable English log labels (302196f)
- fix(theme): improve palette text contrast (2338336)
- feat(git): confirm empty commits and clarify commit actions (8a337d8)
- feat(git-graph): preserve sort and filter navigation anchors (1db7bf7)
- feat: harden graph rendering and release checks (18d5106)
- feat: refine graph and diagnostics UX (6e614f8)
- feat: Improve graph layout and Git workspace actions (ea541d9)
- feat: refine Git workflows and history (f88ddb3)
- fix: windows 体验实机优化 (8bd4d27)
- docs(verification): record 0.1.9 CI retry (729bb80)
- docs(release): archive v0.1.9 (1f75983)

## 0.1.9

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

- fix: make native test independent of default branch (66a1a8b)
- feat: improve Git workflows and command history (64a5081)
- docs(release): archive v0.1.8 (fb4dc0d)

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
