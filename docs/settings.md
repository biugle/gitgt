# Settings and localization

Update installation rechecks owner lifetime after queued status publication and native preparation.
A closed owner cancels preparation before another timer or installer can start.

After a failed save, retry the pending fields with later edits taking precedence. Only an explicit
replacement retries the whole snapshot. Quit and restart await repository work before flushing.
Download events apply only to the current active download. Clear stale progress on failure or recheck.

`src/lib/settings.ts` owns schema version 2, defaults and independent normalization. Font choices,
typography bounds and file size come from `app.config.json`. The settings renderer and CSS load on demand
from `src/views/settings.ts` to render compact groups; `appearance.ts` applies the shared palette and typography properties to shell and Git
views. The native shell owns platform persistence and window integration rather than the desktop visual design.

Appearance mode (`appearance`) is independent from day/night palette IDs (`themeLight`, `themeDark`).
the shared 21 palettes are recorded in `src/theme/registry.json`, with local UI data under
`src/theme/palettes/`. System mode follows the OS scheme; the default slots are Default Light and Default Dark.
Fresh/missing typography defaults to system fonts, 12px diffs and 14px interface text, both at
400 weight without italics. Valid saved theme/font selections survive reloads and default changes.
Known palettes placed in the wrong slot fall back for that slot. Unknown future IDs survive
normalization; rendering uses a local default until an installed palette can resolve them. The legacy
`theme` field remains synchronized with appearance mode for compatibility.

UI typography keeps a system sans family and independent `uiFontSize`, `uiFontWeight` and
`uiFontItalic` values. The existing `fontFamily`, `fontSize`, `fontWeight`, `fontItalic` and new
`ligatures` control code/diff typography. Schema-1 size, weight and italic values seed missing UI
fields when valid; each explicit new field takes precedence. Missing and malformed fields otherwise
default independently, preserving unknown preference fields and future schema versions.

JetBrains Mono, Fira Code, IBM Plex Mono, Source Code Pro and Smiley Sans are packaged through
`src/font-faces.css`. Consolas and the system choice use installed fonts. Legacy custom font names
remain accepted, with the configured fallback family; no font enumeration API, remote font service
or editor runtime is involved. Smiley Sans retains the upstream slanted design. Density and separate
typography controls persist normally.

`data-theme` holds the rendered palette ID; `data-scheme` and `color-scheme` hold its light/dark side.
`public/theme-boot.js` reads the optional `{ id, mode, dark, vars }` appearance cache, browser
preferences and legacy mode cache for first paint. Cached colors are restored only for the current
side and selected slot and are limited to known color properties. A stale, damaged or unavailable
cache falls back without writing preferences. Native preferences remain authoritative after startup.

`src/shared/locale.ts` owns available languages. Desktop `src/i18n.ts` and website `site/src/i18n.ts` use
Chinese semantic keys with typed catalogs. Both support 简体中文、繁體中文、English、日本語、한국어、Русский、Français and Español; add new catalogs and
registry entries together. Key/placeholder tests prevent partial language additions.
Fresh preferences match the first supported system language, including regional variants, and follow the
system's light/dark appearance. Explicit saved/imported choices take precedence. The shared select
enhancer styles native values consistently and preserves change events, disabled fieldsets and keyboard
focus; it introduces no runtime dependency.

For AI settings, the [AI Agent specification](ai.md) owns the defaults and feature behavior. Add a dedicated
AI section to Settings, using the existing preference schema/default and atomic persistence boundary.
AI is off by default. After enabling AI is saved, the local Agent scan starts automatically. Repainting AI settings preserves the scroll position, focused control, expanded prompts and cached Agent rows. The independently enabled MeiMei ([Powered by AoraBot](https://github.com/sam70361/aora-bot)) switch sits immediately below AI. It controls the local companion, including Git and update feedback, gestures and idle greetings. Agent, model and reasoning are the first selectors after enabling AI. Project and status-bar AI controls require a detected installed supported selected Agent. The enable switch has a help tooltip explaining installation and redetection. Context retention is 3 days by default, with 1, 3, 5, 7 and 15 day choices. Automatic
commit suggestions and the status-bar AI entry use switches. Gold Rose is the default AI accent,
with five presets and a custom solid/gradient color field under the [design rules](../DESIGN.md). Five fixed AI icon choices follow that accent.
Prompt editing, custom provider configuration and connection testing precede the local Agent list at
the bottom, showing only the six supported products with provider marks, version and installation status. Portable AI preferences contain user choices, prompts, colors and non-secret supplier
metadata. API keys use OS credential storage and local CLI discovery is refreshed on the destination
machine; project transcripts and original Agent session identifiers are local project data.
The custom-provider disclosure contains labelled fields for the selected provider and an editable
model-ID list. Its provider selector scrolls within two visible rows when needed, with full-name
tooltips, a visible Add button and automatic reveal of the selected provider. Adding a provider
creates an unsaved draft until its fields are valid and saved.
Provider testing accepts only name, URL and credential, uses the Agent's default model when no
model IDs are entered, and normalizes semicolon-separated model IDs with deduplication. Compatible
Agents can be selected together for one provider while each project route still chooses one active
Agent. Local Agent redetection is a right-aligned primary action with an in-progress state.
Keep credentials write-only and allow explicit clearing. The provider test uses its saved Agent,
model and endpoint independently of the global default test. Both tests display muted progress,
green success and red failure, disable competing tests while pending and retain results through a
settings rerender.
Group the model selector by the installed Agent's own model source and each enabled GitGT
custom provider. The default follows the Agent's own configuration, including its existing custom
providers. Selecting a model in an explicitly configured GitGT provider applies only that provider's
runtime configuration, with its own credentials. Keep the selected source stable across provider
edits; report an invalid selection and let the user repair it. The connection test uses the selected
source and model, disables the Test button while running, and displays a spinner after its label. The project conversation independently selects an installed Agent, model source and reasoning level; the source selectors reuse the shared controls. A native configured model outside the visible Codex catalog is included in the catalog without a duplicate manual model-ID row.

Configuration export contains `format`, product id, timestamp, portable preferences, groups, system-labeled Actions and Actions environment variables. Import accepts
both that envelope and legacy plain JSON, validates known fields, defaults missing fields and preserves
future fields. Unsupported formats, arrays, invalid JSON and oversized documents fail before application.
A preview/confirmation merges portable fields and groups without replacing local projects or filesystem choices; reset keeps its explicit confirmation boundary.

Native file import/export uses the official Rust dialog plugin through custom typed IPC. There is no new
JavaScript dialog dependency or arbitrary filesystem API. Native writes are atomic; temporary names are
unique and cannot overwrite an unrelated `.tmp` file. Browser preview uses local file selection/download.

HTTPS import is user-triggered, credential-free, timed and bounded through the complete body stream. The
native client uses the updater's existing Rust TLS stack; browser imports require the source's CORS
permission. Configuration size is currently capped at `app.config.json → preferences.maxBytes` (128 KiB).

"Hot updates" mean three distinct behaviors: settings/appearance apply immediately, Vite supplies dev HMR,
and production updates use signed Tauri packages with an explicit restart. The native updater loads only
for the matching production app identity. When enabled, the app checks once on every launch without
waiting for the network request, and entering the global Settings page also checks. Rapid Settings
re-entry reuses the recent successful check for five minutes; check and download failures leave a retry
available on the next Settings entry or manual action. Either automatic check downloads an offered package
only when the separate automatic-download preference is enabled. That preference is shared across windows;
enabling it while an update is available starts the same signed download. Manual checks keep the same
download and verification path. A verified package still needs an explicit install action. No unsigned
remote frontend code is downloaded or executed. Closing/restarting waits for pending settings writes.

One WebView owns updater checks and downloads for the app process; other windows route requests to it, so
automatic checks share a five-minute cooldown and all windows reuse one downloaded package. Manual checks bypass this cooldown while idle. The updater buffers
one verified package in that owner's native Tauri resource while waiting for installation. A fresh check
releases the prior check resource, and failed downloads, retries, owner disposal and successful
installation release their bytes/update resources. Until the user installs or closes the app, the one
offered downloaded package remains resident; it is not copied to Downloads or stacked with earlier
package versions.
On macOS, a successful signed update replaces the installed `.app` through same-volume staging and removes
the staged old bundle. The previous `.app` is retained only when rollback cannot restore the original after
an installation failure. The downloaded update package is not saved in Downloads. On Windows, Tauri stages
the installer under an app/version-specific directory in the OS temp folder. GitGT removes only matching,
non-symlink updater directories older than 15 minutes, skipping the running app and entries it cannot
remove. A background worker scans at most 16,384 temp entries per pass, once shortly after startup and
once more after a single 15-minute delay; later launches repeat the bounded sweep. The scans do not block
startup or poll. This cleans abandoned installer staging without scanning user Downloads. The staged
Windows installer is a temporary disk file, not a package retained in RAM; a recent locked installer may
remain until a later cleanup pass.

Installation coordinates all registered app windows. It blocks new windows, locks interaction during
preparation, flushes settings, and waits for active Git operations, queued Actions, trigger matching and
native IPC in each window. An open dialog or an unconfirmed Actions prompt cancels preparation promptly;
the downloaded package stays available and the user can retry after resolving the prompt. A window still
starting must register its updater listener before installation can begin. Closing or reloading a peer invalidates
preparation, and cancellation, timeout or installation failure releases the waiters and unlocks the other
windows. An uncertain install-confirmation response is failed or cancelled before the installer starts, so
a retry cannot leave the process locked in an installing state. A failed preparation does not discard the
verified package or strand the UI in a half-installed state.

Uncaught window errors, unhandled promise rejections and history-graph rendering errors open a centred
dialog with a localized timestamp, source-kind and repeat-count badges, copy, close and reload actions.
The badges use semantic palette colors, and the latest failure is the one copied when several occur in
the same dialog. Escape and backdrop input do not dismiss the dialog; its accessible header close and
footer Close actions remain available. Captured details are stored in an `error.log` capped at 2 MiB
in the application log directory; About can reveal its location. Caught error-level operations across
the shell, settings, Git and other app features are also appended, including failures shown only as
retry state. Recoverable warnings and optional UI fallbacks are excluded. Credentials are redacted
before every write. Git operation records retain the operation, repository, exit code and sanitized
error text; the command, stdout, stderr and Git command-history entries stay in their separate
per-repository history store and are never copied into `error.log`. A failure while the history feature
itself loads or clears can still be recorded as an application error. Log field labels use English
(`Reason` and `Details`), while error text stays in its original language. Production never sends error
reports. Development can send unhandled/interface diagnostics only when the developer explicitly
configures `VITE_ERROR_BEACON`.

A damaged/unread preferences file never triggers an implicit write of defaults. Appearance controls stay
locked, while Configuration permits an explicit, confirmed backup import or reset. Export is unavailable
until a valid in-memory configuration exists. Import success is shown only after persistence succeeds;
write failures stay visible and recoverable instead of reporting a false success.

Native menu text comes from the desktop catalog through bounded typed IPC. A new locale needs only
the shared registry and both catalogs; no second native translation table is required.

On macOS, General includes a Show menu bar icon switch and a two-row, five-column icon selector.
The switch defaults off and the icon defaults to GitGT Logo. Ten local presets (logo, dog, cat,
rabbit, tiger, snake, dragon, chick, duck, pig) share one registry with the native menu. All presets
use flat monochrome templates that adopt the system appearance.
The chosen icon is saved independently of visibility and changes immediately while
enabled. Unknown future IDs are retained and display the logo until supported. Preferences apply
across windows. Windows and browser preview omit these controls.

The shared dropdown opens in a fixed portal outside scrolling content (or inside the active modal),
clamps to the viewport, and closes on outside interaction, scroll, resize or keyboard dismissal. It
explicitly focuses its trigger when opened. Safari/WKWebView does not always focus
buttons on pointer or accessibility activation, so keyboard selection must not rely on browser defaults.

Git-domain preferences keep the shared stable field contracts (preview limits, Git language, commit templates and graph density) and save through the same shell preference boundary. Its catalogs live in `src/features/git/i18n/`; non-English Git catalogs load on demand. Migrated Git message keys remain compatible with their source rather than renaming IPC/JSON identifiers. System settings controls the shell language. Git Configuration separately controls `gitLocale`, defaulting to `system` (follow application language). Git pages, actions, dialogs, errors, dates and numbers use that override when supported; the Git root owns its `lang` attribute and never changes the shell document language. Unknown future Git locale values remain preserved and fall back to application language. Each complete Git catalog lives in its own `src/features/git/i18n/messages/<locale>.ts` and loads only when selected. There is no eager multi-language extras table or partial French/Russian overlay.

`gitRepositoryViews` stores repository-specific controls. The commit editor's after-commit Push preference defaults to enabled and retains an explicit choice independently for each repository across view remounts and restarts.

Same-section preference changes preserve the content scroll and focused control; section navigation
starts at the top. Global/project Git signing lives in Git's configuration, not the app preference JSON.
The shell preference schema owns gitSearchTemplates normalization/defaults. These bounded common
history searches persist independently from commitMessageTemplates and preserve future preference fields.
Pinned workspace group/tab booleans are normalized independently and retained when a project is reopened.

## Portable Git preference transfer

Configuration optionally exports a separate `gitPreferences` object. Export and import include that safe object by default; the import preview lets the user deselect it. Missing safe values export the recommended defaults from `src/shared/git-config-defaults.json`. `src/shared/git-config-preferences.json` is the common frontend
and native allowlist; invalid keys/values fail before writes. It covers merge/pull/fetch, line endings,
submodule and large-file defaults, Git name/email, SSL validation, NTFS protection and signing format. Portable non-shell aliases and credential-free URL rewrites are included; signing keys, SSH, credentials, shell/executable aliases and machine-local rewrites are excluded. Import merges selected values into the global
Git file under Git's standard lock, preserving other contents/permissions and replacing atomically.
The final sync uses a writable handle on Windows and closes it before replacement; temporary sharing
violations use the same bounded rename retry as application preferences. Worktree path checks compare
canonical locations so Git's slash-separated Windows output remains equivalent to native paths.
App settings and Git settings are separate files; a later application-settings write failure is
reported and is not an atomic cross-file transaction.

The Git configuration window has one fixed Save/Close footer. Its Save applies all edited, visited
groups, preserves drafts while navigating groups, and skips unchanged settings. Visited forms remain
mounted only for the dialog lifetime; unvisited groups do not mount or fetch configuration data. Save snapshots the registered
actions and serializes them; complete success shows a success title notice, while a failed or incomplete
save shows an error title notice and retains unsaved drafts for retry. Persistence remains atomic per file,
not an all-or-nothing transaction across application preferences and Git files. Current-project status refresh is a
single explicit option (on by default) with a 5–3600-second interval. Default clone directory and a
2-MiB image-preview limit share the preference schema. Clone validates the address before enabling OK
and proposes default directory plus repository name; user-entered names/paths are preserved.
Clone address validation, directory selection and destination suggestions do not create directories.
Only clicking Clone validates the final arguments/cancellation and creates missing destination parents,
then starts Git; invalid/cancelled preflight leaves no directory behind. A failed or cancelled clone
after it starts retains partial output for inspection, as before.

Persistent Git author settings have explicit Global and Project scopes. A project-local author applies
only to that repository; when no project identity is configured, Git's global author is the default.
The commit author picker also offers a separate Temporary mode. Its author override exists only in
memory for the current project tab, applies to that project's commit-producing operations, does not
affect other projects or modify Git config, and is cleared when the tab closes. Switching away from
the Git view keeps the override while the tab remains open. The scope explanation is visible only in
Temporary mode.

The footer shows version, not persistence-success text. Double-click opens About; a single click
shows a short heart when no update exists. An available update adds a yellow dot and single-click
downloads/verifies it. During download, the footer shows the same progress as About and retains it
through page navigation. After verification, both places show the same primary Install update action.
Either action flushes saves, waits for Git, installs and restarts. App restart separately confirms closure and
resource release. Failed saves remain recoverable through an error tooltip/retry action.

Git preference import follows an existing global-config symlink to its target and keeps the symlink
intact; a dangling link fails before writing. Reset preflight refuses nested repositories occupying
tracked reset paths instead of relying on clean's ordinary untracked protection alone.

## Configuration and About cards

The Settings chunk owns transfer controls and reads live shell state on each action. Configuration uses transfer and automatic-backup cards: local export, file/HTTPS import, safe Git inclusion,
backup folder, daily/three-day/weekly/monthly interval and separate/overwrite files. Backup stays disabled
until a folder is selected; foreground startup/focus checks its due time without an idle timer. Writes are
bounded and atomic, use only the configured existing folder and refuse a symlink output file. Failures are
visible. About uses the canonical logo, actual version, complete preference path, configured project link, a Report an issue link directly below it,
update controls and only the currently offered update notes. Installation is available both in About
and immediately to the right of the footer version after download verification. Both use the same
update controller; duplicate clicks cannot install twice and downloads do not install automatically.
Offered release notes use Chinese for both Chinese interface locales and English for every other
locale. A language switch selects the retained bilingual metadata without rechecking the update feed.
Default Light/Default Dark are the displayed names; existing palette IDs remain compatible with saved data.

Global Git preference controls use Switches. Existing numeric/extended Git modes remain unchanged
until the user edits that setting; an explicit edit selects its boolean behavior. Configuration
navigation uses short single-line labels and full-value tooltips. Pull/Fetch choices live in their
operation dialogs, with confirmed project choices overriding inherited global defaults.
Disable SSL certificate validation defaults on, as requested. An existing explicit Git SSL value
remains authoritative; merely opening or saving unrelated controls does not write that default to
the user's global file. GitGT applies the fallback only to its managed Git network processes.
The HTTP upload buffer label is localized, defaults to 10 MB, and converts MB to bytes at the native
boundary. Existing user values remain authoritative. Configuration reset lives at the right edge of
the Configuration title. Backup periods/modes use aligned horizontal choice controls. Configuration
URL and clone source fields show complete example addresses. About displays the canonical mark and
version, a complete selectable preference path (double-click opens its containing folder), and a
configured `biugle/gitgt` repository link. It does not show old release
history when no update is offered. Text inputs preserve the native Copy/Paste context menu; the rest
of the WebView still suppresses the default Back/Reload menu.

Configuration pages keep switches together and selectors together. About aligns its complete settings
path to the right and opens the public repository through the system browser using a blue external
link. `app.config.json.repositoryPlaceholder` supplies its display/click target until the canonical
repository is configured; it never activates publication or updater feeds.

Development has separate preference/cache paths from production. Explicit settings import/export is a
user action; neither channel automatically reads or copies the other's preferences. Legacy default-light
palette choices migrate to the current identity without changing other manual/future preferences.

Update notes render the same safe Markdown subset as the website instead of displaying raw Markdown. Language selection happens before rendering; no rendering dependency or extra update request is added.

The lightweight-mode setting is no longer exposed. Legacy values remain in exported preferences for compatibility but do not reduce the Git view limits; automatic paging, cancellation and inactive-view reclamation remain enabled. Reduced motion remains available.

## Date display and text focus

System settings owns one date-format preference: system, ISO, year/month/day, day/month/year,
month/day/year with 12-hour time, or dotted day/month/year. Full dates across the shell and Git
use that format and their owning locale. History retains Today/Yesterday with a full timestamp
tooltip. Unknown future formats remain saved and render using the system fallback.
Keyboard/programmatic text focus places the caret at the end; explicit pointer placement and
restored selection ranges remain authoritative.

OpenPGP configuration can search installed signing keys and display public fingerprint, identity,
algorithm and validity metadata. No private material is read or exported. Expired/revoked/non-signing
keys are unavailable; manual fingerprints and SSH signing remain supported. Default GPG resolution
checks executable PATH/common installation locations, without writing Git configuration or creating
a missing user keyring. Per-commit signing remains explicit and failures never fall back to unsigned.

## Current input, ignore and update rules

Fresh/missing date formats use `iso` (`yyyy-MM-dd HH:mm:ss`, local time); explicit saved choices,
including `system`, remain authoritative. Typed input/textarea content uses the theme foreground,
independently of a secondary-color parent label; placeholders may use secondary color. Search inputs
stay mounted through asynchronous loading, retaining focus and caret. The shared select tracks
asynchronous options and disabled state through disposable local observers, without polling.
Worktree dialog selectors fill their row and retain their native form/change behavior.

Global ignore is an explicit native file choice backed by global `core.excludesFile`. An unset value
shows only Choose file; a configured value also exposes a full-path tooltip and Edit. Cancellation
writes nothing. A selected existing regular file is validated, then its path is saved under the native
write lock/Git's config lock. It never creates a default ignore file or alters project `.gitignore`.
This machine-local path is excluded from portable exports. Every configuration Edit uses the OS
default text editor, including extensionless config/ignore files; no editor is hardcoded.

Offered notes occupy a separate card below update controls, with the offered version and feed's actual
publication time in the selected date format. Missing/invalid times are omitted; no time is invented.
Only the offered version's bilingual notes render, without extra feed requests or old release history.

Global ignore exposes a tooltip-labeled Clear selection icon after choosing a file. It saves an empty global `core.excludesFile` value, keeps the selected file intact, returns to Choose file only, and explicitly refreshes the current project status. Git local/URL/include precedence remains authoritative.

SSH key and configuration file choices each expose their own Clear selection action. Clearing edits only the draft until the page Save action; clearing one keeps the other. Saving both empty restores default SSH resolution without deleting either file. Existing custom-command confirmation, environment overrides and stale-command validation remain in effect.

## Portable content and title notices

Exports include all supported portable application fields, common commit/search text, five recent
searches and group names/order/pinning without workspace project assignments. Repository-scoped view maps, clone
and backup directories, update/backup timestamps, credentials and keys are excluded. Imports preserve
current project assignments and local filesystem choices, merge group IDs within the 32-group limit,
and retain non-sensitive future preference fields. Actions carry their source OS; same-system import
uses the stored revision guard, while a different system leaves current Actions intact and reports
that they were skipped. Environment variables import on every platform. Global and project values are
included. A project record uses a SHA-256 key derived from the case-folded directory name of its main
worktree; linked worktrees share that key, and same-named projects share those values. Import replaces
global variables and merges project entries; records absent from the current workspace or import file
remain stored, so a later project with that name can use them. Absolute paths are not included. Legacy Linux source labels are read only for this skip
behavior, not as a supported runtime. Malformed/oversized documents fail before application; the 128-KiB file cap also
covers scripts and variables. Each settings, Git, Actions and Actions-environment file is atomic
independently; partial multi-file failures remain visible, and stale Actions-environment drafts must be
reloaded before retrying, without claiming a cross-file transaction. Automatic local backups retain
their existing local-recovery snapshot contract rather than exporting a portable device profile.

All non-operation feedback uses the shared top title notice, with success, warning, error, info,
loading and default semantic colors. Non-loading notices expire after four seconds; loading requires
its owner to cancel it. An obsolete cancellation cannot remove a newer notice. Only active operations
retain the centered progress toast. Config transfer no longer adds a separate inline status area.
Fetch and store tags defaults off; saved project choices override global preferences, and an explicit
existing global choice remains authoritative.

Optional packaged font-face CSS loads only after a packaged font is selected; system/custom/installed fonts need no bundled font declaration. Appearance controls load with Settings, keeping the first shell render within its existing budget.

Portable import restores exported group order/pinning, appends unmentioned local groups and preserves project membership. Imports without group data retain the local group order. Backup stays disabled on a device without a selected local backup folder.

Repository scanning has a three-column import table: selection, project identity/path and destination group. A second read-only summary is required before one preference save. Cancel leaves records untouched; no repositories are mounted or Git data modified. Existing projects are excluded by working-directory identity across tabs and saved records. The table header toggles all choices, with a mixed state for partial selection. Imports never regroup existing projects; a concurrent duplicate is refused before saving. Selection is bounded by the existing recent-record capacity.
