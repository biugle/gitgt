---
name: GitGT
description: Compact desktop UI with a lightweight native platform shell.
sources:
  paletteRegistry: src/theme/registry.json
  paletteTokens: src/theme/palettes/
  preferences: src/lib/settings.ts
  typography: src/font-faces.css
  product: app.config.json
defaults:
  appearance: system
  lightPalette: default-light
  darkPalette: dark-modern
  uiFontSize: 14px
  codeFontSize: 12px
  codeFontFamily: system
colors:
  light-bg: '#ffffff'
  light-panel: '#fafafa'
  light-fg: '#242424'
  light-accent: '#0a726e'
  dark-bg: '#1f1f1f'
  dark-panel: '#181818'
  dark-fg: '#cccccc'
  dark-accent: '#0078d4'
---

# GitGT design

GitGT design rules are the authority for desktop layout, controls, typography and palettes. The lightweight Tauri platform shell supplies: window lifetime, native chrome, settings persistence and signed
updates. GitGT owns the Git workflows, grouping and visual vocabulary.

The desktop uses local SVG geometry, ordinary CSS, installed UI fonts and packaged code fonts. Keep the
Git rendering domain separate from the platform shell and load it only for an active repository.
Website presentation has its own [design record](site/DESIGN.md).

With the editor enabled, place icon-only Manual text comparison followed by Edit file immediately after the footer Stashes icon. Use the existing 24px footer control frames and 12px split/edit symbols, complete accessible names and shared hover/focus tooltips. Reuse the shell actions.

## Quick file editing

Manual comparison opens two equal-width scratch editors. Add one optional third column. Keep the baseline on the left and align the three previews by source line. Clicking outside the dialog keeps drafts open. Returning to edit preserves selection and undo history.

Place **Edit project file** immediately after the filter field in the File status toolbar. Keep the existing button styling and show the edit icon followed by the full label without a trailing ellipsis. The empty state offers the same action.

The opt-in editor uses a wide, tall dialog within the originating window. The header shows the file-type icon, the path with an accented extension, and Save, Undo, Redo and Find. Use an icon-only Save control with an accessible name and tooltip in the toolbar. Put the text button Save immediately before Close in the footer. Both save controls and the keyboard shortcut share the same availability and write operation. Long paths collapse in the middle and expose the full path in a tooltip. Keep the encoding, line endings and syntax icon at the lower left, then the JSON actions where available. Show read, save and conflict feedback beside the title. A backdrop click keeps both the editor and its unsaved-changes prompt open. Closing a modified document offers Save, Don’t save and Cancel. Text commands and multiple selections are local to the focused editor.

Double-click the editor title to reveal its file. Always group Select All, Cut, Copy and Paste in that order in editor and comparison menus. Disable the writing operations on read-only text. Group path copying and reveal actions together in the editor context menu. Show the relative path action for a known worktree. Place Find after the filename. Only JSON files show Format followed by Minify. Only Format asks for a layout on the next save. Place AI actions before history and file actions in code and file context menus. Group the file-status and history preview encoding, line endings and optional syntax button together after the filename. Line history uses a commit list on the left and the selected line change on the right.

Keep Find in the toolbar and offer Find and Replace in the editor context menu. A disclosure arrow to the left of Find opens a second field below it. Both rows share Match case, Whole word and Regular expression. Put Replace current and Replace all beside the replacement field. The field can stay empty to delete matches. Enter steps to the next match from Find and replaces one match from Replace. Shift+Enter steps back from Find. Escape closes the bar and returns focus to the document. Cmd+Option+F on macOS and Ctrl+H on Windows open Replace only inside the editor.

Show progress beside the query and let the user stop an active scan without closing the bar. Report misses, replacement counts and size errors in the dialog header. A single Undo reverses Replace all. Keep Find available in read-only mode and ignore composition keys. When the size or line-length limits pause syntax highlighting, disable its toggle with an explanatory tooltip. Restore the preference automatically once the document fits again.

With the editor enabled, use a single button containing an eye and the file name or path. Make the full button clickable. Use the existing Git configuration and project ignore labels, the configured global ignore path, the effective SSH configuration path and the localized global Git configuration name on the credentials page. Keep help, path selection and clearing separate. In About, use the same button pattern for the complete preferences path and `error.log`. With the editor off, restore the system Edit action and original file pickers. When the editor is off or preferences fail to load, About reveals files through the usual double-click on the preferences path or click on View error log.

## Color and appearance

[The registry](src/theme/registry.json) provides the shared 21 palettes: nine light, eleven dark and one
eye-care palette. Preferences save an appearance mode (`system`, `light`, `dark`) independently from
the day and night palette IDs. System mode selects the appropriate slot when the OS scheme changes;
the initial defaults are Default Light by day and Default Dark by night.

Palette JSON owns UI colors. `src/theme/palettes.ts` maps them to the shared `--c-*` properties used by
the shell and Git surfaces: content, panel, alternate panel, border, foreground, muted text, accent,
accent foreground, hover, active, selection, success, warning, danger, activity bar, title bar, tab bar,
status bar, active tab and overlay shadow. Components use these semantic properties rather than fixed
palette colors. Swatches are small previews of the registered palettes.

Foreground and muted text colors maintain at least 4.5:1 contrast against each palette's content,
panel and alternate-panel surfaces across all registered palettes. Muted text remains secondary in
the hierarchy while staying readable. Shared form placeholders use full-opacity muted text; opacity
reduction on text is reserved for disabled or intentionally supplementary content.

`data-theme` contains the actual palette ID. `data-scheme` and CSS `color-scheme` describe whether that
palette is light or dark. The early [bootstrap](public/theme-boot.js) restores the last valid palette
cache only when its scheme and selected slot still agree. If the OS scheme changed or a cache is
invalid, the corresponding default palette establishes the first paint; authoritative preferences
and the selected local palette load next. This cache never writes preferences or loads remote code.

Default Light and Default Dark are available immediately. Other palettes load as local data on selection and
reuse their loaded module. Palette previews do not instantiate an editor, terminal or Git view.

### AI appearance

Use the shared dropdown, disclosure, selection and tooltip controls for AI surfaces. The five icon choices share the active gradient and selected preview; the default double sparkle is also the settings glyph. The project AI entry stays above ordinary in-app controls, and running requests use a breathing glyph and gold outline. Shared confirmation and prompt dialogs take precedence over the AI bubble; clear conversation uses danger styling. Outside clicks dismiss the bubble while preserving its conversation and active tasks. The compact usage details distinguish active context from project token totals.

Match each CLI to its own local product mark, including separate Antigravity and Gemini CLI icons.
Show local Agent detection results as soon as they arrive. A pending model list must leave
redetection available. Distinguish an installed CLI that needs an update from a missing one.
Settings, task overrides and project chat use the same model and reasoning controls. Preserve
explicit choices across catalog refreshes. Keep the provider visible for identically named models.

Custom model providers use a compact provider selector with a shared service icon and one labelled settings form, with model
IDs in individual editable rows. Keep independent connection tests for the default AI route and
the selected provider. Test controls align their result and button to the right; progress uses a
muted status and a busy indicator, success uses the theme success color and failure uses the
theme danger color. Running tests disable all competing test actions in the same window.
Provider choices wrap into at most two visible rows in a scrollable region. The Add button stays
outside it; long names retain full-value tooltips, and reopening or selecting a provider reveals
its button while preserving keyboard focus during selection.
Provider group names in shared model selectors retain their full-value tooltip. AI accent previews
and invalid color feedback follow the application language. Inline generation hints may truncate at
narrow pane widths so they leave room for the neighboring Git controls.

The [AI Agent design](docs/ai.md) adds an independent AI accent choice in AI settings. Gold-to-rose
is the default. Five built-in gradient presets use the same visual identity in both light and dark
schemes. The following seed colors establish their intended hues; rendered stops adapt to the active
palette and foreground contrast requirements.

| Preset                 | Light scheme stops    | Dark scheme stops     |
| ---------------------- | --------------------- | --------------------- |
| Gold Rose（金粉）      | `#805400` → `#A32869` | `#F4CE77` → `#F2A7CE` |
| Violet Blue（紫蓝）    | `#7139A6` → `#3259A3` | `#D3ADFF` → `#91B9FF` |
| Ocean Cyan（海蓝）     | `#215CA8` → `#006878` | `#8CBFFF` → `#82E2EE` |
| Jade（青玉）           | `#00654F` → `#426C19` | `#77DFCA` → `#B7E986` |
| Coral Sunset（珊瑚橙） | `#884800` → `#A23A47` | `#FFD093` → `#FFA6A8` |

Show five selectable swatches and a Custom option with a color-value text field and a live preview.
A custom value accepts a solid hex color (for example `#D8A85A`) or a linear gradient (for example
`linear-gradient(135deg, #F4CE77, #F2A7CE)`). Parse a bounded set of known color and gradient
syntax to structured values, including optional stop positions, and render local CSS/SVG from those
values. An invalid edit displays its validation error and retains the last valid selection. Save the
user's original valid colors, adapting only their rendered appearance. Presets and custom colors
follow the active palette across theme and system scheme changes. Validate text contrast (4.5:1)
and icon contrast (3:1) against their actual backgrounds, including hover/selection and intermediate
gradient colors; adjust stop luminance or use an accessible solid color derived from the selection
where rendering or contrast requires it. AI controls share the selected accent and a recognizable
sparkle icon. Success, warning and danger retain their own semantic styling for results and confirmations.

### Motion

AI motion uses one shared policy. `data-reduce-motion="true"` and the system reduced-motion media query suppress shimmer, border beams, magnetic offsets, spring overshoot, typewriter tails, mascot antics and one-shot activation bursts while keeping state, color and focus changes visible. Motion uses CSS/Web Animations and bounded frame callbacks. Do not add a general animation runtime for isolated controls.

The AI activation burst uses a warm accent sweep along the application's outer frame with a soft glow that travels at the same speed and a soft title sparkle synchronized with the AI switch. The AI trigger uses a 0.96 press scale, shallow inset shadow and a 300–400ms capsule-to-panel transition in both directions without magnetic displacement. If the user toggles the bubble mid-transition, reverse from its current size and position. Active tasks use a gentle pulse, a 1.5–2s shimmer and a 2.8s border beam. The AI dialog keeps a static emphasized border. Show the first reply chunk and single characters immediately. Keep cursor, short reply tail and chat control transitions subtle.

小美 crosses from the footer center to the version area in three progressively smaller hops with soft landings. While the window is active, local face and nose variants rotate on a bounded timer or operation state change, with the same three-hop motion to a new resting point in the free footer space. The dialog mirrors the footer character. Activation replays the introduction and disabling the character reverses it. Interrupted movement continues from the current pose. Light follows an arc in both directions when MeiMei toggles the conversation. Double-clicking changes the expression and invokes workspace Refresh on the active repository with AI on or off. The dialog title, operation feedback and idle greetings use the theme-adjusted AI accent. Quotes sit above the composer with a two-line preview, expansion and removal. MeiMei scales to 1.25 on hover and reacts to a single click with a small hop and a short line. AI thinking keeps a caption visible for the active task, above the AI footer button and clear of pointer input. Update progress changes the caption without cycling the character. Loading uses a subtle inner sweep without tracing the frame. A long press can replay one slower outer-frame easter-egg sweep. 小美 is a full lazy-loaded Aora Bot animation engine with local Git-operation states, no Aora logo usage and an MIT attribution in `NOTICE.md`. The independent 小美 switch stays available when AI is disabled.

The AI accent applies to in-app AI buttons, icons, contextual menu labels and task states. Native macOS
status menus follow system monochrome icon and text conventions. The Git footer AI entry is centered
independently of the branch/path groups and is about 4px larger than neighboring icons. Its compact,
upward-anchored nonmodal chat bubble has a directional arrow, a header close button, a scrollable
conversation and a composer with compact model and reasoning selectors and a wider right-aligned send/stop button. Typed text and user messages use high-contrast theme-adapted foreground and medium weight. Group model choices by the Agent's
configured source and GitGT custom providers and show the selected source unambiguously. Display
recent task Token usage in a compact, optional status control with current-project totals on demand.
Opening or closing it preserves the
Git layout; interaction elsewhere leaves it open and changing projects selects the current project's
conversation. Constrain the bubble to the viewport and respect focus, pointer, tooltips and reduced
motion. Task-specific AI controls follow their adjacent control size. See the [AI specification](docs/ai.md)
for interaction behavior and acceptance.

## Typography

UI and code/diff typography have independent size, weight and italic controls. The interface uses the
system sans stack. Its configured size choices are 11–16px. Code and diffs use the selected monospace
family, sizes 10–24px, weights 100–900, italic and optional ligatures. The interface defaults to 14px and diffs to 12px, both using system fonts with weight
400 and normal style. Explicit saved selections take precedence over these first-use defaults. Headings and native chrome retain their role-specific hierarchy.

[Local font faces](src/font-faces.css) package JetBrains Mono, Fira Code, IBM Plex Mono, Source Code Pro
and Smiley Sans. Fonts are requested by CSS only when used; no network font service or font scanner is
introduced. Consolas and the system choice use installed fonts with the configured fallback stack.
Legacy custom family names remain compatible with saved preferences. Smiley Sans has an intrinsically
slanted upstream glyph design. Available font files determine native weight and italic coverage;
requested faces without a matching file use normal browser font matching or synthesis.

Font files and their OFL notices stay together in distribution. The font list and allowed typography
values come from `app.config.json`; preference normalization stays in `src/lib/settings.ts`.

## Desktop layout

The frame follows the shared compact activity/navigation and workspace arrangement while preserving native
window controls. Repository groups occupy the first row and repository tabs the second. Closing a tab
releases its Git view; it leaves the worktree on disk. File state is a dedicated staging/diff/commit
surface, and history is a separate graph/filter/details surface.

Group drops change group membership; tab drops reorder within the same group. Keep those targets and
updates separate so ordinary tab sorting never calls the move-to-group action. Group menus place Pin to
left before Move left/Move right. Project tab menus place Move left/Move right directly below Pin to
left; those actions stay within the current group and pinned/unpinned strip.

The project-tab + menu is titled New and starts with New group, followed by the repository actions. The
group row's rightmost unique icon opens Group management; the welcome footer uses the same entry. Group
management lists every group including the protected Default group and supports multi-select deletion.
The dialog has fixed dimensions with a scrollable, compact group list. The list-check control sits beside
the title and excludes Default; group names are emphasized and toggle their checkboxes, while count tags
reveal a bounded, scrollable project list on hover with emphasized names and secondary paths; their cursor
is a pointer. New group
and all shell Delete actions use clear bordered buttons; destructive actions use a restrained danger
border. New group stays beside the header close control and Delete stays at the lower left, vertically
aligned with Cancel. The unchecked local-folder option is compact and aligned at the left of the action
row; selecting it opens a shared compact red confirmation with one warning sentence and no project/path
list; cancelling resets the checkbox.
The group row opens the new-group dialog on double-click and the New menu on right-click. The project
action, active project title and Git footer path open one
searchable known-project chooser. Keep Up/Down selection and Enter-to-open available while search
retains focus. Keep chooser rows compact and provide a close icon in the title row's upper-right corner.
Place the select-all list-check beside the chooser title, before its close icon.
The chooser supports selecting multiple repositories for deletion; its primary confirmation lists each
selected project in a bounded scroll region. Deleting local folders needs an unchecked opt-in; selecting
it opens the same compact red text-only warning, and cancelling clears the checkbox. Update all workspace
views and windows after deletion. With a result active, Left opens that project's context menu; Left or
Right dismisses a keyboard-opened menu, while Up and Down continue navigating its actions.
When Left opens a project or branch context menu from the keyboard, focus its first enabled action;
Up/Down moves through actions and Enter activates the focused action. In group deletion confirmation,
align each project-count tag to the right edge of its row.
Context menus opened from a project row stay inside the chooser's modal surface so the chooser remains
visible. A group context menu places an Open existing repository submenu above Open project
folder, with Open all first and that group's known projects below it. Open all proceeds in recent order
and reports when the workspace tab limit prevents opening the remainder.

Welcome places repository creation/opening, recent repositories and project groups in the workspace.
The welcome footer's Group management and Settings links use accent-colored semibold text.
Settings use a compact left navigation and a scrolling content column. Appearance presents mode pills,
day/night palette slots, grouped swatch choices and distinct code/UI typography previews. Controls
retain their focused target when settings redraw after a change. The workspace menu is anchored to its
trigger as a nonmodal popover and closes on dismissal without blocking unrelated controls.

On a repository page, the title bar shows the active project tab name as a compact project-list
trigger capped at 20vw/180px. The project name, current branch name and footer path use the palette
foreground color; the footer command-history icon uses the palette accent. The Git workspace footer exposes its path as a second trigger to the same searchable
list and caps its width at 41vw; the application status bar does not repeat the path. Both truncate long values and expose their full text through the shared
tooltip layer while leaving the operation status line room. Long top status messages truncate inside
their flex slot and retain the complete text in the hover tooltip. Directory scanning places its
selected path in that status line only while the scan is running. The
confirmation offers Import and Import and open; the latter imports every selected record with its
chosen group and opens only the last selected project.

Show progress, results and stop messages at the top left of the surface that owns the operation.
Workspace operations use the main title bar. Keep independent dialog feedback in a single line
beside that dialog’s title, without shifting its content or repeating it in the shell. Ordinary
notices last four seconds. Loading follows its task. Keep the ZIP cancel action beside its progress
and show cancellation in progress until the native result arrives. Preserve confirmations, error
details, logs, control states and local loading indicators where users need them.

Deleting a non-default group defaults to moving its projects to Default. Turning that option off
reveals an unchecked red folder-deletion option; leaving it unchecked removes project records only.
Folder deletion closes and releases open tabs first, applies the same path and worktree protections as
single-project deletion, stops on the first failure and reports the completed count and failing path.

On macOS, the Dock context menu is a flat list with Opened and Recently opened section headers. Show
open project tabs first, then up to ten newest recent projects that are not already open. Keep each
item on one line; truncate long names and expose the complete name on hover. Selecting an open item
activates its owning window; selecting a recent item opens it in the preferred existing window or a
new repository window. Place New Window, Edit file and Manual text comparison after the project sections, then provide Enter/Exit Full
Screen and Restart. Full-screen targets the preferred window; Restart uses the existing confirmation
and save flow. Windows keeps its native taskbar menu behavior.

The optional macOS menu bar item uses the system's native text menu and an 18 pt icon. All ten
flat monochrome presets adapt to system appearance as native templates.
The icon picker shows ten presets in two rows of five, with the selected choice emphasized and an
accessible name and tooltip on each icon. Keep Show GitGT, New Window, Clone Repository and
Open Local Repository above the three project submenus, followed by Edit file, Manual text comparison, Settings, Restart, Enter/Exit
Full Screen, Check for Updates and Quit.
The three submenus have the same ordering and project identity across windows, including full path
disambiguation for projects with identical names. Use native menu behavior and immediately honor
the saved visibility and icon preferences.

At smaller widths, preserve accessible action names, readable text and scrollable content. Do not
allow small status text to become the default action size. Native captions, system scrollbars and
pointer/text/disabled cursors retain platform behavior. A browser preview explains unavailable native
Git operations.

## Components and motion

Optional Git-flow, LFS and file-history tools use the shared transient dialog shell: fixed header/footer,
bounded body, consistent two-column fields, searchable selectors and no unsolicited microcopy.
Icon close actions and truncated paths/subjects expose full tooltips. Error details ignore backdrop and
Escape dismissal and retain both the header X and footer Close button. When repository status reports an
active operation with no unresolved conflicts, show a danger-text Return and abort action after Close and
Copy; this explicit recovery action aborts directly without a second confirmation and dismisses error
details only after success. Other Abort entry points retain their confirmation. Git Actions editing and Edit message
dialogs ignore backdrop and Escape dismissal; the X and explicit Close/Cancel controls remain available.
A nested confirmation owns Escape while it is visible.
The Git Actions editor keeps the user's saved action order and offers accessible move-up/move-down
controls. Each action can choose a semantic title color shared by the editor list and Actions menus.
The title places a `Show run output` switch beside Actions, with the switch before its small label,
and defaults it off. Off preserves silent execution with failure-only error details; on streams output
and the result state in a compact standalone dialog. Running from the external Actions dropdown
executes directly after confirmation without opening the editor. Running from the editor keeps it
open for both visible and silent runs; visible output opens its result dialog above the editor, while
silent success opens no result dialog. Runs started in the editor report there. Toolbar and automatic
runs report in the application title bar. Show success in green, failure or timeout in red and a
manual stop in yellow regardless of the output switch. The result dialog ignores backdrop and Escape
dismissal and can be closed explicitly after
execution finishes. Changing the switch saves it immediately and does not change the run-button label.
The setting travels with Actions import/export across platforms; scripts remain same-platform imports.
The output header places an accessible copy icon before the execution state; the log body supports
text selection and uses a text cursor. While an Action runs, the main Actions menu and the
editor Run control show a loading state and block another run. The native runner stops the script's
process tree after 300 seconds and reports the timeout as a failure.
Per-action advanced settings start collapsed unless that Action has an enabled trigger. Keep the
trigger controls in five compact rows: enable and uppercase event multiselect; project multiselect;
local branch text input with semicolon-separated names; per-action output; then automatic/manual
execution with prompt duration on the manual row. Use concise one-line labels (`Conditions`, `Projects`,
`Branches`) without a repeated `Trigger` prefix. Align project and branch controls after one shared
intrinsic-width label column so translations do not leave a fixed blank gap; place the branch count
inside the full-width branch input. Keep the question-mark help as the source of trigger explanations;
do not repeat it as persistent field warnings. After one second without input, and on blur,
Save or Run, trim whitespace around branch names and canonicalize separators to `; ` while preserving
escaped literal semicolons. Keep the duration field 48px wide and allow values from 1 to 99 seconds.
Keep shared control heights and switch dimensions fixed across value changes, align selection counts to
the right edge, and scroll the editor's content column instead of compressing its fields. Bound event
and project selections, truncate picker summaries with the complete selection in the shared tooltip,
and retain the branch count. Validate on Save and show validation warnings and save results in the
editor’s own top-left header. Keep the editor controls in place. Save and run still reject
invalid configurations, and import rejects an Actions document over 64 KiB. The prompt is a small
nonmodal popover anchored to the Actions toolbar button, with a direction
arrow, explicit Run and Cancel actions, no backdrop or outside-click dismissal, and a timeout that begins
when the prompt becomes visible. Clicking elsewhere leaves it open; only timeout, Run or Cancel removes
it. Cancelled or timed-out prompts do not run their script. Keep multiple pending prompts ordered and
dispose their timer, popup observer and listeners when the workspace leaves. Keep visible result dialogs
in a bounded FIFO; warn on overflow while allowing the script to finish.
Its lower-left bordered settings control opens the local environment-variable editor with Current
project and Global scopes; same-named variables are allowed across scopes and project values take
precedence when actions run. The environment help stays beside the dialog title as a keyboard-focusable
question-mark tooltip. The environment editor uses the same explicit close/save behavior and modal
tooltip layer.
Other Escape/focus/Tab behavior follows native control conventions; active writes cannot be dismissed,
and read-only dialogs release their reads and virtualized previews on close. Missing optional tools are
an explicit unavailable state, not an installation prompt or a forced default.

The global shell failure dialog follows the command-record information hierarchy: a localized time,
semantic severity and source badges, a repeat count when needed, the message and selectable details.
Use theme-provided status colors, the shared tooltip layer for the full source location, visible focus,
and compact text actions. Escape and backdrop input do not dismiss it; keep its accessible header close
action and explicit footer Close action available. Keep the backdrop flat without blur.

Use compact aligned controls, restrained borders and consistent surface spacing. Palette-provided shadow is
available for transient overlays; ordinary content remains flat. Do not add gradients, blur, decorative illustration, background animation or continuous render loops to desktop pages. User-requested Gravatar images and Git image previews are bounded feature content. Version/title heart feedback and refresh rotation are brief and respect reduced motion. The user-requested memory number uses a subtle CSS heartbeat with pauses, stops hidden/reduced-motion, and stays one text size smaller with reserved scale space.

Keyboard focus must remain visible. Selected palette buttons expose `aria-pressed`; settings navigation
exposes its current page; switches expose their name and checked state. The shared select enhancer
preserves native values, keyboard choice/cancel, disabled state and focus restoration. Destructive
worktree operations describe their consequences and require a separate confirmation. Still-open,
locked and stale worktrees refuse deletion with recovery information.

All four text diff modes use compact, aligned hunk headers with an ordinal and line
range. Side-by-side headers share the same row height and worktree actions remain in the target
pane. Stage and unstage actions use the main foreground text color. Selecting changed rows within
a hunk replaces its whole-hunk controls with selected-line controls; crossing a hunk starts a new
selection. The file heading shares the file list status marker, icon and aligned filename, with a
bold path and accent file extension or extensionless basename. Blame emphasizes the selected patch's affected lines
with accent text and a restrained accent background while keeping surrounding file content visible.
Blame-row hover details put the commit's local date/time on the first line in the accent color, followed
by SHA, author and summary. Shared hover tooltips preserve this emphasized leading line without rendering
repository-provided text as markup.

Keep the More icon immediately after Stage all and Unstage all. Each menu row has a count
badge. For a single change type, leave a space after the badge and use the file list’s status
letter and color. Mixed actions show only the count. Hovering over the badge or focusing the
row with the keyboard opens a scrollable list with each file’s status. Shorten long paths in
the middle, keeping the filename and extension visible where possible. Hovering over a shortened
path reveals it in full.

Separate discard actions from staging. End the unstaged menu with Discard all except additions
when applicable, then Discard all changes. Use danger text for both. Confirm discards with the
affected count and file list, marking files to be deleted in red.

Order the file view picker as List, Tree, Group in both file status sections and in local and
hosted history. Show the current view’s icon in narrow file status panels. Group uses collapsible
change-type headings. Keep the same file rows and locale-aware natural path order as List
within each group.

Align file status actions at the right of each group heading, separate from the disclosure
control. In Unstaged files, put Stage (+) first, followed by the red discard action. Use a
trash icon for additions and copies, restore for deletions and undo for other changes. In
Staged files, put Unstage (−) first and the checklist icon for selecting the group second.
Keep both actions available when collapsed. Omit them for conflicts, unknown types and
history. Keep the existing More menus and reuse their discard confirmation.

Control feedback remains brief. Both OS and application reduced-motion settings remove unnecessary
transitions without changing state. Date-order replacements show a loading status immediately, then
fade in the new history rows and graph together without moving lanes. Page disposal removes listeners
and cancels abandoned feature reads.
No idle polling or hidden WebView supports appearance. A separately enabled status refresh runs only
for the visible focused active project.

## Identity and evidence

The original [GitGT mark](docs/logo.md) has a recognizable, balanced tree canopy with five equal circular endpoints,
a central trunk, two parallel lower worktree lines with a small centered crossbar and a subtly rounded group base.
Its circular construction uses golden ratios and equal padding on all four sides. The application asset has only charcoal and off-white; the transparent
and black variants share its geometry. Welcome and About use the same canonical two-color application asset. Generic Git and grouping icons retain their own meanings.

Actual UI checks and their scope belong in [verification](docs/verification.md). Native GUI, installer and signed-upgrade acceptance require actual target environments.

## Alignment contract

- Form inputs and selects use 32px frames; compact filters, picker chips and menu rows use 28px.
  Compact input/picker helpers replace the standard height instead of stacking conflicting Tailwind
  height utilities. Checkbox tracks and marks are 14×14px with zero browser margin/padding; the mark
  uses a 3.5-unit SVG stroke and shares the track center. Unchecked borders retain at least 3:1 contrast against the panel and checked marks at
  least 4.5:1 against the accent in every registered palette. History reference filters use the same
  14×14px track, 3.5-unit mark and theme contrast foreground. Switches keep the 32×18px track and 14px thumb.
- Toolbar actions share a responsive 64–84×48px grid (equal widths within the window), a 20px icon row and a 16px label row. Short localized labels
  keep this grid readable while accessible names/tooltips retain the complete action.
- Font steppers and weight pickers occupy the same 92×28px control column. Theme and font choices
  use fixed grid tracks; sparse groups retain those tracks rather than stretching one option.
- File/tree rows reserve equal checkbox, status/disclosure and icon columns. Icons and controls
  align through flex/grid centers rather than manual offsets or font baselines.
- Dropdown surfaces use the same muted border, radius, 28px row spacing, neutral selected fill and
  accent checkmark in shell and Git views. System settings controls the shell language. Git Configuration may follow it or use a separately saved Git language.
- Filter selectors and other compact value pickers have a bounded trigger width. Long selected values
  stay on one line, truncate inside the control and expose the complete value through the shared
  tooltip. Opening the selector keeps option labels readable and selectable; long option lists scroll
  inside the available viewport instead of widening the page, toolbar or dialog.
- History sorting uses the full Date column header as a tooltip-labeled toggle; clicking anywhere in
  the header changes the order, and its context menu offers newest/oldest with the active order checked.
  Newest-first is the default. The history filter sequence is source, branch scope, remote visibility and tags, with
  graph density immediately after Show tags and a distinct icon for compact/default/comfortable.
  Keep Locate and scroll-to-top directly after history search. On narrow windows, shrink history search
  between 120px and 280px and compact the main Git action widths and gaps between buttons. Keep icon
  size, label size and icon-to-label spacing unchanged. Preserve horizontal scrolling
  whenever filter controls or toolbar actions cannot fit above their minimum width; never clip actions.
- Dangerous batch confirmations emphasize the affected count and put selected names in a separate
  bounded scrolling list. Tag deletion omits unrelated current-branch context; long Tag names wrap in
  the list and remain fully selectable.

Menus dismiss on pointer input outside the active surface, including native `<dialog>` backdrops whose
event target is the dialog element itself. Modal backdrops dismiss idle/read-only dialogs and cancel
confirmation prompts; active writes remain open until safe to close. Title Git labels always resolve
through the selected Git locale, and the blank-window action leads the grouped title menu.

The title menu's final red Quit completely action is separated from regular actions and requires a
second confirmation. It closes all app windows through their normal save and Git-idle lifecycle before
native exit cleanup.

Organize branches has four entry points: the sidebar branch-heading context menu, All branches context menu, lower-left current-branch context menu and the Branch dialog’s upper-right button. Share the context-menu action and availability, retaining the heading’s Flat/Grouped choices.

In branch, tag and stash browsers, bulk cleanup sits beside the header close action. Row context menus
separate destructive actions below a divider. The stash browser opens on the requested sidebar entry when available, otherwise the first row. With no selection Apply is disabled. Apply previous stash stays at the footer's leading edge. A confirmation can carry one explicit, unchecked destructive-scope option; its chosen
value is returned with the user's confirmation and rendered with the shared theme-aware checkbox.

## Popup placement

An open child dialog makes its parent inactive. Escape dismisses only the active layer and leaves input method composition alone. A keyboard-opened Git picker starts at its search field or first enabled option. Disabling the trigger also dismisses its menu. Recent-project menu buttons identify both the action and project.

Dropdowns measure the trigger and their content rather than guessing an offset. They use a 4px gap,
flip above when the lower space is insufficient, and retain an 8px viewport edge. Long menus scroll
within the chosen space. Right-click menus use the pointer. Native/fallback dialog popups convert
viewport coordinates to the actual fixed containing block; React menus remain in their owning modal
for accessibility. Shared-menu options draw the full keyboard focus outline inside the row. When a
row receives focus, the menu scrolls just enough to expose the entire row, including at the first and
last positions. Enhanced selects keep focus on their padded trigger while marking the active option.
Scroll/resize dismiss transient menus and disposal removes observers/listeners.

The local sidebar stays compact without a bottom search input. Branch search and operations live in
the shared shared branch dialog, opened from the status-bar branch name or all-branches row.

## Tooltips, inputs and workspace chrome

Every icon-only action has an accessible name and a hover/focus tooltip. Ellipsized text exposes its
complete text. The delegated tooltip layer loads on first interaction and measures only its current
target, including disabled controls and modal content; it does not scan, poll or observe the whole page.
The active tooltip follows live label changes, including the selected History sort order.
Hide the trigger's hint while its popup is expanded so the hint cannot cover the first item.
An expanded tree node or section without a popup retains its own tooltip.
Dismissal preserves the owner's latest title or its removal.

Text fields clear browser-native appearance, margins and shadows. Standard fields use 32px frames,
compact fields 28px. A focused text field has one accent border; button/checkbox keyboard focus remains
visible. Commit/saved-search popups reserve a stable 370px frame, clamp to available space and position
before becoming visible, so loading or filtering cannot flip the popup after its first paint.

The titlebar's right edge contains Home, Restart and Settings before platform caption controls.
Group and project rows have separate horizontal scroll strips; add actions remain at the right edge.
Pinned groups/tabs occupy the left strip, with their own bounded scrolling when necessary. Context
menus toggle pinning, which persists across reopening. Dragging preserves pin state, shows a dashed
source placeholder and destination outline, and scrolls near strip edges. Groups open all their open
projects in one independent window through their context menu; that window does not replace the main
window's workspace configuration.

Settings retain their scroll position when the same section redraws after a preference edit. Changing
sections starts at the top. Focus restoration uses preventScroll, including enhanced select controls.

## Recent project and footer layout

Welcome uses two equal recent-project columns and at most six cards. More opens the bounded complete
local project record with name/path/group search; long values expose full text tooltips. Clickable
labels and controls use pointer cursors, selectable/editable content uses text cursors. Search fields
have no decorative magnifier and the WebView's default Back/Reload context menu is disabled.
Enabled context-menu rows keep the pointer cursor, including the selected row; disabled rows retain
the not-allowed cursor even when keyboard-highlighted.

The title single-click opens the most recent workspace; double-click opens Home. An empty recent
list uses the same brief heart feedback as the footer version. Git busy text appears brightly in the
title until completion. Refresh rotates for at least 500 ms. Group/project drag uses an unchanged
native drag ghost with a dashed source placeholder; blank-row double-click adds a group/project.
Workspace metadata updates merge by project/group identity across windows, retaining other windows'
projects and fields. Nested context menus retain their parent, with Escape dismissing the top layer.
The Window menu provides a new blank Home window and Hide without closing the process/state.

Current-branch tracking labels share the accent foreground contrast; detached HEAD uses the same
badge treatment. File-type icons use the compact bundled Material suffix atlas with generic folders. In
status and history file lists, status marks and file icons use centered 14px marker boxes; path line
height follows the selected interface font and its text receives a 1px optical lift. Their centers
line up across row heights and font sizes. Tree folder chevrons start in the checkbox column in
file status; the nested indentation is shared with history trees. Deep expanded trees reserve
space for the row controls and filename, allowing horizontal scrolling without changing flat lists.
Status letters independently retain change colors.
Submodules use nested frames, distinct from grouping and worktree glyphs. Diff row
selection uses a faint overlay and retains red/green semantics. Split diff panes contain long lines
independently. Drag ghosts retain a solid border; the vacated source slot uses a dashed placeholder.
Footer memory text has slightly stronger foreground contrast, and Install update sits beside version.
`--c-fg-emphasis` names the theme foreground; `--c-fg-emphasis-light` is shared across palettes and
sits between that foreground and muted text, with a slightly softer mix than before. Reuse the light
tone for the memory readout, grouped-sidebar folder icons and today's history timestamps. Other history
dates remain muted, while the selected commit detail time uses the emphasis tone. The theme accent is
independent and unchanged. The create-worktree menu action has one dedicated accent-colored icon.

Global preference controls form one Switch group. Existing extended Git modes remain unchanged until
that setting is edited. Conflict rows and resolution controls use a warm
orange exclamation glyph, distinct from ordinary deletions. Clone source inputs show an inline loading,
green-valid or red-invalid state and include HTTPS, SSH/scp and Git protocol examples. About's complete
preference path aligns right; its blue repository and issue links include external-navigation glyphs. The small blue Powered by AoraBot link sits below the MeiMei label.

Reference emphasis follows current HEAD/branch > other locals > remote HEAD > remote branches >
local tags > remote tags. Multi-source prefixes have distinct theme-adapted colors; a single source
keeps uniform remote text. Remote tags always retain their source prefix so they remain distinguishable
from local tags, including with one source. Both ahead/behind metrics appear beside local refs.
Only the sidebar counts open previews. Hover briefly over ↑ or ↓ and move into the preview to
read it. Leaving both dismisses a hover preview. Click or activate by keyboard to focus the menu.
Keep branch navigation and checkout separate. Counts in history remain static.
Deletion prompts use secondary text with spaces around the brighter, bold target name.

Remote branches use warm emphasis above neutral local/source tags. Multiple source prefixes use subtly tinted blue/violet tones. Ahead and behind occupy separate contrasting bordered badges with direction arrows and spacing, including on the current branch.

Current branch/HEAD badges lead local branches, then remote HEAD and other remote branches, then local/source tags. Names use adaptive middle ellipsis inside the existing column; short local names are protected and every full name is available on hover. First compress names to keep every branch visible. Only when even the smallest legal labels cannot fit may the lower-priority branches enter a separate branch +N counter; retain the leading HEAD/current badge. Tags have their own neutral +N counter, while branch overflow uses the branch lane hue. Hover and click expose only that counter's complete omitted names. References never expand the column or add an internal horizontal scroll strip.

Conflict resolution opens by default for a selected text conflict. Show the status above a separate
row with the three side choices on the left and red Mark Resolved aligned on the right. Each conflict block repeats
its three content choices above labeled current/ours (red) and incoming/theirs (green) panels. Show
nearby context and normal diff changes. Fold long stretches outside the blocks with an expandable control and
keep full context available in Unified. Narrow panes wrap action labels and controls in order.

The conflict status line carries the current file’s remaining block count and compact previous/next
arrows in Conflict resolution and Unified. Keep both arrows available across visible unmerged files, even
when the current file has no previewable blocks. When one file remains visible with a single block,
show only Locate. Use the selected background and accent edge on the target header so a jump
remains visible even at the end of the scroll area.
Keep keyboard focus on the navigation control and preserve expanded context within the file.

Shared Git concepts follow standard Git GUI terminology in English and Chinese; GitGT-specific workspace
concepts keep their own names. Action/title labels omit trailing ellipses; prompts/progress retain
necessary punctuation. Do not show extra explanatory microcopy under ordinary controls. Actual
status/error text, remote URLs on hover and warnings required by an active setting stay available.

The Remote toolbar action uses one button without a chevron. Open a sole remote directly or show a list of names at the button. Management belongs in Configuration → Remotes.

Configuration navigation uses short single-line labels, 28px rows and complete tooltips. Compact toolbar/menu labels stay on one line and ellipsize inside their allocated
width. Settings labels may use two lines; editable content, Git output and error/detail bodies retain
their own scrolling/selection behavior. No label expands the window, column or control bounds.

Graph lane and branch labels share a color source. Emphasis is expressed through fill, border strength
and weight, not a different unrelated hue: current/HEAD > locals > remote HEAD > remotes > local tags >
remote tags. Multiple source prefixes retain subtle differentiation. Filled current labels select a
contrasting foreground from the actual theme color; theme changes do not add polling or per-row listeners.

Filled Git actions use shared normal/hover foreground-background pairs. A palette update computes
contrasting text once for primary and destructive colors; ordinary neutral hover styles cannot replace
their backgrounds. Disabled actions use an opaque subdued foreground/panel pair, without fading white
text into a light surface. Shell primary hover preserves the text/background contrast and uses a small
inset edge highlight. Every shipped palette has readable accent foregrounds.

## Localized dialog layout

Dialog titles and fixed-height table headers stay on one line, truncate within their tracks and
expose complete hover/focus tooltips. Interactive rebase uses a short Edit contents column title with
the complete Pause to edit contents action in its tooltip, a 32px header and shared column tracks
for every row. Checkboxes align to the row center. Tables scroll inside their bounded viewport when
the window cannot fit all columns; they never expand the modal.

Interactive rebase displays its replay plan newest-first while retaining Git's oldest-first sequence
for execution. The Date column has no sort toggle. Expanded squash groups show their resulting commit
first, followed by the included commits in reverse order; Move up/down follow this visible order and
move a selected group as one unit. Selected commits use the row selection background; the Edit checkbox
marks Git's pause-to-edit action. Double-clicking a commit row or squash-group row opens its message
editor. Selecting a squash group keeps Edit message available for the generated cross-platform plain-text
summary, and Reset returns the original plan. Icon-only move controls and group disclosure controls have
localized action names and shared hover/focus tooltips, including while disabled.

Merge direction uses a solid source-to-current arrow. Rebase direction instead labels the current
branch and base in vertically stacked cards on the left, joins them with a plus, then uses a dashed
replay arrow to the rewritten current branch. Keep branch names on one line with ellipsis and a shared
full-name tooltip; retain the existing history-rewrite warning and operation controls. Never make the
direction look like a checkout or an ordinary merge.

Dialog headers and footers do not shrink into their content. Action labels have their own truncated
text span and tooltip; footer/tool actions can wrap as separate buttons. Necessary warnings may
wrap in their own content area. Narrow history/stash previews stack their bounded file sidebar and
diff; long subjects use at most two lines and preserve their complete text in a tooltip.

## Empty file state and date columns

The empty state replaces only the upper file-list/staging/diff surface. The lower commit message
and options remain in their normal form and keep their draft while files appear/disappear. This
layout change does not introduce submission rules or change Git actions. Default history/rebase
date tracks reserve 26ch for common configured formats; manual narrow columns retain ellipsis and
complete time tooltips. Branch chooser rows prioritize complete timestamps before commit subjects.

## Current interaction details

A paused Git operation does not dim unrelated actions or lock editable signing/push options.
The commit composer keeps its existing Bypass checkbox in history continuation and ordinary commits.
Continuation defaults to checked and honors an explicit opt-out without adding a policy notice or changing the layout. Conflict banners distinguish remaining conflict
content from content awaiting explicit index resolution in every diff layout. Refresh reflects
external staging/continuation and never stages content itself.

Sidebar local-branch double-click and context-menu Checkout execute directly without a confirmation
dialog. Single-click still locates history. Footer/shared branch pickers, their context menus, history
and tag checkout keep their existing confirmation behavior. Native Git validation and errors remain.

When detached, selecting Current branch selects and reveals the actual HEAD row on its graph lane.
It does not substitute an old local branch, select the first visible commit or check out a branch.

The title-bar restart control uses its own restart glyph rather than reusing the refresh/filter
symbol. Project and group strips keep their existing double-click empty-space behavior and also open
the same contextual action on right-click; actual tab, group and button targets keep their own menus.

Typed input/textarea values use the primary theme foreground and medium weight independently of
secondary parent labels and native placeholder text. On focus, populated fields place the caret at the
end; while a field stays focused, later pointer clicks and selections keep their native position.
Commit message textareas have fixed dimensions and no native resize handle. Existing Push-after-commit targets remain
semibold/accent, or danger for one-shot force push. A missing first-push target name uses the accent
color and its parenthetical “created on push” annotation uses warning yellow on the same row.
In the Push dialog, Force push keeps the normal button fill and adds a solid 2px danger border; the
commit action retains its existing force styling.
Branch/tag
remote-delete and force-delete choices
use danger-colored labels; ordinary push-tag choices retain normal text.
Linked worktree tabs have dashed frames and unchanged project-name text; their toolbar omits Worktree.
Worktree creation selects fill their field row. Searches retain focus through loading.

Overflow counters use semibold digits and distinct bordered surfaces: branch overflow follows the branch lane color and tag overflow uses a neutral surface. Both remain visible beside the commit message without changing reference priority.
File-name status emphasis uses the existing theme colors for additions, deletions and renames.
Single-file history reserves nonshrinking path rows and a bounded list/diff area; long paths expose
full tooltips and never collapse into the preview. Offered update notes use an independent card below
controls, with real release version/publication time, using the shared time format.

Prefer one scrolling owner in the same direction, especially sidebar lists. Virtualized descendants use the sidebar viewport and do not add nested vertical scrollbars. Independent list/diff panels may each scroll inside their own fixed area; single-file history fixes its path rows and list track, with the remaining height for diff and no outer modal scroll. Batch tab close actions follow the visible pinned/group order and leave all directories untouched.

History descriptions reserve at least 10% of their column for the ellipsized commit subject; references use the remaining space first. This replaces the earlier fixed 30-character reservation. Keep HEAD/local/remote/tag priority, collect tags and extreme branch overflow into separate +N controls, and never expand the column.

The leading history search button opens the mode menu. Show a magnifier for normal search and
a code icon for code search. During a search, replace the icon with a loading indicator and keep
the existing results visible. Both modes share saved searches and keep separate recent queries.
In code mode, choosing an entry only fills the field. Keep the `.*` toggle and place an accent-colored
Search button immediately before the history button. Clicking Search and pressing Enter run the
same query. Show Clear only with input and reserve space for the visible controls. The code results
footer owns paging in batches of ten and cancellation. In both modes a single click shows details.
With filters unlocked, double-clicking a result clears the query and locates the commit in normal
history. Preserve the lock and current results when a jump would require changing locked filters.

Use one **Compare…** action per single-item context menu. Keep **Compare tips**, **Branch review**,
**Compare working tree** and refresh in the read-only dialog header. Place swap between the two
revision pickers and show resolved IDs beside branch and tag names. Keep file previews usable while
commit counts load. Show the file range separately from the relationship between the two tips.

For two revisions, center the clickable shared commit between the sides. Collapse matching tips
to one label. Use a straight line for containment and a fork for divergence. Draw solid lines on
demand in Canvas, keeping text and actions in the DOM. In review, highlight only changes on the
right since the merge base. If a unique base is unavailable, show the reason and omit the line.
Omit the history row for the working tree.

Only nonzero counts open a unique commit list. Keep its direction above the rows and, for multiple
pages, pin the localized range, total and paging controls there. Reuse file selection and text or
image previews. Show untracked files separately from tracked line totals. Keep file totals and
paging in the footer.

For text in all comparison modes and commit recovery, offer **Blame** beside Unified and Split.
Show one side at a time, initially the right when available. Label the available side for added
or deleted files. Let users switch when both sides have content. Identify the merge base on the
left in branch review. Keep the selected commit subject visible in recovery, distinguish HEAD
from the old commit and report branch creation in the recovery dialog’s own top-left header.

Branch and history Merge dialogs show a compact advisory estimate. Only expand conflict paths on
request. Keep actions and options usable while the estimate loads. Use subtle visual feedback for
search, comparison, sidebar previews, merge estimates and conflict navigation. Keep timing, focus and
scroll behavior independent of the animation. Honor system and app reduced motion settings.

Tab/group drops use the hovered target's left/right half to insert before/after it. Left-to-right movement must reach the position after the target, including the final tab; exclude the dragged item when finding the successor. A same-group tab drop reorders the tab without invoking group movement; only a group-row drop changes group membership. Preserve pin state and the pinned/unpinned strips, group membership, current view, native ghost and dashed placeholder.

History toolbar places Locate current branch (Locate HEAD when detached) immediately after the search field. Explicit jumps/top use browser-native smooth scrolling, while system/application reduced motion and viewport restoration use instant movement. Select the destination immediately, retain virtual rows, avoid loading intermediate pages for animation, and suppress paging caused by programmatic scroll until scroll end or actual user scrolling. At the top of a noninitial page, load and prepend the preceding page while restoring the visible commit and pixel offset; the bounded page window drops only the far edge. Return-to-top reads page zero directly with current filters. Fresh Git status follows the current HEAD when its branch, SHA or upstream ahead/behind counts change, independent of the operation name. Complete branch/tag +N text is reserved before labels; if actual font/border widths still overflow, hide another trailing label rather than clip a counter.

Follow SourceTree's observed placement while keeping GitGT's existing `--date-order` history input. On an
unfiltered, clean query, lane 0 starts at the first commit returned by the active query; in All Branches,
that may be a remote tip even when checked-out HEAD is older or outside the page. A single-branch scope
naturally starts at its selected tip. Treat an uncommitted working tree as a future synthetic display node:
its `*` row occupies lane 0 at the latest end (last row of the final page in oldest-first order), and the exact checked-out HEAD ancestry also uses lane 0 when that path
belongs to the query. Other commit paths shift right while preserving their relative order and colors. If
the exact HEAD path is not loaded or is outside the scope, keep `*` disconnected at lane 0; do not invent
a commit or connection. The observed SourceTree `origin/uat` lane 0 is from a clean history view; this
dirty-worktree rule is GitGT behavior, not an observed SourceTree dirty-view result. A partial result
reserves its baseline only when the exact SHA appears. Parent paths leaving HEAD resume their lane colors.
Preserve the same SHA-to-lane mapping when display order reverses. A bounded page restores saved lanes and
shows a continuation marker when earlier graph context is missing. Each real parent path stays on its lane
through intermediate rows and meets the shared ancestor only at its actual commit node. As lanes end,
compact the surviving tracks left in their existing order and colors so width follows parallel histories.
Branch and tag badges never create lanes. Use 22 CSS px lane origin, 11 CSS px spacing, 1.5 CSS px strokes,
3 CSS px ordinary-node
radius, 4 CSS px HEAD/working-node radius and the selected row height. Keep straight vertical runs and use
one row-bounded path per real lane change. Keep isolated bends and vertical tangents at real nodes.
When two or more tracks keep moving left together across adjacent rows, continue their motion
through the shared boundary instead of stopping there. Match the slope on both sides without
moving the row boundary, adding lanes or staggering individual tracks. Use a single cubic Bézier
for conservative row-local routing where a shared transfer cannot be confirmed.
Visual order governs a confirmed group. Align its start and finish on horizontal commit-grid levels,
including the left commit center. Minority paths follow the group's timing even with unequal shifts
or interleaved arrivals. Reclaim released lanes for surviving paths before placing new outer parents.
Use a straight diagonal between two short quadratic Bézier corners. Prefer one shared half-row for
incoming paths and compaction when the next row confirms the target lane or actual commit node.
After the turn, continue vertically. Minimize the transition and number of bends.
A short cubic is an exception for a single arrival and a contiguous group of equal, same-direction
shifts with clear corridors, no lateral departure at the node and a proven minimum spacing.
Use the same cubic profile for the entire group. If any condition fails, the confirmed group keeps
its aligned straight spans and short shoulders. At matched consecutive dense joins, share the
shoulder clock where possible and let each fan reach its actual node.
Split a diagonal at the row boundary without adding a bend or changing the logical lanes. Each
bundle shares one vertical profile. Derive routing from topology, lanes, row geometry and mathematical
clearance. When space is tight, allow local overlap while keeping every
real node endpoint and lane color. Draw the muted working route first as an underlay from the lane-0
`*` marker to the exact HEAD path. When a real path joins that lane, carry its existing color over the
remaining muted segments to HEAD; subsequent joins add overlays in stable graph order, so each covers
earlier colors only on shared geometry. This paint-only layer must not alter SHA, parent edges, lane
allocation or route colors. The twenty-color cycle starts with blue,
purple, green, yellow and cyan. Adapt the colors to the active theme without changing their order.
Tags stay neutral and ahead/behind retain semantic colors. The history graph's ahead/behind count
badges keep their semantic fill without a visible border; other reference badges retain their current
border treatment. Draw visible rows and boundary segments
in one SVG, keep it below the sticky opaque header, and clip horizontal overflow to the Graph column.
The column remains independently resizable. Full graph, filter and reference behavior is in
[the standalone graph specification](docs/git-graph.md). Commit-detail refs use neutral tags, wrap without
horizontal scrolling and have a copy button for all refs.

In clean history, derive graph lanes from the first ordered commit and actual commit ancestry. With uncommitted
changes, place the synthetic worktree marker at lane 0 and reserve lane 0 for its exact HEAD ancestry when
the query can confirm it; keep other histories in their relative order to the right. If the HEAD path is
outside the scope or cannot be confirmed, leave the marker disconnected at lane 0. The marker is not a
commit and does not create a parent edge. When several refs resolve to one commit, they share its node; one
parent can still have multiple independent incoming lanes. Do not join at an unrelated stroke or invent
commits for history outside the bounded result.

Branch row context menus share one set of single-branch actions, including Jump to; bulk deletion stays in the dedicated section/header action and never appears on an individual branch. A selected stash context menu contains only Apply and Delete for that entry; Apply previous and Clear all stay with list-level controls. Remote branch rename emphasizes the editable name with light danger-red text and a subtle red border, while local branch rename fields retain the standard input style. Command history keeps the newest 99 records first and expands only the newest row when opened. Each one-line row shows time, operation, shortened command and a distinct success/failure/cancel/abort/other badge; clicking the row toggles its detail, and the adjacent copy icon copies the full record. History, execution details and errors share the same record header and terminal-style output hierarchy.

Tag sync opens the same bounded preview from either sidebar tag context menu, the project title menu or
the application Git menu. Change rows distinguish added, updated and locally removed tags. When more
than 100 names need review, a separate `+N` pill stays at the bottom of the list; its interactive
tooltip shows every omitted name on its own line in a fixed-height scrolling surface.

Reference overflow hover text opts into the shared interactive tooltip layer. It allows pointer entry, native text selection/copy and internal scrolling, stays within the viewport, and retains selected text until dismissal. Other tooltips remain noninteractive. Leaving uses one short delayed close; outside interaction, Escape, blur, resize and disposal remove it and clear timers. Tag counters retain neutral normal/hover colors, distinct from the branch lane hue.

Tag +N uses a faint dashed neutral border in normal and hover states; branch +N keeps a solid lane-colored border. Both counters remain distinguishable from the adjacent commit subject.

Footer adds Tags and Stashes icon shortcuts after branch sync, opening the same sidebar browsers. A Copy project path icon follows the displayed root. Project tab menus include Copy project path, Open project folder and Open terminal, using explicit OS tools for the authorized project.

The footer path and Copy button form a right-aligned group with a 4px gap and a 4px trailing inset.
The path opens the shared project list; long paths truncate at 41vw with complete tooltips and remain selectable. About and the footer display
synchronized download progress; after verification both expose the same primary Install update
button. Progress is noninteractive and remains visible through page changes.

Git Configuration includes **Fetch all remotes on refresh**, enabled by default. It applies to workspace Refresh and double-clicking MeiMei. Turning it off keeps both actions local. Standalone Fetch and background Fetch keep their own settings.

The Git configuration dialog uses one Save/Close footer for all edited groups. Group changes retain drafts; unchanged values are skipped. Its own header shows success for a complete save or an error for a failed or incomplete save. Retain unsaved drafts. Hidden visited groups cannot receive keyboard focus; unvisited groups do not mount.

The history graph footer places an icon-only, tooltip-labeled scroll-to-bottom control immediately before Load more. It requests the last page of the active history directly, skips intermediate pages, then scrolls to its final row while respecting reduced-motion preferences.

Windows uses three caption controls: Minimize, Maximize/Restore and Close. F11 and double-click on
Maximize toggle fullscreen; this is the explicit window-shortcut exception. Chrome state is read
on resize, not polled. The outer application surface has rounded corners, with maximized/fullscreen
windows using the platform's square frame. Title context menus collect Home, Settings, Restart,
repository entrypoints and state-aware Git operations. Move to group is a nested menu, not repeated
flat actions. Empty groups disable folder/terminal actions; multi-project groups offer project submenus.

Push rows and header share column tracks; tracking checkboxes are centered beneath their header.
An untracked checked-out branch uses an indeterminate row checkbox until first-push tracking is
explicitly selected. Missing remote destinations remain empty until selection, then use muted italic
text and a dashed border with a “created on push” label; known remote refs keep their normal style.
Unchecking an untracked branch clears its pending tracking choice and destination; unchecking Track
also clears that virtual destination while leaving the selected branch in its indeterminate state.
When Track clears an inherited target whose name differs from the local branch, reuse that same mixed state. The destination menu keeps the local name available even when the selected upstream differs.
Branch/tag browser single clicks locate without dismissal; selection checkboxes remain independent.
All-branches and tag dialogs have a top-right Close; refresh precedes filtering/search, and list-level
checkboxes align with the corresponding list edge. Reference filters use short All/Local/Remote labels.
Remote Type cells add `source.Remote` only when multiple remotes are configured. Branch dialog rows append
warning-colored parenthetical status tags after the name for local-only branches and branches used by
another worktree. A branch used by another worktree cannot be selected for deletion, including force delete.
Branch dialog and Branch search rows show the current branch first, then worktree-used local branches,
remaining local branches, and finally remote branches. The sidebar keeps Git's returned order for local
branches. Its current-branch emphasis remains, and a small yellow Git-branch icon marks worktree-used
branches in the sidebar and Branch search popup without changing their actions. The current project branch name uses the primary
foreground and semibold text in the All branches dialog, Branch search popup and Push dialog.
Branch search and management results support Up/Down movement, Enter checkout and Right-arrow history
location. Left opens the active row's context menu; Left or Right dismisses a keyboard-opened menu and
returns focus to the list, while Up and Down continue navigating menu actions. Mouse-opened context menus
keep their existing keyboard behavior. A context menu opened inside a modal stays nested above its parent;
dismissing that menu returns to the still-open modal. In branch deletion, enabling Force delete changes
the Delete action to a solid danger button; without it, the action keeps its existing lighter treatment.
Destructive branch/tag actions and list-level choices use danger-colored text; cleanup uses red menu/control text and one explicit preview
confirmation; unmerged branch inclusion is a separate choice.

## Remote groups

In Auth → HTTPS, align the GitLab/Gitea choices with the left edge of the Host and Username fields. Allow the choices to wrap within the form. Add remote group has one Add account action beside the account heading, including when discovery finds no account. It opens the shared platform token form with GitHub, Gitee, GitLab and Gitea choices aligned to the form’s left edge. Show the service address only for GitLab and Gitea. Use that same flow from the token account picker and empty state. Returning preserves the group name and the selected projects for the same identity.

Place Add remote group last in the tab add menu with accent text. Use a cloud and the platform name for a group, a distinct remote icon for its tabs and the namespace for duplicate names. Show saved Git accounts and detected SSH identities in one selector, once per platform login. Keep the detection action next to the account. Git Configuration → Auth groups HTTPS, Platform access token and SSH in one tab strip. Underline the active tab in the accent color. Arrow keys, Home and End move selection and focus. Preserve separate drafts across tabs. When credentials are missing, link to that same surface and preserve the draft group name on return. Authorize opens the selected identity and the provider’s token page in the system browser. Get token reopens the page. Match both authentication menus to their trigger widths. Keep saved credentials masked. The eye reveals only an explicitly selected GitGT platform token or the current draft. Hide the saved value after 30 seconds, on blur, navigation or an account change. It is read-only and separate from the draft.

Show loaded and selected counts separately. Keep the verified login in the status area. Put compact counts alongside the GitHub filters for loaded, owned, shared, organization and selected repositories. Distinguish a paged window from the account total. Offer the organization selector only within the organization filter. Prioritize actionable authorization warnings. Exact path lookup stays optional. Select all applies to filtered results. A centered dash indicates a partial selection. Open new and returning groups on their searchable home with the host, platform identity and visible project paths. Match local list density and number alignment. Replace the normal group or tab icon with the local pin when pinned. Keep the home tab and the Visible repositories icon immediately after it fixed at the left as project tabs scroll. The title bar switcher searches only the current group’s visible repositories. Distinguish a pending lookup from an empty result. Git configuration has one Test connection action with feedback in its own header. Keep selections across pages within one identity. Confirm closing from the tab, context menu and native menu. The group and its Visible repositories action remain accessible after the last tab is hidden. Never auto-open a neighbor.

Place keyboard-focusable question-mark tooltips beside the global credential helper, both SSH file labels, and the effective SSH and agent headings. Keep help outside each input label so focusing a question mark cannot focus the field. Keep detected paths selectable, separate saved SSH paths from unsaved edits, and distinguish an empty agent from an unavailable agent.

Use the independent remote workspace with a sync action, last refresh time, clone action and read-only Issues. Display Open local copy beside Clone locally for matched imported copies. When several match, let users choose by path. Mark known local copies in the picker without moving focus as results arrive. Use the toolbar information icon to open repository details with copy actions for web, HTTPS and SSH addresses. Offer ZIP export only in the target commit’s context menu. Show copy feedback in the owning surface’s upper-left title area and ZIP progress and cancellation in the window title bar.

Reopen Visible repositories with the current selection and recent directory. The remote graph follows the local history layout, with the range and Load more below the graph, a file selector above commit details and diff mode in the file header. Use compact reference rows with aligned commit IDs and lightweight actions. Keep PR and Issue filters in the search toolbar when space allows. Use the local row selection color and tabular digits for numbers, dates and paging. Keep page controls below each list, including searches without matches on that page.

In the lower right, clicking the address opens the browser. Keep the adjacent copy icon separate and copy the full web address even when the link is truncated. Show copy feedback in the workspace title bar.

Only history offers All branches. Place locate, top and filter lock controls beside search. Show tags is off by default, next to the reference selector. Use the shared date heading to reverse the loaded window and preserve selection. Keep the visible commit in place when density changes. Allow tip location even after paging past the first window. Reuse local commit details, row copying and context menu copy actions. Place Ignore whitespace changes beside the diff selector and offer line attribution when the revision is known. For forks, identify the current or upstream repository directly in the Issues view. Mark public GitHub browsing as read-only. Keep writes and authenticated line attribution unavailable in this mode. Remove inaccessible content on denial. Display an empty description explicitly and show the discussion independently. Keep token page alternatives secondary until the first page opens.

## Text comparisons and code color

Use one dropdown across workspace, comparison dialogs and hosted previews. Order the options
as Unified, Word Diff, Side by side, Flow Diff and Blame when available. Keep word marks
visible behind syntax tokens. Only Side by side shows an arrow button beside the menu.
Start with columns. The arrows depict the current layout, horizontal in columns and
vertical when stacked. The button toggles layouts and the tooltip and accessible name
describe the next action. Keep the two panes and row selection intact.

Offer Flow Diff immediately after Side by side. Keep the two original line number columns
near the center ribbon. Use theme-aware green for additions, red for deletions and blue
for modifications. Preserve in-line edit emphasis and row selection with syntax colors.
For every addition-only or deletion-only block, draw one horizontal dashed guide on the
empty side in both Side by side layouts and Flow Diff. In Flow Diff start it at the ribbon
tip and continue into that pane. Use theme colors and keep guides noninteractive.

Git settings → Preview can reveal a code icon just before Ignore whitespace changes.
Keep the icon hidden by default and unpressed for each new preview. Show it alone in Blame.
Preserve image controls. Right-align the optional Three-way comparison switch in the
conflict toolbar. Keep it off by default. Show synchronized read-only Base, Ours and
Theirs columns with change navigation above the existing resolver.

Truncated current-branch labels, empty preview titles and missing-remote messages retain their full text in the shared tooltip layer.
