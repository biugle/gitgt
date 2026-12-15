# Performance contract

All production budgets live in `app.config.json`; the limits are 39 KiB for initial JS/CSS, 512 KiB for total runtime JS/CSS and five direct runtime dependencies. Isolated development packages may use up to twice the startup JS/CSS budget; this exception is selected only by the development build profile and does not affect production checks. Production builds measure initial HTML-linked JS/CSS together and all emitted JS/CSS. Budget values are limits, not measured memory; the delivery record reports actual output sizes.

## Startup and view lifetime

The shell uses framework-free TypeScript and the OS WebView. React/React DOM/Zustand are isolated in the dynamically loaded Git domain. Production includes no bundled browser, Monaco/editor, AI runtime, remote fonts, icon package, telemetry or hidden WebView. Development-only error reports require an explicitly configured `VITE_ERROR_BEACON`.

the shared UI palette registry is shared by the shell and Git domain. The two default palettes are available
for startup; the other nineteen local JSON palettes load only when selected. The first-paint script
restores bounded local appearance data and sets the actual palette ID and light/dark scheme. It
introduces no startup network request, polling or background theme service.

Welcome and settings do not instantiate Git pages. The settings renderer and its component CSS also load only when Settings is opened. The active repository mounts one Git view. Switching tab/page or returning to welcome cancels obsolete reads and discards graph/diff/file state; inactive tabs retain compact repository/view metadata. Browser module code may remain in its module cache, while application-owned heavy state becomes unreachable. JavaScript/OS garbage collection timing is not a promise of immediate RSS reduction.

Git history is paged with a retained-page ceiling, and changed-file/diff/process output uses bounded limits from the migrated native feature. Writes serialize and validate arguments. Large requests expose truncation or pagination instead of silently retaining unlimited output. Git children are cancelled or waited when abandoned. No idle status polling, permanent watcher or background worker is introduced. The explicit active-project refresh option defaults on. A completion-scheduled timeout runs every 5–3600 seconds only while the active view is visible/focused and Git is idle; disposal cancels it.

## History graph drawing

History holds at most three graph pages at a time: 600 rows in normal mode or 300 in lightweight mode. Visible layout and path generation materialize only those resident rows and their actual edges. Geometry is memoized for the resident row set and stored by source row; scroll updates flatten only the viewport range plus one boundary row at each edge, and render nodes only for virtual rows. The one working-tree-to-HEAD connector is checked separately when it crosses the viewport. After the initial O(rows + edges) geometry pass, path selection scales with visible paths rather than every path in the retained pages.

When a requested middle page needs its original lane positions, native Git reads only the preceding
SHA/parent pairs from the same query, up to 10,000 commits and one quarter of that query's output
budget. The frontend replays seed and preceding-page prefixes with the same lane transitions, retaining
only lane/color state and truncation without materializing drawable rows or through-edges. It releases
the seed after laying out the target page. If either bound is exceeded, the page uses the existing continuation boundary instead of
loading or retaining the full history.

When building row buckets, scan each bundle for its cubic profile and match adjacent left-moving tracks by lane and color. Temporary seam sets and denser join profiles cover only resident rows, with at most 64 lanes each. Compact rounded shoulders are quadratic sections of the same SVG path, not extra DOM elements. No lookup scans the full history on scroll. It does not add lanes, edges or columns; when the current row cannot separate the paths, slight overlap is allowed. A global Sugiyama reordering pass is not used because commit rows must keep the current date order; local lane reuse and row-bounded curves preserve that contract.

The shared graph limits cap active lanes and parent edges per commit at 64. Native parsing retains at most
64 KiB of the raw parent field and drains the rest; the frontend keeps only bounded resident pages and
does not redirect omitted ancestry through an occupied lane. Lane exhaustion omits the unrepresentable
node/edges, parent overflow omits only excess parents, and both publish one localized truncated-graph
status. This keeps parsing and layout bounded while preserving every visible edge with its exact parent
SHA. A 1000-row synthetic viewport regression checks row-bucket path selection; it is not a platform
paint-time measurement.

Explicit Fetch keeps the busy state until the remote ref snapshot is refreshed. It skips the unrelated
working-tree status read and does not start an early history load. Pull refreshes status and refs
concurrently. Requested history refreshes wait for those snapshots, avoiding an early graph request
against stale refs followed by a second request against fresh refs. A changed branch snapshot already
requests that refresh; unchanged refs use one fallback so tag-only Fetch changes remain visible.

## Shell resources

- Official window/updater bridges load on demand. Updates register only when configured for releases; the automatic-check preference defaults on for configured releases and checks run at most once per startup/day, never on an interval.
- Update checks have a 15-second deadline; explicit downloads override it with five minutes. Download
  feedback coalesces repeated values and throttles intermediate changes to 100 ms, preserving completion.
  Disposal releases the updater resource and ignores late feedback without introducing a polling timer.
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
30-second timer. Operation feedback uses one temporary centered toast and no continuous animation after
completion. Branch-only refresh remains limited to the active visible/focused project.

The local Material icon atlas mounts only symbols referenced by currently mounted virtualized file rows.
Reference counts release unused types after scrolling, view changes and unmount; an empty view retains
no SVG symbols instead of all 211. Atlas source data stays in the lazy Git domain and has no background
loader or polling. Native footer RSS and WebView memory are separate measurements; historical snapshots
alone cannot attribute a 10–15 MiB difference to the icon atlas.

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

The history footer's bottom action runs a count-only pass for the active scope, sort and search, then
reads only the final page under that ref snapshot and sets the viewport to its scrollable end. It does
not fetch or retain intervening pages. Counting still scans the matching history, so read time scales
with the number of matching revisions while retained graph data stays within the single-page budget.

Branchless non-HEAD history rows do not mount decoration measuring controls. Empty badge sets skip canvases/observers; unchanged source/ref arrays retain identity. Width checks cache repeated strings only within the measurement, immediately choose the minimum legal labels when even those cannot fit, and avoid redundant layout-state updates. No permanent measurement cache is added. Sidebar virtual lists share one outer scroll viewport and dispose their scroll/resize listeners on unmount. Batch tab closing persists once and avoids intermediate repository mounts.

Tab/group drop placement loads on the explicit drop action; native drag ghosts and placeholders stay synchronous. The shared drop calculation excludes the moved item before choosing its successor, uses the target half for before/after insertion, and preserves pinned strips. Dense reference overflow measures only visible rows, keeps separate branch/tag counters, and uses the existing bounded/virtualized context menu for omitted names. No background listener or polling is added.

Explicit history jumps use native smooth scrolling with no JavaScript frame loop. Virtualization updates at row boundaries while retaining the actual pixel remainder in compact navigation state. Programmatic scroll does not request more pages; wheel/pointer/touch/keyboard interaction restores ordinary paging. Native reduced-motion detection is read only on the explicit action, with no new preference/visibility listener. Page restoration remains instant and nonresident location reads only its destination page.

At the loaded page's bottom, a downward wheel action can request the next page even when the viewport is already clamped. A synchronous in-flight guard serializes append reads, including multiple scroll events before React renders the loading state; cancelled generations cannot clear the newer read's guard.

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

Command history is read only when its dialog opens and is isolated by the authorized repository root. It keeps at most 99 user-initiated operation records per repository, sorted newest first; silent status, graph, reference and configuration reads are excluded, as is scheduled background fetch. The UI expands only the newest record on open. Its default checked mode allows multiple open rows, with a dropdown for single-row or all-row expansion. A copied record includes its timestamp, operation, command, output streams and result. Routine sync, ordinary changes and destructive/history-rewriting operations use distinct theme-aware operation hues; success, failure, cancellation, abort and other outcomes have separate status colors. The shared record header and bounded transcript renderer present matching command metadata and output in history and error details. Each command and each output stream has a byte cap, the on-disk JSON read is capped, and the in-memory LRU keeps a bounded number of projects. A single condition-variable writer coalesces pending snapshots per project and performs atomic writes off the Git command path. Starting a command persists a bounded running row; completion replaces it, and the next read marks a leftover running row as interrupted. The history view subscribes only while mounted and ignores events for other repository roots.
