# Performance contract

All production budgets live in `app.config.json`; the limits are 60 KiB for initial JS/CSS, 1,250 KiB for total runtime JS/CSS including the lazy text editor, MeiMei engine and seasonal packs and ten direct runtime dependencies. Isolated development packages may use up to twice the startup JS/CSS budget; this exception is selected only by the development build profile and does not affect production checks. Production builds measure initial HTML-linked JS/CSS together and all emitted JS/CSS. Budget values are limits, not measured memory; the delivery record reports actual output sizes.

## Editor limits

The editor switch and file menus do not load CodeMirror. Only opening a file or starting manual comparison loads the editor. Format detection requires the editor and Show file encoding. Inspect only selected local snapshots, capped at 1 MiB and cancelled with the preview. Never download hosted file contents to determine encoding. Menu eligibility checks read only the active target. Closing the dialog releases its document, search jobs, syntax worker, timers, selections and view.

- The regular expression and JSON operations start a disposable worker on demand. Cancellation, a changed search or document, timeout and dialog disposal discard obsolete work.
- Manual comparison loads on open and retains two or three texts, each bounded at 512 KiB. An explicit comparison reads each other pane against the first in sequence. The Git processes are cancellable and output-limited. Three-way rows use a single virtual list. Closing or editing cancels an outstanding comparison. Optional shell, repository and Git language chunks share the key order of their English fallback.
- The native reader and writer share the limits in `gitPreviewLimits.json` for worktree text and supported Git and SSH configuration files. Each accepts up to 16 MiB and 500,000 lines. Preferences retain their 128 KiB cap and the error log retains its 2 MiB cap. The line limit applies to all targets. Byte counts include the UTF-8 BOM and restored CRLF endings. Save returns metadata so the WebView can reuse the submitted text.
- CodeMirror renders the visible area. Search reads bounded blocks of an immutable draft, yields between batches and checks for cancellation or a changed document and selection before applying edits. Dense matches share a change per block. Replace all produces a single undoable transaction. Query and replacement inputs accept up to 512 and 4,096 UTF-16 code units respectively.
- In large files, selecting repeated occurrences also yields between batches. Limit the resulting selection to 1,000 ranges. Replace all can update more than 1,000 matches because it groups changes without creating a cursor for every match.
- Prism runs in a short-lived worker after edits settle. Highlighting pauses above 204,800 UTF-16 code units (102,400 in lightweight mode), above 12,000 lines, or on a line of 4,096 code units or more. That check runs before the worker starts. The editor can resume coloring once the text fits and the user’s highlight preference is on.

## Startup and view lifetime

File status, commit history, file history and Stash compare images directly. The separate conflict read still runs when required. File history and Stash share one cancellable revision preview. Tree nodes allocate child maps only for directories. Ordinary file selection skips the list traversal needed for Shift ranges.

Pending index updates use path maps so each file appears only once on each side.
AI context selection retains at most 256 paths in display order and checks explicit selections
against current status, including omitted entries. Diff reads keep each file and its subtree
exclusion together within a 24 KiB argument budget. Selected descendants use separate reads.
All batches share the same retained evidence and summary limits.
The draft digest stops collecting once the distinct path limit is exceeded. Model menus reuse
options across stream updates. Operation summaries format only visible rows, up to 40 for status
and branches or 10 for history.

File history streams the pinned log up to the requested page plus one matching record, retaining
at most 101 entries and respecting the output budget. Deep pages revisit earlier records to keep
the rename chain. Reads are cancellable and use the existing deadline.

Closed Git pickers skip option construction. Project and select navigation update only the old and new active rows. Tooltip hit testing reads text only for clipped labels or candidate icon buttons.

MeiMei loads only the current locale’s phrase bank on demand. Download progress reuses the updater’s existing progress events and does not start a timer or reload the character. The AI dialog caches theme colors across stream frames. Agent discovery, context collection and
execution run on blocking workers. On macOS, repeated lookups reuse the login environment until
redetection, including known missing keys. The first stream chunk paints without a typing delay.
For short plain-text additions the first grapheme appears immediately, followed by at most four
frame-aligned updates. New text cancels the previous reveal. WebViews without grapheme segmentation
display the entire addition immediately. Result fades apply to the history container once and do
not replay on virtualized rows or when appending a code search page.
Successful conversation turns return the bounded display history with the reply, avoiding a second
disk read on the sending path. The activation glow and operation wash reuse a single translated layer. Only the masked frame animates its background position. An idle activation skips the layout read used to restart a running sweep. Native hide and focus loss pause recurring motion
and memory sampling. The waiting clock runs only while visible before the first text arrives.
Hidden or closed conversations coalesce incoming chunks without scheduling paint frames. The native
request may complete while the view is closed, and reopening uses its latest result.

The shell uses framework-free TypeScript and the OS WebView. React/React DOM/Zustand load on demand for the Git workspace or the enabled MeiMei footer companion. Production includes no bundled browser, Monaco, AI runtime, remote fonts, icon package, telemetry or hidden WebView. Development-only error reports require an explicitly configured `VITE_ERROR_BEACON`.

The optional [AI integration](ai.md) uses installed external CLI processes. With AI disabled, startup
and Git view loading stay within the existing budgets and perform no AI discovery or process work.
Protocol probes only run for installed commands. A successful check is reused for the same
executable path, modification time and size until redetection. Pi and ZCode use short-lived
stdio processes with the existing cancellation, response limits and worktree queue.

Load the operations panel on demand. Keep only the current plan of up to six steps. Each approval checks at most 256 working files and 32 MiB locally. The planning request carries a bounded path summary. Task selectors share Agent catalogs and request additional catalogs only on expansion.
With AI enabled, load UI and adapters on demand, use bounded event-driven context collection,
cancel superseded draft tasks, enforce project ownership and global concurrency/queue limits,
and release inactive views and owned processes. Measure the enabled/disabled application bundle,
startup, active tasks, project switches, cancellation and post-close resource usage on both platforms,
including Agent children in process-tree observations. Catalog discovery uses bounded metadata responses, finite timeouts, in-flight deduplication and a five-minute cache. AI preflight returns fingerprint and size metadata; the native snapshot stays native until a model request. Current product budget limits remain in
`app.config.json`.

Standalone branch comparison resolves both commit IDs and checks changed names before reading
patches. Identical tips or trees return a local result without starting an Agent. Other comparisons
include a one-line context diff and up to 24 recent unique commit subjects. The working tree and
unrelated history stay out of this request.

AI multiselection reads the shared Git status once and captures bounded diff text while hashing the
complete diff stream with a fixed 8 KiB buffer. Stable native chat sessions reuse identical project
snapshots; fresh task requests omit unrelated conversation history. Recovery and compacted context
use bounded local excerpts, with no extra model call for compaction. Behavior feedback is bounded to
24 records per worktree and roughly 4 KiB per prompt, and persisted independently of successful
Git/editor operations. Failed automatic commit requests cool down for one minute on the same input;
manual generation can retry immediately. The completed transcript is memoized while streamed
response text refreshes on animation frames. Model redetection invalidates earlier in-flight catalog
cache writes.

Up to three AI tasks can run across worktrees. A worktree serializes its own history operations,
including across windows. Preflight snapshots are scoped to the window, worktree, request, scope
and fingerprint. A bounded cancellation record covers the gap between preflight and execution.
Cancellation wakes blocked pipe workers before joining them. A draft that reuses a suggestion releases its unused preflight snapshot. Partial staging skips
the working-file digest and uses the staged snapshot. A blocked draft retries on release,
without polling, and reuses an unchanged draft after a chat.

Pre-commit review requests a short conclusion and grade for low-impact edits. Deeper checks target
meaningful behavior changes. Conflict resolution checks interactions where relevant. These are
prompt instructions within the existing bounded snapshot and single request.

Automatic AI discovery and commit suggestions require the active, focused, visible window.
Visibility changes cancel delayed drafts and in-flight automatic AI requests; restored focus
revalidates cached suggestions against the current change fingerprint. Native hide/minimize
events participate even when the WebView does not report a visibility change. Explicit
foreground AI tasks keep the necessary current worktree view alive during temporary window
hiding and release it on completion. Scheduled Git refreshes and passive reference/configuration
events share foreground eligibility, with pending passive refreshes coalesced on reactivation.
Project switches and tab closure still dispose inactive views.

The shared UI palette registry is shared by the shell and Git domain. The two default palettes are available
for startup; the other nineteen local JSON palettes load only when selected. The first-paint script
restores bounded local appearance data and sets the actual palette ID and light/dark scheme. Git lane
colors are generated by the lazy Git domain when its graph mounts, before the first graph paint; the
shell startup bundle carries only general UI palette variables. This introduces no startup network
request, polling or background theme service.

`public/theme-boot.js` stays readable and is still loaded synchronously from the document head. The
desktop build minifies only its emitted copy before measuring budgets, preserving first-paint ordering
while counting the bytes actually shipped.

Welcome and settings do not instantiate Git pages. The settings renderer and its component CSS also load only when Settings is opened. The active repository mounts one Git view. Switching tab/page or returning to welcome cancels obsolete reads and discards graph/diff/file state; inactive tabs retain compact repository/view metadata. Browser module code may remain in its module cache, while application-owned heavy state becomes unreachable. JavaScript/OS garbage collection timing is not a promise of immediate RSS reduction.

Git history is paged with a retained-page ceiling, and changed-file/diff/process output uses bounded limits from the migrated native feature. Writes serialize and validate arguments. Large requests expose truncation or pagination instead of silently retaining unlimited output. Git children are cancelled or waited when abandoned. No idle status polling, permanent watcher or background worker is introduced. The explicit active-project refresh option defaults on. A completion-scheduled timeout runs every 5–3600 seconds only while the active view is visible/focused and Git is idle; disposal cancels it.

The optional macOS menu bar uses one native status item. It is absent while disabled and adds
no polling, webview, background service or Git reads. Native project submenus are bounded by
the existing workspace limits and rebuilt only when their shared ordered projects or localized
labels change. Icon changes replace only the current 36 × 36 icon using system template tinting. The selected
PNG is decoded on demand using the PNG crate already used by the native tray implementation.
Windows does not enable the native tray feature.

Resize observers retain only the latest measurement for each observed target and publish once per
observer on the next animation frame. Disconnecting cancels pending work. Initial placement stays
synchronous. The history header uses delivered border-box widths, including fractional values,
without measuring cells again during resize. Lists, diff panes, popups and MeiMei use the same
scheduling rule. MeiMei uses a single Web Animation for footer travel. Hop keyframes are computed
once per movement. Interruptions sample the current transform and opacity once before replacing
the animation. Pointer presses hold a moving target during click recognition. No per-frame React
state updates or layout reads are needed for footer travel.

## Directory removal

Only explicit removal requests inspect the index for local files. Stream NUL-delimited records,
collapse untracked directories, stop on the first unsafe entry and retain only gitlinks and the
paths and IDs needed for files skipped by status. The structured output budget bounds retained
data across nested directories. A single read deadline limits traversal. Compare skipped files in
a batch without updating the index. Subtree history discovery shares one cancellable index scan
across all candidate directories and can stop as soon as every candidate is found.

## History graph drawing

Only submitting a code query, retrying or manually changing pages starts a code scan. Typing,
normal search and background refresh never start one. Git can inspect extensive history for a rare
match. Skip earlier matches in the stream and stop after one lookahead match. Omit the full count,
layout seed, patch output, external diff and text conversion. Detect exact renames only.

Keep the displayed rows visible while a replacement loads. Code results have their own three-page
budget of up to 10 matches per page, separate from the regular history pages. Input, pattern mode,
filter or repository changes invalidate pending reads. Cancel and disposal release the pending job.
Release the five most recent code queries with the view.

Cancellation may arrive before an asynchronous Git read registers. Keep at most 128 such UUIDs
across windows, keyed by window and request. Consume them on registration and prune expired
entries on access after the read timeout, without a background timer.

Read-only comparisons combine paths and line counts in one `git diff --raw --numstat` traversal per
page. Tracked output and untracked names share a 2 MiB budget. Each page returns up to 100 paths.
Paging checks a fingerprint of the resolved endpoints and listing. Changing modes or endpoints,
swapping or refreshing resets the cursor. Only the selected file requests a text or image preview.
Sidebar tracking reads wait for deliberate hover or activation and use 50-row pages.
Closing a preview cancels its outstanding read.

Merge estimates run only while an explicit Merge dialog needs them. Local Git reads share a
six-second budget and check the two committed tips without fetching missing objects. When a merge
calculation is necessary, Git writes temporary objects to an isolated directory and reads existing
objects from the repository. Keep only the conflict count
and first 20 paths for display. Cancel obsolete reads on close, target change or app exit. Dispose
temporary objects after the job, including failure and cancellation. On startup, collect leftovers
from an interrupted run before windows can create new previews and remove them off the UI thread.

Deduplicate working changes by path in one ordered pass, retaining the first status entry.
Build the ref-name search index only for nonempty searches. Skip the layout seed walk when even
parentless SHA-1 entries exceed the byte budget. Still charge actual object IDs and parents.

Regular history holds up to three graph pages, totaling 600 rows in normal mode or 300 in lightweight mode. Visible layout and path generation materialize only those resident rows and their actual edges. Geometry is memoized for the resident row set and stored by source row; scroll updates flatten only the viewport range plus one boundary row at each edge, and render nodes only for virtual rows. The one working-tree-to-HEAD connector is checked separately when it crosses the viewport. After the initial O(rows + edges) geometry pass, path selection scales with visible paths rather than every path in the retained pages.

When a requested middle page needs its original lane positions, native Git reads only the preceding
SHA/parent pairs from the same query, up to 10,000 commits and one quarter of that query's output
budget. The frontend replays seed and preceding-page prefixes with the same lane transitions, retaining
only lane/color state and truncation without materializing drawable rows or through-edges. It releases
the seed after laying out the target page. If either bound is exceeded, the page uses the existing continuation boundary instead of
loading or retaining the full history.

When building row buckets, scan each bundle for its shared bend profile and match adjacent left-moving tracks by lane and color. Temporary seam sets and transfer profiles cover only resident rows, with at most 64 lanes each. Confirmed incoming and compaction groups use a common half-row interval, short quadratic shoulders and straight spans by default. Contiguous equal-shift groups with clear corridors can use a shared short cubic after the mathematical spacing check. These decisions scan bounded row edges and allocate no retained cache. Separate isolated and paired geometries use the existing corridor and clearance checks in [the graph specification](git-graph.md). All shoulders, curves and vertical tails are sections of the same SVG path. No lookup scans the full history on scroll. Slight colored-stroke overlap is permitted while preserving the original order of surviving tracks and real endpoints. Local lane reuse preserves the Git date-order contract.

The shared graph limits cap active lanes and parent edges per commit at 64. Native parsing retains at most
64 KiB of the raw parent field and drains the rest; the frontend keeps only bounded resident pages and
does not redirect omitted ancestry through an occupied lane. Lane exhaustion omits the unrepresentable
node/edges, parent overflow omits only excess parents, and both publish one localized truncated-graph
status. This keeps parsing and layout bounded while preserving every visible edge with its exact parent
SHA. A 1000-row synthetic viewport regression checks row-bucket path selection; it is not a platform
paint-time measurement.

Manual Refresh runs local status and ref reads in parallel. Requests during those reads queue
a final reread and share a single optional Fetch All. Both this Fetch phase and standalone Fetch
stay busy until the remote ref snapshot is refreshed. They skip the unrelated working-tree status
read and avoid an early history load. Pull refreshes status and refs
concurrently. Requested history refreshes wait for those snapshots, avoiding an early graph request
against stale refs followed by a second request against fresh refs. A changed branch snapshot already
requests that refresh; unchanged refs use one fallback so tag-only Fetch changes remain visible.

## Shell resources

Error records append under the existing write lock. Rotation reads just the tail that can fit in
the 2 MiB log, discarding a partial first record. Push target options are built on demand.
Submodule and subtree lists each read paths, URLs and branches in one bounded configuration
snapshot, with up to 64 distinct paths. Task output batches invalid UTF-8 without splitting
valid multibyte sequences across events.

Commit preflight ends after one recursive status read when there are no submodules.
The two lists of submodule status and paths each have a 64 KiB limit. The path list uses NUL
delimiters. Sequential status probes stop reading each module after the first change byte.
Enumeration and probes share one read deadline. An unreadable module cannot pass as clean.

- Each window owns its native event subscriptions. Closing a window or command history dialog stops further registration and reads. Late subscriptions detach once, including when native cleanup rejects after teardown. A failed shell subscription can be retried independently. Updater setup rolls back partial subscriptions before a retry and releases a late ownership claim.
- Official window/updater bridges load on demand. Updates register only when configured for releases; the automatic-check preference defaults on. One webview owns update checks and the single package resource per app process; the five-minute automatic-check cooldown is shared by every window. Checks run asynchronously on each enabled launch and when the global Settings page opens, with no recurring polling timer. Update state refreshes the footer and About page without rebuilding the active repository view or settings form.
- Update checks have a 15-second deadline; explicit downloads override it with five minutes. Download
  feedback coalesces repeated values and throttles intermediate changes to 100 ms, preserving completion.
  Progress messages reuse the stored release notes in both directions. Shared notes are serialized once per result and bounded to 128 KiB of UTF-8 JSON.
  Disposal releases the updater resource and ignores late feedback without introducing a polling timer.
  Installation waits for all registered windows' settings writes, native calls, Git mutations and Actions
  trigger work. Pending confirmations or dialogs cancel the barrier and retain the verified package for
  retry. Windows updater staging is disk data; a background worker sweeps stale matching directories
  shortly after startup and once more after 15 minutes, with no startup wait or recurring scan.
- Preferences are capped by `preferences.maxBytes` (128 KiB). Native writes serialize and atomically replace flushed temporary files.
- The macOS Dock Recent menu is assembled from the existing bounded workspace preference file and retains only ten native rows. It synchronizes on startup, persisted recent-list changes and foreground entry; it creates no timer, watcher, full repository renderer or polling task. Item actions route to an existing repository window or create one only when needed.
- Native dialogs open on request. Settings HTTPS import reuses the updater TLS stack and reads timed, bounded JSON.
- Closing the last window ends the app. No invisible tray service remains.
- UI text uses installed/system families. Five optional code/diff font families use eight local files
  declared with `font-display: swap`; CSS requests a face when used. Consolas/system require no packaged
  font. These binary font assets are separate from the JS/CSS gzip gates and must be included when
  reporting the full desktop package size. Their licenses ship locally. SVG icons are authored locally.
- Release builds use size optimization, thin LTO and stripped symbols; `.cargo/config.toml` bounds compiler jobs.

## Website isolation

Website CSS, screenshots, downloadable packages and docs never enter the desktop frontend. Screenshot wall animation exists only for configured actual captures and runs while visible/unattended. Hover, keyboard focus, hidden/offscreen state, detail mode and reduced motion pause it. Observers and CSS transforms replace frame timers. GitHub Stars refreshes on foreground events with bounded requests and one-minute deduplication; no idle polling is added.

## Measurements

Measure release artifact budgets on production builds, not Vite/HMR/debug binaries. When diagnosing a user's Dev slowdown, reproduce with source Dev and report that environment separately from packaged startup. Include native process and OS WebView helpers when reporting app memory; native RSS alone does not include the WebView. Record baseline, active-repository and post-close states with the platform and data size. Compressed bundle bytes do not determine GPU/WebView allocations. Do not reuse reference-project measurements as GitGT results. For Windows source-Dev diagnosis, follow the [Windows performance checklist](windows-performance-checklist.md), which separates Git, input, paint, automation-capture and host-load timings and keeps Git mutations in isolated repositories.

Build caches are local optimization only. The product never depends on another checkout, machine-specific path or symlinked node_modules. Source native portability does not prove corresponding OS installer/update acceptance.

Select rendering and its CSS load only for pages/dialogs that contain a select. A cancelled page does
not attach late controls or restore stale focus. Popup observers exist only while menus are open;
there is no placement polling. Branch search renders at most 200 matches and recent groups at most ten.

Explicit Hide retains the user's existing windows and process without creating an auxiliary WebView
or service. Active-project refresh pauses while unfocused; reopening restores the window that invoked
Hide. Closing the final window or restarting still ends the process.

The optional footer measurement reports native-process RSS in MB, explicitly excluding OS WebView helper
processes. It reads on visible startup and every 30 seconds while visible and focused, pauses hidden or unfocused, and
releases its timer on disposal. Double-click or Enter/Space on the readout requests an immediate sample;
the existing foreground and in-flight guards apply, and a completed sample reuses the same single
30-second timer. Branch-only refresh remains limited to the active visible/focused project.

Workspace operations reuse the application title bar. Dialog feedback uses the dialog’s own header.
Neither adds a second overlay. Ordinary notices expire after four seconds. Loading follows its task,
stops animating on completion and respects reduced motion. Dispose timers and action handlers with
their owner.

The local Material icon atlas mounts only symbols referenced by currently mounted virtualized file rows.
Reference counts release unused types after scrolling, view changes and unmount; an empty view retains
no SVG symbols instead of all 211. Atlas source data stays in the lazy Git domain and has no background
loader or polling. Native footer RSS and WebView memory are separate measurements; historical snapshots
alone cannot attribute a 10–15 MiB difference to the icon atlas.

Conflict text is capped at 1 MiB and 8,000 lines per selected file (512 KiB and 4,000 lines in
light mode). The reader checks length before allocation, caps the read if the file grows and checks the
line count before parsing blocks. Ordinary patch reads keep their existing limits. Focused conflict
preview folds distant context while keeping the full bounded text available on demand.

Reset confirmation streams full Git output into a SHA-256 digest using an 8-KiB buffer. Its byte count
is not a preview/history limit. Structured outputs keep their bounded parsing cap, while successful
mutation logs drain to a sink after 64 KiB rather than throwing after Git already performed a write.

The requested footer memory heartbeat uses only a small CSS transform: two subtle pulses every four
seconds, followed by a pause. The numeric text is 1px smaller than the system label, uses tabular
digits and reserves padding for the right-anchored scale. It is independent of the 30-second foreground RSS sampling interval and does not use a
JavaScript frame loop or force a permanent compositor layer. Visibility uses the existing lifecycle
listener; hidden/unmounted views and system/application reduced motion stop the effect.

The icon vocabulary is now a compact suffix map: special filenames and named-folder overrides are
removed, and only common code/config/text/image/archive types plus generic folders remain. Identical
suffixes always resolve identically. Unreferenced symbols are removed from the bundled source atlas.
Unknown types use a neutral foreground/background mix, independent of a palette's accent-colored muted text.

Footer RSS now samples every 30 seconds only for the visible, focused application. Blur/hide cancels
the timeout and pauses the CSS heartbeat. Focus or interaction resumes sampling when due; repeated
interactions never overlap a pending native read. The completion-scheduled single timeout and all
listeners are released on disposal; failed samples are throttled and browser preview does not poll.
Source-tag caches store only Git references and share content-addressed objects; graph results keep
the existing bounded page/reference budgets, prioritizing local branch decorations.

Frontend product imports use named JSON fields; native-only window/update/budget metadata is tree-shaken out of the desktop startup bundle. Signing key injection must not enlarge the startup assets.

Git language catalogs are complete per-locale modules. Only English and the effective Git locale load in the active renderer. Git may follow the application or use its own saved selection; changing it does not load every catalog. The removed eager extras table no longer allocates every language at Git mount.

## Bounded lists and hidden-view tombstones

Local branch/stash sidebars, nested modules, stash files and tag lists mount only their fixed-height
viewport plus overscan. Scroll updates happen on row boundaries; keyboard navigation can reach
unmounted rows and shrinking lists clamp their visible range. Unchanged status/ref snapshots keep
their references instead of rebuilding file trees at every scheduled refresh.

Native window visibility events are scoped to their owning window. An explicit application hide
reaches all windows. The first focus after that hide also restores visible, unminimized siblings.
A focused WebView reporting hidden waits for a native check before releasing its editor.
On mount, focus or input the same check can restore a suspended view. It requires a visible,
focused, unminimized native window and coalesces simultaneous requests.
A later blur, visibility change or disposal invalidates the check. No timer runs, and this
recovery does not authorize scheduled refresh or automatic AI requests.

A hidden/minimized Git view unmounts and releases statuses, references, patches, images and listeners.
Each mount owns exactly one native visibility subscription. Showing it rereads actual Git data and
restores bounded navigation, scroll positions, commit draft and small file selections. Active writes,
index mutations, open dialogs, selected patch rows, one-shot force-push intent or oversized drafts/
selections defer automatic reclamation so user work is preserved. Normal tab disposal retains bounded
navigation and cancels only read jobs; already-started writes complete under existing native locks.

Resident status/branch reads use optional authorized request IDs and share the existing read-job cap.
Closing/suspending a view cancels those processes and rejects late results, including A→B→A switches.
The IPC names/result fields and 2-MiB structured limit remain unchanged; mutation/preflight reads without
IDs are not cancelled by view reclamation. Process cancellation reaps child groups and drains pipes.

Resource limits, virtualized lists and inactive-view reclamation are managed automatically. The removed lightweight-mode control does not disable those protections; legacy preference data is retained without applying its extra half-sized limits.

Branch/tag selectors retain at most three pages, not an ever-growing DOM or ref array. Forward and
backward reads are serialized; obsolete roots/searches are cancelled and late replies ignored.
Branch highlighting uses ref identity, and virtual scrolling preserves the visible row across
eviction/prepending. Necessary operation snapshots remain intact and only their presentation
is incremental. Shared checkbox controls and clone-only styles load with their owning views.

Settings-only disabled-control and narrow-layout styles also load with Settings. Browser/first-paint
storage uses a short, separate development namespace, keeping isolated development startup resources
within the same approved startup budget without changing Tauri's OS data identity.

A code review also aligned the regular Unix Git runner with the streaming runner: once the Git
parent exits, its owned process group is reaped before joining output readers. A helper retaining
inherited stdout/stderr can no longer keep those threads blocked. Regression uses an isolated Git
alias that starts a background helper and proves successful output is retained without waiting for
the helper's sleep. Windows process-tree termination still requires actual target-OS acceptance.

## Windows review and navigation

The streaming Git runner no longer starts taskkill after an already-exited Windows child.
Cancellation, timeout and early-stop still terminate live process trees; Unix helper cleanup remains.
History queries read remote names without spawning get-url for every source. A jump to an exact SHA
in the current fully loaded query scrolls resident rows directly; changed queries and nonresident
commits keep cancellable native location and the same filter fallback. The short bounded presentation handoff below is independent of authoritative Git reads. The source review also identified redundant Git process launches.

The Windows source Dev session measured ordinary Git process startup at about 100 ms (`git --version`
median, three runs). On a 35-commit repository with 12 working changes, the exact porcelain status
command took 240–372 ms across five direct runs. GUI activation also showed the optional background
Fetch setting the app-wide busy state: toolbar actions were disabled until the remote request ended.
That request now stays quiet without locking the workspace; explicit Fetch keeps its progress state.
Identity loading batches name/email by local, global and effective config scope (six Git launches to
three), and attached branch loading takes its current name from the already-read ref snapshot (two
launches to one). Detached and unborn repositories retain the `rev-parse` fallback. These measurements
are Windows-specific and do not establish macOS behavior or platform parity.

On the user's ds-web history workspace (about 32k reachable commits; no writes during these selection and size-query measurements), a cold selected-row preview
measured 118 ms for the changed-file query, 341 ms median for two sequential cat-file size checks,
and 134 ms median for the patch query. The row-selection input returned in about 121 ms while the
native reads were still pending, so this wait was Git child-process startup rather than a blocked
WebView. The size guard now checks the selected blob and parent with one NUL-delimited cat-file batch
process; a five-run direct measurement was 196.5 ms median, about 145 ms less than the previous pair.
Git versions without -Z retain the prior per-object path. These command timings isolate subprocess
work; they are not frame or total interaction benchmarks.

The Actions runner also skips Windows tree termination after a confirmed normal exit. Explicit
stop still terminates a running script, and Unix descendant cleanup remains unchanged.

Windows Git/read-job cancellation rechecks the owned child handle before asking `taskkill` to terminate
its tree, and discards the helper's standard streams. Normal exit racing with cancellation no longer
starts a redundant process or writes PID-not-found noise into the Dev terminal; live children still
receive explicit tree termination.

## macOS source Dev follow-up — 2026-12-10

The running GitGT Dev package was built from this working tree. The host was macOS 15.7.9 on Apple M4
with 16 GiB RAM, Git 2.50.1, Node 22.22.2 and the project-pinned pnpm 10.20.0. The visible history page
contained 200 rows. The large local repository used for read-only checks had 30,536 reachable commits
and 7,510 refs; no user repository writes were made.

Three sequential direct Git runs, with command output discarded, measured process startup below 10 ms.
Working-tree status took 70–90 ms (70 ms warm median). Full ref enumeration took 250 ms cold and 50 ms
warm. The first 200-row history query took 300 ms cold and 40 ms warm. A temporary local bare-remote
fixture with 2,002 remote refs measured 531 ms for the initial Fetch, then 116–122 ms for unchanged
Fetches; enumerating those remote refs took 31–35 ms. The fixture was automatically removed after the
run. These local timings exclude Internet, authentication and remote-server delays; they are not
end-to-end Fetch or UI paint timings.

During a 30-second idle sample, the GitGT native process used 75.5→75.1 MiB RSS, WebKit WebContent
54.3→50.9 MiB, WebKit GPU 37.3→36.8 MiB and WebKit Networking 9.3→9.3 MiB. Combined RSS decreased
176.4→172.1 MiB and each process reported 0.0% CPU at both samples. System-wide memory pressure showed
48% free; one `top` sample showed 68% CPU idle. This short sample does not rule out longer-term growth.

Source-level behavior already keeps explicit Fetch busy until the remote refs are refreshed while
skipping the unrelated working-tree status read. The measurements did not identify local status, refs
enumeration or a warm history page as the Fetch/loading bottleneck, so their completion state was not
shortened and no stale snapshot is shown early. Frame time and input-to-first-paint were not measured;
GUI automation and screen capture durations are not substitutes for those measurements.

## History navigation and tab-return cost

No-search history location streams SHA-only revisions in the same Git date order and filters;
page reads let Git skip old revisions before formatting commit metadata. Locate and page share
their initial ref snapshot; the final ref/source digest still rejects concurrent changes. Search
keeps its complete metadata/body/tag matching. Source names travel with each graph page, avoiding
separate URL lookups. Early-stop rechecks child exit before Windows process-tree termination.

Resident jumps cancel unrelated pending page reads and scroll immediately. Conditional all-scope
fallback reuses its located page. Manual filter edits cancel old jump intent. Tab return retains
only viewport page offset, anchor SHA and pixel remainder, reads that page fresh and locates the
anchor only if it moved. Close/reclaim releases full pages. Already-granted canonical tabs avoid
redundant native open, and post-save navigation does not mount the same activation twice. The first
branch snapshot does not restart an independently fresh graph; later changed refs/tag-only fetches
still invalidate it. Existing page/ref/process ceilings, cancellations and Git writes remain intact.

History paging is bidirectional inside the same bounded page window. Reaching the top of a loaded
noninitial range requests the previous page, prepends it and offsets scroll position by the inserted
rows so the current commit remains visually anchored. The synchronous in-flight guard and query
generation also serialize and cancel backward reads; trimming drops pages from the far edge. Return
to top fetches offset zero with the active query instead of loading intervening pages, then uses the
existing native smooth scroll (instant under reduced motion). Fresh repository status follows the
current HEAD when its branch, SHA or upstream ahead/behind counts change; it does not depend on a
hard-coded operation list. The store retains per-root status and one follow target, with obsolete reads
cancelled as usual.

The regular history footer's bottom action runs a count-only pass for the active scope, sort and search, then
reads only the final page under that ref snapshot and sets the viewport to its scrollable end. It does
not fetch or retain intervening pages. Counting still scans the matching history, so read time scales
with the number of matching revisions while retained graph data stays within the single-page budget.

Branchless non-HEAD history rows do not mount decoration measuring controls. Empty badge sets skip canvases/observers; unchanged source/ref arrays retain identity. Width checks cache repeated strings only within the measurement, immediately choose the minimum legal labels when even those cannot fit, and avoid redundant layout-state updates. No permanent measurement cache is added. Sidebar virtual lists share one outer scroll viewport and dispose their scroll/resize listeners on unmount. Batch tab closing persists once and avoids intermediate repository mounts.

Tab/group drop placement loads on the explicit drop action; native drag ghosts and placeholders stay synchronous. The shared drop calculation excludes the moved item before choosing its successor, uses the target half for before/after insertion, and preserves pinned strips. Dense reference overflow measures only visible rows, keeps separate branch/tag counters, and uses the existing bounded/virtualized context menu for omitted names. No background listener or polling is added.

Explicit history jumps use native smooth scrolling with no JavaScript frame loop. Virtualization updates at row boundaries while retaining the actual pixel remainder in compact navigation state. Programmatic scroll does not request more pages; wheel/pointer/touch/keyboard interaction restores ordinary paging. Native reduced-motion detection is read only on the explicit action, with no new preference/visibility listener. Page restoration remains instant and nonresident location reads only its destination page. History paging applies the row offset after the new page is mounted. History and status file lists use the same pixel height for rendered rows and virtual offsets, and reconcile the actual scroll position before paint on restoration or size changes.

In regular history, a downward wheel action at the bottom of the loaded page can request the next page even when the viewport is already clamped. A synchronous in-flight guard serializes append reads, including multiple scroll events before React renders the loading state; cancelled generations cannot clear the newer read's guard.

Interactive reference hover content reuses the single delegated tooltip layer, with one delayed-close timer only while leaving it. No row listener, polling or background view is introduced. Long content scrolls within the viewport-bound popup; explicit dismissal/disposal removes the node and all pending timers.

Reset All on an attached branch resolves symbolic HEAD directly instead of listing every local branch. Detached state uses bounded operation metadata/reflog and branch inventory only on explicit preflight. Project folder/terminal/copy menu tools load with the menu and do not mount another Git renderer.

Status, branch, identity and project-preference reads use per-repository lifecycle tokens. Disposing one
repository cannot invalidate another repository's read; reopening the same root cannot revive an old
reply. Status/branch forced refreshes coalesce behind the pending read and await its fresh successor.
Superseded snapshots do not publish or bump the graph. Each root retains at most one queued reread
flag per read type, removed on completion/disposal; this adds no cache, timer or idle work.

Tab releases deduplicate only the same root's in-flight native close. Reopening that root waits for
release before acquiring its grant; other tab selections remain immediate. Bulk-close completion
checks the open-request generation and disposal before restoring selection or saving, so a newer
selection cannot be replaced by a late close. Close promises are removed on settlement.

Confirmed Reset All with ordinary untracked removal skips the target-tree collision inventory needed
only by the keep-untracked variant. It drains mutation output under the existing cap, preserves
ignored/nested files and confirmed completed commits, and avoids switching an already attached target.

Filter replacement retains the last valid graph until a current-generation page arrives, avoiding
empty redraws. Search edits only rebuild lane layout when search presence changes or valid data
arrives; pure SVG graph nodes memoize stable row inputs. Snapshot races retry once with the visible
anchor, then defer a busy-operation retry until completion. Persistent failures remain visible.
Checkout follow uses resident rows when possible and otherwise cancellable location reads; no new
background polling or enlarged cache is introduced. Windows GUI latency still needs target profiling.

Retained-history regression compares the currently mounted virtual rows while the replacement query
is explicitly pending. It does not assume that the first commit is mounted at every scroll position;
viewport-dependent tests must exercise the visible range on every platform.

Operation-message provenance retains at most the same bounded draft string while a view is open or
tombstoned. It introduces no timer, native request, listener or history/diff cache.

Update download progress reuses existing About/footer controls under the updater's 100-ms feedback
throttle. Chunk notifications do not remount Git or rebuild the version button and its listeners.
Page navigation restores the last progress from the single update controller, without another
download, check, polling timer or retained view. Disposal prevents late progress painting.

## Recent-tab handoff and unchanged layout

At most two recent inactive graph pages share one quarter of the existing graph-output allowance
(256 KiB normally, 128 KiB under the legacy light profile). Oversized pages are skipped. Access expires
entries after 30 seconds without a timer; restoration consumes an entry once, close and memory reclaim
remove it. No diff, image, file list or native process is retained. This is immediate presentation only:
remount still reads authoritative Git data and every mutation keeps its native guards.

When a replacement page has the same commit sequence/content, the renderer reuses that sequence and
lane layout. Ref arrays with equal names/kinds/object IDs retain identity. This avoids repainting the
whole SVG on filter/metadata updates that do not change the actual graph. The initial HEAD and branch
probe uses one Git process, retaining unborn fallback and the final concurrent-ref digest. Related
remote roots use bounded stdin rather than a potentially oversized Windows command line. Normal
Windows read completion still avoids taskkill; cancellation/timeout keep process-tree cleanup.
These are source-level reductions in redundant work, not measured Windows GUI latency or a leak guarantee.

Appearance control bindings and group editor forms load with their existing on-demand surfaces. Optional font declarations load only when a packaged family is selected; fonts and licenses remain in the local deliverable. No visible functionality is removed to meet the unchanged startup budget.

Sidebar navigation first previews a ref only when its exact full SHA already exists in the currently
rendered query. It then resolves the branch tip natively and follows a changed result; previews never
change filters, HEAD or Git state. Confirmed resident checkout targets can scroll during an epoch
refresh, with a cancellable background revalidation around the target. Tracking counts participate
in ref-array equality, so layout reuse never suppresses an ahead/behind change.

Logical-tab folder/terminal authorization does not mount a renderer or spawn Git. Reference navigation adds only one small intent record per open root and clears it on completion, manual override and close. Filter changes locate a retained anchor with the existing cancellable bounded request; they do not increase page budgets or add polling.

Scan-table CSS and its separate per-language catalog load with the scanner rather than the initial shell; selections keep the existing recent-record limit. Confirmation writes once and creates no Git renderer or background process.

Open title menus keep one disposable state listener per menu and update only disabled properties. Reference fallback probes are bounded, cancellable and applied only after locating a page; known branch jumps never probe tag visibility. Filter positioning uses the existing layout effect/native scrolling after virtual-content height changes, avoiding old-height clamping. Scan selection uses one local form listener and excludes known projects without further native reads.

## Per-project Git command history

Silent streaming Git reads skip the 12 KiB history capture buffer. Recorded reads capture a bounded prefix in the stdout thread. The cache publishes a shared snapshot to the bounded writer queue before releasing its lock. The worker serializes outside both locks. A queued or in-flight snapshot takes precedence over disk after eviction. Normal application exit waits up to one second for pending history writes.

Command history is read only when its dialog opens and is isolated by the authorized repository root. It keeps at most 99 user-initiated operation records per repository, sorted newest first; silent status, graph, reference and configuration reads are excluded, as is scheduled background fetch. The UI expands only the newest record on open. Its default checked mode allows multiple open rows, with a dropdown for single-row or all-row expansion. A copied record includes its timestamp, operation, command, output streams and result. Routine sync, ordinary changes and destructive/history-rewriting operations use distinct theme-aware operation hues; success, failure, cancellation, abort and other outcomes have separate status colors. The shared record header and bounded transcript renderer present matching command metadata and output in history and error details. Each command and each output stream has a byte cap, the on-disk JSON read is capped, and the in-memory LRU keeps a bounded number of projects. A single condition-variable writer coalesces pending snapshots per project and performs atomic writes off the Git command path. Starting a command persists a bounded running row; completion replaces it, and the next read marks a leftover running row as interrupted. The history view subscribes only while mounted and ignores events for other repository roots.

## Review, recovery and remote selection

The comparison dialog requests file pages with `skipCounts`. Once the endpoints are pinned,
previews can load while a separate cancellable read runs `git rev-list --left-right --count`.
Identical IDs resolve locally. For one-way containment the ancestor is already known.
When both sides have unique commits, history checks `git merge-base --all` even in **Compare tips**.
**Branch review** separately requires a unique base for its file diff. Working trees skip history.

Keep only the last completed history summary per dialog, keyed by repository and both original
commit IDs. Reuse it across file pages and reverse the counts on swap. A changed review base
prevents reuse. Refresh clears the summary. Unique commit lists load one page of up to 50 on demand.
Cancel obsolete reads on source changes and close, and discard late results.

Comparison and recovery share the virtualized Blame view. Only opening Blame for a text file
requests attribution, one side at a time. Changing the side or file or leaving the view cancels
the old read. Reuse the 1 MiB file and 2 MiB Git output limits, showing up to 3,000 lines or
1,500 in lightweight mode. Images and binary files skip attribution.

Recovery loads a 50-record page and debounces the selected commit preview. Closing a dialog,
changing sources or leaving the remote settings section cancels obsolete reads. Hidden draft
controls can still participate in Save. Inactive reads drop their results.

The graph and remote settings list use names without resolving every URL. Details and tracking
branches load for the selected remote. Push addresses are resolved for explicit branch or tag pushes and first-push
planning. Lists use the existing ref, output and virtual row limits. Remote probes run on demand.
No polling, background index, new runtime dependency or extra webview is required by these features.
Compressed asset budgets measure delivery size. They do not measure process memory or input latency.

The comparison diagram draws solid lines on a canvas from the resolved history. It paints on
mount and redraws for relationship, mode, size, pixel ratio or palette changes. It caps the pixel
ratio at 3, releases observers and listeners on unmount and needs no polling or extra Git reads.

Ignoring whitespace reruns the selected text patch only.
Tag listing and sync use object IDs without loading tag messages. Upstream selection uses local
refs and configuration. Only an explicit refresh in the Push or Pull dialog initiates Fetch there.
A single cancellable ZIP export streams to disk under the operation timeout and 1 GiB compressed
output limit. No ZIP contents cross IPC or enter command history.

## Hosted repositories

Opening a group renders its home and visible tabs from saved names, paths and account metadata without a platform request. Text filtering and the title bar switcher use only visible projects in that group. The picker holds at most four pages of 50 records per list and per explicit search, independent of saved selections. Clear a search to reuse the loaded window. Forward navigation past a full window releases those rows. GitHub checks the authenticated profile on the first catalog request. On detection or paging, read successive pages serially while GitHub indicates a next page, stopping at the four-page window. Cancel on close. If a continuation fails, keep the results and retry from that page. Account discovery must not enumerate organizations or issue a request per repository. Only the GitHub organization filter reads memberships. Request just the organization chosen by the user and follow its own paged results. Do not scan repositories across all memberships. Opening Git authentication or Add remote group starts bounded, cancellable credential discovery and asynchronous SSH checks on already trusted official hosts. Skip unavailable hosts without blocking the saved credentials. Never poll for SSH identities or accept new host keys. Find repositories resolves the account with its first page, avoiding a separate enrollment request. Opening one tab mounts one repository view. The repository information dialog reuses that view’s metadata without a second fetch. Switching away releases it and cancels abandoned reads. There is no polling, background clone or persistent response cache. Account verification can reuse up to 16 short-lived fingerprints for 30 seconds on reads. Explicit tests and repository writes recheck credentials. Lists request 50 entries per page and JSON responses are bounded at 4 MiB. ZIP exports stream into a private temporary file at the chosen destination using the local export size limit. Local-copy checks batch the visible directory results. Inspect at most 164 known entries, reading only regular Git config files up to 64 KiB and comparing up to 64 same-origin remote paths per root. Verify linked worktrees with three regular pointer files of at most 8 KiB each. On explicit open, recheck the chosen path against current imports and remote configuration. Release stale results on tab changes. Never scan directories or launch Git for this lookup.

Visible repositories reuses at most two account directories per window for five minutes, up to 200 project identifiers and paths each plus access counts. Selections, lookup results and credentials are excluded. On token replacement or removal, release the matching directory and active repository view. Serialize reads of the same keychain entry and let callers cancel while waiting. Reopen after expiry to reload, with no background timer. The self-managed GitLab token route check reads only the host's help page without credentials or redirects, capped at 128 KiB and 1.8 seconds per explicit request.

Remote history retains up to 600 commits in normal mode or 300 in lightweight mode. Render the visible rows and overscan only. All branches reads up to one branch page and three distinct tips per step, then walks one unresolved parent per step. Retain bounded SHA bookmarks to revisit evicted pages and indicate when the traversal reaches the reference budget. Locating a tip outside the window reads just its bookmarked page. Changing density keeps the current position without a read. Single-branch paging is independent. Reversing the loaded window and filtering whitespace in fetched patches require no additional history or diff request. Remote tag display defaults to off. Load up to two tag pages per step within the graph reference budget. Do not advance that cursor on history scrolling or branch changes. Cancel abandoned reads and release the tag map when disabled.

Request line attribution for one selected revision and path on demand. Use a single provider snapshot, capped at 1 MiB of text and 3,000 displayed lines (1,500 in lightweight mode). Cancel abandoned reads and discard stale results. Reuse at most 64 KiB of inline GitHub issue descriptions per page. When all open GitHub issues fit on page one, filter that snapshot by the verified login without retaining another list. Load discussions for the selected issue in pages of ten. A denied GitHub Issue read for a confirmed public upstream may retry once anonymously.

## Text preview rendering

Word Diff runs only on rendered pairs of changed lines. Fall back to line marks beyond
4096 combined UTF-16 units, 192 tokens per side or 16384 alignment cells. Switching split
orientation measures the existing panes. The three-way comparison requests bounded stage
blobs only while active, cancels abandoned reads and virtualizes all three lists. It skips
anchor candidates repeated more than eight times in a side to bound alignment work.

Flow Diff virtualizes both code columns and draws visible ribbons only. The syntax button
is hidden by default. Manual activation schedules a one-shot module worker after 65 ms.
Only the worker loads Prism and the selected local grammar dependencies. Skip inputs over
200 Ki UTF-16 code units across both sides (100 Ki in light mode), lines over 4096 units,
or token output over 160 spans per line or 24000 total (12000 in light mode). Terminate
the worker on completion, error, cancellation or a two-second timeout. Only the active
preview retains offsets. Render visible rows as text, with no additional Git or HTTP reads.

The production build stores each locale as a delimiter-checked block in its own lazy chunk. Source-key translations reuse the existing key. Development and the website retain their normal dictionaries.

Branch organization reads bounded refs on demand and cancels the read on dismissal. Worktree cleanup checks the bounded registration list only on request. Discard confirmation streams selected files through a fixed 64 KiB buffer, with a 1 GiB aggregate limit and a read deadline per pass. Only the digest crosses IPC.
