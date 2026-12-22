# Unreleased

## Desktop

- Add an optional macOS menu bar item with ten icon presets, including monochrome snake, dragon and duck, shared deduplicated project, project-terminal and project-folder menus, and the existing clone, open-local, restart and fullscreen actions. Keep all choices synchronized across windows.

- Rename the known-repository chooser to “Open existing repository” across all supported languages.
- Release update-install preparation when its owner closes during status publishing or native preparation, without creating a late timer or starting the installer.

- Retry unsaved settings with the latest edits, wait for repository tasks before quit or restart and ignore stale download progress.

## Git

- Group unified and split previews by actual patch hunks, with line ranges and per-hunk actions that switch to selected lines within the same hunk. Align file title markers and tree controls, reserve deep-tree scrolling space, and emphasize stage/unstage actions. Highlight changed lines in the complete bounded blame file, improve file preview titles and omit empty commit references.

- Reclaim the lanes released by a multi-lane join for surviving paths, including interleaved paths, before allocating new outer parents. Align incoming and compacting groups from the row boundary to the commit center when the next row confirms their destination, including single-arrival cases and a next-row commit on a moved lane.
- Keep each confirmed group aligned with short shoulders up to 1 CSS px and straight spans, even with unequal shifts, interleaved arrivals or a neighboring fork. Use a shared half-row cubic only for contiguous, equal-shift groups with clear corridors and sufficient mathematical spacing; consolidate the redundant straight-continuation transfer.
- Show differences in committer identity and date on compact lines in commit, file-history and stash details. Show parent links immediately below the commit SHA and highlight authors matching the repository identity. Label message-only rewrites in command history and distinguish active branches and scope choices in the history filters. Use consistent Chinese labels for cherry-picking and resetting a branch to a commit.
- Keep shared menu focus outlines entirely inside their rows and scroll focused options fully into view.
- Keep interactive rebase squash and branch updates within the confirmed scope, even when Git is configured to autosquash or update other branches.
- Keep the original Bypass checkbox and menu item during operation continuation, checked by default and freely reversible. Honor the selected value, retain it across refresh/view restoration, and remove the extra policy notice.

- Allow branch creation and checkout with compatible local changes. Show Git’s own error when checkout would overwrite files.
- Refresh conflict content, index markers and operation state together after internal or external resolution; queue repeated refreshes and ignore stale previews. Offer explicit Mark as resolved when content is ready but the index remains unmerged.
- Keep independent Stash, Push, browsing and signing/push choices usable during paused operations. Follow native Stash semantics, carry signing/sign-off into continuation, preserve drafts through another pause and push only after completion. Cover Skip that replays remaining commits through the existing one-command hook bypass. Retain and regress automatic one-command hook bypass for existing-commit edits/integration/continuation, and document the project-wide rules.

- Keep history context menus open while asynchronous detail panes scroll.

- Prevent overlapping history pages after a bottom jump, deduplicate working paths in one pass and skip unused ref indices and oversized layout reads.

- Mirror working-tree routes and commit colors in oldest-first history. Show uncommitted changes after the newest commit, with shared routing and lane colors in both date directions.
- Offer a single snapshot-checked retry for ordinary commits and branch pushes blocked by local hooks. Preserve commit options and force-with-lease protection. Release the Actions busy state on completion and hold pending trigger work through view suspension.

- Automatically bypass project hooks for history edits and integration operations, including Amend, interactive rebase, Merge/Pull, Cherry-pick, Revert, Git-flow finish and operation continuation, using a temporary empty `core.hooksPath` per Git invocation. Ordinary new commits keep running configured hooks. When Git Trace2 identifies a blocking hook failure in an already-active operation with conflicts resolved, offer a one-shot Bypass hooks and continue action before Return.
- Check for updates in the background on every enabled launch and when Settings opens; refresh status without interrupting the active Git view, reuse successful automatic results for five minutes, omit repeated release notes from download progress, and allow a retry after check/download failures. Share one updater owner and signed payload across windows, including the automatic-download preference; wait for every registered window's settings, Git and Actions work before install, preserving downloaded bytes if an open prompt blocks preparation. Release an uncertain install barrier before the installer starts. macOS removes the staged previous app after successful replacement. Windows asynchronously cleans only this app's stale updater temp directories at startup and once after a 15-minute safety window.
- Simplify Git Actions trigger labels and validation feedback; align project and branch controls to localized label widths, place the branch count inside the full-width input, normalize branch input after one idle second, and compact the timeout field. Use one slightly softer light-emphasis tone for today's commit times, grouped-sidebar icons, and memory status while leaving primary emphasis and theme accent unchanged. Keep first and last options' keyboard focus borders visible in shared dropdowns.
- Add Commit, Checkout, Stash, Cherry-pick and Add tag Action triggers, with a three-event limit and completion-aware branch matching. Invalidate Reset All previews when the active Git view changes, and keep late errors from an inactive repository out of the current project's UI.
- Default every history view without a saved user choice to newest-first, including newly opened projects and worktrees; preserve oldest-first only when the user selected it.
- Anchor working changes to checked-out HEAD and show the marker on the newest page in either order. Keep old history free of speculative worktree lines.
- Polish the history graph with grouped, aligned diagonal turns and short rounded corners while preserving commit and parent identities. Use a theme-aware 20-color cycle starting with blue, purple, green, yellow, and cyan.
- Keep the uncommitted `*` node and its active HEAD route on lane 0 across first pages, bounded middle-page seeds and continuation replay. If HEAD is outside the current page while its real first-parent route is still active, the muted connector continues straight to the page edge; if only a duplicate side-branch parent edge is resident, it stays on lane 0 and does not cross or terminate on that branch lane.
- Keep history lines straight between short, aligned corners when neighboring commits both merge and split multiple paths.
- Outside confirmed half-row transfers, prefer shared shoulders up to 0.5 CSS px for clear independent fan-ins and compaction groups, with mathematical spacing and adjacent-row checks. Preserve conservative routing at page edges or when the corridor cannot be confirmed.
- Generate theme-aware graph lane colors only when the lazy Git view mounts, keeping the graph palette out of shell startup assets.
- Keep history column measurements, tooltips, and working-row navigation aligned across search, sorting, resizing, and automatic reset.
- Selecting a history row keeps single-click behavior; double-click a search result to locate it in the full history.
- Preserve literal ampersands in macOS Dock project names, wait for native menu translation catalogs, and provide clearer errors when Git cannot verify a working repository.
- Record explicit local tag deletion attempts in command history without storing transaction input.
- Allow confirmed removal of an open linked worktree. Clear matching tabs, recents and view settings across windows only after Git succeeds. Protect main, locked, stale and open nested projects even during force deletion.
- Compare worktree paths by canonical identity and equivalent Windows path spellings so close/removal releases the registered view and pending Git reads. Report Git's explicit safe-bare-repository refusal as not a working tree without changing the user's Git safety setting.
