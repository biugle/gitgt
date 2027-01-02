# Git behavior

The optional [AI Agent feature](ai.md) defines the Git-facing contract for automatic commit drafts,
conflict resolution, file and commit review, branch comparisons, error analysis, and Actions script
generation. These entry points reuse the Git domain's existing scope selection, authoritative Git
state, native validation, write serialization, confirmation and refresh behavior. The AI specification
defines the request scope, draft validity, result routing and fallback rules.

The opt-in AI operations panel validates a bounded plan before dispatch. Confirm each index, local branch, Fetch or Stash write against a fresh repository snapshot. Stash applies by object ID and keeps the entry. Existing hooks, triggers, write serialization and refresh rules apply. A failed step stops the plan and leaves prior changes in place. Commit, Pull, Push, Merge and Rebase open existing controls. Cherry-pick locates the commit for manual action.

Refresh in the toolbar or menu and a double-click on MeiMei share the same action, even with AI off.
GitGT reloads local status and refs in parallel, then fetches all branches from each configured remote
in sequence with the existing prune and tag settings. **Fetch all remotes on refresh**
(`gitgt.refreshFetchAll`) defaults to on. Turn it off in Git Configuration for local refresh only.
A successful Fetch during Refresh follows the same `FETCH` Action triggers as standalone Fetch.
Standalone Fetch and scheduled background Fetch keep their own settings.

Repeated requests during the local refresh share one Fetch All. Switching projects before it starts
skips it. Without remotes, Refresh finishes quietly and standalone Fetch reports the missing remote.
A Fetch failure stops the remaining remotes and reports the error. Earlier updates remain in place.

Branch identity uses full ref namespaces, including when a tag shadows a branch. Selected files,
submodules and subtree paths use literal Git path semantics for edits and conflict resets.
On Windows, disable MSYS argument globbing in the submodule or subtree child process only
when its arguments contain wildcard characters. Keep other MSYS options. Status and recursive
enumeration inherit their ordinary environment.
Project configuration is drained while Git runs and respects Git boolean spellings. On focus,
wait for project preferences before scheduling Fetch. Refresh and background requests recheck
their respective switches immediately before fetching. A closed view ignores late reads and
branch navigation, and only the owning window receives its task output.

## Optional review and workflow tools

In status and commit trees, a deleted file and its same-name replacement directory (or the reverse) have independent rows. Collapsing a directory hides only its descendants. Left collapses and Right expands. Range selection follows the visible file order. A focused row control handles its own Enter key.

Batch file actions preserve selection order within the current section and text filter. Collapsing a
directory or group preserves matching selected files. If the menu target leaves the section or filter,
dismiss its menu. Double-clicking a retained row during search debounce or loading uses the shared
commit locator with the existing filter lock.

File Status and History retain the last page for each repository, including commit and detached
HEAD jumps, Blame and AI file locations. A delayed navigation event for another repository
cannot replace this view. Closing the repository clears its saved page.

During input method composition, repository and branch searches, commit history and menu searches leave confirmation and navigation to the input method. A nested cleanup, branch, tag or commit dialog owns dismissal until it closes. The parent keeps its filters and selection.

File history follows renames from a pinned revision across pages. Each page counts only changes to
the file and previews each commit at its historical path. Reads are cancellable. The view retains
up to three pages of 100 entries each and virtualizes rows and text previews. File history and Stash
distinguish binary files from oversized text and allow retry after an interrupted or failed text read.

When a file and directory replace each other, the file preview excludes descendant patches and images.
Historical reads below a directory replaced by a file validate the nearest existing ancestor.
macOS Quick Look opens the system viewer on request with an 8 MiB file/blob cap and one owned process.
Closing the viewer removes its temporary historical files. Window or application exit closes the viewer.

Mark Resolved stages manually edited conflict files without replacing their contents. Every selected
file is preflighted for actual unmerged status, safe paths and remaining conflict markers before any
staging. The Git conflict menu also supports marking all conflicts resolved. Unsupported or stale
state fails visibly; actual index state is rechecked after staging.

Git → Git-flow opens a lazy wizard implemented with ordinary Git commands, without downloading an
extension. Initialization writes repository-local branch/prefix configuration. Feature, release and
hotfix start from the configured development/production branches. Finish confirms no-fast-forward
merges, optional release tag creation and ordinary branch deletion. Dirty working trees and active
Git operations block unsafe transitions. A bounded repository-local pending plan survives conflicts;
resolve/continue the Git operation, then resume the wizard. Clearing the plan keeps commits/branches.
The wizard explains active operations, uncommitted changes, tag conflicts and unsupported
symbolic links in the selected language without requiring native error parameters.
No Git-flow operation pushes to a remote or silently adds force flags.

Git → Git LFS is optional and loads only when opened. Tool absence leaves a clear unavailable state;
the product neither installs Git LFS nor initializes it automatically. Explicit initialization uses
`git lfs install --local`, refuses external hooks directories and never overwrites existing hooks.
Track/untrack changes root `.gitattributes`; fetch/pull/push/checkout and verified prune use fixed
validated arguments. Push confirms uploading objects only, without pushing branch references.
Prune verifies the selected remote through ephemeral command configuration, without persisting it.
Output is drained and display-capped, with a 900-second operation deadline. All writes use the same
serialization and actual-status refresh boundary as ordinary Git operations.

The Git toolbar covers commit, pull, push, fetch, branch, merge, stash, reset, refresh, tag, worktree, remote navigation, file manager, terminal and repository settings. Left navigation contains file status/history and grouped local branches, tags, remotes and stashes.

## Repository creation

Welcome supports adding an existing repository, clone from URL, creating a local repository, scanning a selected directory and repository groups. Clone accepts destination/name, branch and recursive-submodule choice. Git credentials remain with the system Git/SSH environment; the app does not persist credential-bearing remote URLs in diagnostic logs.

When opening a repository, require a successful worktree check that returns only `true`
after trimming whitespace. A failed check never grants access. Before opening the Git view,
the shell uses localized notices for a missing or invalid folder, a directory outside a Git
worktree, Git startup failure, timeout or a failed verification. Keep raw diagnostics out of
that notice.

## Staging and commits

Staged files, unstaged files, local history and hosted history offer **List**, **Tree** and
**Group**, in that order. Group the loaded files by Git change type, with untracked files
under additions and conflicts in their own group. Each group collapses independently and
uses the same locale-aware path order as List, so `file2` precedes `file10`. Collapsing a
group changes visibility only. It leaves filters, Git status and the batch action scope intact.

File status group headings act on all files of that type matching the section’s filter, even
when collapsed, regardless of row selection. In unstaged groups, **+** stages the group and
the red action opens the same discard confirmation as the More menu. In staged groups, **−**
unstages the group. The checklist expands the group and selects its matching files for
right-click actions without changing Git state. Conflict and unknown groups and all history
views omit these controls.

The active file filter also limits the diff preview, hunk controls and conflict navigation,
including after a refresh or tab restoration. If the active file is filtered out, prefer a
remaining selection in its own staged or unstaged section. If no files match, clear the preview and cancel
the old read. A commit still uses the entire index. When the filter hides staged paths, the
commit button shows the full staged count and its tooltip gives the hidden count.

Stage and Unstage in a file’s context menu act on selected rows, including both paths of a staged rename. If a file
becomes a directory, selecting only the deletion leaves its new children untracked. When Git
cannot represent a file and its descendants in the same index, select the affected deletion
alongside the new path. An incomplete selection fails before writing. Unstage resets only selected paths. Before
the first commit, non-recursive cached removal retains Git’s protection for staged-only content.

Start on a file row, including the icon or name. Move five CSS pixels to start a drag. Use pointer capture and hit-test the other section at release, including its heading and empty space. For two or more eligible files, a stacked row shows the number in the batch passed to Git. Single moves keep the original row. Starting on a different selected row can move focus during mouse down. Keep the active drag when focus moves inside the window or a refresh returns the same list of paths, statuses and rename sources. Cancel on a changed list, loss of the active pointer capture or window blur. A cancelled drag preserves the selection and the next click selects normally. A selected source moves its filtered selection on the same side in one index request. An unselected source moves alone. Exclude conflicts. Ignore same-side and outside releases. Escape, pointer cancellation, window blur, pending writes and disposal clear the gesture without changing the index. Checkboxes, group headers and action buttons keep their own interactions.

The menus beside **Stage all** and **Unstage all** count all changes matching the file filter
in their own section, including matches in collapsed folders and groups, regardless of row selection.
Both skip unresolved conflicts. Use Git’s status for that side to group additions, deletions,
modifications, renames, copies and file type changes. Unstaged additions include untracked
and intent-to-add files. A move reported as a deletion and an untracked file stays in those
two categories. Stage or unstage one type directly. When additions or copies appear alongside
other changes, also offer to stage or unstage everything except new files and copies.
These index operations leave files on disk intact and require no confirmation. Before any
group or menu action writes, recheck the requested paths and change types against fresh Git status.
The same checks cover checkboxes, drag and drop, context menus and confirmed AI staging. Reject a changed category, conflict or changed visible rename or copy source before processing any file. Renames include both paths. Unstaging a copy resets only the destination, even if the source is outside the current subfolder. Pending edits keep the staged identity of an addition, copy or rename until Git confirms the final status.

Hover over a count badge or focus a menu item with the keyboard to scroll through the affected
paths and statuses. Single-type actions show the file list’s colored status letter after the
badge. Mixed actions show individual statuses in the preview. Hover over a shortened path to
read it in full.

Discard one type from an unstaged group heading or the menu beside **Stage all**. The menu
also has red actions for multiple types. **Discard all except additions** keeps untracked
files, intent-to-add additions and copies. **Discard all changes** also deletes those files
from disk. Review the affected files before confirming. Discarding deletions or modifications
restores the indexed version, preserving staged edits. Undoing an unstaged rename restores the original path and
removes the destination. Discarding a copy leaves the source alone. Ordinary file context-menu
discard uses the same confirmation and restore rules for its selected paths. Conflicted files
keep their separate resolution actions.

Confirmation fixes the list of paths, their status and any rename source. It does not snapshot
file contents in the dialog. Before confirmation and again under the write guard, GitGT compares selected worktree bytes and index entries. A same-status edit invalidates confirmation. Selected line operations also revalidate the displayed patch.
For long batches, send NUL-delimited pathspecs on standard input to keep each index update in
one Git command. Reject directory and nested-repository collisions before restoring files.

Undo last commit reads the message and first parent from the same commit and rechecks the
branch and tip before writing. A missing parent at a shallow boundary stops the operation.
Only a confirmed root commit on an attached branch can return to the pre-commit state. Git
checks the old object ID when removing that branch ref. The index and working files stay intact.

File status has staged and unstaged collections, a selected-file diff and a commit editor. Each action runs against the active repository directory. Git state is reloaded after staging, unstaging, discarding, resolving and committing; UI state does not substitute for actual index status. Amend, author override, sign-off and bypass-hook options retain the migrated native contracts. Amend automatically bypasses project hooks for its one Git invocation because it rewrites an existing commit; ordinary new commits run configured hooks unless the user explicitly selects Bypass commit hooks. When after-commit Push is enabled, the commit action adds a bold `(Push)` marker using the button's contrasting foreground color. Selecting Amend shows a warning-colored dashed border; selecting Bypass commit hooks shows a danger-colored dashed border. When both are selected, the left half of the border is warning-colored and the right half is danger-colored. Amend/bypass borders apply only to ordinary commits; the Push marker also describes the selected push after an active operation finishes.

Ordinary nonempty commits do not ask for an extra confirmation. An empty or whitespace-only message keeps the Commit action enabled and requires a confirmation; only the confirmed native request passes Git's `--allow-empty-message` option. Continuing an active Git operation still requires its operation message. Existing Amend and Force push confirmations remain in effect.

The after-commit Push checkbox starts enabled and saves an explicit choice in that repository's view preferences. Toggling it off for one repository does not change another. A programmatically enabled, one-operation Force push does not rewrite this preference.

A checked-out branch without an upstream starts with a mixed checkbox. A commit in this state stays local. Only an explicit choice to push loads a first-push preview. Clearing the checkbox cancels that read and keeps the option off through ordinary refreshes. Switching branches or changing the upstream clears the choice, preview and one-operation Force selection. Returning to an untracked branch or removing its upstream therefore restores the mixed checkbox.

The first push targets the same branch name and sets tracking only after the push succeeds. GitGT prefers `branch.<name>.pushRemote`, then `remote.pushDefault`, `origin` and finally the sole configured remote. When multiple remotes remain, the user chooses one. A target absent from the local remote-tracking refs appears after the target on the same commit-option row with the target name in the accent color and the parenthetical “created on push” annotation in warning yellow. A failed push leaves the commit in place and does not configure tracking.

In the Push dialog, the checked-out local branch without an upstream is also shown in a mixed state; the Track checkbox starts unchecked and the destination stays empty. Selecting that branch for push opts into tracking and fills the same-name destination. The destination selector always includes the local name alongside known remote branches. A local rename keeps the configured upstream initially. Turning Track off clears a differently named inherited destination and returns a selected row to mixed. Rechecking Track, selecting the mixed row or selecting all fills the local name. Toggling Track preserves a manually chosen target for an already tracked branch. Only local refs can be push sources, even if another remote has an identically displayed ref. A refreshed upstream supersedes any cached first-push preview in the commit editor. Destinations absent from the local remote-tracking refs use a muted dashed “created on push” label; the selector's missing-ref snapshot is local and can lag until Fetch. Existing upstreams are checked only when they belong to the selected remote. Unchecking Track for a no-upstream branch clears its pending destination and returns its row checkbox to mixed while keeping the branch selected; unchecking the branch clears its push selection, Track choice and destination. When Force push is checked, the Push action keeps its normal accent fill and gains a solid 2px danger border; the commit action keeps its existing force appearance.

Global and project-local author settings remain persistent in their corresponding Git config scopes;
the project's effective identity uses its local value when configured and otherwise falls back to the
global value. The alternate temporary identity is held in memory by repository tab, applies only to
commit-producing operations for that repository and is cleared when that tab closes. Releasing or
switching the Git view does not clear it, and it never changes Git config. Its explanatory hint appears
only while temporary identity mode is selected.

Conflict files carry a leading warning indicator. Moving one to the staged presentation creates a pending-resolution visual entry; it remains unmerged in Git until resolution succeeds. Committing is disabled while any actual unmerged entry remains. Resolution names the active operation's current/incoming sides; Git rebase can reverse the everyday meaning of ours/theirs. Choosing both keeps both sides' contents; binary and unsupported conflict forms must expose a useful error instead of corrupting content. A file is marked resolved only after content and index updates succeed and Git no longer reports it unmerged.

Conflict-file context menus also offer confirmed Discard and Remove. Discard chooses the current side
and stages that resolution; during Rebase, this means the target branch side. Batch discard processes
selected conflicts serially and refreshes actual Git status after partial failure. Remove deletes only
the selected working-tree files and preserves the unmerged index, so the user can still explicitly
mark the resulting deletion resolved. Ordinary files and conflict files filter mixed selections to
their own valid action set.

Destructive discard/reset/delete operations show their consequence and require confirmation. Confirmation does not silently add Git force flags.

## Integration command behavior

The branch and history Merge dialogs start a nonblocking estimate for the committed HEAD and source.
It excludes working changes and does not run for Pull or Rebase. Report already included, fast-forward,
clean merge, incompatible fast-forward-only policy, likely conflicts or unavailable. Expand the total
number of conflicting files to see the first 20 paths. A missing capability, unsupported merge
configuration, error or timeout leaves the estimate unavailable. The user can merge immediately.
Only the real operation decides the outcome.

Single-remote Fetch, its dialog and the AI operations preview use the exact configured
`branch.<current>.remote` when available, even without a merge ref. Fall back to `origin`, then
the first remote. A remote name may itself contain a slash. Explicit selections still take priority.

Fetch and Pull are separate actions. Fetch updates the selected remote's tracking refs and optional
configured caches; it does not integrate into the worktree. Pull invokes Git's native Pull against the
selected upstream, preserving ahead-and-behind histories and the effective project/global rebase,
merge-log and merge-commit settings. Neither operation pushes. The Pull dialog keeps an explicit source or a same-name branch first. If neither exists, prefer the local branch’s configured upstream on the selected remote before the first listed branch.

Branch Merge confirms the current target and offers two per-operation choices: commit the merge
immediately and include source commit messages in the generated merge message. Both initially follow
the current project's effective Git settings, falling back to global settings; the choices only
override the current operation. Git's `merge.ff` configuration remains authoritative. Rebase uses
Git's ordinary `rebase <validated-ref>` behavior; `pull.rebase=merges` applies only to Pull and does
not silently change a direct branch Rebase. The confirmation makes the direction explicit: Merge shows
source branch → current branch; Rebase shows current branch + base ┄⟳→ rewritten current branch. The
current branch and base are stacked vertically on the left, with long names truncated to one line and
available in the shared tooltip. It describes replaying the current branch's unique commits onto the
base, then updating the current branch ref. It does not suggest checking out the base or merging it.
The existing history-rewrite warning remains visible, and the direction row changes no command or
operation option. Push targets only the checked-out branch's configured
upstream using an explicit full-ref refspec and verbose output, independent of `push.default`; the
Push dialog continues to handle an explicitly selected destination or a first push.
Merge/Rebase validate and retain canonical refs internally. The command uses the short branch name
when it resolves to the exact validated ref, keeping Git's generated merge summary readable; if a
tag or another ref makes that name ambiguous, it uses the canonical ref to preserve the selected
target. Raw command transcripts and Git output are not display-normalized. Other refspecs, tracking
refs and IPC values keep their full machine form.
Operations that rewrite or integrate existing commits skip project hooks by default. This covers
interactive rebase actions (edit, reword, squash and replay), history-graph Merge/Rebase/Revert/
Cherry-pick, branch Merge/Pull, Git-flow finish and continuing or skipping within a pending commit-producing Git
operation. Each Git invocation receives a temporary empty `core.hooksPath`; it does not change
repository, global or system configuration. Ordinary new commits and unrelated Git operations keep
the configured hook behavior. When an already-running or externally started operation fails a
blocking hook, Git Trace2 identifies it, and no conflicts remain, the shared error dialog also offers
**Bypass hooks and continue** immediately before Return. That recovery action preserves the pending
commit message and uses the same temporary per-command override. It stays hidden when conflicts
remain, no operation is active, the hook failure is not recognized as blocking, or the process
already routes Trace2 elsewhere.

Ordinary commits, current-branch pushes, first pushes and selected pushes can also offer a single
explicit retry on a confirmed blocking hook failure. Revalidate the commit status and staged object
IDs or the push source, destination, URL and original lease before retrying. Keep the message, options
and any post-commit push choice. Do not replay partial multi-step operations or guess from stderr.

### Hook execution and recovery contract

| Entry point                                                                | Default hook execution                                                                             | Explicit recovery / continuation                                                                                                                              |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary new Commit, including an optional after-commit Push               | Run repository hooks. The Commit Bypass checkbox can opt out for this command.                     | On a confirmed blocking failure, retry the same commit once with its message, identity, signature, sign-off, staged object IDs and after-commit choice.       |
| Amend, Edit message / reword and interactive Rebase (edit, squash, replay) | One temporary empty `core.hooksPath` for each Git command.                                         | Keep an active sequencer and its draft if Git pauses.                                                                                                         |
| Merge, Pull integration, Cherry-pick, Revert, Git-flow finish              | One temporary empty `core.hooksPath` for each history integration command.                         | Reconcile actual index, refs and operation state on success, failure or partial progress.                                                                     |
| Continue an active Merge, Rebase, Cherry-pick, Revert or AM                | Bypass is checked by default. An explicit opt-out runs the configured hooks for that continuation. | Preserve message, identity, signing, sign-off and selected push options through another pause.                                                                |
| Skip a sequencer commit                                                    | Bypass for that Git invocation, including any remaining replay.                                    | Git determines the next state; no fabricated completion.                                                                                                      |
| Ordinary / first / selected / force-with-lease Push                        | Run the configured pre-push hook; this is independent of the Commit Bypass choice.                 | A confirmed blocking failure and matching push snapshot allow a single explicit retry, retaining the remote, source, destination, refspec and original lease. |
| Fetch, checkout, branch creation and other independent commands            | Preserve native Git behavior.                                                                      | Git errors remain visible; clearing a paused operation requires its own applicable action.                                                                    |

The shared native `OneShotHooksBypass` creates a unique empty directory with private permissions on
Unix, passes `-c core.hooksPath=<directory>` as separate arguments to Git, and removes the directory
when the invocation finishes. No repository/global setting is rewritten. The override applies to
hooks only; Git's index checks, conflict checks, signature verification, remote rejection, lease and
destructive-action confirmation remain in effect. Pull and Git-flow can issue several Git commands;
each commit-producing integration receives its own temporary scope.

When a command opts into hook detection and the caller has not set `GIT_TRACE2_EVENT`, GitGT
captures Trace2 on stderr. It correlates `child_start` with `child_exit` using the session and child
IDs, requiring a nonzero exit from a recognized blocking hook (`pre-commit`, `prepare-commit-msg`,
`commit-msg`, `pre-merge-commit`, `applypatch-msg`, `pre-applypatch`, `pre-rebase`, `pre-push`, or
the `prepared` phase of `reference-transaction`) and a failed Git command. Ignored post-hook
failures, incomplete traces, missing evidence and ordinary non-hook errors do not enable a bypass.
Trace records and pending hooks are bounded; parsed diagnostics are removed from stderr while the
original human-readable hook/Git output is retained in the command transcript. A caller-owned
Trace2 destination remains untouched. Detection does not depend on hook manager names or message
keywords.

The error dialog distinguishes the originating operation. Commit retry requires an idle,
conflict-free repository and a matching post-failure index/branch fingerprint. Push may remain
available during a paused sequencer, but only its own snapshot-checked retry is offered after a
blocking pre-push failure. A failed independent Commit or Push cannot use the error dialog to
continue or abort an unrelated sequencer. An identified continuable hook failure offers **Bypass
hooks and continue** before **Return** when status confirms an active operation without unresolved
conflicts. The action is explicit, never an automatic retry. A missing retry snapshot or unreadable
status leaves the original error available and prevents an unsupported bypass. The backend still
rechecks Git state before performing a write.

For interactive rebase, the initial private plan file is scoped to the command lifetime; the
sequence editor writes the recovery copy inside Git's `rebase-merge` directory before changing
the todo list. Git removes this state on success or an external abort/continue that ends the
operation. The previous root-marker format remains readable for matching legacy rebase state.
An unrelated later rebase cannot inherit a current-format recovery plan.

A paused operation does not disable independent actions. Toolbar/native menus share one availability
policy: Push, Fetch, Stash, branch browsing, tags and configuration remain accessible; Pull and
history rewrites retain their actual operation preconditions. Actual running writes still serialize.
Stash save/apply/drop uses Git's normal behavior and errors. In particular, successful `stash push`
can clear merge/cherry-pick/revert markers; the app neither blocks that user choice nor restores old
markers afterwards. Refresh actual status on failure or success, including partial application.
Merge is local and never implies Push.

Git subprocesses normalize color and path quoting only for that invocation, disable optional index
locks, and keep editor prompts non-interactive. They preserve the configured credential helper and,
unless a history-operation policy applies, repository hooks. Do not hard-code a helper name or bypass
hooks on an ordinary new commit to work around a missing hook dependency in the GUI process
environment; report the hook's actual failure and leave recovery available.

## Branch review and worktree protection

The accent path identifies the project. The target defaults to the checked-out branch, or the short HEAD ID when detached. Selecting a local or remote-tracking branch clears selections and recomputes reachability against its tip without checkout. Protect the selected local target and revalidate the full ref and tip before deletion. Git’s normal safe deletion rules still apply. Upstream counts compare each local tip with its own locally recorded upstream, including both counts when diverged. A branch behind its upstream may still be merged locally.

Organize branches opens from the branch heading context menu and the branch management header. It reads local tips, upstream and tracking direction, tip date, and merge status relative to the selected target. Current and checked-out branches are protected. The larger dialog dismisses on backdrop press. The header toggles every eligible match across pages and preserves checks outside the active search and status filter. Each action counts its own local targets. Normal deletion submits the merged subset. When any selection is unmerged, the red force action covers all selected rows. Scope confirmation, remote targets and execution to the chosen action. Protect the selected local target, HEAD and occupied tips in both modes. Remote deletion starts off and resets on selection or target changes. Confirm eligible configured upstream destinations when enabling it, then confirm the applicable local and remote names before execution. Rebuild the plan and verify tracking tips and mappings before local removal. Push each distinct upstream deletion with its reviewed lease after local success. Missing upstreams and the remote comparison target are excluded. Remote refusal can leave completed local deletions in place, so refresh on partial failure. A merged worktree is independent of a merged branch deletion.

Worktree lock and unlock use Git’s persistent lock. A locked directory cannot be removed even with the separate force command. Clean up merged worktrees previews closed, clean, attached linked worktrees whose tips are reachable from the primary checkout’s named branch. Skip detached, stale, occupied, locked and unverifiable targets. Confirm directories and branch names, then recheck the base name and tip, each branch, tip, reachability, write reservation and local file protection for each normal removal. Stop on failure, keeping completed removals and branches.

## Worktrees

Worktree creation defaults the worktree name to `<repository-name>_<yyyyMMddHHmmssSSS>` using local time to millisecond precision. The new branch defaults to `<current-branch>_<timestamp>`; if the current branch is detached or unavailable, use `worktree_<timestamp>`. The generated directory is `<main-parent>/.gitgt-worktrees/<main-name>/<worktree-name>`; its path is read-only and follows edits to the worktree name. Names reject path separators, control characters, Windows-reserved characters/device names, a leading hyphen and trailing dots/spaces on every platform. The native fallback uses the same underscore timestamp format. A created worktree opens as a tab in the original repository's group unless another group is chosen. Closing its tab unloads the view and leaves the worktree intact.

The worktree selector reads Git's current registered worktrees, including ones created externally.
Existing entries can be reopened; deletion from the list requires confirmation. A confirmed deletion allows the target
to be open in any window. Run Git from the primary worktree when deleting the current one.
Only after Git succeeds, revoke grants, cancel reads and clear matching tabs, recents and Git-view
preferences across windows. A failed Git removal preserves the tabs. Open nested projects block
deletion. Maintenance also refuses open targets. Both operations prevent new opens during removal.
Main, locked and stale worktrees return their specific recovery action. Force delete is a
separate confirmed operation, passes `--force` only for that choice, and does not bypass those guards.
Stale registrations use Repair & clean up from the parent repository. Never manually recursively delete
a user directory as a replacement for `git worktree remove`.

Before ordinary worktree deletion or submodule deinitialization, check the actual working tree,
including initialized descendant submodules. Stop on untracked or ignored files, changes hidden
by `assume-unchanged` or `skip-worktree`, an active operation or unreadable state. Empty,
uninitialized module directories are safe. Never let Git discover the parent as their repository.
Use the existing separate Force delete confirmation for worktrees. Its warning includes ignored files.
An active-operation refusal carries the operation name. A local-file warning does not assume that
the requested operation was a merge or rebase.

Subtree removal uses literal `git rm -r`. It checks gitlinks under the selected prefix before any
write and leaves ordinary ignored files in place. Remove only the path, URL and branch of the actual
registration. Reuse that section when editing it. History trailers without a registration require
both a directory and a currently tracked descendant. A directory left behind by ignored files alone
cannot restore the entry.

Repository paths compare by canonical filesystem identity when they exist and by equivalent native
path components otherwise. This includes Windows drive-case and verbatim-prefix spellings, so closing
or removing a worktree releases the same grants, logical tabs, tasks and pending reads that were
registered when it opened. Git's explicit refusal to use a bare repository is reported as “not a
working repository”; Git's `safe.bareRepository` setting is never overridden.

## History and data lifetime

Explicit toolbar/menu Refresh invalidates the active preview even when Git's porcelain status and
branch tips are identical: external edits can remain M or U. This preserves the unchanged status
snapshot optimization while rereading selected text/image/conflict content. Automatic status-only
schedules do not unconditionally reload previews or clear diff-line selections. Repeated explicit
Refresh requests queue a final status/ref reread instead of being dropped. Conflict content is read
for the selected file in every layout through one cancellable, bounded preview owner. If markers are
gone but the index is still unmerged, show “Content resolved; mark as resolved” with an explicit
Mark as resolved action. Refresh itself never stages files. External staging removes conflict warnings;
external continuation/abort clears the operation UI. Selected-path metadata is replaced by the latest
status entry, and late preview responses cannot restore a resolved warning. The preview is released
when no conflict is selected or the view closes.
Successful Fetch also invalidates history for tag/source-only updates. Background Fetch avoids a
second invalidation when the branch refresh already changed the graph epoch.
Creating or deleting tags explicitly invalidates history even when no branch tip moved.
Reloading the same preview keeps its container and previous content until the replacement arrives;
resolution controls remain disabled during the read. Changing files clears the old content immediately.
Selecting a resident history row immediately shows its commit-row metadata. Its full detail and changed-file
page load concurrently; diff reading starts as soon as the selected file path is available. Detail, file and
diff results are tied to the active commit/parent so a fast selection change cannot show stale content.
The diff size guard checks the selected commit and parent in one NUL-delimited Git batch, including paths
with spaces; older Git versions that lack NUL batch mode retain the existing per-object check.

History rows offer compact/default/comfortable presentation with identical commit data. Normal history pages contain up to 200 commits and retain three pages (600 rows); light mode uses 100 per page (300 retained). Graph references are capped at 5000 normally and 2000 in light mode. Tag/stash file views also retain at most three pages. Diff preview is capped at 200 KiB/2000 lines, halved in light mode. Graph references, search/filtering, changed files, metadata and diff load on request. Paged history and diff output use bounded limits. Changing view, tab or repository cancels obsolete requests and releases heavy state. Writes serialize per repository; shared-worktree Git operations must also respect shared repository locks.

Changing history filters keeps the resident rows, graph and search styling together until the matching
query resolves. Source, remote/tag visibility and search changes retain the selected commit anchor;
its screen position stays fixed when visible and is centered when offscreen. With no selected commit,
the top visible SHA and row offset anchor the new page. Choosing All branches, Related or Current is
an explicit request to locate the current worktree HEAD; choosing a local branch locates that branch's
tip even when the old selected commit also belongs to the new range. These scope choices use the shared
cancellable locator, select the exact SHA and place it below the sticky header. If search hides the
requested target, clear search while keeping the chosen scope. Date sorting and other non-scope filters
continue to retain their existing anchor behavior. From a linked Worktree, a jump to another local
branch first reveals that shared repository ref in All branches; it does not check out the branch or
mutate Git state. See the [graph filter and navigation contract](git-graph.md).

The lock beside Back to top freezes the current graph filters until unlocked. The shared locator
skips filter expansion while locked. Locked code results only allow jumps within the loaded pages.
Out-of-range jumps retain the selection. Blocked actions show an unlock hint in the title bar and through MeiMei when enabled. See the [graph navigation contract](git-graph.md).

The same cancellable history locator handles first open, explicit SHA/ref jumps, scope choices,
branch and sidebar navigation, and post-operation HEAD following. Filter recovery is part of that
locator and uses one ordered candidate planner for commit and reference jumps. It starts with the
current query, then tests only the next needed search, reference-visibility/source or history-scope
relaxation; it keeps unrelated choices and an explicitly selected scope intact. A candidate is applied
only after its query returns the exact target SHA. If no candidate contains that SHA, the current
filters remain unchanged. All/Related/Current and a chosen branch remain explicit destination requests;
their target is HEAD or the selected branch tip, and recovery may clear a blocking search without
silently replacing the selected range.

## Platform integrations

Open remote, reveal in file manager and launch terminal use explicit platform adapters. Git paths are data, passed as argument values. Native APIs are available only in the desktop application; browser preview remains read-only UI.

## Native resource limits

`src/features/git/lib/gitUiLimits.json` owns migrated graph/read limits: up to eight concurrent read jobs, 1 MiB normal graph output or 512 KiB light output. A view close cancels reads and clears its retained pages/patch; restoring navigation retains scalars rather than commit objects.

Directory scan stops at depth four, 10,000 visited directories or 1000 repositories; it does not follow directory symlinks and skips `.git`, `node_modules`, `target`, `dist` and `.cache`. Clone has bounded output, a 180-second deadline and cancellation; failed partial destinations remain for the user to inspect or remove rather than being silently deleted.

Configured Git Actions retain an explicit script runner with output/exit/cancel events. The backend only runs a matching stored action. One Action runs at a time across the app; the script process tree is stopped after 300 seconds and the run is reported as failed. The editor task system and arbitrary user-supplied shell IPC are excluded; cancellation reaps its process group.

Git Actions scripts, ordering, colors and trigger rules are one application-wide configuration; a project or worktree does not get a separate copy. Global environment variables are application-wide. Project environment variables and trigger project selections use the main worktree's case-insensitive directory-name key, so the main project and every linked worktree resolve to the same values. Repository discovery and open results carry the main worktree path for linked worktrees, including worktrees opened from a folder picker or scan. The in-app project rename changes only its display label and does not change this key or any Actions configuration. Project values override same-named global values when an action runs. Same-named main worktree directories intentionally share project values, and imported values remain available before that project is opened.

Manual trigger prompts are nonmodal and do not install backdrop or outside-click dismissal. Their timeout defaults to 10 seconds and can be configured from 1 to 99 seconds. Clicking elsewhere leaves the prompt available while normal workspace controls remain usable; only its timeout or the explicit Run and Cancel buttons remove it. The popup's placement observer and listeners are disposed with the active Git view. Update installation waits for completed-operation trigger matching and queued automatic Actions; a pending manual prompt cancels preparation so its choice is not lost, while already downloaded update bytes remain available for retry.

## Per-project command history

Cache eviction preserves pending writes, clears and the running state of commands still owned by this session. If JSON escaping takes the history over the 5 MiB file limit, the writer shortens older output fields and marks them as truncated. It preserves command identities, status and the newest transcript.

The Git menu, project-title menu and workspace status bar open the same on-demand command-history dialog. It retains the current project's latest 99 user-initiated records, newest first. Each row summarizes the configured date/time, operation type, a concise command and one of five result states: success, failure, cancelled, aborted or other. Type and result filters stay in the title row; the unfiltered choice is labeled “All” or “全部”. Opening the dialog expands only the newest row. The default checked mode allows multiple expanded rows; a dropdown beside the title offers single-row and all-row expansion. Clicking the summary row toggles it, while the adjacent copy button copies the complete record including timestamp, command, output streams, result, duration and exit code. Expanded details use the global date format, full time on hover, and distinct command/stdout/stderr/result colors. Routine sync operations use an informational hue, ordinary local changes use the accent hue, and destructive/history-rewriting operations use danger red. Live updates follow the newest record only while the user is already reading at the top. Local status, diff, graph and reference reads and scheduled background Fetch are silent. Command history includes the Fetch phase of manual Refresh alongside standalone Fetch. Running commands update in place; a persisted command left running by a previous application session is shown as interrupted. History changes from another project are ignored by the dialog. The shared record header and transcript renderer are also used by Git error details so time, operation, command summary, result and output keep the same hierarchy. Error details ignore backdrop and Escape dismissal and provide both a header X and footer Close button. Both the native Git menu and project-title Git submenu place command history directly above repository configuration and distinguish it with the blue accent.

Deleting one or more selected local tags records the validated Git transaction once under Tag, including a failed attempt. Cancelling the dialog or rejecting a stale selection before launch creates no record. The transaction input is not logged. Background ref maintenance remains silent.

The native recorder sits on the shared Git process runner, commit runner, project Git-configuration runner and saved Git Actions runner. Each repository uses a separate hashed path under the application config directory. Commands and each output stream are byte-capped, ANSI sequences are stripped, and common URL user info, sensitive command options and authorization headers are redacted before persistence. The JSON reader, in-memory project LRU and pending atomic-write queue are bounded by `gitUiLimits.json`; writes are coalesced off the Git operation path. The feature is local application data and is not synced or exported as project configuration. Commands typed into a separately launched system terminal are not captured; no shell hook or background terminal watcher is installed.

A message-only interactive rebase is labeled Edit message in command history. Its recorded command
still shows the actual Git rebase invocation. Plans that also reorder, squash, drop or stop at
commits use the Rebase label.

Git command history is separate from the app-wide `error.log`: it keeps user operation commands,
output streams and results per repository. When a Git operation fails, `error.log` may record the
software failure's operation, repository, exit code and sanitized error message, but it does not copy
the command or output. Failures in the history feature itself (such as loading or clearing its store)
are application errors and may be recorded there.

When a failed command leaves an active operation and status has no unresolved conflicts, the error dialog offers a red Return and abort action after Close and Copy. For a Trace2-confirmed blocking hook failure, it also offers **Bypass hooks and continue** immediately before Return. That explicit action uses the operation-specific continuation and a temporary empty hooks path for that command only; the pending message and repository/global hook configuration are preserved. Operation continuation requires a recognized blocking hook error and a conflict-free active operation. Clicking Return directly invokes the native operation-specific `--abort` without a second confirmation; error details close only when abort succeeds. Empty cherry-pick recovery remains Abort; Skip is a separate sequencer action. Other Abort entry points retain their confirmation.

## Branch navigation and anchored menus

The sidebar branch list contains only local branches and follows Git's returned order; it does not
move the current branch or worktree-used branches ahead of other rows. Their existing emphasis and
yellow worktree icon remain. Clicking the branch name locates its latest commit in history.
Double-clicking the name checks out directly. Its local-branch context-menu Checkout also
executes directly, without a confirmation dialog. This exception applies only to the sidebar local
list; native validation and safe-switch refusal remain. The sidebar has no search input. The status-bar
branch name and “All branches” sidebar row open the same shared searchable local/remote dialog,
with the current branch pinned, ten recent entries per group and up to 200 search results. A row single click locates history and keeps the dialog open; double-click
requests confirmed checkout; right-click exposes Jump to, checkout, checkout-as, copy, rename, merge,
rebase, fetch and confirmed deletion. The sidebar, picker and management dialog share this single-branch
menu; while branch search/list has focus, Up/Down moves the active row, Enter checks out the focused
local or remote branch without confirmation, and Right locates that row in history without closing the dialog. Bulk Delete other
branches remains at the branch-list level. Mutations keep native validation,
confirmation and actual-status refresh.

Sidebar, parent and commit jumps use the [shared locator](#history-and-data-lifetime).
Legacy branch-list IDs remain abbreviated. A branch-tip jump resolves the full commit ID from
the exact local ref through a cancellable read. Navigation leaves the checked-out branch unchanged.

### History search

After a 250 ms typing pause, normal local search matches each commit's own SHA, author name,
email, subject, body and ref names case-insensitively. Parent IDs and raw timestamps are excluded
from matching across pages, counts and navigation. Clear the normal search to locate HEAD.
Both modes show progress in the leading icon
and keep the previous rows visible while a replacement loads. Use the common-search menu to find,
add, edit or delete up to 20 unique, single-line saved searches of 512 UTF-8 bytes each. Each mode
keeps five recent queries. Normal search ignores case when removing duplicates. Recent code queries
stay in memory for the life of this view.

In code mode, typing or picking a query only fills the field. Press Enter or click the accent-colored
**Search code** button beside search history to run a nonblank query of up to 512 UTF-8 bytes. Literal search keeps
case and whitespace and matches changes in occurrence count per file (`git log -S`). Toggle `.*`
to match added or removed lines with a Git regular expression (`-G`). Both follow the selected
branch and source filters. The results use Git date order, newest first, with a separate footer
for manual paging in groups of 10. Cancel or press Escape in the input to stop a read and keep
loaded pages. Editing the query or pattern mode pauses paging until it matches the displayed results.
Clearing the code field releases the results and keeps code mode selected.

### Read-only comparisons

Use the single **Compare…** item on a commit, local or remote-tracking branch, or local tag that
resolves to a commit. A commit, tag or current branch opens against the working tree. Other branches
open against the current revision when HEAD exists. Select two commits with Command or Ctrl and
choose **Compare selected commits** to start with that pair. This works with AI off and preserves
AI multi-selection when enabled.

The same dialog switches between **Compare tips**, **Branch review** and **Compare working tree**.
The last mode compares one revision directly with the live working tree. Switching to it replaces
the right revision by default. Either side can hold the working tree. Leaving this mode restores
the replaced revision on that side, even after a swap. If no second revision was selected, choose
a branch, tag or commit. Cancelling the picker keeps the working-tree comparison.

Changing mode or endpoint, swapping sides or refreshing resolves the pair again. The comparison
dialog loads file changes separately from history. Both **Compare tips** and **Branch review**
show the relationship between the original commit IDs. A failed history read can be retried
without reloading the files. Working-tree comparisons skip this history read.

Matching IDs identify the same commit. If only one side has unique commits, the other tip is its
ancestor. Diverged tips can have a unique merge base, several best bases or no visible base.
Distinguish unrelated histories from a missing base in a shallow clone. Click
**Latest shared commit** to locate the unique merge base in history. Different commits can have
identical file contents.

Click a nonzero count to inspect that side’s unique commits in pages of up to 50. Longer lists
keep the direction, range, total and first, previous, next and last page controls above the list.
Disable jumps beyond the native offset limit of 10,000,000. A failed page retries at its own offset.

The file list shows up to 100 paths per page. Review text in the shared diff modes and compare supported images.
Renames appear as a deletion and an addition. Working-tree previews read
the live file, including the combined effect of staged and unstaged edits. Nonignored untracked paths
appear separately. An untracked replacement appears once and contributes no tracked deletion to
the line totals. Comparing leaves refs, working files and staging unchanged.

All three modes and **Recover a commit** share **Blame** for text previews. Load only the selected
side, preferring the right. Additions use the right side and deletions the left. When both versions
exist, switch between them to see changed lines in old or new coordinates. Branch review uses the
merge base on the left. The working tree marks uncommitted lines. Select a line’s attribution to
locate its commit or the working row in history. Ignore-whitespace filtering applies only to text
diffs. Images and binary files have no Blame view.

“Remote” uses a repository glyph and the existing validated native remote-opening action.
Git hosting services are not guessed from a generic external-link icon or fetched artwork.

Popup placement uses measured viewport geometry and the actual trigger. Menus open below or flip above
when needed, keep a 4px trigger gap and 8px viewport margin, and scroll within the available height.
Pointer context menus stay at the pointer with edge clamping. Coordinate conversion accounts for
translated/scaled dialog containing blocks. Git picker, history/options/actions/ref menus and shell
worktree/group/select menus share this contract. Resize or scrolling outside a popup dismisses it;
dismissed or obsolete worktree reads cannot reopen a menu. Closing menus releases observers/listeners.
Native title, project and group menus dismiss when pointer input lands on the dialog backdrop or another
surface. Ordinary idle modals dismiss from their backdrop when no Git mutation is running; confirmations
cancel, and in-flight writes keep their dialog open. Error details ignore backdrop/Escape and close only
through their header X or explicit footer Close button. Git Actions
editing and Edit message dialogs require an explicit X/Close control and ignore backdrop/Escape dismissal;
nested confirmations handle their own Escape. Git labels in the title menu use the selected Git locale
even before the active repository publishes its current action-state snapshot.

Single-line text and search fields, commit messages and templates, and Action scripts disable automatic capitalization and correction by default
to preserve literal queries, identifiers and commands. Explicit field settings override these defaults.

## Explicit commit signing

Git Settings → Commit signing configures OpenPGP or SSH in global or current-project Git configuration.
It writes only gpg.format, user.signingkey and the selected signing executable; “Use global” removes
only the local signing overrides. Private-key contents and passphrases never enter app preferences.
SSH accepts a key path or an agent-backed public key; OpenPGP accepts an existing key ID/fingerprint.
The system Git/signing agent owns key availability and unlock prompts.

Sign commit is separate from Signed-off-by. It is disabled without a configured key/supported format.
The backend rechecks effective configuration immediately before the commit. An explicit selected
signature uses --gpg-sign; an ordinary commit uses --no-gpg-sign even when commit.gpgsign is enabled
externally. A signing failure never retries unsigned, and keeps the draft/index available. The app applies
continuation choices explicitly. Sign commit and Signed-off-by remain editable during an
active operation. The selected signature is applied through per-command configuration and, for
Rebase, its active saved signing option; AM uses its supported continuation flag. No repository/global
signing configuration is changed. Signed-off-by is added once to the current pending message using
the effective temporary/project identity. Edited messages use each backend's actual message file,
including AM/apply-based Rebase, and failed message writes stop visibly.

History edits/integration/continuation, including Skip that replays remaining commits, default to the
one-invocation hook bypass. The composer preserves the existing Bypass checkbox and menu item during
continuation, defaults both to checked and honors an explicit opt-out for that invocation. Refresh,
another pause and view restoration retain that operation's choice; it does not change ordinary
new-commit defaults. No additional policy notice replaces the control. Amend remains distinct from
continuing an operation.
After-commit Push/Force push remain editable. A continue that pauses again retains the draft/options
and does not push. Only refreshed status proving the operation ended permits the post-operation push;
use the restored branch/upstream, first-push remote selection and the existing lease confirmation.

## Current interaction refinements

Sidebar local branches locate their tip on one click and check out directly on double-click or
context-menu Checkout. Other branch entries retain one confirmation; Git still blocks unsafe switches. Cherry-pick's options dialog is its
execution boundary; no second prompt follows OK.
Successful checkout follows actual HEAD and removes only filters blocking that target. Ref labels occupy their visible width after truncation, remote refs use brighter neutral
borders/text, HEAD has a stronger badge and the effective identity's author email highlights names.
SHA, commit subject/body and repository paths support double-click copying; paths remain selectable.
Blame-row hover details start with the commit's local date/time in the accent color, followed by SHA,
author and summary. Working-tree lines retain their working-tree label without a fabricated timestamp.

Unified, Word Diff, Side by side and Flow Diff previews render actual patch hunks with sequential numbers and line ranges.
Group headers are excluded from row selection and copying. Row selection stays within one hunk;
selecting a different hunk starts a new selection even with Ctrl/Command/Shift. File-status headers
expose stage, unstage or discard for complete hunks, switching in place to selected-line actions
when their own changed rows are selected. Both scopes use the existing line-application contract
and discard confirmation. Keep old content non-mutating while refreshing the same file, and clear
its patch and hunk actions if the fresh read fails. A subsequent successful read restores the live
preview. Stage/unstage actions and their section-wide equivalents use foreground
text; discard uses danger text. Tree rows reserve readable filename space based on the deepest
expanded row and scroll horizontally as needed, while flat lists preserve their truncated layout. Both panes preserve the shared virtual row geometry and independent horizontal scroll.
Blame retains the bounded complete target file and original attribution, highlighting changed
target-line coordinates from the selected patch with accent text and a subtle accent background.
Deleted-file parent previews use old-line coordinates. The first changed row is located once;
unsupported or truncated previews retain the existing limits. Preview titles use existing change
status and file icon, a selectable semibold path and an accent extension or extensionless basename.
Empty commit-reference sections are omitted.

Selected commit, file-history and stash details show the author and author date. They show the
committer when the name or email differs from the author's and the commit date when its timestamp
differs from the author date. The selected history commit shows the SHA, parent links, author and
author date in that order. Author and author date appear as plain lines. A distinct committer or
commit date adds one line with a label followed immediately by its value. Author text uses the
same case-insensitive effective repository email match as the
history table, which displays and sorts by commit time. File history reads attribution for the
selected SHA and cancels that read on selection or view change. The history branch filter uses
accent text for Current branch and the checked-out local branch, foreground emphasis for All
branches and lighter foreground emphasis for All local branches and their remote branches.
The source filter uses foreground emphasis for All sources and lighter emphasis for source names.
The branch, ref and context menus fully reveal focused rows within their own scroll area and draw
the focus outline inside the row, including the first and last options.

Context menu actions to delete, discard, stage, unstage or ignore use the complete selection
in the current section and filter. The unified Reset All action removes untracked new files with Git's `clean -fd`, aborts unfinished
operations and keeps the current attached branch or returns to the recent branch when detached.
Confirmation and a fresh fingerprint protect destructive writes; ignored files and nested repositories
remain protected. Legacy IPC defaults stay compatible.

Pull presents remote, credential-redacted URL, remote branch, local target, refresh, operation options
and OK/Cancel. Its sole dialog confirms the selected merge/rebase behavior.
The native request rechecks URL, current/local heads and active-operation state, then runs Git's native
`pull` for the selected remote and branch with the chosen commit/rebase/log/no-ff options. Git performs
the fetch and integration as one Pull operation, including when local and remote commits have both
advanced; ordinary Git conflict and refusal behavior remains authoritative. Actions confirm once,
execute quietly and expose failure output.
Push rows choose each local branch's destination from a searchable menu of the selected remote's
known branches. A branch without an upstream starts with its Track box unchecked and an empty
destination; selecting it for push opts into tracking and fills the same-name destination. If that
name is not in the local remote-tracking refs, it is displayed as a muted dashed target that will be
created by the push. The destination remains editable so the user can track another remote branch.
Changing remotes refreshes each row's upstream default.
Submodule and subtree lists load only when expanded; registration paths, refs, clean state and heads
are validated. Submodule init/update/sync/removal and subtree add/configure/pull/push/split/removal use
the installed Git. Git subtree availability is checked; no tool or hook is installed automatically.
Use the exact URL read from the registration for the stale-state check. Git for Windows may
store a local path with different separators. Reject a changed URL before any mutation.

When the submodule check is enabled, a commit checks the containing repository even when
opened from a subdirectory. Uninitialized modules block the commit. Ask Git for the paths
of initialized modules recursively and read each working tree's status directly. Include
staged, unstaged and untracked changes even when status normally hides untracked files.
An ignored file or a clean direct submodule at a different commit does not by itself block
the commit. Push still uses Git's check for unpublished submodule commits.

Subtree discovery checks up to 200 matching commits for `git-subtree-dir` trailers and includes
only directories present in this worktree. Older prefixes can be registered explicitly. Subtree
removal stages tracked deletion and clears only its corresponding GitGT registration. Remote writes happen only from an explicit user operation.

Image previews compare HEAD/index/worktree or commit/parent versions for PNG/JPEG/GIF/WebP/BMP/SVG.
Each side defaults to 2 MiB and caps at 8 MiB; raster dimensions are checked before encoding, and SVG
is rendered only as an image after active/external elements and entities are removed/refused. Blob
URLs and cancelled reads are released on change/unmount. Gravatar receives a normalized email hash,
uses no referrer and falls back on load failure. Large-file configuration covers HTTP upload buffering
and installed Git LFS preferences; LFS is an external extension, not bundled Git functionality.

Ctrl/Cmd+A in a file list selects every file matching its current filter, including files in collapsed
folders and groups. Selection stays scoped to staging or changes. Editable fields keep native text selection.

Sidebar Tags sits below All branches and opens the tag browser. The top Tag action opens the shared
Add/Remove tabs, preserving paged tag selection, creation, checkout/push and guarded deletion.

The local branch sidebar defaults to flat names and can switch per repository to a slash-grouped tree.
Only this sidebar view hides the displayed group prefix; checkout, delete, copy, history refs and all
other branch surfaces keep the full Git branch name. Group rows collapse independently, and switching
views does not change the branch set or history filters.

Single tag deletion uses the shared Git confirmation shell without a current-branch row. Its selected
count is emphasized separately from a bounded, scrollable list of full tag names. Bulk branch/tag and
cleanup confirmations emphasize their counts and place selected names in an independent bounded list;
the list scrolls within its dialog rather than stretching the parent.

## Current staging, history and workspace behavior

The history graph's ahead/behind counts are informational. In the sidebar, hover briefly over a count,
click it or activate it by keyboard to see commits unique to the local branch (↑) or its configured
upstream (↓), 50 at a time. A hover preview closes when the pointer leaves both the counts and
the menu. Click or keyboard activation gives the menu focus.
The preview reads locally available refs on demand. It never fetches or checks out a branch.
Closing it cancels a pending read. A change to either tip or the upstream mapping invalidates
further pages. Retry starts a fresh preview. Selecting a commit uses the shared history locator
and respects locked filters.

A failed background Fetch can still update some refs. Refresh status, branches and history in
the same live view after such a failure. A skipped Fetch leaves the normal local refresh schedule
in place. Queued index writes defer the attempt without using the 15-minute interval.

The active, visible and focused project refreshes branch tracking at the configured interval.
With automatic status refresh off, branch checks use the longer of three minutes and the configured
interval. Switching projects or branches refreshes immediately. When background Fetch is enabled,
foreground activity and the active schedule can fetch at most once per project every 15 minutes.
Controls stay available while background Fetch waits for the remote. Explicit Fetch keeps progress
active through the ref refresh, skips the working-tree status read and reloads history after fresh
refs arrive.

The toolbar Pull dialog, graph quick action and sidebar branch action refresh status and refs in
parallel. After a successful Pull, GitGT locates the refreshed HEAD once both snapshots settle,
including when status changed during the operation or an older read was in flight. Forced status
and reference reads drain a late-arriving request before returning. HEAD lands immediately below
the sticky graph header without smooth scrolling.

History defaults to all refs,
remotes and tags. A project or worktree without a user-saved date order opens newest-first and locates the active tip (current HEAD
in All/Current scope). A user-selected per-repository order is preserved. Filters and independent
staged, unstaged and history file views persist as bounded per-repository preferences.
Ordinary jumps widen scope only for an excluded reachable target, while checkout follows the actual new HEAD. Current local HEAD uses a solid accent badge without
changing normal commit ordering. Badge order prioritizes current HEAD/branch, other local branches, remote HEAD, remote branches and then tags. Branch labels truncate in the middle beyond 25 characters;
tags beyond 10. Short local branches stay whole. Commit subjects may shrink to 10% of the Description column, with a complete tooltip, so references can use the remaining width before tags enter +N.
Overflow refs are used only when space is exhausted and expose newline-separated complete names.

Skip hooks is second in commit options and appears after Amend below the editor. Normal commit is direct;
Amend confirms. The one-shot red option is commit followed by force-with-lease push, never a Git force-commit.
It enables and highlights the first push checkbox, confirms before the commit/push and resets after success.
Partial staging rebuilds the exact native preview context before applying selected rows; stale client patches
are rejected. Native copying preserves selected content while excluding diff markers and line numbers.
File menus share relative/absolute path copying and platform folder reveal. Status colors and file-type
glyphs are consistent across staging, history and stashes, with 4px spacing and centered columns.

Images use only side-by-side or latest-result preview, including stashes. Apply stash has a keep-after-apply
checkbox: enabled applies; disabled pops. Interactive rebase keeps Git's oldest-first replay plan internally
and presents commits newest-first with no date-order toggle. Move up/down follow the visible row order and
move a selected squash group as one unit. Squash combines the selected contiguous range with the next newer
visible commit; when the selection already includes the top row, that newest selected commit remains the
resulting commit. Existing groups expand as a whole, while merge nodes and segment boundaries refuse the action.
The resulting commit starts with the newer commit's subject and uses the fixed, locale-independent text
format below; each additional commit is listed newest-first with its 10-character object ID and subject:

```text
<newer subject> (+N squashed commits)

Squashed commits:
[<10-character ID>] <subject>
```

This is ordinary commit-message text that any Git client can display. Squashing keeps the resulting
group selected and makes Edit message immediately available with the complete generated text; users can
rewrite or remove any part of the format. Editing a regular commit still loads its full original message.
Dropping a selected squash group drops every member, preventing orphaned squash actions. The Edit checkbox
marks Git's pause-to-edit action. Double-clicking a commit row or squash-group row opens its message in
the editor. Reset returns the original range.

The interactive rebase command overrides `rebase.autoSquash` and `rebase.updateRefs` for that
invocation. Explicit squash actions come from the confirmed plan, and Git updates the branch being
organized without automatically moving other local branches. Ordinary rebase uses the Git settings
for its own invocation.

Worktree creation proposes a repository-prefixed, millisecond-timestamp name, a current-branch-prefixed
new branch (or `worktree_<timestamp>` when no current branch is available) and a read-only destination
under `<main-parent>/.gitgt-worktrees/<main-name>/<name>`. Its menu offers repair/prune of registrations and
retains its parent while a nested context menu is open. Closing waits for writes before revoking a grant;
switching projects releases obsolete reads and remains available during operations. Project deletion
confirms separately, defaults to removing records only and optionally deletes the local folder, with
root/home/symlink/linked-worktree and traversal protections. Submodules use nested module frames; subtrees use
an embedded-tree glyph; Worktree retains its distinct dashed-folder identity.

Actions run stored scripts in the active project with no parameters or separate cwd. Their editor has
no execution history and preserves the saved array order in both the editor and action menu; users can
move actions up or down before saving. The main Actions menu reloads the latest saved list when opened, so it always reflects the saved order. The three presets select OS-native syntax; tag
synchronization fetches/prunes against origin without deleting all tags before a failed fetch. Actions
confirm once. The editor's `Show run output` switch defaults off: off keeps silent execution and shows
output only on failure; on streams task output and the final state in a standalone result dialog, while
the editor stays open until the user closes it. The main Actions menu confirms and executes through
the shared runner without opening the editor. The editor reports its own runs in its top-left header.
Toolbar and automatic runs report in the application title bar. A run finishing after the editor closes
can report there while the same project is active. Discard stale notices after a project switch.
Use green for success, red for failure or timeout and yellow for a user-stopped run.
The switch controls only the result dialog. Changing it saves it immediately without changing the run-button
label. While a script runs, the main Actions button and the editor Run control show loading and block another run. A script is stopped with a failed result after 300 seconds, even when run silently. The main Actions menu and editor Runs use the shared result queue. It is included in Actions import/export across platforms; only scripts themselves are restricted
to same-platform import. Legacy action arrays default it to off. The output header places a copy icon
before the execution state; it copies the visible log, and the log text itself can be selected and
copied.
Each action may select a semantic title color (default,
accent, success, warning or danger); the editor list and the main Actions menu uses that same color. The
selection is included in same-platform Actions export/import, with older files defaulting to the
inherited text color.

Action advanced settings start collapsed unless the Action has an enabled trigger. The question-mark
help tip beside the trigger label explains combination uniqueness and trigger scope; duplicate
field-level warnings are omitted. An enabled trigger matches successful explicit `PUSH`, `PULL`,
`FETCH`, `COMMIT`, `CHECKOUT`, `STASH`, `CHERRY_PICK` or `ADD_TAG` operations by selected known
project and local branch. A commit that completes an in-progress cherry-pick is reported as
`CHERRY_PICK`; cherry-pick triggers wait until a conflict is resolved and the operation completes.
Checkout matches the resulting local branch, so detached checkouts do not match. Events and projects use multi-select
controls; branches are entered manually as semicolon-separated names (`\;` represents a literal
semicolon). Each Action can select at most three events; project and branch selections each allow up to 256
values, with at most 8,192 event/project/branch combinations per Action. The project picker disables
additional unchecked options at its cap, keeps its summary on one line and exposes the complete
selection in its tooltip. Branch labels are `Conditions`, `Projects` and `Branches` without the repeated
`Trigger` prefix, and stay on one line. After one second without input, and on blur, Save or Run, the
editor trims whitespace around each name and formats separators as `; `; the branch count remains
visible. The 48px prompt-duration input accepts 1–99 seconds. An Actions document is limited to 65,536
UTF-8 bytes. Save stays enabled for validation on click. Validation warnings and save results appear
in the editor’s top-left header for four seconds. A tooltip exposes clipped messages in full. Failed saves
retain the usual error details. Run remains guarded by validation,
and import rejects oversized documents. Each enabled
project/event/branch combination can belong to only one Action, enforced by both the editor and native
save/import validation. Scheduled background fetches and Git commands run inside an Action script do
not dispatch triggers. Project matching uses the same case-folded main-worktree directory identity as
Action environment variables, so linked worktrees share trigger configuration. Manual matches enter a
bounded FIFO prompt queue; each nonmodal prompt starts its configured timeout (10 seconds by default)
when it becomes visible. Clicking outside leaves it open; Cancel or timeout closes it without running,
while Run closes it and starts the Action. Automatic matches run
serially after Git becomes idle, with a bounded queue of 16. Result dialogs also use a bounded FIFO of
16; when it is full, a warning appears while the Action still runs. An Action's optional output setting
overrides the global switch; setting it to the current global value restores inheritance. The switch
row shows only its current enabled/disabled state, without a separate reset button. Trigger prompts
stay anchored to the Actions toolbar button with a directional arrow and are clamped to the viewport.
Trigger settings and per-Action output overrides are included in Action import/export across platforms.

The Actions editor opens environment variables from its lower-left bordered settings control. Global values are
stored in local application configuration; each project uses a hashed local file, so values are not
written into repositories. Configuration export includes global and project values. The project key is
a SHA-256 of the case-folded directory name of the main worktree. Linked worktrees share that key, and
same-named projects share values. Imported project records remain stored when no matching project is
currently open; a later project with that name can use them. Absolute paths are not exported. The two
scopes can contain the same variable name. At execution, the native runner merges global values first and project values
second, so the project value overrides a global value with the same name. The merged variables are
passed to the saved script as ordinary process environment variables. Scope files use revision checks; if a value
changes elsewhere while the editor is open, reloading adopts the latest saved values and discards only
the dialog's unsaved edits. Missing variables are not injected; scripts
that require a value use their platform's required-variable syntax, such as `os.environ["NAME"]` in
Python, `${NAME:?}` in sh, or an `if not defined NAME` check in CMD. Each scope is limited to 64
variables, 128 UTF-8 bytes per name, 8192 bytes per value and 1 MiB per config file. Names follow
portable environment-variable identifier syntax and are unique case-insensitively within each scope.
Cross-scope duplicates are allowed only with identical casing for cross-platform consistency; names
cannot override the Windows task-script variable.

Clone waits for cancellable ls-remote verification of the current URL before enabling destination
selection/Clone; valid sources propose the configured base plus repository name and stale results cannot
authorize a different source. Pull keeps its source on one row and the branch footer provides Fetch sync.

History double-click queries actual local/remote branch tips at the commit, independently of decoration
filters. Its confirmation dialog chooses a branch; a remote target offers an editable local name and
creates a tracking branch, validating both ref tip and name again. An existing matching local branch
switches directly; an existing different tip refuses. Only a commit with no branch tips proposes detached
HEAD. Symbolic remote HEAD refs are excluded. OK is the sole dialog confirmation.

When branch tips or upstream counts change, the active graph invalidates its reference snapshot while
keeping filters and its visible commit anchor. Identical branch reads do not reload history. A checkout
dialog that advertised a branch refuses a disappeared tip instead of silently proposing detached HEAD.

Unedited legacy Action presets are recognized by their stable ID or original preset name and exact
script content (normalizing CRLF and outer whitespace only). Their returned scripts follow the current
OS. Custom names/commands remain untouched, original IDs/revisions stay stable, and reading never rewrites
the saved file. The runner resolves the same migrated script before execution.

Git preset/default/preview/credential/commit-limit JSON under `src/features/git/lib/` is the single source
consumed by both TypeScript and Rust `include_str!`. There are no generated native JSON copies to drift.
`pnpm configure` owns product/platform metadata, not an independent set of Git defaults. The separate
native command registry remains an IPC security contract.

## Diff selection and destructive worktree controls

Side-by-side text diffs have independent bounded horizontal scroll panes and synchronized vertical
scrolling. Long lines stay inside their own pane. Row selection adds a faint accent overlay without
replacing the addition/deletion colors. A click selects a row without selecting its text; dragging
text leaves the row selection unchanged. Keyboard/context-menu copying prefers the actual selected
text, excludes line numbers and diff markers, and otherwise copies the selected rows. Detached HEAD
gets an explicit solid-accent HEAD badge; an attached HEAD keeps its normal local-branch badge and
ref order. Tracking badges use contrast appropriate to the current-branch background.

The worktree context menu separately offers normal Delete and red Force delete. Both require explicit
confirmation; Force names uncommitted/new files and passes only one `--force` to Git. Main, locked and
stale/moved worktrees retain native protection. Removing an open worktree closes its project tabs and
clears tab, recent and Git-view preference records. The toolbar folder action opens the current
project's working directory, including a worktree's own directory.

History refreshes after checkout preserve the visible commit anchor and selected row when Git reports
no position change. Every successful checkout locates the refreshed current HEAD, including when the
new branch resolves to the same SHA as the previous selection; selecting the already checked-out local
branch also locates that branch's tip. A fresh status follows actual current HEAD when the branch, HEAD SHA or upstream
ahead/behind counts change, regardless of which view or Git operation caused that change; this includes
pull, push, commit, reset, cherry-pick, revert, checkout, merge/rebase and other ref-moving operations
without a command-name allowlist. After a successful HEAD-changing mutation, the shared locator reads
the refreshed HEAD after status and refs settle, then positions the graph on that SHA. If the current
branch/search/filter hides it, the shared candidate planner probes the smallest relaxation and changes the controls only
after the candidate query returns that exact SHA. It commits the new page before scrolling, for both
date orders; it does not use smooth scrolling when following a moved HEAD. A repository opening without
a saved graph anchor locates and selects its active tip in either date order, rather than defaulting to
the oldest commit page in oldest-first mode. A detached HEAD only
updates its badge when its SHA is unchanged; the filter bar has no return-to-branch button and no
automatic branch checkout. Global Git preferences use Switches; externally configured extended modes
remain intact until explicitly edited. Conflict list rows and the resolution strip display an orange
warning glyph until actual Git status no longer reports a conflict.

File rows use the compact bundled Material suffix atlas and generic folder glyphs across changes, staged files,
stashes and commit details; status colors are separate from glyph artwork. Clone source placeholders
include HTTPS, SSH/scp and Git examples. Debounced native validation shows loading in the input, then
success/error icons; obsolete results cannot replace the state for the current source.

## File rows, remote origins and operation output

File rows share centered status/icon/name columns with 4px gaps. Files use only a compact common-extension map; identical suffixes always share a glyph and all
folders use the generic open/closed pair. README.md and .markdown use the Markdown glyph; unknown files use a neutral theme-aware document. Rename rows include source/destination
tooltips, and unstaging a staged rename resolves both paths from fresh native status.
Discarding worktree edits preserves the staged rename and restores its indexed content.
History detects renames with 50% similarity and at most 200 rename candidates.

Branch selectors in Pull and the history scope menu support search. After date order, remote origin
selection defaults to all configured origins; one origin renders only its name. Selecting an origin
filters remote commits/decorations while preserving local branches; it persists independently from
scope, order, tags and remote visibility. Detached HEAD adds a selected sidebar entry and retains named
local branch tips alongside HEAD in current-scope history, including after reopening without altering the visible filters or moving refs.
The tag synchronization preset appears third. Branch deletion names its target in right-aligned warm
warning text rather than muted context.

Reset-and-return hashes complete status/diff streams with an 8-KiB buffer; large diffs do not consume
a history-page buffer or cause a false memory-limit failure. Confirmed fingerprints still reject
intervening changes. Structured reads retain 2 MiB, graph reads 1 MiB (512 KiB light), preview
200 KiB/2000 lines by default, and operation display logs 64 KiB per pipe. Successful mutation logs
are drained/truncated, preserving the process result; errors remain visible and timeouts still reap helpers.

## Unified recovery and reference sources

The Git menu recovery entry diagnoses index/HEAD/config/packed-ref locks, operation lock aliases
(rebase, merge, cherry-pick), operation directories and ref locks. Scans are bounded and refuse
symlink files/directories. Only unchanged locks at least five minutes old with no detected holder
can be removed, after confirmation; active/recent locks block execution.

One confirmed action clears eligible selected locks, fetches remote branch refs and source-tag caches,
imports missing local tags and safely returns to master, main or a recent local branch. Local-only and
conflicting tags remain intact and are reported. Normal recovery preserves uncommitted changes and
refuses incompatible checkout or an active operation. The separate unchecked reset option explicitly
aborts operations and removes staged/working changes and untracked files, using a fingerprint from
the confirmation preview. Changed HEAD, target or content blocks the destructive phase. Corruption,
authentication and unsafe lock states are reported rather than force-cleared.

Fetch updates `refs/remotes/<source>/*` and the replaceable
`refs/gitgt/remote-tags/<source>/*` cache when tag storage is enabled. The remote HEAD hint is refreshed
best-effort. It never force-updates user local tags. History distinguishes local and remote tags;
remote tags always retain their source prefix, including with one source. Multiple-source prefixes use
subtly distinct colors. Local tags remain unprefixed; the tag-name limit and middle ellipsis remain.
The visual hierarchy is current HEAD/branch, other local branches, remote HEAD, remote branches,
local tags, then remote tags. Ahead and behind are both displayed with stronger current-branch contrast.
History filters place the remote source before branch scope. One configured source is displayed as a
noninteractive name; multiple sources default to All. The whole Date column header toggles the
newest/oldest sort order; its right-click menu lists both choices and checks the active order. A project or worktree without a user-saved date order defaults to newest-first; a user-selected per-repository order is
preserved. Graph density follows Show tags and uses a distinct icon for each of its
three levels. When the filter bar narrows, the search field shrinks within its documented 120–280px
range; controls retain readable minimum widths and the bar scrolls horizontally if they still do not
fit. The primary toolbar reduces action widths and gaps between buttons to fit when possible while
preserving icon size, label size and icon-to-label spacing; it keeps horizontal scrolling below its
48px per-action minimum.

Git invocations share stable presentation defaults: optional index locks are disabled, branch/diff/
status color output is off, diff prefixes are stable and non-ASCII paths are printed directly. These
are per-process settings; they do not rewrite repository or user Git configuration. The OS/user
credential-helper chain remains untouched. Network and history operations use native Git commands
and explicit argument arrays: Pull performs the selected integration, Fetch updates selected remote
tracking refs without integrating, Push pins the selected source/destination refs, and force updates
use leases. Reset All retains its separately confirmed recovery workflow. Stash uses `stash push` and
SHA-validated `apply`; interactive rebase uses GitGT's bounded plan/editor integration rather than
another product's installed editor. Submodule update remains an explicit operation or follows the
user's repository settings; branch checkout does not trigger an unconditional extra network fetch.

Pull exposes immediate merge commit, inclusion of merged messages, no-fast-forward and rebase choices.
Defaults match the supplied reference: true/true/false/true. Fetch exposes all remotes, pruning stale
tracking branches and storing all tags locally, defaulting to true/false/false. Confirming an operation
remembers only choices differing from the effective settings in the repository's Git configuration;
local choices take precedence over global values. Cancelling a dialog writes nothing. These controls
are absent from the project configuration page; global defaults remain editable as Switches.
Legacy IPC callers may omit operation options and retain their existing entry points.

Explicit Fetch validates the selected remote URL before writes and respects its pruning choice.
Automatic tag following stays off by default. When the opt-in tag choice is enabled, Fetch uses Git's
normal `--tags` behavior and writes remote tags to replaceable per-source caches; local-only tags are
not pruned and same-name conflicts are never force-updated. With that choice off, it skips tag
transfers. A missing or refused remote-HEAD hint update does not turn a successful Fetch into a
failure. Recovery uses source caches while preserving local-only and conflicting tags. Rebase ignores
merge-only flags. Merge arguments explicitly follow the submitted choices; no-commit cannot stop
Git's normal fast-forward without no-ff.

Branch and tag dialogs filter All/Local/Remote entries and add `source.Remote` to remote Type cells only
when multiple remotes are configured. The tag toolbar places Refresh before the filter; its remote-tag
deletion option aligns with list content. The dialogs keep source labels on remote tags. Their
select-all action applies to currently loaded rows only; branch deletion excludes the current branch,
remote deletion and force are separate unchecked confirmations with danger-colored labels. The
ordinary Push Tags choice retains normal text styling. Local tag deletion can synchronize same-name
remote tags only after the user opts in. Remote tag deletes revalidate the selected cache
and live remote object ID, use a lease, then remove only the matching cached ref. Local tags and cache
refs remain separate. Date-order changes query the complete active history instead of reversing only
resident pages, then locate the selected SHA directly in the new ordering. Keep its screen position
when visible and center it when offscreen; with no selected commit, anchor the first visible commit.
A pending explicit jump takes priority, while a target excluded by filters follows the existing
branch-tip or Worktree HEAD fallback.

The requested Disable SSL certificate validation default is on. GitGT applies the default only to its
managed Git network child when no explicit global/local/URL-specific SSL rule or environment override
exists. It never rewrites Git configuration to activate the default; user configuration takes
precedence, and lookup failures do not silently weaken verification. Safe preference export/import
still excludes SSL overrides. The application updater's HTTPS and package signatures are unaffected.

The same Git objects can produce different histories under different scopes. For example, an already-fetched remote commit can remain outside the saved Current Branch scope
while an All Branches view displays it. Fetch/Refresh do not rewrite manual filters. Matching All Branches,
remote visibility, source and ordering exposes the same relevant branch/tag commits.

Remote branches use warm emphasis above neutral local/source tags. Multiple source prefixes use subtly tinted blue/violet tones. In the history graph, ahead and behind count badges retain their semantic fills and arrows without a visible border; branch and tracking badges elsewhere keep their current borders.

Branch/commit navigation first locates within the active filters. Probe the smallest necessary relaxation and apply it only when the target is found. Branch jumps preserve tag visibility; tag jumps preserve unrelated remote-branch visibility. Missing commits do not rewrite filters. No excluded-target banner is shown.

Current branch/HEAD badges lead local branches, then remote HEAD and other remote branches, then local/source tags. Names use adaptive middle ellipsis inside the existing column; short local names are protected and every full name is available on hover. First compress names to keep every branch visible. Only when even the smallest legal labels cannot fit may the lower-priority branches enter a separate branch +N counter; retain the leading HEAD/current badge. Tags have their own neutral +N counter, while branch overflow uses the branch lane hue. Hover and click expose only that counter's complete omitted names. References never expand the column or add an internal horizontal scroll strip.

Cherry-pick closes its option dialog immediately after execution is requested; repository mutation and refresh continue, and errors/conflicts use the shared error surface. Partial staging remains unavailable until conflicts are resolved.

Native Git menus apply enablement recursively through submenus. Continue/skip/abort and batch conflict resolution reflect the current repository operation/conflict state. The conflict submenu offers incoming/current/both for all conflicted files, using serialized native resolutions and a fresh status read; rebase side semantics retain their warning.

The selected working file supplies conflict markers and both sides. A unified HEAD-to-worktree
patch supplies change highlighting outside the blocks. Conflict previews read the full working text on demand with their own limit of 1 MiB and 8,000 lines (512 KiB and 4,000 lines in light mode). This is separate from the ordinary diff settings because a conflict preview needs both sides and unchanged context. Oversized or unsafe input shows the existing preview warning in red. Each block supports current/incoming/both choices with a full-file fingerprint and block ID. Writes reject stale previews, preserve CRLF/diff3 context and prior choices, and remain unmerged until the final marker block is resolved. File-wide and menu-wide actions resolve only remaining text markers; binary/deletion conflicts retain their explicit whole-file handling. The final text resolution stages the file after rechecking native status.

A text conflict opens in Conflict resolution regardless of the ordinary diff preference. The status
has its own row above the file actions. Use current side (ours), Use incoming side (theirs) and Keep
both sides stay on the left. Red Mark as resolved sits on the right and stages the manually edited
file after native marker validation. The default
preview keeps normal additions/deletions and nearby context, folding long stretches outside the blocks. Choose
Unified for the full context or switch to Split or Blame. Each block presents its own three choices
above labeled, theme-tinted current and incoming content, including an empty side where applicable.
Choices change only the selected block, keep working-file permissions and preserve prior choices;
Keep both appends incoming content after current content. In rebase, the labels retain Git stage 2
(target branch) and stage 3 (replayed commit) semantics.

The status row counts unresolved blocks in the selected text file. In Conflict resolution and
Unified, Previous and Next follow block order, then cycle through unmerged files in the status
list’s path order. Navigation pauses while the selected preview loads.
Only files matching the current filter participate. Next enters the first block of the next file.
Previous enters the last block of the previous file.
If a file has no previewable block, navigation stops at its file controls. Another click moves on.
With one visible unmerged file, navigation wraps between blocks. Show Locate for a single block and hide
navigation if there are none.
Manual scrolling resets the navigation origin. In-file jumps preserve focus and expanded context.
Navigation reads only the selected file on demand and never edits files or stages changes.

## Language and copy contract

English is the canonical Git UI catalog; each supported locale has a complete independent file with
identical keys and compatible placeholders. Chinese common Git terminology is checked against
standard Git GUI terminology (staged/unstaged files, checkout, stash and cherry-pick), while GitGT-specific workspace,
worktree and recovery names retain product behavior. Buttons/headings omit decorative trailing
ellipses. Runtime progress, errors and external Git output keep necessary punctuation/content.
Shared `git.readTimeout` notices ask users to check repository state before retrying. They omit
the duration because different Git operations use different deadlines.
Operation IDs map to localized labels instead of leaking raw protocol names. English uses standard
Git terms such as Amend last commit, Check out, Staged files, Unstaged files and View Remote.

Worktree creation explicitly selects Create new branch or Use existing local branch. New mode names
a new branch and resolves its start point from a local/remote branch, HEAD or commit SHA; it refuses
an existing name rather than silently reusing it. Existing mode lists only local branches and has no
start-point field, preserving that branch's actual tip. Git refuses branches already checked out in
another worktree; creation never adds force/reset flags. Legacy IPC callers without a mode retain
their original behavior. Worktree display name and destination remain independent from branch identity.

The conflict-resolution view loads the ordinary HEAD-to-worktree diff as well as marker blocks.
Normal additions/deletions outside markers remain colored. Reloading after a block choice retains the
scroll container and anchors the next remaining block by its position, including repeated identical
blocks. Once all blocks are resolved, the ordinary preview returns to the saved diff mode with the
retained scroll position. A failed block read clears obsolete content and leaves file-level resolution
available; the native write still validates unmerged status and marker safety.

Branch/HEAD badges use the same hue as their commit graph lane. Current/HEAD remains solid and bold;
other local branches use stronger borders/tints than remote HEAD and remote branches. Tags retain their
neutral lower-priority styling. Current badge text chooses black/white by contrast against the actual
theme-derived lane color. The twenty-color lane cycle starts blue, purple, green, yellow and cyan; the single-lane graph uses blue. Ahead and behind retain their independent
theme success/warning treatment and counts. Their exact theme adaptation is specified in
[the standalone graph specification](git-graph.md).

Git Configuration has its own language selection, following the application by default and applying a saved supported override to the Git island only. Default compatibility ignores filename case and enables Windows long paths, SSL-validation disabling and NTFS protection; global recursion defaults off while the project recursion preference defaults on. Existing explicit Git values remain authoritative; merely viewing defaults never writes them. Fetch stores all tags locally only when explicitly enabled (default off). The commit-and-push destination branch is bold within its translated label.

Localized dialog titles, rebase/ref table headers and action labels stay within their own columns.
The rebase Edit contents heading retains the complete action tooltip, and each checkbox remains
centered on its row. Header/row columns share one layout; narrow tables scroll inside the modal.
Footer buttons wrap without splitting their labels. Narrow rebase/stash previews stack file and diff
areas while retaining scroll/selection and all existing mutation/confirmation boundaries.

## Incremental reference selectors

All-branches and branch-management lists read cancellable cursor pages only when opened, searched,
or scrolled to an edge. Current local branch comes first, then local and remote refs in stable
name order. Symbolic remote HEAD is excluded from checkout choices. Three pages remain in memory;
small cursor bookmarks allow backward scrolling, and selected objects retain their exact refs/SHA
after page eviction. Search cancels obsolete reads and is debounced. Tag lists use bounded pages
and the same bidirectional scrolling. Hidden dialogs release reads and data.

Operation pickers that need a coherent validation snapshot retain it: pull/push preflight, history
filter state and worktree branch availability must not become dependent on scrolling. Their long
option menus render incrementally and virtualize, while search covers the complete required
snapshot. Standard keyboard navigation remains available. Paging never changes native write
validation, confirmation or repository locking.

A clean repository replaces only the upper file/diff area with Nothing to commit and folder/terminal
actions. The lower commit form and options remain visible and editable, preserving the same form
and draft as file changes appear. This is presentation only; existing commit validation is unchanged.

History jumps reuse an already resident commit only when its query is current and no history load is
in flight. Otherwise they retain native SHA resolution/location, filters, order, cancellation and
conditional scope expansion. This changes read cost, not checkout or mutation semantics.

Trailing input actions reserve their complete width plus a text gap for both placeholders and values.
Search/history and password controls share this geometry; overflowing history search exposes its
complete value or placeholder on hover. Clone validation retains its independent icon gutter.

## Navigation and file interaction refinements

Linked worktree projects hide the toolbar Worktree action. Their tab frame is dashed; project-name
text remains ordinary. Worktree management stays with the main project. Creation selectors fill the
row: existing mode offers local branches and keeps their original tip; new mode offers HEAD,
local/remote branch start points and explicit SHA. Async candidate loading updates the visual control.

History location/page reads preserve the exact Git revision selection and date order. Resident targets
select immediately and start native smooth positioning, even during another page read. Nonresident
no-search location streams IDs and formats only the destination page. Scrolling works in both
directions: reaching the top of a noninitial page reads and prepends the previous page while
compensating scroll position to retain the visible commit. Page retention stays within the configured
limit. Return-to-top reads offset zero directly with the active filters instead of loading every
intervening page. Tab return rereads the viewport page and restores its anchor, without retaining full
hidden history. Scope expands only when that scope condition excludes an otherwise reachable target;
manual filter changes cancel pending jump intent. Actual Git status, external ref changes, operation
confirmations and write serialization remain authoritative.

Direct location into a middle graph page can include a bounded lane seed from the same query snapshot:
SHA and parent IDs only, capped at 10,000 commits and one quarter of the existing output budget. The
view replays lane/color state from that seed so the target page matches full-history placement, then
releases the seed. In a dirty view the replay also carries the checked-out HEAD route through its real
first-parent ancestry, so the working row and later pages keep lane zero when that route reaches the
page boundary. A page without confirmed HEAD ancestry uses the resident history lanes.

Branch labels are compressed first; extreme overflow may collect trailing branches separately from tags. Each counter's hover lists complete
omitted names on separate lines. The counter has a distinct bordered surface and semibold foreground
number. Branch priority, adaptive middle ellipsis, full-name tooltips and bounded columns remain.
Added/deleted/renamed file-name text uses the existing status palette; modified names remain normal,
conflicts keep their warning indicator. Push-after-commit target text is semibold/accent, or danger
for one-shot force push. The commit message editor has fixed dimensions and no resize handle.

In the interactive rebase preview, file menu actions use the same selected commit as the diff.
Shared file menus include Open with in working/index/history/stash/file-history views. The OS chooser
opens the selected version: real working paths, or read-only owned temporary index/historical copies
capped at 8 MiB. At most eight copies remain on disk per application session. Cancel/failure removes
its copy; application exit cleans retained copies. Git is unchanged and external apps stay user-owned.
Paths/app selections stay native argument data. Global and project Git configuration and ignore files share one Edit action per file. This also applies to the global configuration shortcut on the credentials page. By default, Edit opens the system text editor. With the built-in editor enabled, the eye and file name or path form a single button that opens the file in the current window. The SSH page uses the effective configuration path. File selection, path updates and clearing remain independent.

**Quick file editing.** Enable the editor in General to edit local UTF-8 working files (up to 16 MiB and 500,000 lines) from the file context menu or by double-clicking a status row. The **Edit project file** button beside the manual comparison icon opens the picker for clean or ignored files too. The same action remains available when the working tree is clean. Staged rows edit the working copy. Saving refreshes the repository and leaves the index under the user's control. With the preference off, status double-click stages or unstages as before. In local history, comparison and index menus, Open in built-in editor targets the existing file on disk. Open with can still open the selected historical version. Hosted snapshots remain read-only.

The editor loads on the first explicit file-open request. Supported Git configuration, ignore and SSH configuration files share the working-file limits. Find and Replace operate on the current draft. They support literal and regular-expression searches with case and whole-word options. Replace current uses a matching selection first. Otherwise it searches forward and wraps. A blank replacement deletes the matched text. Replace all can be cancelled during the scan and undone as one edit. The file on disk changes only on Save. An external version change blocks overwriting the file and offers a reload.

Status, history, comparisons, stash, rebase and hosted previews share a heading. Optional encoding and line endings precede the syntax toggle. Inspect the destination or the deleted source. A hosted patch alone cannot establish file encoding or line endings. History titles keep the file icon, suffix and any line number visible. Right-click in File status, the graph or the editor for line and file history. Available AI actions precede history commands. A code row identifies the line directly. A file row lets you enter a line number. Removed lines refer to the old side and additions to the new side. Repository files in the editor use their current draft coordinates. Select a commit on the left to read its line patch on the right. A new, uncommitted line may have no history. The dialog shows the most recent 50 changes and accepts drafts up to 1 MiB.

Manual text comparison requires the built-in editor. General and File status offer it alongside file editing. Each draft starts with highlighting on and retains its own language and toggle across swaps and preview. Identical texts share a prominent status. On macOS, Paste sends the standard paste action to the originating key window. The editor handles plain text through its ordinary paste event without a second clipboard request. Open or paste two texts. Add a third to see all three in one grid. The first column anchors line numbers and gaps across both patches. Swap another draft into that position to change the baseline. Drafts retain their undo history across preview switches, with no writeback. Backdrop clicks never dismiss the dialog. The shared patch preview supports Unified, Word, Side by side and Flow. The input limit is 512 KiB per text and the result uses the configured diff preview limits. Closing the dialog releases the texts.

Reset All is one confirmed workflow: end unfinished Git operations, reset tracked changes, remove ordinary untracked files, and remain on the current local branch. Merge/pick/revert/am use quit so post-conflict edits do not block cleanup and successfully completed commits remain; rebase discards confirmed edits before aborting back to its original branch. Detached HEAD returns to the most recently checked-out local branch; an in-progress rebase uses its original branch. No master/main preference applies to Reset All. It uses a streaming confirmation fingerprint and rechecks HEAD/target/content before writes. The target must not be checked out in another worktree. Ignored files and nested repositories remain protected. Before resetting, check paths restored by both the intermediate HEAD and the final branch. When retaining untracked files, protect replacements of staged deletions, including file and directory collisions. Sidebar stash context menus share SHA-validated Apply/Delete with the browser; Delete confirms, Apply retains the entry.

Reset All preview and confirmation belong to the active Git view; switching projects invalidates the
pending request before it can show a stale confirmation or begin the reset. Git errors returned for an
inactive repository remain in the error log but do not replace the active repository's error surface.

Local file actions (Open with, Quick Look and Reveal in folder) are disabled until a current filesystem check succeeds, including historical views. Missing local files keep File history and path copying available. These menu reads are cancellable and spawn no Git process; native actions recheck existence and repository boundaries before opening.

Reset All target selection reads full symbolic HEAD first, without scanning all branches when attached. Detached rebase reads its bounded original head-name; other detached states consult the worktree HEAD reflog, then the most recently updated local branch only if checkout history is unavailable. All Reset All entries, including the repair reset option, use this target. The confirmation fingerprint, target-in-other-worktree refusal, ignored/nested protection and stale-state checks remain.

Clone planning is read-only: address discovery, choosing a directory and prefilled paths never create the destination. The explicit clone request validates all arguments and cancellation before creating missing parents and starting Git. Invalid/cancelled preflight creates no folder; an already-started failed clone retains its partial directory for user inspection.

## Checkout synchronization

Branch selection checks the requested ref namespace and uses Git switch with remote guessing
disabled for existing local branches. A stale selection cannot restore a similarly named file,
detach at a tag or create an unintended tracking branch. Explicit remote checkout resolves the
longest configured remote name, then reuses the corresponding local branch or creates it from
the full remote ref. Git-flow finish uses the same local-only switch.

Branch creation accepts local changes. Creating and checking out a branch from HEAD or a selected
commit, checking out under a new name and switching to an existing branch use Git's ordinary
overwrite checks. Git preserves compatible staged, unstaged and untracked changes and reports
any files that block the checkout.

Sidebar local-branch double-click and context-menu Checkout execute without confirmation. Other
branch checkout entries, including the footer and shared branch picker, require one explicit
confirmation before execution. Tag checkout retains its confirmation. Successful actual status reads
follow the current HEAD whenever the branch, HEAD SHA or upstream ahead/behind counts change, including
changes from other views and operations. The follow intent retains only one SHA per open repository and
is removed on disposal. If filters
exclude the checked-out target, history expands to all branches and clears a blocking search; filters
that already include it remain unchanged. Missing targets do not arbitrarily change filters.

Checkout validates current operation state and the selected reference's actual commit. An unrelated
old history HEAD does not block ordinary checkout; moved target references and history rewrites retain
their guards. Commit files always come from actual Git status: a clean checkout stays clean, while
Git-preserved uncommitted/untracked changes remain visible. Checkout never implicitly discards them.

Selecting Current branch while detached targets the actual HEAD commit and locates its page/row
instead of loading the first page and selecting an unrelated local tip. The current query retains
named local tips as before, so newer local commits remain available; it does not check out a branch
or change Git. Manual filter changes cancel obsolete checkout-follow intent. Explicitly selecting a
named branch still uses that branch's history and existing search constraints.

Automatic merge/rebase messages carry a window-only origin marker in the bounded commit draft.
When the operation ends or Reset All aborts it, an untouched automatic message clears; a user-edited
or explicitly selected message survives. Restoring a closed view applies the same rule to fresh Git
status. Typing or clearing does not reinsert an automatic default.

Clone does not override the user's line-ending settings. Fixture repositories needing exact LF
content commit their own `.gitattributes`, so Windows autocrlf behavior cannot invalidate the test's
byte-for-byte expectation or lead to a product-side configuration workaround.

## Three-state filtering and navigation

Remote visibility is none (local only), local (local plus upstream refs tracked by local branches),
or all (all remote branches). Tag visibility is none, local tags, or local plus source tags.
Pointer single clicks toggle none/all, double clicks enter local; from local a single selects all
and a double selects none. A delayed single prevents duplicate query changes during a double click;
keyboard activation is immediate. The compact filter checkbox uses the palette's accessible accent
foreground and a full-size bold mark, matching other checkboxes. The related scope selects all local
branches and their upstream refs and sets the remote checkbox to mixed. Resolve that upstream set against
the same bounded, refname-ordered reference snapshot before passing it to Git: an upstream configured for
a deleted remote-tracking branch is omitted, while its local branch remains in history. A stale upstream
must not make the full revision query fail and hide HEAD. Source selection composes with these modes.

Single clicks in branch/tag browsers locate the commit and keep the browser open. Embedded selection
checkboxes keep their separate selection behavior. Double-click/context checkout retains confirmation
and closes after success, except the established direct sidebar-local checkout. In normal and code
search, clicking a result selects its details. With filters unlocked, double-click clears the input,
returns to normal history and locates the commit by SHA. Locked filters preserve the search.
In repository and branch result lists, Left opens the active row's context menu. For a menu opened this
way, Left or Right dismisses the menu and returns focus to the list; Up and Down continue to navigate
menu actions. Mouse-opened menus retain their existing arrow-key behavior.
Branch/tag/HEAD navigation selects immediately. Reveal only the requested reference's visibility;
blocking scope/source filters widen only after a minimally relaxed lookup finds the target. A hidden
remote badge does not by itself require All branches. A genuinely missing target cannot silently
rewrite the user's scope.
All mutation paths retain actual status/ref refresh and checkout-follow synchronization.

## Explicit local cleanup

Organize branches has exactly four entry points: the sidebar branch-heading context menu, the All branches context menu, the lower-left current-branch context menu, and the Branch dialog’s upper-right button. The three menus share availability and open the same organizer as the dialog button. Keep sidebar Flat/Grouped choices in the heading menu and retain Delete other local branches as a separate destructive action.

Git, sidebar section menus and footer shortcuts expose Clear stashes, Clear local tags and Delete
other local branches. Stash/tag browsers expose their cleanup controls; stash actions also expose
Apply previous stash, which applies the latest stash without deleting it. Every cleanup opens a red
confirmation with its actual candidate count, bounded names and protected refs. Branch cleanup defaults
to merged refs; including unmerged requires an extra checkbox. Current/recent detached-return and
registered worktree branches are always protected; active Git operations block branch cleanup. The
native preview count covers the complete candidate set, while only the first 100 names are sent to the
UI. When the list is truncated, the dialog states the visible-name count and complete action count;
execution still rechecks the preview fingerprint and operates on the entire set.

The branch browser offers Delete other local branches in its header. Branch row context menus put
Delete branch in a separate final section; the current local branch is disabled, and a selected local
or remote ref opens the same guarded delete dialog used by other branch menus. Its remote-upstream
option starts unchecked for a local branch; a remote branch is already the explicit target. Force
delete remains a separate opt-in. Removing one local tag also offers an unchecked choice to delete
matching remote tags in the confirmation; remote tag rows remain explicit remote targets. The stash
browser puts Clear all stashes in its header. Opening it from a sidebar stash row selects that row;
other entry points select the first available stash. Apply is disabled when the list is empty. Apply
previous stash stays at the footer's left edge.

The Branch dialog appends warning-colored `(only local)` to local branches without an upstream and
`(used by worktree)` to branches checked out in another registered worktree; both tags appear when
both conditions apply. Those branch rows cannot be selected for deletion, and force delete does not
override the restriction. Opening or refreshing the dialog reloads worktree occupancy. Checkout,
rename, delete, creating a worktree from an existing branch and Git Flow finish recheck occupancy in
the native command before changing refs or worktrees and report the localized branch-in-use reason.
The Branch dialog's All and Local filters and the Branch search popup keep the checked-out branch
first, local branches used by another worktree next, then other local branches; remote refs follow
local refs. The sidebar preserves Git's returned order for local branches. Its current-branch emphasis
and small yellow Git-branch icon for worktree occupancy remain visual cues and do not change actions.
The current project branch name uses the primary foreground and semibold text in the All branches,
Branch search and Push dialogs.
Batch deletion preflights every selected local branch before removing any ref, so a worktree conflict
cannot leave an avoidable partial deletion. Bulk branch cleanup already excludes registered worktree
branches, and Reset Return already checks its selected branch against the live worktree list.
Merge/rebase from a source branch and pushing that branch read its ref without moving its worktree and
remain available.

The All branches sidebar heading has one right-click action: Delete other local branches. It reuses
the existing cleanup preview, protected-ref inventory, merged-only default and explicit unmerged
checkbox. It does not introduce bulk deletion on individual branch rows.

Preview and execution recompute refs, worktrees, HEAD and stash reflog fingerprints. A changed plan
refuses execution. Local tags/stashes use conditional atomic ref deletion; remote tag caches remain.
Branch deletion uses Git's ordinary -d or explicitly confirmed -D in bounded argument batches and
rechecks object IDs before each batch. Git's occupancy/merge protection still applies; a partial Git
batch failure is reported and actual refs are refreshed. Inventory is capped at 2 MiB/10,000 refs and
at 100 preview names; the modal distinguishes preview size from the total candidate count. No oversized
inventory is silently cleared.

## Tag synchronization

The selected remote is the authoritative tag snapshot. Preview compares the remote's live tag object
IDs with local tag refs. Remote-only tags are fetched locally, local-only tags are deleted locally,
and a same-name local tag whose object ID differs is updated to the remote object. Matching names and
object IDs require no change. Execution force-updates only the explicit `refs/tags/*` local refspec and
prunes local-only tags; branches are outside that refspec. It never pushes tags or deletes remote refs.

The preview binds the chosen remote name and URL plus a deterministic fingerprint of the local and
remote tag maps. Execution rechecks both before invoking Git; a changed URL or tag map refuses the
stale plan, refreshes the preview and requires the user to review the new counts and names. Reads are
cancellable and bounded by the existing operation timeout, ref cap and structured-output budget.
The confirmation dialog lists additions, updates and local deletions separately, up to 100 names;
the overflow count sits on its own bottom row and its interactive tooltip lists every omitted name on
separate scrollable lines. The same menu action is available from the sidebar Tags heading and footer
tag icon, the project title menu and the native application Git menu.

## Reference navigation and filter anchors

Reference navigation carries its full name and kind in addition to the commit SHA. A resident commit alone does not prove that the requested badge is rendered. In Related mode, keep the remote filter when the current pages show the requested remote branch with the exact name and kind at the target SHA; widen it only when that badge is absent. The legacy local scope includes all local branch references, so a local branch jump there does not require an all-branches fallback. Keep other compatible source/tag filters; widen a branch or source range only when it excludes the requested reference. Plain SHA navigation retains proof-before-widen fallback. Manual filter changes cancel obsolete reference intent and center the selected commit after the replacement page renders; background refresh and tab restoration retain the viewport anchor. If the anchor is excluded, use a valid row from the new range without undoing the user's filter choice.

All user-facing stash application uses the guarded apply operation and retains the stash. Double-click applies the selected entry and closes the browser after success; Apply previous stash selects the newest entry. A selected stash's context menu contains only Apply and Delete for that entry; Apply previous and Clear all remain at list/section level. The obsolete Pop menu entry is removed. Legacy menu events route to Apply previous stash; explicit deletion remains separately confirmed.

Menu publications include their root and are cleared only on view disposal, not every status update. Open title submenus reevaluate enablement without rebuilding controls. `src/shared/git-menu-order.json` follows the native Git menu order; source regression requires exact action/child ordering. Filter-driven positioning runs after new rows are rendered, with the selected SHA preferred even offscreen. An excluded selection falls back to the current or chosen branch tip; automatic refresh keeps the viewport.

## Graph rendering and complete commit labels

The graph keeps the existing Git `--date-order` commit list; it does not change the history query to
topological order. Sourcetree offers Date Order and Ancestor Order. In the local `ds-web` sample, the current
Ancestor Order view matched `git log --all --topo-order` for the first 20 commits; Date Order matched
`--date-order`. GitGT keeps its existing `--date-order` input and does not add a second sorter. On an
unfiltered, clean initial, unpaged newest-first result, the first commit returned by Git starts in lane 0,
even when that is a remote tip and checked-out HEAD appears later. A single-branch scope naturally starts
at its tip. With uncommitted changes, the `*` row is a future synthetic display node at lane 0. When the
query scope contains the checked-out HEAD path, reserve that real ancestry in lane 0 and shift independent
histories right without changing their relative order or colors. Middle-page seeds and continuation replay
carry the actual first-parent identity. The worktree connector ends at HEAD. A partial search
reserves the baseline only when its exact SHA appears in the result. Oldest-first reverses displayed rows while
keeping the same SHA-to-lane mapping.

The working-tree `*` row is a presentation marker, not a Git commit or parent edge. The newest page shows it on the left. A missing HEAD route leaves the marker disconnected.
Oldest-first places the marker after the newest commit on the final query page and mirrors its HEAD route. Both orders share path colors and lane assignments. Search hides the marker. SourceTree's observed `origin/uat` lane 0 comes from a clean history view; the future-node rule is
GitGT behavior and is not a SourceTree dirty-view observation. Branches and tags remain labels attached to
commit SHAs and never add lanes. Multiple refs on one SHA share its node, and merge commits preserve their
actual parent edges.

The first parent starts on the node's lane. For every additional parent, the layout reuses the leftmost active
lane already tracking that exact parent SHA and keeps its color. Only an unmatched SHA takes the leftmost free
lane, extending right when no slot is free; a lane for a different SHA is never reused. Existing duplicate-SHA
lanes remain separate until their real parent node. After each real commit node, ended paths release their lanes
and the remaining paths compact left in their existing relative order. A compacted path moves only within that
row through one row-bounded connector; its SHA and color stay with it, and the next row has no interior lane gaps.
A later page restores the previous compacted SHA/lane/color state; an independently loaded bounded page starts
its first visible lane at 0 with a continuation marker.

Lane centers start 22 CSS px from the Graph cell's left edge and are spaced 11 CSS px apart; nodes,
connectors and graph-column geometry share this coordinate source. The default Graph width fits the
widest laid-out row (`max(76, laneCount × 11 + 31)` CSS px) instead of clipping lanes at a fixed width.
Released lanes are reused, so width follows maximum parallelism rather than total history depth. A manually
resized column still follows the user's chosen width. Layout uses the selected row height.
The automatic Date column uses 26ch in the header font. History rows reuse the measured header
width so differences in font size and weight do not shift the commit ID, author or date.
The four header dividers expose the current width and its available range, including measured
automatic widths. Focus a divider and use Left/Right for a 10 px step or Shift+Left/Right for
50 px, subject to column limits. Double-click a divider to restore automatic widths.
A shared SVG draws every active lane with exact shared row-boundary coordinates. A same-lane parent edge
continues vertically; a real lane change uses one row-bounded path.
Tangents stay vertical at real nodes, straight runs and isolated turns. Every parent edge retains its real target SHA. An additional parent edge reuses the
leftmost active lane for that exact SHA when one exists, while other duplicate parent lanes remain separate until
the actual parent node; page continuation preserves their lane and color state. After paths reach a real node,
remaining lanes compact left without changing their order or colors. When a multi-lane arrival
releases at least two lanes, existing surviving paths take the reclaimed corridor before new
untracked side parents receive outer lanes. Unchanged lanes stay straight. Every incoming path ends at the center of its
actual parent node. If the lane cap omits HEAD, keep the working marker and warning without drawing
a connector to the overflow sentinel. An isolated bend retains its 0.38/0.62 profile. Group incoming,
outgoing and compacting bends separately by row interval; each bundle shares the
[vertical profile](git-graph.md), without per-edge staggering. If the next row confirms the new
lanes or a matching commit node, align incoming and compacting paths from the row boundary to the
actual commit center, followed by vertical continuation. Prefer short shoulders and straight
diagonals even when the group has interleaved arrivals or unequal shifts.
A shared half-row cubic is reserved for a single arrival and a contiguous, equal-displacement
group with clear corridors, no lateral departure and sufficient computed centerline spacing.
If the group fails the conditions, use its common short-shoulder profile. All decisions use
actual topology and row geometry rather than per-commit overrides.
Where at least two tracks keep shifting left across adjacent resident rows, match their slope
through the shared cut so the sweep continues. This includes a shift followed by an arrival,
not an outgoing parent or working connector. A missing neighboring row contributes no slope.
For a fully matched pair of dense joins, prefer a straight slant between compact quadratic fillets.
The vertical-to-turn tangent for each aligned fan uses a common commit-grid level:
the exact midpoint between neighboring commit rows in the paired case. Compact fillets
share one radius; the fans still lead to their own true nodes in either date order.
An unmatched neighborhood retains its existing routing. Real endpoints and lane ownership do not move.
Graph path geometry is grouped by source row so scrolling selects only
the viewport range plus its boundary rows rather than scanning all resident edges. The graph layer stays
below the sticky column header and clips horizontal overflow to the Graph cell, so lines do not cover
the header, Description or another column. The Graph column remains independently resizable; widening
reveals more lanes without compressing Description or changing lane assignment. Unknown history remains
a continuation, not a synthesized commit or a random baseline.

The twenty-color lane cycle is derived from the active theme, preserving blue, purple, green, yellow
and cyan as the first five colors. Theme adaptation
adjusts luminance for line visibility while branch labels retain readable foregrounds; tags remain
neutral and ahead/behind keep their semantic colors. The complete contract and preserved
filter/reference behavior are in [the standalone graph specification](git-graph.md).

With a selected commit row focused, Command+C on macOS and Ctrl+C on Windows copy the same subject, full SHA, author with email and timestamp as Copy commit information. Multiple rows follow display order. Text selections and editable controls retain native copying.

**Copy commit message only** reads the commit whose menu was opened. GitGT reads up to 64 KiB of
`git show -s --format=%B` output, preserving the subject and multiline body and trimming trailing
whitespace. On WebViews that support deferred clipboard items, the menu click starts the write and
the read supplies plain text when ready. Other WebViews use the text-copy fallback. A new history
copy or closing the view cancels the pending read. Read and clipboard failures have distinct errors.

Copying shown labels from the commit-row context menu uses only reference badges currently visible on that row, in their
rendered priority order, separated by spaces. The commit-details pane separately reads all refs that
resolve to its SHA: HEAD, local/remote branches, local tags and cached remote tags. Every detail
reference uses the same light neutral tag style, with spacing between tags and wrapping inside the
pane instead of horizontal overflow. Its trailing copy button copies all detail references in display
order, separated by spaces. The native lookup streams refs into bounded output and enforces existing
read-job cancellation/timeout limits; an explicit truncation marker appears if the repository exceeds
the label budget.

The macOS Dock context menu shows open repositories and up to ten newest recent repositories in flat,
separately headed sections. The stored 100-entry recent history supplies rollover; open repositories
are omitted from the recent section. Long names are truncated in the row with the full name as a
tooltip. Selecting an open entry activates its owning window; a recent entry uses the preferred
existing window or creates a repository window if all windows are closed. This is a shell action and
does not mount a second Git renderer in another window.

### Branch review and recovering an old commit

Branch comparison, working-tree comparison and review share one dialog. A new comparison
discards the previous query, page and open picker. The recovery dialog keeps the selected commit
subject visible and compares the current HEAD on the left with the old commit on the right.
The reflog movement remains available on the record. Failed searches clear stale candidates.

Two revisions default to **Compare tips**, which compares their trees directly even when the
history view shows a merge base. **Branch review** needs one best common ancestor. Its file
list, totals, text and images use that ancestor and the right tip. Both unique commit counts and
lists still use the original tips.
Swapping sides changes the reviewed branch. The page identity includes the base. Missing history,
unrelated roots and multiple best ancestors require an explicit choice to change modes. Review
shows net changes since divergence and does not predict the merge result.

**Git → Recover a commit** reads this worktree’s HEAD reflog, a local branch reflog, or that branch’s
GitGT recovery point. Reflog pages contain 50 entries. An overlapping record identifies the previous
tip across a page boundary. Rebase steps are distinguished from the branch move. Raw command messages
are not returned. Confirm a new local branch name to recover the selected commit. After validating
the name, repository state and HEAD, GitGT creates the branch at the fixed commit ID and reports
the result in the recovery dialog’s header. It never switches branches or writes the index or
worktree. An active operation still permits reading.
Uncommitted changes, expired records and missing objects are outside the recovery guarantee.
The separate hard-reset action retains its confirmation.

### Project remotes and source filters

Manage remotes only in Configuration → Remotes. Remote is a single toolbar button. It shares the
native menu and graph navigation behavior. Read only configured names on activation, open a single
remote directly and offer a name picker for several. Resolve only the selected fetch URL and fail
if its remote has disappeared. Never substitute origin. Cancel stale lookups on project changes.
Push and Pull select configured remotes independently of one another and of graph filters.
A failed initial options read can be retried without starting a network operation.
Pull initially uses the Fetch remote. Refresh within either Push or Pull fetches only the chosen remote with the
project's pruning and tag options, without persisting a new Fetch preference. Switching remote
drops the previous branch override. Push initializes from the project's push choice and clears
force and tag choices on a destination switch. A renamed selection follows its new name. A removed
selection stays empty until deliberately replaced. Graph source follows a rename or returns to
all sources after removal, without relaxing unrelated filters or changing tracking.

The longest configured prefix owns a tracking ref or a source tag, including names such as
`team/fork`. Fetch and repair protect child namespaces. Overlapping operations that would move,
prune or misattribute another source's refs are rejected. Rename the longer remote to a distinct
name first. On add, removal, rename or a fetch address change, invalidate only the affected private
tag caches using a bounded, old-ID checked, no-dereference transaction. Refresh with tag fetching
to repopulate them. Never delete local tags for this maintenance.

The Push and Pull footers and the confirmation tooltips preview the selected direction.
Use only the existing request data, including selected rows hidden by search. For multiple branches
the tooltip lists the first five mappings and a count of any others. Identify all-tag pushes and
multiple push URLs separately. Hide incomplete routes. Reject duplicate destinations and overlapping
remote namespaces before sending. Disable tag selection when the snapshot contains no local tags.
A refresh clears force and all-tag intent. Keep valid manual mappings on the same push destination.
Clear a pruned target and require reselection before pushing. If a selected
local branch or an explicitly chosen Pull source disappears, wait for a new selection. When a Pull
switches local branches, recheck the effective fetch URL before any transfer. If the switch succeeded
but the transfer failed, refresh the local snapshot before a manual retry. For a
configured upstream, check the remote name and use the configured remote branch as the destination,
even when a custom fetch mapping renames its local tracking ref.

A Push preview shows the effective addresses in Git order. Before a selected or first push, compare
the fetch identity, push destinations and applicable leases against the confirmed plan. A changed
first-push plan after commit returns to manual Push. An automatic first push also requires the
same local branch to remain checked out without an upstream. If the only existing tracking key
is a single repository-local `branch.<name>.remote` matching the selected remote, keep it and add
only the missing `branch.<name>.merge` after success. The remote selection order stays the same.
Conflicting, inherited or repeated values require manual Push review before transfer.
If tracking changes during transfer, keep the newer configuration and report that the push
succeeded but tracking could not be set.
Commit and Push are separate outcomes.
Multiple addresses can succeed independently. There is no rollback across servers or whole-list
hook retry. An ordinary push to the tracked destination retains the existing upstream behavior.

After an explicit push, save the tracking pair together under the Git config lock. Send only tag
objects from the confirmed snapshot. Remote branch actions resolve custom fetch mappings back to
server branch names. Rename and deletion require one push URL even when the fetch URL differs.

When history cannot append a page of changed files, retain prior pages and the preview. Retry from
the failed offset. If the selected file leaves the bounded cache, select a retained file. The shared
commit picker keeps the query and page when retrying a failed read.

### Upstreams, tag objects and review tools

- A local branch context menu can set, change or remove its upstream without pushing. List only
  fetched and uniquely mapped branches. Check the local tip, tracking configuration, mapped target
  and destination again under the write guard. Edit only branch remote and merge keys. Keep the
  push override, index, worktree and branch refs intact. Reject ambiguous and inherited edits.
- With one remote, go straight to its details. Combine equal addresses only when the configuration
  permits it. Show all push destinations even when only one remote name exists.
- Create ordinary Git tags locally by default. For immediate and later pushes,
  pin the unpeeled object ID and effective push URLs. Do not force or follow other tags.
  A rejected push retains the local tag. Different messages on the same commit are different tag
  objects. Sync from a remote still confirms a mirror preview. Deleting by local name also checks
  object identity. Remote deletion requires one matching fetch and push URL. Never dereference a
  symbolic tag when deleting it.
- Ignoring whitespace uses `git diff -w` for the current text patch only.
  Keep counts and file lists unchanged and restore the original patch before partial writes.
  Images, conflicts and Blame stay unfiltered.
- The history context menu exports the chosen commit via `git archive --format=zip` with its full
  ID, a repository and short-ID prefix and the usual archive attributes. No checkout, external
  smudge filters, fetching missing objects or submodule expansion. LFS entries remain pointers.
  Use the native save dialog, guard repository metadata, tracked files and links, and recheck the
  destination before publication. New ZIP files use a same-directory hard link without overwrite,
  so their filesystem must support hard links. Replace existing regular files only after native
  confirmation. Show export progress and Cancel in the top-left title bar. While cancellation is
  pending, prevent another request and wait for the native result before reporting success, failure
  or cancellation there. If the cancellation request fails, re-enable Cancel for the active export.
  Clean up temporary output on cancellation, timeout, overflow or failure.

## Text comparison modes and syntax highlighting

Use the same dropdown for workspace, branch comparisons, revision dialogs and hosted
patches. Offer Unified, Word Diff, Side by side, Flow Diff and, when supported, Blame.
Word Diff compares tokens of paired changed lines in the unified view. The orientation
button in Side by side depicts the current layout. Click horizontal arrows to stack the old
pane above the new one. Click vertical arrows to restore columns. The tooltip describes
the next action. Changing orientation preserves row identities,
selection, synchronized vertical scrolling and separate horizontal scroll positions within
each pane's available range, without a new Git or API request.

For text conflicts, the optional Three-way comparison switch requests the unmerged index
entries for this exact path. Read the original Base, Ours and Theirs blobs by object ID
and recheck the entries. During rebase, Ours is the rebased target and Theirs the replayed
commit. Distinguish missing stages from empty files and decline unsafe or oversized content.
Keep these panes read-only. Resolution always uses the validated worktree block and fingerprint.
The switch defaults off and clears when the repository changes or all conflicts are resolved.

Flow Diff uses original hunk and row identities, with one shared vertical track and separate
horizontal scrolling. Each side omits missing lines. Ribbons link the corresponding ranges.
In Side by side (columns or stacked) and Flow Diff, mark the empty side of each contiguous
addition-only or deletion-only block with one horizontal dashed guide. In Flow Diff the guide
extends from the ribbon tip into that pane. Guides follow the theme and have no patch identity.
Stage, unstage, discard, selection, AI excerpts and copy still use the original patch.
The syntax button follows the filename and any visible file format, including in Blame, when enabled
under Git settings → Preview. Activation is local to one preview. Syntax tokens style slices of
the original lines. Missing context between hunks resets tokenization on both sides.

## Hosted workspaces

Gitea uses the verified HTTPS installation URL and its API v1. List accessible repositories
by account, allow exact owner/repository lookup and check identity before writes. Use the
numeric project ID during refresh. Commit and PR previews parse bounded unified patches.
Branch comparison requests a diff and retains a partial commit list when an older server
only supports JSON. Review and merge via PR, rechecking the head. Gitea remote Blame is
unavailable. Never clone automatically or fetch history per line to emulate it.

Git configuration tests a recognized HTTPS service root using its profile and repository list API. A Git repository URL uses an isolated Git probe. When testing an internal HTTP host root, use an associated repository path on that host or ask for the complete URL. Test credentials come from the explicit draft or the matching helper record. Keep the test independent of credential approval or removal. For self-managed GitLab an existing HTTP credential scope can identify the saved Git entry. Platform requests still require HTTPS on the same host. A successful Git probe alone does not establish API permissions.

Git Configuration → Auth and Add remote group share SSH discovery. On trusted official GitHub, Gitee and GitLab hosts, use bounded noninteractive SSH probes and accept an account only from a recognized provider greeting. Never approve new host keys. A key filename, key comment, repository owner or commit author cannot establish a login. Local push and pull need no additional platform token. Listing repositories and reading restricted issues or pull requests require platform API access. Reuse a matching credential with sufficient access. Otherwise [Git authentication](settings.md#hosting-accounts) can open the platform’s token page. Confirm the API login matches before saving the token. Saving a platform token must leave SSH configuration, Git credential helpers and push and pull credentials untouched.

In Auth, question marks explain global HTTPS credential helpers, the effective SSH configuration and ssh-agent. Report confirmed executable and config paths and explicitly selected key paths. Show the `SSH_AUTH_SOCK` address when available and distinguish a disconnected agent from one with no keys loaded.

The picker lists repositories within the authenticated account's access. GitHub requests all visibility levels and the owner, collaborator and organization member affiliations together. Classify each loaded project once by owner. Organization-owned projects include outside collaborations. Other personal owners count as shared. Public readability alone does not imply collaboration. Gitee also requests enterprise memberships and administrator access. GitLab uses the minimum Guest access level and can search other accessible projects by name or namespace. GitHub and Gitee support an exact owner/repository lookup. GitHub can return fewer projects than the website shows. Follow GitHub's next-page relation, even on a short page. Warn when the profile reports more owned repositories than a complete loaded list includes or when GitHub reports partial SSO authorization. Missing private counts and organization restrictions prevent a definitive completeness check. Keep hidden entries recoverable and preserve selections by ID across filtering, paging and searches.

Use the GitHub filters to inspect loaded, owned, shared, organization or selected projects. Only opening the organization filter requests active memberships. A denied first page or an empty first page with no continuation may fall back to public memberships. Keep subsequent pages on that source. Query the organization selected or requested by name for visible projects, including public repositories. If the account list has no organization projects and exactly one membership is available, opening the organization filter loads it directly. Keep that lookup when switching filters or clicking the active filter again. Clear it on explicit reset or identity change. Validate the returned owner and deduplicate by project ID. Organization approval, SSO and token scope can limit private results. Do not infer write permission from listing a project.

Reopening Visible repositories can reuse that account's recent directory in the same window. Replacing or removing a token clears the corresponding list and active repository view. On a miss, show the saved projects while fetching the current directory automatically. Keep them searchable and editable during the first request. Preserve the local filter and selection on completion, and cancel a pending read before saving. Only the group controls which items are checked. Explicit sync replaces the list and preserves the selection.

History opens on the default branch and pins later pages to its first commit. All branches lazily gathers branch tips and follows unresolved parents by SHA. Show each loaded commit once and order children before shared parents in the default view, even when author dates disagree. Branch counts reflect the loaded scope. Keep this option out of branch creation, comparisons and merge targets.

Use the remote graph toolbar to locate the tip, return to the top or lock the search, reference and tag filters. Show tags starts off. When enabled, match loaded tags by full commit SHA and allow additional pages on demand. The date heading reverses the loaded window in memory, retaining the selected SHA. Changing density preserves the first visible commit and its offset within the row. If the tip has left the window, locate it by rereading its recorded page. Only apply a result containing the exact SHA and respect locked filters. Scrolling to the older edge and choosing Load more share a request. Both orders use the local graph geometry, commit details and copy actions. Copy selected rows in display order. The context menu targets the clicked commit and offers its information, visible labels, message or subject, full SHA and short ID. Locking filters closes an open reference menu and cancels its pending read. Unlocking does not reopen the menu.

Keep List, Tree and Group file views and diff selection local to the hosted history pane. Request line attribution only for the selected file and a known revision. Use the parent and original path for deletions. When provider attribution fails, offer the corresponding web view. Ignore whitespace in fetched patches only within complete hunks under the row limit. Compare existing replacement pairs after removing ASCII whitespace, preserve their coordinates and omit hunks containing only such edits. Leave unmatched insertions, deletions and incomplete hunks visible. This is display-only. Local diffs continue to use Git’s `-w`.

Branch, tag, pull request and Issue lists filter the current page locally. Keep paging available at the foot of the list even when nothing matches on that page. Switching pages retains the search. Changing a ticket status filter resets the page and selection. For GitHub Issues, switching from All open to Created by me can use the current complete, successful first page and match the verified login case-insensitively. Incomplete pages, a changed source, a failed read or a new sync must use the provider query.

For forks, only provider-supplied parent metadata may enable an Issue source picker. Default to the parent if the fork disables Issues or reports zero open issues, otherwise retain the fork. Display the chosen repository. A source change clears the selection and cancels the previous read including comments. Only the Issues list, detail, links and discussion use this override. A GitHub list may provide the complete body or an explicit empty description. Fetch missing descriptions separately and show comments even on an empty description. Render all content as text.

After verifying the GitHub login, a 403 unrelated to rate limits on the first page of the selected organization’s repositories, an exact repository lookup or repository metadata may trigger a public request to GitHub’s official API. Accept only public projects matching the requested identity. Keep one source for the entire directory window. A denial on a later page clears the affected results. Mark public browsing as read-only and disable writes and authenticated line attribution. Private repositories require token access. A denied Issue list, detail or comment request for a confirmed public upstream can also retry once without credentials. Invalid credentials, rate limits, missing resources, writes and other providers never trigger a public retry. Clear inaccessible content at the affected scope. Clear the whole repository view if the credentials expire or the repository remains inaccessible. Expired credentials during merge, post-rejection review or ZIP export clear the repository view. Cancel an in-progress export when the project becomes unavailable or switches to public access. Ignore stale completion notices. After a rejected merge, the user can close the review while it rereads the current tip. Closing cancels that read and never repeats the write.

Remote groups operate independently of local remotes, fetch schedules, push destinations and upstream selection. GitHub, GitLab, Gitee and Gitea support browsing, comparison, exporting a revision, creating branches and tags, PR/MR workflows and read-only Issues. Open repository information from the toolbar using already loaded metadata. Expose the web URL and HTTPS and SSH clone addresses for copying. The footer link opens the repository in the browser. Its adjacent copy button copies the full web URL. Export ZIP from the commit context menu using the clicked commit’s SHA even if another commit is selected. Reuse a matching open request when possible. Approval and merge check the current head against the reviewed SHA. On change, refresh and inspect the updated diff. A submitted write with an uncertain outcome requires a refresh before retrying.

GitHub supports direct branch merges. GitLab uses merge requests. Gitee delegates approval, merge and ref deletion to the website. Before deleting a branch, check its current revision, protection, default branch and open requests. The providers do not offer atomic compare-and-delete. Leave annotated tag deletion to the platform. The group picker and active repository share local-copy matching. Compare the host and full namespace path against every supported remote fetch URL and explicit push URL in imported tabs and recent projects. GitHub.com paths use ASCII case-insensitive comparison. Never infer a match from a folder name or fork relationship. A linked worktree can inherit a match only when its main worktree is also imported and the Git directory, reverse pointer and common directory agree. SSH aliases, nonstandard SSH ports and configuration includes are outside this lookup. Decode URL components once without merging namespace segments. Recheck known roots and remote addresses when opening a specific path. If a link disappeared, do not substitute another copy. Always offer Clone locally to prefill the existing clone dialog. Only when an imported copy matches, show Open local copy next to Clone locally. Offer a path choice if several copies match.
