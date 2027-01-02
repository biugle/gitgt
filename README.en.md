<p align="center"><img src="assets/icon.svg" width="80" height="80" alt="GitGT"></p>
<h1 align="center">GitGT</h1>
<p align="center">
  <strong>A lightweight Git client for macOS, Windows and Linux</strong><br>
  Git Turbo · Rust + Tauri 2 · <a href="LICENSE">License</a> · Free for personal use; commercial reuse needs permission
</p>
<p align="center">
  <a href="https://github.com/biugle/gitgt/releases/latest"><strong>Download</strong></a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#frequently-asked-questions">FAQ</a> ·
  <a href="https://gitgt.biugle.cn/">Website</a> ·
  <a href="https://www.bilibili.com/video/BV1UK2YzgExz/">Watch on Bilibili</a> ·
  <a href="https://github.com/biugle/gitgt/releases/latest/download/CHANGELOG.en.md">Changelog</a> ·
  <a href="https://github.com/biugle/gitgt/issues">Report an issue</a>
</p>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

Double-click `fix/order-export` in the sidebar and you’re on the branch before you could finish typing “Switch to yesterday’s order export fix…”

Prefer voice input? In an open office, **Blame** saves you from asking “Who wrote this line?” out loud and hearing “I did. Why?” from the next desk.

**AI is off by default.** Switch branches, inspect diffs and commit without waiting for a model or spending tokens. Connect a [local AI Agent](#local-ai-agents) when you want a second look at a change or help drafting a commit message.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/public/screenshots/history-dark.webp">
  <img src="site/public/screenshots/history-light.webp" alt="GitGT repository groups, local commit graph, changed files and the selected commit’s diff">
</picture>

## Get started

Download from the [website](https://gitgt.biugle.cn/#download) or [Releases](https://github.com/biugle/gitgt/releases/latest). All packages use system Git; Git LFS is optional.

| System      | Package       | Choose this for                                                                                         |
| ----------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| macOS 12+   | Universal DMG | Apple Silicon and Intel Macs                                                                            |
| Windows x64 | EXE           | Standard installation; requires WebView2                                                                |
| Linux x64   | AppImage      | Portable use across distributions; make executable first. Included runtime dependencies make it larger. |
| Linux x64   | DEB (amd64)   | Ubuntu, Debian and compatible systems; the package manager installs dependencies.                       |

Each Linux release includes **both formats**. Compare the package’s SHA-256 before installing. Linux updates remain manual. See [installation and verification](docs/releases.md#linux-packages).

1. **Install Git and GitGT.** GitGT uses your system Git. Download the universal macOS DMG, Windows x64 EXE or Linux x64 AppImage or DEB from [Releases](https://github.com/biugle/gitgt/releases/latest). Install and enable Git LFS if your project uses it.
2. **Open a project.** Open, clone or create a repository from Welcome. Already using Sourcetree, GitKraken or the command line? Open the same folder.
3. **Group related repositories.** Create an Orders group in the top row and put the frontend, API and shared components in the row below. Reorder or pin tabs in either row. Open a local project or a whole group in its own window.

> This guide covers the main branch. See the [changelog](https://github.com/biugle/gitgt/releases/latest/download/CHANGELOG.en.md) for released features. Screenshots use fictional repositories and authors. A local mock Agent provided the sample replies.

| What are you working on?                              | Where to start                                                              |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Read a teammate’s changes without cloning the repo    | [Hosted repositories](#hosted-repositories)                                 |
| Fix a production bug without stashing unfinished work | [Parallel worktrees](#parallel-worktrees)                                   |
| Commit just the lines that fix a bug                  | [Stage selected lines](#stage-commit-and-merge)                             |
| Review a feature while the main branch keeps moving   | [Branch review](#branch-review)                                             |
| Find a commit after a reset or rebase                 | [Recover a commit](#recover-a-commit)                                       |
| Check what’s coming in and going out                  | [Push and pull](#push-and-pull)                                             |
| Edit one file or compare pasted text                  | [File editing and comparison](#file-editing-and-text-comparison)            |
| Clean merged branches and protect long-lived work     | [Branch and worktree organization](#organize-merged-branches-and-worktrees) |
| Get a second look at a commit                         | [Local AI Agents](#local-ai-agents)                                         |

## Hosted repositories

Want to check a couple of commits in a teammate’s repository? Choose **+ → Add remote group…** in the tab bar and select a GitHub, Gitee, GitLab or Gitea account. GitGT loads the graph, diffs and issues on demand. Browsing leaves no clone, history or diffs on disk.

Ready to edit? Choose **Open local copy** for a repository you’ve already imported or **Clone locally** to get a copy. With the built-in editor enabled, the local workspace footer also offers text comparison and file editing immediately after Stashes. Hover for the action names.

<details>
<summary>Choose an account, add projects and open a local copy (screenshot)</summary>

1. **Choose an account.** Name your remote group, choose an existing identity and click **Find repositories**. To add one, click **Add account**, choose GitHub, Gitee, GitLab or Gitea, then get, test and save its platform token in the shared form. GitLab accepts a self-managed HTTPS host; Gitea also supports ports and installation subpaths. Cancelling preserves the group draft and project selections for the same identity. GitGT reuses saved Git accounts and detects SSH identities on trusted official hosts. Each combination of platform, host and login appears once. If you see **API access needed**, click **Authorize**.
2. **Pick projects.** On GitHub, filter by **Owned**, **Shared** or **Org**. GitGT looks up memberships when you open **Org**. Choose an organization to see its public repositories and any others your token can read. Select all applies to the current filter. Your selections carry over to the next page. Click **Create** when you’re done.
3. **Open the group.** Home shows the platform, account and a searchable project list. Click the window title to switch between visible repositories in the group. Look for the pin icon on groups and tabs you’ve pinned. Closing a remote tab asks for confirmation. To restore it, click **Visible repositories** beside Home and check the project again.
4. **Switch to local work.** **Visible repositories** marks local copies you’ve imported. GitGT matches the host and full project path against fetch and push URLs. Choose **Open local copy** when there’s a match, then pick a path if several copies match. **Clone locally** is always available. It fills in the address and waits for confirmation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/public/screenshots/remote-dark.webp">
  <img src="site/public/screenshots/remote-light.webp" alt="GitHub repository in GitGT with the all-branches graph and a file diff for the selected commit">
</picture>

</details>

<details>
<summary>Read the commit graph, follow issues and manage pull requests</summary>

- **Commit graph** — History opens on the default branch. **All branches** loads histories in batches and shows shared commits once. Tags load only when you enable **Show tags**. Click **Date** to reverse the loaded history while keeping your selection. Scroll toward older commits or click **Load more** at the lower right. Switch to a single branch if you reach the graph limit.
- **Navigation and copying** — Local and hosted history share graph rendering, commit details and copy actions. Changing density keeps your place. Locate the branch tip even after paging through history, return to the top or lock filters. Press ⌘C or Ctrl+C to copy selected commits in display order. Right-click a commit to copy its message, labels or ID, export a ZIP or create a branch at that revision.
- **Gitea** — Add an account in **Add remote group** or in the platform tokens tab under Git authentication. Enter the HTTPS address including any port and installation path. Create a token on that instance and save it in GitGT. Browse repositories, history, branches, tags, PRs and issues, or export a ZIP. Older servers may return only commits when comparing branches. Use a local copy for Blame.
- **File changes** — Choose Unified, Word Diff, Side by side or Flow Diff from the same menu as local comparisons. Select **Blame** to load line attribution where available. In hosted repositories, **Ignore whitespace changes** hides paired whitespace edits in complete hunks and keeps standalone additions and deletions visible.
- **Issues** — Read issues and load comments on demand. If the platform identifies a fork’s parent, you can switch the issue source. The upstream opens first when the fork has disabled Issues or reports no open issues. Other actions still target the fork. When all open GitHub issues fit on one page, **Created by me** filters that list locally.
- **Branches, tags and PRs/MRs** — Actions respect platform permissions and branch protection. Merge branches directly on GitHub or through a merge request on GitLab. On Gitee, use the website to delete branches or tags, approve changes or merge. Branch, tag, PR/MR and issue lists keep paging controls at the bottom even when the current page has no matches.
- **Sync and share** — **Sync** refreshes the current view. Click the address at the lower right to open the project in your browser or use the adjacent icon to copy the full URL. **Repository info** shows the description, default branch, permissions and HTTPS and SSH clone URLs.

</details>

<details>
<summary>Missing an organization or repository? Check the account, search scope and permissions</summary>

The counts in **Visible repositories** reflect the current list. GitGT loads up to 200 GitHub repositories at a time. Page through the rest or look up a missing organization by name. Gitee also includes repositories available to administrators.

Search filters the loaded list. **Search remote** looks up a project by name or namespace on GitLab or by `owner/repo` on GitHub and Gitee. If a project is still missing, check the account, the token’s resource owner and repository scope, organization approval and single sign-on (SSO) authorization. Your SSH key for cloning may belong to a different account.

For five minutes, the window can reuse the two most recent account lists, including unchecked projects. Each group saves its own selection. When no recent list is available, GitGT queries the platform automatically. You can search, select and save existing projects while you wait. **Sync repositories** refreshes the list immediately. Replacing or removing a token clears that account’s recent list and active repository view.

Once your account is verified, GitGT can use GitHub’s public API if the first page of an organization’s repositories, an exact path lookup or a repository details request returns a 403 unrelated to rate limits. For a confirmed public upstream issue, the same denial allows one anonymous retry. **Public read-only** mode disables writes and authenticated Blame calls. Private repositories still require token access. If credentials expire, GitGT clears the repository view and cancels any remote ZIP export in progress. Sync after authorizing again before deciding whether to retry.

</details>

<details>
<summary>Why authorize an account that already works for Git push? How do HTTPS, tokens and SSH interact?</summary>

Local pushes and pulls keep using your system Git credentials over SSH or HTTPS. Listing repositories and reading restricted issues and pull requests require platform API access. GitGT reuses saved credentials with sufficient permissions. Saving a platform token leaves Git transport credentials unchanged.

Open **Configuration → Auth** in GitGT. Each tab keeps its own draft.

- **Platform access token** — Choose an SSH identity that needs API access and click **Authorize** in the group dialog. GitGT selects the account and opens the platform’s token page in your browser. Use **Get token** to reopen it. Check that you’re signed in to the same account, choose the repositories and permissions you need, create a token, then paste it into GitGT and save. Your group name is preserved on return.
- **HTTPS** — The question mark explains global credential helpers. **Test connection** uses the saved credential if you leave the field blank. A new value applies only to that test.
- **SSH** — Question marks explain the key and configuration files, effective settings and ssh-agent. GitGT shows the executable, configuration file and explicitly selected key paths it can identify. It displays the connection address when `SSH_AUTH_SOCK` is available and distinguishes a disconnected agent from a connected agent with no keys loaded.

Saving SSH paths changes Git’s global SSH command, which may affect other repositories and terminal sessions. A selected key can be used alongside other configured keys. Choosing a configuration file skips the default user and system files unless you explicitly include them. The files themselves stay intact.

GitHub opens the fine-grained token page by default, with a classic option. For self-managed GitLab, GitGT looks up the token path in the instance’s help when you click, keeps your host and port, and lets you switch between newer and older pages. Gitee offers token creation and management pages.

GitGT verifies the account and stores the platform token separately in the system credential store for hosted workspaces only. Groups save account references and selected project metadata. Click the eye icon to reveal a saved platform token temporarily. It hides again when you switch tabs or accounts, leave Auth or the window loses focus. You can’t reveal SSH private keys or passwords held by Git credential helpers here.

</details>

## Parallel worktrees

Halfway through a feature, you hear that exported orders have the wrong date. Create a **worktree** from the branch that’s in production. Use the suggested branch name and folder or name the branch `fix/order-export`.

The new worktree opens in its own tab with a separate working directory. Your original files and staged changes stay put. Switch back to your feature while a teammate tests the fix.

**Closing the tab leaves the worktree on disk.** Reopen it whenever you need it. Deletion is a separate action. Normal deletion checks for ignored files and edits hidden by Git index flags. A separately confirmed force deletion removes these files too.

### Organize merged branches and worktrees

The merge target defaults to the current branch. Choose a local or remote-tracking branch beside the highlighted path to clear selections and check which tips it contains. The upstream column counts commits ahead and behind each branch’s own upstream using local tracking data.

Open **Organize branches** from four places: right-click the sidebar branch heading, **All branches**, or the current branch at the lower left, or use the button at the upper right of the Branch dialog. Filter by name, commit ID or upstream. Select all toggles every matching branch except retained ones and preserves selections outside the filter. Each button counts its own local targets. With a mixed selection, Delete removes only merged branches and Force delete covers the entire selection. Remote deletion starts off. Confirm tracked targets when enabling it and review the action’s exact list before execution. Changing the selection or merge target turns it off.

Right-click a linked worktree to lock or unlock it. Locked rows show a padlock and block ordinary, forced and batch removal. **Clean up merged worktrees** previews clean, closed, unlocked directories merged into the primary checkout’s current branch. Confirm the paths to remove the directories and keep their branches. Detached and unverifiable worktrees are skipped.

Saving or discarding editor drafts checks disk contents. GitGT stops if selected file contents change during discard confirmation.

## Stage, commit and merge

Fixed the date format but still need the debug logs? In a unified or split diff, stage just the lines that fix the date or stage a whole hunk. Check the staging area before committing. **A commit includes every staged file**, even if a filter hides some of them.

GitGT also supports stashes, rebases, cherry-picks, resets, submodules, subtrees, Git-flow and optional Git LFS.

<details>
<summary>Stage, unstage or discard changes by type</summary>

File status, local history and hosted history offer **List**, **Tree** and **Group** views. Group puts additions, modifications, deletions and other change types in collapsible sections with counts. Each section keeps the natural name order of List, so `file2.ts` comes before `file10.ts`. GitGT remembers the views for staged files, unstaged files and local history separately for each repository.

In file status, the buttons on the right of a group heading apply to every matching file in that group, even when collapsed or only a few rows are selected. These buttons are absent from **Conflicts**, **Other** and all history views.

- **Unstaged files** — Click **+** to stage the group immediately. Click the red icon and confirm to discard the group’s changes. The trash icon deletes additions or copies. The restore icon brings back deleted files.
- **Staged files** — Click **−** to unstage the group immediately. Click the checklist to expand and select the group for right-click actions. Selecting files leaves the index intact.

Use Cmd/Ctrl-click or Shift-click in File status. A stack with a count shows how many files will move. Drag from any selected row, including the first one you clicked, to stage or unstage the selection. Drag an unselected file to move only that file. Conflicts are skipped. Esc cancels.

**Diff previews and file filters**

- Temporarily ignore whitespace in text previews. File lists and totals stay unfiltered. Restore all changes for line and hunk actions.
- **Word Diff** highlights changed words and punctuation within paired lines. Long or complex lines keep their whole-line marks.
- **Side by side** shows arrows for the current layout next to the menu. Click the horizontal arrows to stack the old version above the new one for long lines. Click the vertical arrows to restore columns. The tooltip describes the next action.
- **Flow Diff** follows Side by side. Each column keeps its own lines together. Ribbons connect edits in blue, additions in green and deletions in red.
- **One-sided changes** — In columns or stacked panes, a horizontal dashed line marks the empty side of each added or deleted block. In Flow Diff, it extends from the ribbon tip into that pane. Its color follows the theme.
- **Syntax highlighting** — Under **Git settings → Preview**, enable **Show syntax highlighting button** and save. The button is hidden by default. Click `</>` after the filename and optional encoding to color the current preview, including Blame. Click again after changing file, revision or view. Highlighting runs locally and falls back to plain text for large files and unsupported languages.
- File icons and change status are separate. Compare text, images and SVGs. Stage hunks or lines in any of the four text diff modes and see changed lines in Blame. When a file replaces a directory or vice versa, the tree shows both sides. Right-click actions apply only to selected files matching the filter in the current section.
- Filtering limits diff previews and hunk actions. A commit includes all staged files. When a filter hides staged files, the button shows the total. Hover to see how many are hidden.

**Batch actions**

- Open **…** next to **Stage all** or **Unstage all** to stage or unstage one type of change. When new files and other changes appear together, you can also skip new files and copies. Both actions use the filtered list in their section, skip conflicts and leave working files intact. GitGT rechecks the selected files before writing. Unstaging a copy keeps independent edits to its source staged.
- The colored letters beside count badges match the file list. Hover over a count or focus a menu item with the keyboard to scroll through the files and their statuses. Hover over a shortened path to read it in full.
- Discard one type of unstaged change with actions such as **Undo all modifications** or **Restore all deleted files**. The red actions at the bottom cover multiple types. **Discard all except additions** keeps new files, including untracked files and copies. **Discard all changes** deletes them from disk. Every discard respects the file filter, requires confirmation and preserves staged content.

</details>

<details>
<summary>Submodule checks, subtrees and commit hooks</summary>

By default, GitGT checks each submodule before committing. It lists the paths of uninitialized submodules and those with uncommitted changes or untracked files. Ignored files alone do not block a commit.

On Windows, GitGT treats brackets in submodule and subtree paths literally. Removal checks local files in submodules and their descendants. Ignored files in ordinary subtree directories stay on disk.

New commits run project hooks by default. Rewriting or integrating existing commits skips hooks for that invocation by default. Follow the recovery prompt if a hook blocks an operation. See [Git behavior and hooks](docs/git.md).

</details>

<details>
<summary>Preview and resolve conflicts across files (screenshot)</summary>

- Open Merge from a branch or history to estimate conflicts between committed revisions in the background. Expand the count to see up to 20 paths. The estimate excludes uncommitted changes. You can merge while it runs.
- Enable **Three-way comparison** on the right of the conflict toolbar to browse the original Base, Ours and Theirs versions in sync. Jump between changes and resolve conflicts below. The switch starts off.
- The text conflict preview counts unresolved blocks in the current file. Jump to the previous or next conflict across files matching the filter. Resolve one block or all remaining blocks in the current file.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/public/screenshots/conflict-dark.webp">
  <img src="site/public/screenshots/conflict-light.webp" alt="GitGT showing conflicted files, unresolved blocks and resolution options">
</picture>

</details>

## Branch review

To review what `feature/export` brings to `main`, put `main` on the left and `feature/export` on the right. Choose **Branch review** to see what the feature branch changed, even if development continued on `main` after they diverged.

In a local repository, right-click a branch, local tag or commit and choose **Compare…**. You can also select two commits with Command or Ctrl and choose **Compare selected commits**. Replace a revision, swap sides or refresh in the same read-only dialog.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/public/screenshots/review-light.webp">
  <img src="site/public/screenshots/review-dark.webp" alt="Branch review with a shared ancestor, commits unique to each side and Blame for changed lines">
</picture>

<details>
<summary>Compare tips, review a branch or inspect your working tree</summary>

| What do you want to know?                     | Mode                 | What you see                                                                                                                            |
| --------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| How do these versions differ today?           | Compare tips         | The files at each revision. Works with unrelated histories, multiple merge bases or an ancestor missing from a shallow clone.           |
| What did the feature branch introduce?        | Branch review        | Net changes on the right since the latest shared commit. Swap sides to review the other branch.                                         |
| How does my local work compare to a revision? | Compare working tree | Untracked files appear separately. Leaving this mode restores the previous revision. You can also choose another branch, tag or commit. |

History loads separately and shows whether the tips match, one contains the other or both have new commits. Click **Latest shared commit** to locate it in history. Click either side’s unique commit count to see up to 50 commits per page. The range, total and controls for the first, previous, next and last pages stay at the top.

All three modes support **Blame** on one side at a time. GitGT starts on the right when possible. For a deletion, it uses the side that still has the file. Switch sides when both contain the file. Uncommitted working tree lines are marked.

</details>

## Recover a commit

Lost track of a commit after an amend, reset or rebase? Open **Git → Recover a commit** and choose an entry from the worktree’s HEAD reflog, a branch reflog or a GitGT recovery point. Compare it with HEAD and inspect Blame on either side. Create a branch at the old commit while keeping your current branch, staging area and working files intact.

Reflog entries can expire. This tool cannot recover pruned objects or changes that were never committed.

<details>
<summary>Find code changes, copy commits and export a source ZIP</summary>

- **Normal search** filters as you type a message, SHA, tag or author. Searching by SHA in local history excludes matches based solely on parent links. The graph has three densities, stable parent links and a filter lock. File history follows renames across pages. Local and remote history ranges start at 1 and count only commits.
- **Code search** is available from the icon on the left of the search field. Search preserves case and spaces. Find commits that change the number of occurrences of a literal, or turn on `.*` to match added and removed lines with a regex. Press Enter or click Search to start. The field shows progress. Click Cancel or press Esc in the field to stop. Load ten results at a time using the footer. The last five code queries stay in memory for this view only.
- **Inspect results** in either mode with a single click. With filters unlocked, double-click a result to clear the field, return to normal history and locate the commit.
- **Copy** selected rows with Command+C or Ctrl+C. For the subject and body with their original line breaks, right-click and choose **Copy commit message only**.
- **Export source ZIP** from a local commit’s context menu. Check progress or cancel in the top-left title bar. The archive follows Git’s `export-ignore` and excludes uncommitted changes and submodule contents. LFS files stay as pointers. The ZIP limit is 1 GiB.

</details>

## Push and pull

Suppose you pull from `upstream` and push to your own `origin`. Pick the remote separately in **Pull** and **Push**. Check the direction at the bottom of each dialog before confirming, for example `upstream/main → Local topic`. Refresh in either dialog fetches only the selected remote. Filtering the graph by remote for branches and tags leaves push and pull targets unchanged.

- **Preview outgoing and incoming commits.** Hover over **↑** beside a sidebar branch for commits unique to the local branch or **↓** for commits unique to its upstream. Previews use local refs and work offline. Select a commit to locate it in history without switching branches.
- **Make the first push.** When you switch to a branch without an upstream or stop tracking, **Push changes immediately** shows a dash. Your commit stays local. Check the box to preview the first push. Tracking starts only after a successful push. If the upstream or target changes during the commit, GitGT keeps the commit and opens Push for review.

<details>
<summary>Refresh local refs and fetch remote updates</summary>

Click **Refresh** on the toolbar or double-click MeiMei to refresh local state and then fetch from all remotes by default. For a local refresh only, turn off **Fetch all remotes on refresh** in global or project Git settings. Manual Fetch and background refresh keep their own settings.

</details>

<details>
<summary>Manage remotes, push URLs, tracking branches and tags</summary>

- **Remotes** — Click **Remote** to open the repository website. A single remote opens directly. With several, choose a name. In **Configuration → Remotes**, a single remote shows its details immediately and matching fetch and push URLs appear once. Inspect tracking branches, test read access and edit the fetch URL and separate push URLs. Use the Git config file for special configurations or URLs with hidden credentials.
- **Multiple destinations** — Read access does not guarantee write access. Push lists and rechecks the actual destinations. Hover to see up to five branch mappings. When a remote has several push URLs, the dialog shows the count. Git pushes to all of them and some may succeed while others fail. Deleting or renaming a remote branch requires a single push URL.
- **Tracking** — Right-click a local branch and choose **Set upstream…** to track an existing remote-tracking branch, change it or stop tracking. After renaming a branch, choose its new name in Push or turn **Track** off and on to publish and track it under that name.
- **Tags** — Tags stay local unless you push them. A regular push rejects a conflicting tag with the same name. Tag sync mirrors a selected remote into local tags. Check replacements and deletions before confirming.

</details>

## Local AI Agents

Ask an Agent to review the staged date fix and draft a message in your project’s style. Press <kbd>Tab</kbd> or double-click to accept. Your feature and hotfix each have a separate conversation in their own worktree.

AI is entirely optional and connects to an Agent installed on your computer. GitGT provides no built-in AI service and charges no AI fees. Any Agent or model-provider charges depend on your own account and plan.

Enable **Settings → AI features** and choose a command-line tool you’ve configured locally. Select a model and reasoning effort, click **Test** and open chat from the workspace footer. Your tool and provider determine the available models and data handling.

**Supported tools** · Codex, Claude Code, OpenCode, Gemini CLI, Antigravity CLI, GitHub Copilot, Cursor Agent, DeepSeek Harness, ZCode and Pi.

<details>
<summary>Draft a message for staged changes (screenshot)</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/public/screenshots/commit-dark.webp">
  <img src="site/public/screenshots/commit-light.webp" alt="GitGT suggesting a commit message based on the staged diff, ready to accept with Tab or a double-click">
</picture>

</details>

<details>
<summary>Review risks and ask follow-up questions (screenshot)</summary>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/public/screenshots/ai-light.webp">
  <img src="site/public/screenshots/ai-dark.webp" alt="A local Agent reviewing a commit and answering a follow-up question in GitGT">
</picture>

</details>

<details>
<summary>Detect installed tools, choose models and configure providers</summary>

- **Detect again** shows Agent status before the model catalogs finish loading. Codex uses the same CLI for listing models and sending requests. A valid `CODEX_CLI_PATH` takes priority, followed by the local search order. With ChatGPT sign-in, the list reflects the models that CLI exposes for your account. GitGT preserves explicit choices. On Windows, try **Detect again** after installing a CLI. GitGT also checks local folders on the current system and user PATH.
- GitGT detects [Antigravity CLI](https://antigravity.google/docs/ide/extensions/acp/) and Gemini CLI separately and gives each its own icon. Antigravity requires a version with `agy acp`. It uses the CLI’s own sign-in and the models returned over ACP.
- DeepSeek Harness (`dsh`), the ZCode Agent CLI (`zcode`) and Pi (`pi`) use their own local settings. GitGT does not support custom endpoints for these three Agents. GitGT custom providers work with Codex, Claude Code and OpenCode, with separate catalogs for each provider.
- All ten tasks in **Task models** inherit global settings by default. Choose a lighter model for commit drafts and a stronger one for risk checks. An explicit project selection takes priority for chat. Retries keep the original task’s settings source.

</details>

<details>
<summary>Chat history, concurrent tasks and write confirmations</summary>

- **Project history** follows the worktree across branches and windows. Other worktrees have separate conversations. Dev and production also store preferences and history separately. Completed turns are kept for a rolling three days by default. Choose 1, 3, 5, 7 or 15 days. Visible history holds up to 60 messages and 256 KiB of text. Close search to see all retained messages.
- **Concurrency and recovery** — Run one task per worktree and up to three across the app. Expand or remove quotes, queue messages with attachments, inspect token usage, compact context and resume sessions. Chat takes priority. Automatic drafting resumes when needed after the conversation.
- **Commits and review** — With partial staging, suggestions follow the staged diff. Press Tab or double-click to accept. Summaries explain purpose and impact. AI checks use activity records to identify omissions. Pre-commit review gives cosmetic edits a brief grade and explains what triggers material risks and how they affect behavior. Selecting a file for review excludes unselected files in a same-named directory in another revision.
- **Branches, conflicts and scripts** — AI compares committed changes and answers locally when the trees match. Confirm conflict suggestions based on summaries, truncated or redacted evidence. Analyze errors or refine an Actions script in chat and fill the editable draft.
- **AI operations** — Enable this mode separately, switch modes in the chat header and try “Stage all, review risks and draft a commit message.” Confirm each write. When staging, check the change types and the sources of renames and copies. High risk or a changed target stops the plan. Complete commits and pushes in the usual GitGT controls.

</details>

## File editing and text comparison

Enable **Settings → General → Built-in text editor** when you need a quick UTF-8 edit or a two/three-text comparison. It starts off and loads on demand. The local footer puts Compare and Edit directly after Stashes, with tooltip names.

<details>
<summary>File selection, search, formatting and history</summary>

**Quickly edit one file.** Turn on **Settings → General → Built-in text editor**. It defaults off and loads the first time you open a file. Double-click a text file in File status or use its context menu. Choose **Edit project file** beside the filter to open an unchanged or ignored file, even when the working tree is clean. Project files and supported Git and SSH configuration files must be UTF-8 text up to 16 MiB and 500,000 lines. App preferences have a 128 KiB limit and the error log has a 2 MiB limit.

- Use Cmd/Ctrl+D to add matching selections and Option/Alt-click for extra cursors. Toggle syntax highlighting beside the file format at the lower left. Highlighting pauses for large files or very long lines. Editing and search remain available.
- Press Cmd/Ctrl+F to find, then click the arrow beside the search field to expand Replace. Open it directly with Cmd+Option+F on macOS or Ctrl+H on Windows. Match case or whole words and choose **Replace current** or **Replace all**. An empty replacement deletes matches. Cancel a scan in progress or undo all replacements in one step.
- Press Cmd/Ctrl+S, click the toolbar’s save icon or choose **Save** beside **Close** in the footer. Clicking the backdrop keeps the editor open. Closing with unsaved changes offers **Save**, **Don’t save** and **Cancel**.

- Find and Replace support regular expressions. JSON files show Format and Minify. Format offers a layout choice on the next save. Minify compacts the draft in one undoable edit and saves it as shown.
- Choose **Edit file** in General or drop a text file into GitGT to edit it outside a project. Double-click the editor title to reveal the file. Drop a new repository folder to open it in the default group.
- In local history, **Open in built-in editor** opens the file currently on disk. Right-click a code line in the graph preview or repository editor to see its changing commits on the left and the selected patch on the right. Status, history and comparisons show available encoding, line endings and highlighting after the filename. Hosted patches alone show unknown encoding. The editor keeps Find beside the name and encoding, line endings and highlighting at the lower left.
- Enable the built-in editor and choose **Compare texts** in General or the icon before **Edit project file**. Highlighting starts on independently in each pane. Turn off **Show file encoding** to skip extra preview reads. Open or paste two texts. Add a third for a synchronized three-column view. Swap the first column to change the baseline. Find, replace, undo and JSON formatting operate on temporary copies.

Open a file or compare texts from the application menu, macOS menu bar icon or Dock, even without a project. Both commands lead to the switch if disabled. Right-click in the editor to reveal the file or copy its absolute or available repository-relative path. The editor, File status and commit graph share file and line history for repository files.

Click a Git configuration name, ignore file or active SSH configuration path marked with an eye to edit it. **Update** opens the file picker. In **Settings → About**, click the preferences path or `error.log` marked with an eye. With the editor off, Git files open in the system editor. Double-click the preferences path or click **View error log** to reveal the file in its folder.

</details>

## Performance, appearance and settings

Choose from 21 local palettes, light and dark themes, separate UI and diff fonts and independent languages for the shell and Git views. Project switches, search, chat and window highlights respect reduced motion. macOS also offers menu bar shortcuts and Quick Look.

<details>
<summary>Progress, MeiMei and separate windows</summary>

Check the top left of the app for progress, cancellation and results. The Actions editor, Git settings and commit recovery each show feedback in their own top-left corner. Ordinary notices last four seconds.

MeiMei ([Powered by AoraBot](https://github.com/sam70361/aora-bot)) is on by default and has a separate switch. The companion shows Git and update progress even with AI off and greets you every 40 seconds while idle in the foreground. When AI is available, click MeiMei to toggle chat. A thinking bubble stays visible during active project tasks. Double-click to change the expression and refresh the active repository.

**Separate windows** — Closing a window leaves the others running. If a warning next to the version says some features could not start, choose **Retry** to restart just those features.

Opening a project or settings from the menu affects only the targeted window. Minimizing one window leaves the others usable. Restoring it brings you back to the last page and keeps your commit draft.

</details>

<details>
<summary>Protect local changes, transfer preferences and install updates</summary>

- **On-demand loading** — Welcome loads no repository views. Image comparisons skip the text diff. Reads can be cancelled. Writes retain Git’s checks and locks.
- **Safeguards** — When a file and directory replace each other, Stage and Unstage identify additional paths you must select. Switching to a missing branch leaves same-name files alone. Undo stops at a missing parent in a shallow clone and keeps the branch intact.
- **Preferences** — Transfer preferences, saved text, local groups and scripts for the same OS. Clear the Git settings checkbox to exclude your Git name and email. Project paths, remote groups, SSH settings, credentials and signing keys stay local.
- **Updates (macOS and Windows)** — By default, GitGT checks for updates at launch, downloads them and verifies signatures. You confirm installation and can turn off automatic downloads. Linux users download a new AppImage or DEB manually.

</details>

## Frequently asked questions

<details>
<summary>Is it free, and do I need AI?</summary>

Personal use is always free, with source available. Use, learn, modify and share under the [License](LICENSE). Commercial reuse needs permission.

AI is entirely optional and connects to an Agent installed on your computer. GitGT provides no built-in AI service and charges no AI fees. Any Agent or model-provider charges depend on your own account and plan.

</details>

<details>
<summary>Why are there two Linux packages, and why is AppImage larger?</summary>

Choose AppImage for portable use across distributions, or DEB for Ubuntu/Debian-style installation. AppImage includes more runtime dependencies; DEB obtains them through the system package manager. Both are x64, use system Git and update manually. A smaller download does not imply lower runtime memory use. Both formats and their SHA-256 values appear on the website.

</details>

<details>
<summary>Why does hosted browsing need a token when Git push already works?</summary>

Git uses SSH or HTTPS credentials, while the hosted workspace calls the platform API. Its token needs access to the intended repositories and organizations. [Account and permission guidance](#hosted-repositories) explains public read-only mode, private repositories and self-hosted services.

</details>

<details>
<summary>Where do settings, credentials and AI context go?</summary>

Settings stay local and Dev is separate from production. Remote groups save selected-project configuration, not a repository clone or on-disk history/diffs. Saved platform credentials use the system credential store. AI context goes through the selected CLI/provider; retained chat is scoped to the worktree and defaults to three days. Exports exclude credentials and signing keys.

</details>

## How the Rust architecture limits memory use

GitGT uses Rust and Tauri 2 with the platform WebView. Linux DEB uses system dependencies; AppImage bundles more runtime libraries for portability, so its download is larger. Even with ten project tabs open in a window, only the active tab loads a Git workspace. Switching projects cancels obsolete reads and releases large history and diff data while keeping your filters and reading position. Writes already in progress can finish.

<details>
<summary>See the architecture diagram and how GitGT handles Git data</summary>

![The system WebView communicates with Rust over Tauri IPC. Rust connects to Git, hosting APIs and optional local Agent CLIs.](site/public/brand/architecture.svg)

- **Interface** — GitGT uses WKWebView on macOS and WebView2 on Windows. History loads in pages. Long lists render only the visible rows and a small buffer.
- **Rust core** — Rust validates repositories and paths, caps Git process output and serializes writes. GitGT calls hosting APIs on demand and runs an installed Agent CLI only when you enable AI.

[Architecture](docs/architecture.md) · [Memory management and performance limits](docs/performance.md)

</details>

## Learn more

- **Features** · [Product specification](docs/spec.md) · [Git behavior and hooks](docs/git.md) · [Commit graph](docs/git-graph.md) · [AI Agents](docs/ai.md)
- **Development** · [Architecture](docs/architecture.md) · [Development and builds](docs/development.md) · [Hardware and source verification](docs/verification.md)
- **Distribution** · [Releases](docs/releases.md) · [Website deployment](docs/website.md)

Anyone may use the official client for free, including for private repositories, company business and paid client work. Using the client requires no credit and imposes no license on your work.

**For noncommercial purposes, you can freely modify GitGT, publish the source of your fork and distribute your modified version.** You can share your fork in a public repository or distribute a closed-source build.

If you reuse all or a substantial part of GitGT, retain the original copyright and license notices and credit GitGT in the relevant source files or accompanying notices. Include those notices and the full [LICENSE](LICENSE) with source and binary distributions. Example credit:

> Based on GitGT — https://github.com/biugle/gitgt

**If GitGT inspired your work, please acknowledge our contributors’ efforts by crediting GitGT in your README, acknowledgments or relevant code comments.** Here are a few designs we spent time refining:

- **[Git commit graph rendering algorithm](docs/git-graph.md)**. We spent considerable time and AI tokens testing how the graph assigns lanes to branches, draws forks and merges, routes lines around unrelated commit nodes and connects paths across page boundaries so you can keep following the same branch.
- **[Two-row navigation and workspace layout](DESIGN.md#desktop-layout)**. The top row selects a group. The second switches between repositories and worktrees. Dragging a tab along its row reorders it. Dropping it on a group changes its membership, helping prevent accidental moves.
- **Flow Diff**. Each side follows its own line numbers, with colored bands connecting corresponding changes in the middle. You can read both versions continuously even across large insertions or deletions.
- **Conflict resolution across files**. Compare Base, Ours and Theirs side by side above the area where you resolve conflicts. Jumping to the next conflict takes you across files without having to open each one in turn.

Credit is voluntary when you independently implement the ideas. For example, you could name the specific designs that inspired you:

> Our commit graph’s cross-page connections and our Flow Diff layout were inspired by [GitGT](https://github.com/biugle/gitgt).

Commercial use such as selling GitGT or a fork, integrating it into commercial products or paid deliverables, or offering it as a paid service requires prior written permission from the rights holders.

See the [GitGT License](LICENSE). Earlier MIT grants remain valid. Third-party sources and required notices are in [NOTICE.md](NOTICE.md).

![GitGT poster, Rust × Tauri 2](site/public/brand/gitgt.webp)

**Friends** · [LINUX DO](https://linux.do/)
