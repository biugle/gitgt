# Architecture

See [product and development specification](spec.md) for the complete feature and delivery overview.

GitGT uses a native Tauri 2 platform shell, shared desktop UI and an isolated React Git feature. GitGT owns the visual vocabulary, palettes and code/diff font choices.
The shell remains framework-free TypeScript/Vite and controls settings, appearance application,
update/restart, native chrome and application lifetime. The Git feature is loaded only when a
repository is active; switching away disposes its view and heavy data.

| Owner                          | Responsibility                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `app.config.json`              | Product identity, version, window, updates, resource budgets                     |
| `scripts/configure.mjs`        | Validate configuration and generate platform metadata                            |
| `src/main.ts`                  | Welcome/settings, grouped tabs, active Git mounting and shell lifetime           |
| `src/lib/api.ts`               | Typed native shell boundary and browser fallbacks                                |
| `src/lib/settings.ts`          | One preference schema/default source; preserve unknown fields                    |
| `src/theme/`                   | Shared palette registry, local UI colors and palette loading                     |
| `src/lib/appearance.ts`        | Apply shared palette and independent UI/code typography; first-paint cache       |
| `public/theme-boot.js`         | Restore safe optional appearance colors before the application loads             |
| `src/font-faces.css`           | Declare locally packaged code/diff fonts and installed-family fallbacks          |
| `src/features/git/`            | Migrated Git toolbar, sidebar, file-state, diff, history, dialogs and state      |
| `src-tauri/src/commands/`      | Native Git operations; explicit arguments and bounded process output             |
| `src-tauri/src/main.rs`        | IPC registration, window/single-instance handling, updater and restart           |
| `src-tauri/src/preferences.rs` | Bounded, serialized atomic settings writes                                       |
| `src-tauri/src/native_menu.rs` | Application, input, window and real Git/workspace menu actions                   |
| `site/`                        | Independent product website; bounded public release/Stars APIs, no native bridge |
| `.github/workflows/`           | Selected tag-only two-platform release                                           |
| `vercel.json`                  | Main-only Vercel website build/deployment configuration                          |
| `templates/github/`            | Inactive two-platform check/release/deployment examples                          |

The Git history graph's line, lane-color and reference-display contract is documented in
[the standalone graph specification](git-graph.md).

## Domain boundary

Migration copies Git behavior from the source project without its code editor, AI, terminal sessions or unrelated file/project services. System terminal and file-manager actions are explicit native operations. Git uses the installed Git CLI, passed argument arrays rather than interpolated shell commands. Repository paths, references and file paths are validated natively.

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
tab. The active repository name, its right-click menu, the File menu's Open repository action, Git footer
path and project-tab + menu share one searchable known-project list; Up/Down selects a result and Enter
opens it. A group context submenu lists known projects in that group and can open all of them in recent
order, subject to the open-tab limit. Project context menus
opened from the chooser remain nested over it. Scanning reports its selected directory in the window
status line and can import selected records without opening them, or open only the last imported project.

## Platforms

macOS uses WKWebView and native traffic lights. Windows uses WebView2 and platform caption controls. Configure regenerates native metadata for the current host. Closing the last window exits the application; no hidden tray service remains. Separate repository windows share the same product settings namespace.

The macOS Dock context menu is a flat list with localized Opened and Recently opened section
headers; it does not nest recent projects in a submenu. Open repository tabs appear first, followed
by up to ten newest unique recent repositories that are not already open. Long names are shortened
for the native row and retain the complete name as a tooltip. Selecting an open project activates its
owning window; selecting a recent project uses the preferred existing window or creates a repository
window when none remains. New Window appears after the project sections. The menu refreshes from
startup, recent-workspace changes and foreground synchronization; it adds no polling or background
service. Windows keeps its native taskbar behavior.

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
