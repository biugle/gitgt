# Architecture

See [product and development specification](spec.md) for the complete feature and delivery overview.

GitGT uses a native Tauri 2 platform shell, shared desktop UI and an isolated React Git feature. GitGT owns the visual vocabulary, palettes and code/diff font choices.
The shell remains framework-free TypeScript/Vite and mounts the optional MeiMei companion through a lazy view boundary. It controls settings, appearance application,
update/restart, native chrome and application lifetime. Load the Git workspace on an active repository and open Git authentication on demand. Switching away releases the repository view and its heavy data.

| Owner                                      | Responsibility                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `app.config.json`                          | Product identity, version, window, updates, resource budgets                     |
| `scripts/configure.mjs`                    | Validate configuration and generate platform metadata                            |
| `src/main.ts`                              | Welcome/settings, grouped tabs, active Git mounting and shell lifetime           |
| `src/lib/window-events.ts`                 | Window-scoped Tauri events, late registration cleanup and safe disposal          |
| `src/lib/api.ts`                           | Typed native shell boundary and browser fallbacks                                |
| `src/lib/settings.ts`                      | One preference schema/default source; preserve unknown fields                    |
| `src/theme/`                               | Shared palette registry, local UI colors and palette loading                     |
| `src/lib/appearance.ts`                    | Apply shared palette and independent UI/code typography; first-paint cache       |
| `public/theme-boot.js`                     | Restore safe optional appearance colors before the application loads             |
| `src/font-faces.css`                       | Declare locally packaged code/diff fonts and installed-family fallbacks          |
| `src/features/git/`                        | Migrated Git toolbar, sidebar, file-state, diff, history, dialogs and state      |
| `src-tauri/src/commands/`                  | Native Git operations; explicit arguments and bounded process output             |
| `src-tauri/src/main.rs`                    | IPC registration, window/single-instance handling, updater and restart           |
| `src-tauri/src/preferences.rs`             | Bounded, serialized atomic settings writes                                       |
| `src-tauri/src/native_menu.rs`             | Application, input, window and real Git/workspace menu actions                   |
| `src-tauri/src/native_menu/status_menu.rs` | Native macOS menu bar, project action routing and icon lifecycle                 |
| `site/`                                    | Independent product website; bounded public release/Stars APIs, no native bridge |
| `.github/workflows/`                       | Selected tag-only two-platform release                                           |
| `vercel.json`                              | Main-only Vercel website build/deployment configuration                          |
| `templates/github/`                        | Inactive two-platform check/release/deployment examples                          |

The Git history graph's line, lane-color and reference-display contract is documented in
[the standalone graph specification](git-graph.md).

## Domain boundary

Migration copies Git behavior from the source project without the source application's IDE, terminal sessions or unrelated file/project services. The optional single-file editor is a lazy dialog in the existing shell. CodeMirror is loaded only for an explicit editing request, and a native session owner keeps editing to one file across windows. System terminal and file-manager actions are explicit native operations. Git uses the installed Git CLI, passed argument arrays rather than interpolated shell commands. Repository paths, references and file paths are validated natively.

The optional [AI Agent feature](ai.md) integrates user-installed local Agent CLIs on explicit opt-in.
AI owns its lazy UI, typed tasks/events, capability-based adapters, project session state, and native
process/persistence lifecycle. Shell settings and window/status-menu routing supply only their existing
responsibilities. The Git domain supplies fresh bounded context and validated operation callbacks;
AI requests use canonical worktree identity, versioned snapshots and task ownership. Installed Agent
authentication, model providers and execution protocols remain with each adapter. All existing Git
IPC, resource budgets and native write/confirmation policies continue to govern the integration.

Settings, per-task overrides and project chat resolve an Agent and model source through the same
selection rules. Discovery and execution use the same local CLI. Capability detection and model
loading complete independently. Each build keeps its own preferences, provider credentials and
worktree histories. Native CLI sign-in stays under the installed tool’s control. See the
[settings boundaries](settings.md) and [Agent routing rules](ai.md).

Native HTTPS clients share the process-wide ring TLS crypto provider initialized before Tauri starts. This covers provider metadata and configuration import even when update checking is disabled.

Git actions refresh affected status/references after completion. A tab stores compact identity/view preferences; hidden views do not retain full diffs; at most two recent graph pages share the bounded, short presentation handoff described in performance.md. Window disposal cancels feature reads and releases resources. Multiple worktree tabs represent separate working directories even when they share Git objects.

Native repository open results establish canonical path identity. Confirmed path aliases are remapped
and deduplicated in tabs/recents while retaining group, pinning and linked worktree metadata. The alias
helper loads only when native open returns a different root; path spelling alone never proves identity.

## Shell and settings

Product configuration is one source. Native settings live under the OS application config directory scoped by identifier. Missing known preference fields use defaults independently; unknown fields survive import/export. Native read failures block saving defaults over unread data. Writes are serialized and bounded, with a latest-write frontend state and close-before-destroy saving.

Schema version 2 separates appearance mode from day/night palette slots and UI typography from code/diff
typography, while retaining the legacy fields and future values. Shell and Git controls persist through
the same boundary and resolve the same semantic palette properties. Two local defaults cover startup;
other palette data loads on selection. The appearance bootstrap is a disposable first-paint cache,
not a second settings store. Fonts resolve to local packaged or installed faces without a font scan.

Workspace group and tab moves use the same merge-save boundary as other shell changes, so a move made
while another window or a pending group save changes preferences is reconciled against the latest
workspace instead of failing on an outdated group snapshot.

The shell owns official Tauri window/updater integrations. Business pages use typed IPC. Native actions unavailable in browser preview display their disabled reason; previews do not pretend to change repositories or install updates. Configuration import accepts selected local files or bounded, timed credential-free HTTPS JSON.

On primary-window startup, the shell restores the most recently used repository that is still an
open tab, using the persisted recent order. A first-use workspace or one with no open tabs stays on
Welcome. Explicit repository/group window requests keep their own target and do not restore another
tab. Switching groups restores the most recently used open tab in that group even from Welcome. A
remembered project that no longer exists stays in the tab list; attempting to open it reports the
failure and returns to Welcome without blocking other group tabs. Closing one or more tabs still
persists the closure if the next project cannot open. A newer project or group selection takes
precedence over automatic selection while the old views are being released. Confirmed Worktree removal closes
any open views, removes its tab, recent and Git-view preference records, and cancels its pending reads.
The active repository name, its right-click menu, the File menu's Open existing repository action, Git footer
path and the project-tab + menu's Open existing repository action share one searchable known-project list;
Up/Down selects a result and Enter opens it. The shared keyboard helper leaves input method composition to the system, including the final key reported as 229 by WebKit. The chooser supports batch project deletion and separately
confirmed local-folder deletion, then synchronizes workspace views. Group management is available from
the welcome footer, group-row action and File/title context menus. It lists all groups, protects Default
and supports batch deletion with select-all excluding Default, scrollable project tooltips and fixed-size
content scrolling. Local-folder selection opens its red confirmation immediately and cancellation resets
the checkbox. A group context submenu lists known projects in that group and can open all of them in recent
order, subject to the open-tab limit. Project context menus
opened from the chooser remain nested over it. Scanning reports its selected directory in the window
status line and can import selected records without opening them, or open only the last imported project.

The app-wide local `error.log` lives in the platform application log directory. It records uncaught
window errors, unhandled promise rejections, render/graph failures, and caught error-level operations
from the shell, preferences, Git, command-history loading, tasks and other app features. Global UI
source kinds are `window`, `promise`, `graph`, `render` and `error`; caught-operation kinds identify
their feature/action, such as `workspace-dialog-operation` or `git-operation`. Records carry time,
source kind, reason and details; credential redaction is applied at the shared write boundary.
A browser ResizeObserver delivery warning with no exception or code location is recoverable.
The WebView retries the pending observations. These two exact warnings stay in browser diagnostics
and do not open a modal, produce an app log record or trigger a development report. An actual exception
with the same message still follows the normal error path.
Warnings and recoverable fallbacks (including native/Dock menu sync, optional controls/catalog loading,
visibility subscription and best-effort cleanup) are excluded. The serialized file is capped at 2 MiB.
Git failures can add a `git-operation` error record with operation, repository, exit code and sanitized
error text. This does not copy the command, stdout, stderr or history record. A failure to load or clear
the command-history feature may be logged as an app error, but its stored Git command records and their
normal output stay in the separate per-repository store under the application config directory.

## Platforms

Linux uses the system WebKitGTK 4.1 view and desktop Secret Service. Release and manual runs share a read-only Linux x64 builder. The publication job verifies and uploads DEB and AppImage installers alongside macOS and Windows downloads. Linux upgrades are manual. macOS uses WKWebView and native traffic lights. Windows uses WebView2 and platform caption controls. Configure regenerates native metadata for the current host. Closing the last window exits the application; no hidden tray service remains. Separate repository windows share the same product settings namespace.

The macOS Dock context menu is a flat list with localized Opened and Recently opened section
headers; it does not nest recent projects in a submenu. Open repository tabs appear first, followed
by up to ten newest unique recent repositories that are not already open. Long names are shortened
for the native row and retain the complete name as a tooltip. Selecting an open project activates its
owning window; selecting a recent project uses the preferred existing window or creates a repository
window when none remains. New Window, Edit file and Manual text comparison follow the project sections, then Enter/Exit Full
Screen and Restart. Full-screen toggles the preferred window; Restart goes through the shell's normal
confirmation, save and Git-idle path. The menu refreshes from startup, recent-workspace changes and
foreground synchronization; it adds no polling or background service. Windows keeps its native taskbar
behavior.

Edit file and Manual text comparison share shell actions across the application menu, title menu, Dock and status item. They work without a repository. The editor preference gates file selection. The comparison dialog loads on demand and releases its buffers on close.

Single-window commands from the native menu, Dock and menu bar use the target window's label
at both emission and subscription. Minimize and focus notifications use the same route.
Application hide, preferences and hosted account updates still reach all windows.

The optional macOS menu bar item is application-wide and disabled by default. It uses Tauri's native
tray support on macOS only and follows saved preferences and existing Dock/workspace synchronization
events. Open project, project terminal and project folder submenus share the same bounded,
deduplicated known-project order: active projects across windows, open tabs, and remaining recents.
An active project activates its owning window; an inactive open tab is selected in an owning window
where available. Folder and terminal actions revalidate known roots on invocation and reuse native
project tools. Clone, open local repository, restart and full-screen actions reuse shell routing.
All icon assets use monochrome native templates. Disabling
releases the native item and menu. The last window closing still exits.

The confirmed Quit completely action closes each webview through its normal save/idle-close path.
The native exit event then stops app-owned Git/helper processes and previews and removes owned
temporary preview data before the process exits.

GitGT does not register application shortcuts except the explicitly requested Windows F11 fullscreen control. Native text editing and OS window conventions remain available. If the main window closes while a repository
window remains, macOS Dock activation or a subsequent single-instance launch activates a surviving
window. This does not create a hidden main window or a background service.

Source portability does not prove OS installation, signing or interaction acceptance. Those checks need the target platforms. See [verification](verification.md) and [releases](releases.md).

The native and frontend Git domains consume the same checked-in default/preset/limit JSON files under
`src/features/git/lib/`; Rust includes those files directly at compile time. Product configuration remains
in `app.config.json`, and no second native Git-default snapshot is generated or retained.

Development/production selection is derived from `app.config.json` by `scripts/build-profile.mjs` and
`src/lib/product.ts`. Tauri runtime identity controls OS data paths and the single-instance boundary;
frontend storage uses a separate short namespace for browser/first-paint caches. Isolated development
packages may use twice the configured initial JS/CSS budget; production keeps the configured limit.
Development does not rewrite production config and cannot initialize the updater. Release builds keep
the production identity.

Explicit folder and terminal actions authorize the current window’s logical project tabs separately from disposable Git-view grants. Inactive tabs keep these tools available without mounting Git, changing the selected tab or permitting Git mutations. Closing a logical tab removes that tool authorization.

## Hosted repositories

The shell restores only local metadata. `src/hosted-shell.ts` owns the metadata-only group home, remote tabs and repository view lifetime. The window title opens the shared repository switcher scoped to visible tabs in the current remote group. The adjacent home and list controls handle navigation and membership separately. `src/hosted-dialogs.ts` owns group selection and routes missing authorization to Git configuration. Git authentication owns saved credentials, on-demand SSH account discovery and platform authorization. The group picker consumes the same identities. The native browser action builds a provider token link without credentials. A separate, explicit preview reads only a matching saved GitGT platform token in the focused window. Git helpers and SSH keys are excluded. The preview is transient, never part of an editable draft, logs or preferences. `src/features/hosted/catalog.ts` combines bounded result pages independently of the selected projects. GitHub owner classifications and access hints stay with the short-lived account directory in the current window. No directory response is persisted. Native code parses pagination and partial SSO access headers without exposing response headers or following server-provided URLs. `src/features/hosted/` loads on an explicit tab selection. It shares graph layout and drawing, commit details, copy actions and diff rendering with Git. Hosted history supplies its own bounded commit window and requests line attribution from the provider. Whitespace filtering operates on fetched patches in memory. The remote information dialog uses the loaded repository details. Commit context menus pass the target SHA to ZIP export. Remote IDs never authorize file access or enter the local Git workspace. `src-tauri/src/hosted/` maps typed operations to HTTPS services and scopes cancellation by window and writes by host and project ID. `preferences/hosted.rs` validates metadata and matches previously imported local copies for both the group picker and the active repository. The shell rechecks matches against its current list before opening a local path.

The history window uses the shared read lifecycle and graph viewport. Fork issue selection only scopes read-only tickets and discussion requests. An on-demand self-managed GitLab help lookup can supply a validated personal token path. It cannot change the browser origin, query or permissions and uses no AI services. Production Git translations store non-English values in the English key order and reconstruct the catalog on demand. Tests compare the full catalogs after reordering the input keys.

Gitea joins the hosted providers with HTTPS instance and deployment path isolation.
One patch model drives all four text diff modes. Layout changes reuse the same read.
The optional conflict comparison reads the unmerged index on demand, independently of
the worktree resolver. The text preview alone
owns the short-lived Prism worker. Settings persist the visibility of the syntax control,
while activation belongs to a single preview.
