# Verification

GitGT checks its own implementation. Prior results from source projects do not establish GitGT
acceptance. This record separates source gates, actual Git behavior, OS UI and package integrity
from unrun installation and upgrade checks.

## Linux download choices and product guidance

The complete sequential `pnpm verify:local` source gate passed formatting, i18n, TypeScript, 1,597 frontend tests, 66 script tests, Rust check and 588 Rust tests, with six opt-in Rust cases ignored. Following the final website copy and responsive anchor adjustments, all six website suites passed 50 tests and locale parity passed for eight languages. Final website JS/CSS gzip measured 48,839 / 49,152 bytes; images remained 1,045,353 / 1,048,576. Desktop code, update policy and budgets did not change.

Regression properties cover all published manual installer formats in either asset order, separate checksums, an unchanged recommended hero download and DEB focus preservation across locale changes. Release-description properties preserve the exact two authored update-note languages when the separate Linux package guide is appended. Both README files passed local file/heading link checks, and the four bilingual storyboards retained continuous shots, timing and narration references.

Rendered Edge acceptance on macOS used the real v0.1.28 metadata: both Linux links, sizes, hints and checksum controls appeared alongside macOS and Windows. All eight locales retained two Linux choices, eleven feature rows and eight FAQ entries without horizontal page overflow at 320 pixels. The anchor regression property is that the settled destination starts below the sticky header: long Japanese and Spanish navigation passed at 320 pixels (208 versus 189 pixels); Spanish also passed at 390 (208 versus 105) and 900 pixels (128 versus 106). Desktop Chinese passed at the normal viewport (96 versus 76). Linux FAQ expansion also worked with Enter; light/system and dark layouts were inspected. No new listener, timer, process, request or retained collection was introduced.

The existing public v0.1.28 release description was amended with the same bilingual AppImage/DEB guide. Its published tag, installer assets and signed updater files were retained. This website/documentation follow-up did not exercise Linux/Windows installer UI or a signed two-version upgrade.

## v0.1.28 footer tools, video and UI review

The complete sequential local source gate passed formatting, i18n, TypeScript, 1,591 frontend tests, 65 script tests, Rust check and 588 Rust tests, with six opt-in Rust cases ignored. After adding the three selected tooltip fixes, the affected workspace, file status, preview title and website suites passed 258 tests; TypeScript was rechecked. The final `pnpm check` then passed all 1,596 frontend tests, 65 script tests, formatting, i18n and runtime contracts. Final production desktop JS/CSS gzip measured 1,279,801 / 1,280,000 bytes (initial 54,954 / 61,440). Website JS/CSS measured 49,127 / 49,152 and images 1,045,353 / 1,048,576, without raising budgets. Skill consistency passed for six skills and Knip reported no findings after making three same-file helpers private; no API or JSON shape changed.

On Apple Silicon macOS, optimized GitGT Dev v0.1.28 opened both new footer actions in the requested order after Stashes. The editor selected a disposable JSON file, compressed it, undid the change and displayed its search controls. Text comparison received two distinct pastes, rendered both sides and confirmed draft discard on close. Disabling the built-in editor removed both footer buttons; enabling it restored them. Reviewed light/dark settings, AI detection/settings and idle conversation, Actions management and trigger controls, branch forms and comparison, history search/clear, file grouping and diff layouts. No business-repository writes were made.

All four organizer entries opened the same preview. A disposable repository mixed one merged and one unmerged branch: ordinary deletion counted one, force deletion counted two, protected entries remained unchecked, force deletion showed a second confirmation, and Cancel preserved selection. Changing the base recomputed status and cleared selection. A locked linked worktree exposed Unlock and disabled both deletion choices. The local bare remote passed Test read access. External platform tokens and paid Agent requests were not submitted. The existing GitHub identity also loaded remote history and a bounded diff, and showed the read-only Issues empty state. No new authorization was created. The detailed [v0.1.28 UI and copy review](ui-review-0.1.28.md) distinguishes rendered states from source/automated checks across the v0.1.20+ feature inventory.

All four bilingual video cuts were structurally checked for continuous shot numbering, valid timings, matching shot references and nonempty Chinese/English narration. The main cut is 34:10.800 / 312 narration rows / 857 shots; the tour, Pull lab and teaser retain their original durations. Platform wording agrees with the three published package formats and Linux manual updates. Windows/Linux desktop interaction, Intel Mac, live third-party authorization and signed two-version upgrades were not exercised in this run.

## Branch organizer entry points and remote test alignment

Source verification passed 1,589 frontend tests, 65 script tests and 588 Rust tests, with six opt-in Rust cases ignored. Parameterized workspace tests cover the sidebar heading, All branches and current-branch footer menus in ready, busy and non-repository states. Each exposes one shared organizer action; sidebar layout choices and the separate destructive cleanup remain available. The branch-dialog test retains its header organizer before the cleanup and Close controls. Existing remote-read tests cover cancellation and results. Production desktop JS/CSS totaled 1,279,589 bytes gzip. After shortening the updated eight-language entry descriptions, the website build and its 22 tests passed at 49,136 bytes gzip without changing either budget; locale parity was rechecked.

On Apple Silicon, the rebuilt native Dev app opened the same organizer from each of the four entries. The sidebar heading retained Flat/Grouped choices, and the All branches and footer menus retained their separate destructive cleanup. Each preview showed the active repository and its merge base; no branch was selected or deleted. The Remotes card visibly placed Test read access at the lower right. No remote probe or configuration write was performed during the native layout check. Dev was left open on Remotes for acceptance.

## Shared platform account creation

The complete local source gate passed 1,580 frontend tests, 65 script tests and 588 Rust tests, with six opt-in Rust cases ignored. Parameterized account tests cover GitHub, Gitee, GitLab and Gitea with and without existing identities. Simulated provider responses verify that Test does not save, Save binds the verified login, platform or instance changes clear the token draft, and equivalent address edits preserve it. Remote-group tests cover one generic Add account entry, restored name and project selections on cancellation, and clearing selections for a different identity. Host validation preserves Gitea subpaths and rejects insecure or malformed custom servers before requests. Production desktop JS/CSS totaled 1,279,791 bytes gzip and website JS/CSS totaled 49,078 bytes within unchanged budgets. These simulated account checks do not claim live authorization against external platforms.

On Apple Silicon, the rebuilt native Dev app displayed one Add account action in Add remote group. Its shared token form offered all four providers, showed the default GitLab host and the Gitea deployment-path placeholder, and omitted the server field for Gitee. The HTTPS GitLab/Gitea choices aligned with the Host and Username fields. Entering a temporary group name, opening authentication and closing it restored that exact name and identity. The temporary name was cleared; no credential was entered or saved and no group was created. Project-selection restoration was covered by automated tests. The Dev app was left on the shared Add account form for user acceptance.

## Editor search in source verification

Search tests use real timers for cancellation and real CodeMirror selections, edits and undo. As in editor dialog tests, stub animation frames until the view is destroyed. A delayed caret measurement during the v0.1.25 Linux source run reached a Range layout API unavailable in jsdom.

Windows Git can list a worktree with forward slashes while native paths contain backslashes. Lock and unlock now use the same path comparison as removal, with the expected HEAD still required. Regression coverage includes an equivalent path with a dot component and a stale expected tip.

## Branch organization deletion

Disposable repositories cover force-only unmerged selection, protection of the current checkout, local-only defaults, a differently named upstream and a moved tracking tip. Dialog tests cover filtered selection beyond the first 100 rows, retained rows, mixed counts, distinct local and upstream payloads for both actions, backdrop dismissal, cancelled remote consent, reset on selection changes and a separate final confirmation.

## Branch review layout

The dialog regression checks the default checkout, target changes, cleared selections, upstream counts in both directions and protected rows. Disposable repositories cover local and remote-tracking targets and reject changed tips before deletion.

## Discard checks, branch organization and worktree locks

On Apple Silicon, disposable Git repositories covered equally sized same-status edits, index-only changes, protected branch selection and intervening tip changes. A linked checkout was locked, unlocked, edited, advanced, integrated and removed. The locked, dirty, changed-base and unmerged cases refused cleanup. The final normal removal kept its branch. Component tests exercised selected branch confirmation, a refreshed lock menu, disabled removal choices and preserving the draft on an external edit. The local source run passed 1,555 frontend cases, 64 script cases and 585 Rust cases with six ignored. A website catalog size failure was resolved by shortening feature descriptions, then rechecking the website tests and production budgets. Windows and Intel Mac interaction were not exercised in this run.

The bundled GitGT Dev app opened on macOS. The sidebar context menu and branch manager exposed the same organizer. Filtering merged branches with an empty result left deletion disabled. The worktree menu placed cleanup directly below creation. A linked row offered lock in its context menu. A real candidate preview displayed the base, directory and count, then Cancel dismissed it. Destructive and lock writes were exercised only in disposable repositories.

## File status focus during drag

A regression test adds the missing mouse-down between pointer-down and movement. Changing focus from the end of a Shift range to its middle or between nonadjacent selections on either side reproduced three failures before the fix. The same cases pass with the blur listener scoped to the window. Equivalent status refreshes and another pointer losing capture keep the batch. A changed status, loss of the active capture, window blur, Escape and pointer cancellation clear the gesture. The release does not collapse the selection and an ordinary click afterward still selects one file.

## File status drag gestures and General settings

An isolated macOS WKWebView mounted File status with three draft files. Scripted pointer events with simulated pointer capture selected the first and third rows and dropped them on the opposite lists. A test bridge applied those two paths to a disposable Git index, checked the exact staged names and reversed the change. A separate layout fixture checked both General buttons at 440, 315 and 254 CSS pixels.

## Text editing and preview controls

An isolated native WKWebView on Apple Silicon received one paste event from the same first-responder action used for the editor context menu. The probe cancelled insertion and counted events without reading clipboard contents. Dialog tests cover two selections, a rejected action, a read-only editor and all three comparison inputs. A temporary Git repository exercised encoding and line endings in both directions, including a removed file.

## Current platform acceptance

On 2026-12-21 the user confirmed hardware acceptance passed on Mac M-series (Apple Silicon),
Intel Mac and Windows. These are user-executed functional acceptance results. Historical entries
below retain the checks performed at their recorded revisions. They do not supersede this update.
Specific OS versions, processor models and two-version signed-upgrade details were not supplied.

## Linux release downloads

The v0.1.26 standalone Linux x64 workflow built DEB and AppImage. The downloaded artifact digest and both installer SHA-256 checks passed. Website tests cover direct Linux downloads, unsupported visitors, missing assets and historical fallback. Linux desktop installation remains unverified.

## Three-column comparison and Linux packaging

On Apple Silicon, an isolated Dev instance opened the file picker and manual comparison via the macOS menu bar icon. The picker cancelled successfully. Three native WebView text areas received distinct drafts. Compare displayed all three in the same result. Edit restored them, a backdrop click left them intact, and Close prompted for confirmation. The isolated profile was removed afterward. File and comparison editor regressions verified that Select All, Cut, Copy and Paste form one ordered group and that Select All selects the active document. Website checks distinguish the Linux Actions link from the two release installer links. The final web build used 49,041 of 49,152 bytes gzip.

Local source verification passed 1,539 frontend tests, 64 script tests and 581 native tests. The six opt-in cases also passed separately against an isolated real-history fixture with 7,611 refs and 1,983 tags and a disposable GnuPG keyring. Startup JS/CSS measured 54,774 bytes gzip, total runtime measured 1,277,973 bytes. Two editable documents open by default. Tests add one third document, check aligned patches and undo after a round trip to the preview, reject oversize input, and leave drafts intact on backdrop clicks. Native fixtures distinguish the index from disk bytes and check line endings against committed snapshots.

Linux coverage on Apple Silicon comprised a Rust target check with temporary dependency metadata and workflow tests. The check did not link a Linux executable. DEB and AppImage installation, Secret Service access and a live Ubuntu Actions run are outstanding.

## Editor and standalone menu tools

The combined source run passed 1,534 frontend tests, 61 script tests and 579 native tests (six opt-in cases skipped). Temporary Git fixtures exercised index history after a worktree deletion and a renamed path. Desktop startup and total JS/CSS measured 54,694 and 1,270,814 bytes gzip. The website initially exceeded its JS/CSS limit. After shortening its feature descriptions, site build passed at 48,988 bytes gzip, followed by type checking and all 21 website tests. Budgets were unchanged.

Targeted tests covered the editor header controls, file actions, history header encoding, and a standalone comparison session on a page without a repository. Repeating the comparison command retained the same inputs. Escape and window disposal each released the standalone dialog.

## Editor, line history and manual comparison on Apple Silicon

The full local gate passed 1,519 frontend tests, 61 script tests and 577 Rust tests. All six opt-in native cases passed separately with an isolated real-history repository, local origin and GnuPG keyring. Production startup JS/CSS measured 54,252 bytes gzip and total desktop JS/CSS measured 1,263,479 bytes. Website JS/CSS measured 49,082 bytes. These results use the existing budgets.

Chrome 159 exercised the actual CodeMirror view and text worker against temporary files through a simulated native bridge. Two cursors edited two occurrences. The tests saved JSON in compact and formatted form, cancelled the save choice and closed a modified draft. Reading the saved file confirmed its UTF-8 BOM, CRLF, duplicate keys and 19-digit integer. Cancelling a slow regular expression returned control in 24 ms during this run. A second run reached the three-second timeout, after which capture-group replacement succeeded.

A browser pointer dragged a modified file in the real status-list component. A click selected it, a drop staged it, and a double-click unstaged it while retaining the working edit. Each state was checked against the temporary Git repository. Native tests covered the OS selection grant, candidate cancellation, disk validation and protected configuration paths. On the restarted macOS Dev build, a native AppKit drag session delivered a temporary file URL. The editor displayed its known text and double-clicking the title selected that file in Finder. Escape closed the editor and returned focus to Dev. Windows WebView2 and an OS-level repository-folder drop were not exercised in this run.

Real Git fixtures checked renamed files, parent revisions, moved lines and unsaved replacements. Frontend tests checked the selected side and line, the two-column dialog, its cancellation and the encoding overlay. Manual comparison tests covered explicit comparison, switching pairs, preserving five text inputs, matching texts, long pastes and cancelled results. Native tests covered additions, deletions, Unicode and a missing final newline.

## File actions in settings and the editor

The final frontend gate passed 1,491 tests across 162 files and all 61 script tests. The native gate passed 571 tests. Its six opt-in cases also passed separately with an isolated Git and GnuPG environment. Production desktop JS/CSS used 53,734 bytes gzip at startup and 1,276,936 bytes in total. The website used 49,069 bytes gzip for JS/CSS. Windows WebView2 was not exercised in this run.

Find and Replace ran on temporary UTF-8 files in headless Chrome on Apple Silicon with simulated native calls. A 9,680,013-byte file with 220,001 lines rendered 36 lines in the measured viewport. Replacing 220,000 matches took about 116 ms. A 12 MiB single line rendered about 2,100 characters in the viewport. Replacing 1,048,576 matches on it took about 133 ms, and Undo and Redo each took about 50 ms. These interaction timings include two animation frames. Neither file started a highlighting worker. The checks covered cancelling searches, finding a match at the end, and verifying saved content on disk. Selecting the next whole-word occurrence across the large files returned control from the key handler in about 7 ms. Native tests separately checked a 16 MiB single-line edit, the 500,000-line boundary, cancellation and UTF-8 and CRLF sequences across read blocks.

Chrome on Apple Silicon exercised the settings and editor components with simulated native calls backed by temporary files. With the editor off or preferences unavailable, About revealed each file through its original action. With the editor on, clicking the eye or file name opened that file, and dragging over the preferences path selected text. The four Git file rows retained the same number of controls across the switch. The project file picker followed the status filter and displayed its icon and label without an ellipsis.

Both the toolbar save icon and the footer Save button wrote the edited content. Closing a modified file and choosing Cancel preserved the draft. Don’t save left the file untouched. Save wrote once and closed the editor. All seven editor sessions released their claim. The focused window-close regression also checked that cancelling a native close request kept the window alive for a retry.

## Editor controls and application log on Apple Silicon

The complete local gate passed 1,462 frontend tests, 61 script tests and 567 native tests. All six opt-in native cases also passed in a disposable offline fixture with 1,019 commits, 5,028 refs and 2,026 tags. The production desktop build used 53,699 bytes gzip at startup and 1,271,709 bytes in total. Website JS/CSS used 49,069 bytes gzip. All three measurements stayed within their configured budgets.

A disposable macOS WKWebView exercised the editor with a long file path in a 960-pixel light window and a 540-pixel dark window. The file-type icon had rendered geometry, the complete accented extension stayed inside the heading, and the path retained a tooltip. A long dotfile also kept its tail at 540 pixels. Clicks on the backdrop kept both clean and modified files open and left an active unsaved-changes prompt in place. Toolbar Undo, Redo and Save worked after cancelling that prompt. The highlight control appeared beside the encoding and line endings.

Chrome drove the real components with simulated native calls backed by temporary files. It checked the settings-load fallback, a 175-character filename, light and dark themes, keyboard editing and saving application preferences, an ignored file and the error log. This run predates the revised settings entry points. Rust fixtures exercised concurrent diagnostic appends, rotation, the 2 MiB log limit and byte-preserving edits to existing mixed-line-ending logs. Windows WebView2 was not exercised in this run.

## Single-file editor on Apple Silicon

The complete local gate passed 1,458 frontend tests, 61 script tests and 562 native tests. Startup JS/CSS measured 53,648 of 61,440 bytes gzip. All desktop runtime assets measured 1,269,882 of 1,280,000 bytes gzip. Website JS/CSS measured 49,062 of 49,152 bytes gzip. All six opt-in native cases also passed separately with an isolated home, local origin, 1,019 commits, 5,028 refs and 2,026 tags.

Chrome drove the actual editor and file-status components with simulated IPC backed by disposable files. The disabled switch and enabling it alone loaded no editor resources. The menu inspected only the clicked file. Alt-click placed two cursors, one insertion changed both lines, and saving then double-clicking to reopen matched the bytes on disk. The same dialog opened a clean ignored file and a sample preferences file. Its UTF-8 BOM and CRLF were preserved. Native tests separately exercised isolated Git/SSH/ignore/preferences paths and stale-write checks against real files. This run did not exercise a Windows WebView.

## Gitea, text comparison modes and conflict stages

On Apple Silicon, the complete local gate passed with the orientation icon and the
one-sided change guides in the shared preview. 1,432 frontend tests, 61 script tests
and 553 Rust tests passed. The six
opt-in Rust tests also passed separately. Desktop JS/CSS gzip measured 52,898 bytes at
startup and 1,161,101 in total. Website JS/CSS gzip measured 49,122 bytes. Startup and
website limits are unchanged. The desktop total allowance is 1,200 KiB with six direct
runtime dependencies, including Prism.

An isolated synthetic repository with 1,000 commits, 5,152 references and 2,050 tags
exercised paging, staging individual lines, stashes, branch and tag operations against
a disposable local origin, conflict resolution, rebase sides, reset recovery and worktrees.
OpenPGP used an isolated keyring. Additional real Git merge fixtures checked unmerged
index stages, including missing, empty and binary content and manual worktree edits.

A Chrome fixture exercised the orientation button and dashed guides in 36 scenarios.
Six patches in split, stacked and flow layouts were rendered in both themes, including
entire files added or deleted, mixed changes and 320-line blocks. It checked the on-screen
arrow orientation, guide positions, ribbon tips and clipping over 300 viewport inspections.

An isolated Chrome fixture exercised the shared hosted diff dropdown in light English
and dark Chinese. Checks covered word marks and copying, stacked and side-by-side
scrolling with retained selections, flow ribbons, Blame and per-preview syntax activation.
A separate conflict fixture rendered 60 rows across three 3,200-line columns, kept vertical
scrolling in sync, retained independent horizontal offsets and exercised navigation,
cancellation, resolution and staging. A cold source Dev check exposed Vite invalidating
a worker import during dependency discovery. Including the worker in the initial Vite
scan fixed first-click highlighting. Separate cold caches in light and dark mode passed
all 177 browser assertions and released all 12 workers. The same 177 checks passed with
production-built fixture assets.

A standalone macOS WKWebView using a local custom scheme loaded the production worker
and returned TSX token offsets. These checks do not measure frame latency or establish
Windows or Intel Mac acceptance.

Read-only requests to a public Gitea repository checked response shapes including raw
commit, comparison and PR diffs. Account and write operations used fixtures without live
credentials. Focused reruns passed 12 native and 196 frontend tests.

## Website demo and README navigation

In a local production preview in Chrome on Apple Silicon, opening the page and focusing the
video tab made no player request. Pressing Enter loaded the configured Bilibili video paused.
After a click on Play, time advanced through theme and language changes without another player
request. Switching back removed the frame. The gallery cycled through 12 distinct images and
returned to the first. Both platform links pointed to the published 0.1.24 installers.

With a local response in place of repeated Bilibili loads, both tabs fit at widths of 320,
390, 768, 1024 and 1440 CSS pixels across all eight languages with reduced motion enabled.
The player kept its 16:9 ratio. These were browser viewport checks, not physical phone tests.
Both README files rendered with two tables, 18 disclosures and six light/dark screenshot pairs.
Local links, section anchors, website and video destinations matched the checked-in files and
website configuration.

## 0.1.24 submodule and window checks

The [0.1.23 run](https://github.com/biugle/gitgt/actions/runs/52997809106) stopped before packaging.
Intel macOS timed out while downloading npm dependencies. On Windows, the two bracketed and
plain submodule paths registered separately, but a preflight for a clean module failed and
the update request failed its snapshot check. The fixture now reads the registered URL as
the panel does, rejects a stale one and verifies that sync preserves the sibling's local URL.

Regression cases cover a missing nested checkout, staged and unstaged edits, an untracked
file hidden from ordinary status, ignored files, a clean checkout at a different commit
and checks from a project subdirectory. Local checks on macOS cannot establish Windows behavior.

In an isolated optimized Dev build on Apple Silicon, a parent commit stopped at
`module[1]/lib` despite both the submodule ignore setting and the nested checkout's
untracked-file display setting. Git confirmed that HEAD and the index had not changed.
After opening Settings in a second window and closing it through the native Window menu,
the first window still showed its draft and staged file. Hide and return preserved both.
Moving only the untracked file out allowed the same draft to commit exactly `review.txt`.
Syncing the URL from the sidebar changed only `module[1]`, leaving `module1` and the
three ignored files intact. A second window's language change reached the original
window while its explicitly selected Git language remained independent.

During local diagnosis the macOS WebView reported hidden for 30–60 ms while the native
window stayed visible, focused and unminimized. The previous code unmounted the editor.
In a fresh optimized build without diagnostics, the caret stayed in the commit field
through roughly a minute of inactivity. Typing more text appended it to the original draft
without clicking again. Retrying the blocked commit succeeded after moving the hidden file.
The new commit stayed selected after switching to Welcome and back, hiding and reactivating
the app, and opening and closing a separate Settings window through its native menus.
The command log and local Git configuration both confirmed the exact submodule sync target.

## Local Git test paths

On Apple Silicon, set `TMPDIR` to a directory named `资料 仓库 [1]` outside any repository
before running `pnpm test:rust`. All 546 default tests passed with Apple Git 2.50.1, Git 2.55.0
and Git 2.56.1. A parent with a broken `.git` file changes Git's diagnostic for a missing
repository, so that setup was discarded.

Push tests use bare local remotes with a space and Chinese characters in their paths.
The lease test advances the branch from a second repository, observes the rejected push,
checks the remote tip and retries successfully after fetching. It does not rely on changing
`receive.denyCurrentBranch`. The interactive rebase test uses the application's quoting
for an editor executable whose name contains a space and an apostrophe.

On the same three versions, checked 162 changes hidden by `skip-worktree` or `assume-unchanged`
using Git's index listing and read-only object hashing. Nine paths included Chinese characters,
spaces, quotes, a tab, brackets and binary data. With `core.autocrlf` set to `true`, `input` or
`false`, the changed path was identified, unchanged content matched and the index flags survived.

## 0.1.23 removal safety

The [0.1.22 tag run](https://github.com/biugle/gitgt/actions/runs/52992126836) was cancelled
before packaging. On Apple Silicon, the optimized app refused to remove a submodule containing
an untracked file. After moving the file, sync, update and removal targeted `module[1]` and left
`module1` registered. Further disposable Git tests exposed files omitted by normal status.
Both unforced worktree removal and submodule deinitialization could erase ignored files.

Regression cases use real Git repositories with ignored files, hidden index flags, nested gitlinks,
a clean sibling with a similar name, an older subtree configuration and uninitialized directories.
They check content, index flags, registration, recovery after moving files and separately selected
force removal. The shell tests verify a failed confirmation retains the tab and never retries
with force.

On 2027-01-01 local time, tested the optimized 0.1.23 Dev build in an isolated Apple Silicon
profile with four disposable tabs. Removal of `module[1]` stopped on an ignored file, identified
its directory, then succeeded after moving that file. The sibling `module1` and its local file
survived. Cancelled the explicit Force delete dialog. In the ordinary worktree dialog, retried
after an ignored file and again after an edit hidden by `assume-unchanged`. Restoring the original
content allowed deletion. The linked tab closed and its branch remained. Removing `vendor[1]`
staged only its tracked file, preserved ignored files and a custom configuration key, and
left only the tracked sibling in the sidebar after Refresh. Searching for the parent SHA still
returned one result. Rechecked files, index and registrations with Git before exiting.

Both Git 2.55.0 and 2.56.1 passed the 545 default native tests on this Mac.

## 0.1.22 compatibility follow-up

The [0.1.21 tag run](https://github.com/biugle/gitgt/actions/runs/52985887380) stopped before
packaging. Git 2.55.0 on Intel macOS and 2.56.1.windows.2 on Windows refused eight test setups
that created overlapping remote names. Seed the existing URL and fetch configuration directly
to keep testing those older repositories. A Windows submodule setup also confused `module[1]`
with `module1`. The regression exercises the same pair through add, update, sync and removal.

On Apple Silicon, the 538 default native tests passed with both Git 2.55.0 and 2.56.1.
These local builds exercised Git behavior on macOS. Windows shell handling requires the
Windows runner. On the 0.1.22 optimized Dev build, open a 3,000-commit, 5,202-ref fixture.
Both the abbreviated SHA of its first commit and its full uppercase ID returned only that
commit. Double-clicking selected the correct row in 2801–3000. Locating the branch restored
1–200. A raw sort timestamp returned no hits and a message query returned all 30 matches.

Local note preparation and publication use the same recorded release history. With the failed
tag present, 0.1.22 preparation included the 42 commits since 0.1.20 before the final release
commit. Reusing a failed tag remains disallowed.

## 0.1.21 release review

On 2026-12-31, exercised the optimized Dev app in an isolated profile on Apple Silicon.
The repositories were disposable and the only test push went to their local bare remote.

- Checked grouped file counts against Git, unstaged and restaged a copy while preserving
  the independently staged source, cancelled discard-all, and discarded the worktree part
  of a partially staged file. The index and unrelated files matched the expected contents.
- Staged a different file during a merge, verified all three conflict stages were still present,
  resolved externally, refreshed, completed and pushed the two-parent merge. Compared branches
  in each mode, switched direction, created and closed a linked worktree, reopened it, then
  removed it after confirmation. Compared the 11 extracted ZIP entries with the selected commit.
- Repeated code search with a typed lowercase `region` by button and Enter. Both returned the
  one commit identified by Git. Clearing the search restored 1–11. A read-only Actions task
  retained `git status --short` and returned the fixture's status. Checked the language picker
  in dark mode and verified Escape restored focus. Closing the main window kept the independent
  repository and its unresolved conflict open. Closing the final window ended the process.
- Repeated the native close sequence after the listener changes. Refresh populated the first
  project's command history, while the second project's history stayed empty before and after
  closing the first window. The independent window retained its one unresolved conflict and
  still blocked completion of the merge.
- After integrating the group heading actions, expanded and selected a collapsed group, unstaged
  a copy, cancelled a one-file discard, then staged only that filtered copy from the collapsed
  group. The independent source edit stayed staged. The filtered commit button reported four
  files including three hidden. Git confirmed the four paths and the still-unstaged second edit.
  Switching projects and refreshing retained the matching diff. Repeated filtering on both sides
  of a partially staged file kept the selected side and its hunk controls. No match cleared them.
- On arm64 and x86_64 under Rosetta, ran all six normally ignored repository and signing tests
  with an isolated keyring and a generated 3,000-commit repository with 5,202 refs. The x86_64
  native suite passed 536 other tests under Rosetta. This does not establish Intel hardware UI
  behavior. The Windows lookup module and its tests were cross-checked separately. A full local
  Windows cross-build stopped at the missing MSVC SDK headers.
- Exercised both website metadata handlers against public GitHub data as TypeScript and
  transpiled JavaScript. Both returned HTTP 200 for GET and 405 for unsupported methods and
  released their disconnect listeners. Tested the local site at desktop and mobile widths in
  all eight languages, cycled through all 12 previews, and checked theme switching and download
  links. Compared the extracted Apple Silicon Dev ZIP executable with the source bundle and
  verified its ad hoc signature.
- Covered late event registration, isolated retries, native close protection, update ownership
  transfer and disposal during both stages of the command history subscription in automated tests.

Real hosted writes, paid Agent calls, Windows and Intel Mac GUI sessions, installer execution
and a signed two-version upgrade are outside this local evidence. The earlier hardware report
applies only to its original revision.

## Group heading actions

In Chromium on Apple Silicon, the file status page with simulated Git data exposed
both actions on each of six change types per section. At 620 × 630 all eight languages
kept both buttons visible and separate from the disclosure control. A 720 × 550
viewport reproduced a group heading at the bottom edge. Selecting the group brought
its first file fully into view. Checks covered light and dark styling and a hover tooltip.

Selecting the staged group expanded it without a write. Stage and Unstage sent the
expected paths and statuses, including a rename source. Cancelling the discard dialog
sent no write. Confirming a collapsed additions group sent only its tracked and
untracked paths to the simulated Git API. Component tests cover filtering, busy and
pending index writes, and the absence of actions in conflict, unknown and history groups.

## Grouped file views and website artwork

Chromium on Apple Silicon with simulated repository data exercised List → Tree → Group
menu order, independently switching both file sections to Group, natural sorting of
numbered paths, collapse and expansion, Shift ranges after hiding the selection anchor,
and Home/End navigation. At 720 × 550 all eight languages reached the last file by
keyboard. The checks included light and dark styling. Component tests cover local
and hosted history, 1,200-file lists and locating a file in a collapsed group.

The production website preview loaded both original images in all eight locales.
At 1,270 px they appeared side by side. At 375 px they stacked without horizontal
overflow. These checks exercised the browser renderer with external requests blocked.

## File status count previews

In Chromium on Apple Silicon, the GitGT file status page with simulated Git data
showed both menus in all eight languages at 720 × 550. Each preview fit beside its
menu. Further checks at 620, 720 and 1,100 px covered long directories, long basenames,
multi-part extensions and short paths that fit without truncation.

With 1,207 unstaged entries, scrolling reached the last modification and the preview
mounted at most 20 rows. Hover showed full paths and rename sources. Arrow keys,
Home, End and Escape moved focus into, through and out of the preview. Stage and
unstage ran directly. Both red actions opened confirmation. Cancelling made no write
request and confirming sent the expected paths to the simulated Git API. This exercise
did not cover native windows, installers or upgrades.

## File status batch menus

On Apple Silicon with macOS 15.7.9 and Apple Git 2.50.1, an isolated checkout of the
changes based on `52ff58d` passed `pnpm verify:local`. The run passed 1,265 frontend,
58 script and 529 native tests. Five opt-in history tests and one OpenPGP test were
skipped. Desktop JS and CSS gzip measured 52,113 bytes initially and 1,097,455 bytes
in total. The website measured 47,484 bytes of gzipped JS and CSS.

- Filtered trees covered collapsed matches, all six change types, mixed selections,
  conflict exclusion, skipping new files and copies, cancellation, partial failure
  and keeping files added after the confirmation opened out of the request.
- Disposable Git repositories covered staged and unstaged edits at the same path,
  intent-to-add entries, renames, copies, reclassified files, parent symlinks,
  nested repositories and 320 long literal names. A separate Git CLI check verified
  type changes, deletion after staging an edit and edits to staged additions.
- A Chromium fixture of the file status page exercised both menus and the discard
  confirmation in all eight languages at the 240 px minimum file pane width.
  Checked pointer activation, keyboard focus, End, Escape and focus restoration.
  This used test data. Native window, installer and signed upgrade checks were not run.

## Remote group regression and website gallery

On macOS Apple Silicon, `pnpm verify:local` passed with 1,260 frontend, 58 script
and 522 native tests. All six opt-in native tests then passed separately using
an isolated history copy with 5,608 refs, 1,983 tags, a local bare remote and
a disposable signing environment. Desktop JS and CSS gzip measured 52,109 bytes
initially and 1,094,108 bytes in total.

- Regression tests cover revisiting the GitHub organization filter, repeated clicks,
  account changes and recovery when the system refuses to remove a saved token.
  Native checks also reject a stale account or a credential in use by a group.
- Captured the packaged macOS Demo window in light and dark modes. A synthetic
  project includes 19 commits, five remote branches and two tags. Branch review
  shows two left-only and three right-only commits with Blame. Other captures
  exercise local history, staging, commit suggestions, AI review and a merge
  conflict. The GitHub replies and Agent output are fixtures. No real account
  or repository contents appear in the gallery.
- Checked all 12 WebP files against the configured 1918 × 1200 dimensions and
  both READMEs. Verified each guide's six section jumps and 26 local references.
  In a browser, stepped through all 12 previews including wraparound, changed
  themes and opened the authentication FAQ.
- After refining the download copy, the website type and locale checks, 46 website
  tests, 58 script tests and production build passed again. The final website
  measured 46,819 bytes of gzipped JS and CSS and 1,002,136 bytes of screenshots.
  On local production preview, each of the eight languages loaded all 12 distinct
  captures without horizontal page overflow at the tested desktop width.
- This pass did not exercise live provider writes, Windows, Intel Mac, installer
  or signed upgrade flows. Website preview used the local build.

## GitHub public directories, navigation and the remote address

On macOS 15.7.9 Apple Silicon, `pnpm verify:local` passed with 1,254 frontend,
58 script and 520 native tests. All six optional tests passed separately with
a disposable history copy (5,610 refs, 1,983 tags), a local bare remote and an
isolated GnuPG home. Desktop JS and CSS gzip measured 52,105 bytes
initially and 1,093,943 in total. Website JS and CSS gzip measured 48,920 bytes.

- In the signed-in Dev session, the account index returned 56 owned repositories
  and two collaborations. The organization was discovered but the organization
  and exact repository reads reported a permission denial. Independent public REST
  reads of both directory endpoints agreed on 19 public projects. The target
  repository was public and its history returned 50 commits on page one.
- Pinning from the home context menu moved the project to the front of both lists.
  Unpinning from the tab restored its original position. In all-branches history,
  successive loads showed 140, 254 and 256 commits across six branches. Checked
  the graph endpoints and filter lock. On a tagged repository the tag appeared
  on the correct SHA and in details, then disappeared in both places when disabled.
- Automated checks cover the public visibility and owner filters, paging after a
  denial, read-only controls and credential changes. They also cover copy actions
  and failures, delayed clipboard results, graph density changes, reloading the
  branch tip after eviction and cancellation of queued credential reads.
- Replayed the 19 public results through the catalog merge and classification
  functions. A separate synthetic run of 2,000 pages of 50 repositories retained
  at most 200 rows in the directory window. This measures data handling only.
- After rebuilding optimized Dev, verified immediate restoration of the 57 saved
  entries and the imported-copy indicator. Once authorized again, the signed-in
  account listed 58 projects. Copying from the footer showed the app-level
  success notice. Pasting into local search reproduced the full HTTPS address.
  The graph showed the expected tag. After the public rate limit reset, the
  organization picker returned 19 distinct public projects in read-only mode.
  Verified search and selection, cancelled and confirmed the original 57 remained.
  Rechecked all six branches through the end of history at 256 commits.
- The signed-in fork view selected the public upstream. All open showed six
  issues, including the latest description and one comment. Switching to
  Created by me then encountered a rate limit and cleared the prior content.
  The follow-up change reuses a complete open page. Component tests verified
  that switching repeatedly sends no additional list request, incomplete
  pages still query the provider and sync rechecks access.
  No account or external repository was modified. Windows and Intel Mac were not run.

## Remote organization discovery and history controls

On macOS 15.7.9 Apple Silicon, `pnpm verify:local` passed with 1,231 frontend,
58 script and 515 native tests. Five optional isolated history tests and one
isolated signing test were skipped. Desktop JS and CSS gzip measured 52,039 bytes
initially and 1,092,587 in total. Website JS and CSS gzip measured 48,624 bytes.

- Provider fixtures covered GitHub active memberships, public membership fallback,
  organization repository pagination, owner checks and request validation. Picker
  tests covered scope counts, local search within an organization, retained picks,
  restoration of hidden repositories, cancellation and token replacement.
- History fixtures exercised navigation and filter locking, on-demand tag loading,
  incremental requests and cancellation. List tests covered filtered references,
  issue and review selection and paging. No changes were made to live repositories.
- On optimized Dev, the saved group restored 57 projects. Filtering for a single
  project changed the count to 1 / 57. Clearing restored 57. The home context
  menu offered pinning. The picker recognized an imported copy, showed a mixed
  checkbox at 56 and returned to checked at 57. The dialog was dismissed without
  saving. The fresh account request waited inside macOS Keychain. Live organization
  access and the authenticated history view could not be verified in this run.
- After adding a delayed authorization reminder, repeated `pnpm check` with
  1,234 frontend and 58 script tests. Covered completion, a slow response and
  cancellation. The desktop build measured 52,065 bytes initially and 1,092,939
  in total. This follow-up changed no native or website code. After rebuilding
  optimized Dev, verified the group switcher and the delayed reminder in the
  picker header while the 57 saved entries and local-copy marker remained available.

## SSH file selection help and precedence

On macOS Apple Silicon, `pnpm check` passed with 1,218 frontend and 58 script tests.
Desktop initial/total JS and CSS gzip measured 51,917/1,089,207 bytes. Website JS and
CSS gzip measured 49,057 bytes. The native implementation was unchanged.

- Verified independent help focus and labels for both fields and the default placeholder
  after clearing a custom config, with the saved path still visible until Save.
- In a disposable repository, local probe executables confirmed precedence across both
  environment variables, per-command, repository, global and system Git settings and PATH.
  OpenSSH `-G` with fixtures confirmed the selected identity alongside a configured identity,
  replacement of config rules with `-F` and reuse through `Include`. No live SSH connection,
  real private key or change to user Git settings was needed for these checks.
- Rebuilt Dev and verified both question marks in the SSH tab on macOS. Each took
  focus independently of the input and the config explanation fit inside the dialog.
  No user settings were saved.

## Credential help, SSH diagnostics and imported local copies

On macOS Apple Silicon, `pnpm verify:local` passed with 1,218 frontend, 58 script and
511 native tests. Five optional isolated history tests and one isolated signing test
were skipped. Desktop initial/total JS and CSS gzip measured 51,913/1,086,988 bytes.
Website JS and CSS gzip measured 49,051 bytes. All three sizes were within budget.

- Covered keyboard-accessible help, resolved versus draft paths, custom commands, agent
  states, multi-remote and worktree matches, changed URLs, stale responses, multiple copies
  and clone prefill with and without a local match. No clone or credential write was made.
- A separate read-only native check against both installed workspace inventories matched
  a known project once in the importing installation and zero times in Dev. Other projects
  with no matching imported remote produced no links in either inventory.
- Rebuilt and opened optimized Dev on Apple Silicon. Checked all three help labels in
  the authentication tabs, inspected the rendered SSH tooltip, and confirmed the program
  path, config file, agent socket and connected agent with no keys. The paired local and
  clone buttons were checked in component tests. No Windows or Intel Mac UI run.

## Hosted tabs, history parity and access checks

On macOS Apple Silicon, `pnpm verify:local` passed with 1,215 frontend, 58 script and
506 native tests. The five optional isolated history checks and one isolated signing
check were skipped. Initial and total desktop JS/CSS gzip measured 51,894 and 1,082,195
bytes. Website JS/CSS gzip measured 48,476 bytes, all within the existing limits.

- Covered remote-only title switching, hidden projects, group isolation, catalog reuse,
  delayed local links, worktrees and multiple push URLs. Authentication tab tests cover
  independent drafts, saved credentials and clearing a deleted identity.
- Exercised shared graph geometry in both directions, retained selection through reorder
  and paging, commit copy actions, attribution, old paths for deleted files, whitespace
  filtering and cancellation. Native fixtures cover three providers, bounded ranges,
  denial, throttling, and public GitHub Issue retries without an authorization header.
- Before rebuilding, a signed-in Dev session reproduced the permission error on a fork's
  upstream Issues and reached 256 commits from six branches. A separate public API read
  confirmed six open Issues, one comment on #14 and two on #13 with no body.
- Replayed fresh public GitHub responses through the native provider and React UI.
  Checked #14's full description and one comment, #13's empty description and two
  comments, and six branches across 140, 254 and 256 unique commits. Checked parent
  ordering, graph paths in both directions at all three densities, and the two distinct
  commits with identical subjects and author timestamps. The permission response itself
  was simulated in this replay.
- On the rebuilt Dev app, the group home showed 57 tabs with the visibility picker
  following Home. Checked mixed selection, cancellation, title search and Enter to
  select a remote tab, then the three Git authentication tabs and arrow navigation.
  A read-only native check using the two separate workspace inventories matched the
  imported local project only in the installation that had imported it. The rebuilt
  app's authenticated data refresh awaited a new macOS Keychain confirmation.
- No live remote writes, Windows or Intel Mac UI checks, installer or signed upgrade tests.

## Remote history, Issue sources and token page compatibility

On macOS Apple Silicon, `pnpm verify:local` passed with 1,180 frontend,
58 script and 498 native tests. Six optional native tests were excluded.
After adding two cold-load editing cases, `pnpm check` passed with 1,182
frontend and 58 script tests. The final `pnpm build:assets` measured
51,738 bytes of JS/CSS gzip initially and 1,078,630 in total.
Website JS/CSS gzip measured 48,073 bytes.

- Covered picker account changes, directory reuse and expiry, failed loads, pinned
  pagination and retry, visibility bounds, returning to evicted history, all-branch
  shared ancestors, file views and diff controls. Covered empty Issue descriptions,
  delayed comments, identical issue numbers in both trackers, and PR isolation.
- Verified token paths, ambiguous examples, instance-specific account routes,
  manual fallbacks and scope limits with synthetic accounts.
  An anonymous native check reached the sign-in redirects for GitHub, Gitee,
  GitLab.com and a self-managed GitLab using the older profile route. An initial
  public GitHub request returned six open issues. After an anonymous rate limit
  cleared, replayed fresh public GitHub responses through the Rust provider and
  React workspace. Verified the upstream selector, body and one comment on #14,
  both comments on #13 with no body, and 50 + 7 commits with both history cursors.
  No new token was created and no remote write was made.
- Restarted optimized GitGT Dev on macOS and opened a saved 57-project group.
  While credential access was pending, unchecked one project, verified the
  mixed state and 56 selections, reselected it, filtered to a single match and
  cancelled. The group still showed 57 projects. Live authenticated directory,
  history and Issue reads remained unverified in the desktop app.
- Live Gitee and GitLab account access, Windows, Intel Mac, installers and signed
  upgrades were not exercised.

## Platform token setup and preview

On macOS Apple Silicon, `pnpm verify:local` passed with 1,160 frontend tests,
58 script tests and 490 native tests. The six optional native tests passed
separately with a disposable Git history and isolated signing keyring.
Production JS/CSS gzip measured 51,677 bytes initially, 1,125,869 in total
and 47,364 for the website. TypeScript and the 35 settings tests also passed
after strengthening the delayed-result case to switch accounts mid-request.

- Native tests covered fixed provider destinations, rejecting extra parameters,
  requiring an exact saved GitGT account and excluding Git transport credentials.
  UI tests covered trigger and menu widths, browser launch and failure, credential
  reuse, alias resolution, read-only preview, cancellation and hiding after
  switching accounts, navigating away, window blur and 30 seconds.
- Token reads, tests and saves used synthetic identities and simulated credentials.
  No live secret was displayed or created and no real remote write was attempted.
  The system keychain prompt, Gitee and GitLab token creation, Windows, Intel Mac,
  installation and upgrades were not exercised.
- On the restarted optimized macOS build, Git Configuration showed the pending
  token field and Get token action. The GitHub token creation page reached
  the Confirm access step.

## Git authentication and remote repository controls

On macOS Apple Silicon the source checks passed in stages, including formatting, eight-locale
checks, TypeScript, 1,150 frontend tests, 58 script tests and runtime contracts.
An initial native failure revealed a missing default branch in mutation preflight.
After restoring the shared field, Rust format and check passed, all 487 native tests
passed, and both remaining production builds passed. The six optional native tests
also passed in isolated Git and signing fixtures. Desktop JS/CSS gzip measured
51,651 bytes initially and 1,125,882 in total. Website JS/CSS gzip measured 46,601 bytes.

- Exercised provider-specific SSH greetings, key selection, rejection of deploy keys
  and malformed responses, identity deduplication and returning to a group draft.
  Mocked account tests covered rejected and accepted platform tokens, separation
  from Git credential writes, and retaining only identity metadata.
- Repository fixtures verified safe address construction, bounded descriptions,
  access indicators and preflight for protected, changed and ordinary branches.
  UI tests covered details without another provider read, copying with dialog-local
  feedback, right-click ZIP target selection without fetching a different diff,
  cancellation and navigating from references to history.
- After the full frontend run, three more cases covered recovery for a failed
  Git credential with or without a matching SSH login and correct path selection.
  All 87 tests in the five affected suites, formatting, catalog, type and
  desktop budget checks passed again. Late choices keep keyboard focus and
  the highlighted identity when the account list changes.
- In optimized Dev, Auth discovered GitHub and Gitee SSH logins alongside the
  saved GitHub account. The group picker opened Auth with the chosen SSH login.
  Closing without saving restored the group name and selected account.
  In an existing GitHub repository, checked the information dialog with Web,
  HTTPS and SSH copy controls. Right-clicking the second commit opened a system
  save dialog named for that commit. Cancelling left the first commit selected
  and showed the cancellation in the main notice area.
- No real token was added or replaced, no remote repository was changed and the
  live archive was cancelled before saving. This run did not verify the new
  login's API inventory, live GitLab, Gitee API operations, Windows, Intel Mac,
  installers or upgrades.

## GitHub repository discovery

On macOS Apple Silicon, `pnpm verify:local` passed with 1,138 frontend, 58 script
and 482 native tests. The six optional tests passed separately with an isolated
Git fixture and keyring. Desktop JS/CSS gzip measured 51,636 bytes initially and
1,120,609 bytes in total. Website JS/CSS gzip measured 46,320 bytes.

- Covered short pages with a next link, a full last page without one, partial
  organization SSO, mixed owners, duplicate IDs and renamed projects. Picker
  tests exercised automatic continuation, bounded windows, retained selections,
  retry after a network error and cancellation while loading a second page.
- Read-only GitHub REST and GraphQL queries agreed on two owned repositories
  and no collaborator or organization repositories for the selected account.
  REST pages of size one and fifty returned the same IDs in the same order.
  The project SSH identity differed from the group API identity.
- On the restarted optimized Dev build the saved group opened on its home.
  Synchronizing its picker showed the verified login, two owned projects, zero
  shared and zero organization projects. One selection remained and Select all
  was mixed. No account changes or remote writes were performed. The second
  identity's private inventory was not tested. This run did not exercise a live
  Gitee or GitLab account, Windows, Intel Mac, installation or upgrades.

## Remote group home and repository picker

On Apple Silicon with macOS 15.7.9, `pnpm verify:local` passed with 1,132 frontend tests,
58 script tests and 480 native tests. All six optional native tests passed separately using
an isolated keyring and a disposable Git history. After correcting focus tooltips on the home
heading, 40 targeted tests, type checks and the asset build passed. The final desktop
JS/CSS gzip measured 51,543 bytes initially and 1,119,523 bytes in total. Website JS/CSS gzip measured 46,048 bytes.
The existing Vite chunk size and future config-loader warnings remain.

- Covered metadata-only navigation, account selection and removal from another window,
  retention of checked projects across pages and searches, mixed checkbox presentation
  and bounded page merging across 50 synthetic pages.
- Provider fixtures covered the repository listing scope, exact lookup, namespace search,
  identity validation, permission hints and deduplication.
- On macOS, confirmed the group home, centralized account list and simplified creation
  form. The same saved GitHub account returned two list entries before and after the change.
  The picker showed one selected entry and a dash after selecting all and unchecking one.
  A read-only exact lookup found both a listed project and this project's repository,
  which was absent from the default list. Both could be selected together. Cancelling
  restored the original group without saving. The final Dev build reopened the group
  home without a tooltip covering the account. This check does not establish the complete
  repository inventory or the token's scope.
- Gitee and GitLab were tested with fixtures. No live remote writes, Windows, Intel Mac,
  installer or signed upgrade checks were performed.

## Saved Git account reuse

On Apple Silicon with macOS 15.7.9, `pnpm verify:local` passed with 1,122 frontend,
58 script and 474 native tests. Six additional tests passed in isolated Git and GPG
fixtures. Desktop JS/CSS gzip measured 51,384 bytes initially and 1,117,144 bytes in total.
Website JS/CSS gzip measured 45,591 bytes. All stayed within existing budgets.

The first packaged check exposed a Git askpass launch failure and an escaped email
mismatch. After the native fix, `pnpm check:rust` and `pnpm test:rust` passed with
475 native tests, including a real Git invocation using a path containing spaces.

- Exercised the rebuilt Dev executable as Git's askpass program against a loopback HTTP
  server using an isolated credential store. For a plain username, an email with a plus
  sign and a username containing a literal percent escape, the saved credential worked,
  the temporary replacement was rejected and clearing it restored access. The store
  was byte-for-byte unchanged after every attempt.
- Verified one Test connection action in Git configuration and selection of the existing
  GitHub and self-managed GitLab identities in Add remote group on the restarted Dev app.
- No live provider sign-in or remote write was exercised. This pass does not establish
  Windows or Intel Mac behavior.

## Hosted workspace verification

On Apple Silicon with macOS 15.7.9, the working tree based on `8d9a9e5` passed
`pnpm verify:local` with 1,107 frontend, 58 script and 463 native tests. All six additional
native tests passed separately with an isolated keyring and an offline repository containing
824 commits, 5,161 refs and 2,040 tags. Desktop JS/CSS gzip measured 51,295 bytes initially
and 1,114,434 bytes in total. Website JS/CSS gzip measured 45,450 bytes. All stayed within
existing budgets. Vite still warns about chunk size and future native config loading.

- The restarted optimized GitGT Dev on macOS reopened the disposable local project. Verified
  the final item in the tab add menu, disabled creation without an account, the authentication
  link and return to the group name field in the native window.
- Browser checks used mock IPC. Exercised the account link, group draft, selection, history,
  PR changes, clone prefill, close confirmation and reopening from Visible repositories.
- Tests cover lazy loading, disposal, account isolation, stale window saves, permission loss,
  duplicate requests, changed review heads, protected refs, read-only Issues and ZIP cleanup.
  Provider tests use fixtures. No authenticated live API or real remote mutations were exercised.
- This pass does not establish Intel Mac or Windows behavior, installer or signed upgrade results.

## Remote navigation and reliability review

On Apple Silicon with macOS 15.7.9 and Apple Git 2.50.1, the working tree based on
`a93a60e` passed `pnpm verify:local` with 1,088 frontend, 58 script and 436 native tests.
All six opt-in tests passed separately with an isolated keyring and an offline repository
containing 824 commits, 5,161 refs and 2,040 tags.

- Checked sole and multiple remote navigation from toolbar and native menu, empty and cancelled
  lookups, stale projects, a removed target and separate fetch/push URLs. UI tests simulated opening
  the browser. Native tests used real temporary repositories and stopped at URL resolution.
- Checked remapped fetch refs, multi-address branch guards, tracking writes, tag identity, protected
  reset paths, retry after cancellation in Push/Pull/Fetch, file pagination and commit selection.
- Covered Git preference opt-out, redrawing a confirmation, failed environment import, depth and
  byte bounds, URL redaction, original Gemini artwork, ACP selection failures and Agent cancellation.
  Protocol tests used local fixtures. No authenticated model requests were made for this pass.
- The npm audit returned no advisories. Compared locked registry packages with the crates.io OSV
  feed. Updated zbus and zvariant. The remaining [glib notice](https://rustsec.org/advisories/RUSTSEC-2024-0429.html)
  and maintenance notices concerned packages outside the macOS arm64/x86_64 and Windows x86_64
  MSVC normal/build trees checked with `cargo tree --locked`. This is dependency inspection only.
- In the restarted optimized Dev build, the single Remote button listed only `origin` and
  `upstream`. Escape restored focus. Switching the push preview changed the two-address
  `origin` route to `upstream/feature/export`. Pull independently offered `origin/feature/export`
  and switched to `upstream/main`. Both previews were cancelled without transferring commits.
  Configuration → Remotes showed the second push URL and a successful local read test.
  Confirmed the original gradient Gemini star and distinct Antigravity symbol in AI settings.
- Production JS and CSS measured 49,550 / 61,440 bytes initially and 1,082,030 / 1,126,400 total gzip.
  Website JS and CSS measured 49,141 / 49,152 bytes. Vite still advises on chunk size and future
  native config loading. Intel Mac, Windows, installers and signed upgrades were not exercised.

## First push and local Agent compatibility

On Apple Silicon macOS with Apple Git 2.50.1, the working tree based on `a93a60e` passed
`pnpm verify:local` with 1,071 frontend, 58 script and 424 native tests. All six opt-in tests
also passed with an isolated keyring and an offline fixture of 824 commits, 5,161 refs and
2,040 tags. Production JS and CSS measured 49,548 bytes gzip initially and 1,081,348 total.
The website measured 49,034 bytes gzip.

- Checked mixed first-push state, explicit opt-out, branch switching, setting and unsetting
  upstream, stale previews, upstream changes during commit, protected hook retries and normal
  tracking. Native temporary repositories covered a pre-push hook changing the upstream, a lone
  matching remote, inherited and ambiguous configuration, and a checkout at the same commit.
- Exercised Gemini and Antigravity as distinct commands and all ten local SVG marks. Process
  fixtures covered DeepSeek ACP resume and tool rejection, ZCode host preferences, text-only
  routing and credential requests, Pi RPC cancellation, retries, model identity and usage.
- DeepSeek Harness 0.4.0-rc.2 with Node 24.22.3 in a network-denied clean home passed the
  help check and ACP v1 initialization. A new session returned grouped model IDs and four
  reasoning levels. No prompt was sent. ZCode used simulated protocol responses only.
- Pi CLI 1.12.0 in a clean home with a loopback model fixture exposed all isolation flags.
  Checked model and reasoning selection, no tools, text deltas, usage and final settlement.
- The optimized Dev app showed ten separate icons, detected the two installed Agents and
  retained the chosen Agent, model and reasoning level after redetection.
  No signed-in inference, Windows or Intel Mac acceptance was performed for this change.

## Comparison blame, recovery and dialog messages

On macOS 15.7.9 arm64 with Apple Git 2.50.1, the working tree based on `a93a60e` passed
`pnpm verify:local` with 1,051 frontend, 58 script and 411 native tests. The six opt-in tests
passed separately with a temporary keyring and an offline synthetic repository containing 824
commits, 5,161 refs and 2,040 tags. No production repository or signing identity was used.

- Verified lazy single-side loading, merge-base versus tip selection, added, deleted and untracked
  files in both directions, switching away during reads, retry, virtualized rows, binary and image
  handling, and restoration of whitespace settings. Recovery keeps its selected SHA when inspecting
  HEAD. Dialog messages cover validation, execution, copying, cancellation and stale callbacks.
- Native tests covered SHA-1 and SHA-256 repositories, captured index and worktree bytes, staged
  additions, unborn and untracked files, text conversion, cancellation and resource limits.
- The optimized Dev app showed the original `export.ts` at the review base `990c0d6d` and
  the current file at `6adad595` in the direct and working-tree comparisons. Clicking attribution
  navigated to the commit. Recovery showed the extra column in the pre-amend `7d5b2b5b`, the
  deleted file only at HEAD, and created a local branch at the old commit while HEAD stayed put.
  An invalid Actions draft displayed its validation warning in the editor header only.
- After observing that closing the recovery form lost keyboard focus, added focus restoration and
  two regression cases. The affected gates were rerun with `pnpm check` (1,053 frontend and 58
  script tests) and `pnpm build:assets`. The native and website sources were unchanged.
  In the rebuilt Dev app, cancelling focused the branch creation button. Creating
  `qa/recover-check` focused Close and Escape returned to the original worktree. Reopened
  `main` versus `feature/export` with right-side attribution for `export.ts`.
- Desktop assets measured 49,533 / 61,440 bytes initial and 1,081,102 / 1,126,400 total gzip.
  Website JS and CSS measured 48,924 / 49,152 bytes. These are asset sizes, not runtime memory.
  Windows, Intel Mac, installers and signed upgrades were outside this run.

## Top-left operation feedback

On Apple Silicon the title-bar changes passed `pnpm check` with 1,031 frontend and 58 script tests.
Covered the ZIP save picker result, retrying cancellation, late results after a project switch,
redacted failures, Actions editor feedback, and the title action during a short message or shell
redraw. Native calls in these tests were simulated. Desktop assets measured 49,535 / 61,440 bytes
initially and 1,079,598 / 1,126,400 total gzip. Website JS and CSS measured 48,654 / 49,152 bytes.
This frontend pass did not repeat native tests or desktop GUI acceptance.

## Comparison dialog and long histories

The working tree based on `a93a60e` passed `pnpm verify:local` on Apple Silicon, macOS 15.7.9
and Apple Git 2.50.1. The run passed 1,017 frontend, 58 script and 408 native tests. The six
opt-in tests passed separately with an isolated signing keyring and a local repository containing
800 commits, 5,161 refs and 2,040 tags.

- An isolated Git repository had 127 unique commits on one side and 12,345 on the other with
  identical file trees. Checked the tip counts, shared commit, first, middle and last 50-entry
  pages, the partial final page and containment after a merge. The test uses timestamps relative
  to the parent. With artificially backdated children years older than their parent, Apple Git
  itself counted an extra commit after the merge. The comparison follows Git's range traversal.
- Covered direct versus review file ranges, shallow and unrelated histories, multiple merge
  bases, reversing counts, stale results, restoring a displaced tip and clearing on refresh.
  UI tests also checked first and last page controls at the native offset limit, cancellation,
  focus, retry, image preview recovery, and selection in a virtual file list.
- Desktop gzip sizes were 49,528 / 61,440 bytes initially and 1,079,515 / 1,126,400 in total.
  Website JS and CSS measured 48,543 / 49,152 bytes. Budgets are unchanged. These are build
  measurements only. The existing lazy chunk and Vite config loader warnings remain.

In the restarted optimized Dev app, the disposable two-remote repository showed 12,345 unique
commits on the left and two on the right. The first page ran from 1 to 50. The last ran from
12,301 to 12,345, starting at `b28270f` and ending at `bafdc5d`, matching Git. Checked the
previous page, return to first, Escape and jumping to the shared commit `990c0d6d`. The smaller
main and feature/export pair showed 3 files (+4/−2) directly, 2 (+3/−1) in review and 1 (+1/−1)
in reverse review. The working-tree comparison reversed from +4/−2 to +2/−4 and restored the
displaced revision on leaving that mode. No live remote was written. Windows, Intel Mac, signed
installation and upgrade acceptance were outside this Mac run.

## Upstream, refresh, archive and tag compatibility

On macOS 15.7.9 arm64 with Apple Git 2.50.1, the local working tree based on `a93a60e` passed
`pnpm verify:local` with 993 frontend, 58 script and 406 native tests. Six opt-in cases passed
separately on isolated local history (800 commits, 5,161 refs and 2,040 tags) and a disposable
signing keyring. The final build keeps ordinary tag creation without an annotation editor.

- Checked upstream changes against moved tips, disappearing tracking refs, ambiguous refspecs
  and inherited settings. Checked selected-source Fetch, pruned manual mappings, clearing force
  and tag intent, single and multiple push destinations and stale address rejection.
- Existing annotated tags retain their object IDs. Tested rejection of different tag objects
  on the same commit, protection of symbolic tag targets, no implicit deletion across different
  push addresses and the confirmed remote-to-local mirror.
- Checked comparison ranges and swaps, whitespace-only previews and partial-write guards,
  history context menu selection, ZIP contents, archive exclusions, file protection, cancellation
  and the output cap.
- Compressed desktop assets measured 49,539 / 61,440 bytes initially and 1,074,630 / 1,126,400
  bytes total. Website JS and CSS measured 48,190 / 49,152 bytes. No budget increases. These
  measurements do not establish runtime memory or frame latency.

In the restarted optimized Dev app on the same Mac, the isolated two-remote fixture showed
3 files (+4/−2) for the two tips, 2 (+3/−1) for the feature review and 1 (+1/−1) for the reverse
review, matching Git. Checked the whitespace toggle, an exclusive commit jump, working-tree
comparison, the recovery title, the upstream selector, switching remote details, explicit Push and
Pull refresh and the ordinary tag form with an optional two-address push. No live server write was
performed. From history, exported `123fe046` while HEAD was `6adad595`. The ZIP passed CRC checks.
Its commit comment, path list and all three files matched the selected commit byte for byte.
The fixture stayed clean. This pass covers Apple Silicon Dev only. Windows, Intel Mac, signed
installation and upgrades were not exercised for these changes.

## Sync direction and comparison follow-up

On Apple Silicon, macOS 15.7.9 and Git 2.50.1, the updated working tree based on `a93a60e`
passed `pnpm verify:local`. This run covered 972 frontend tests, 58 script tests and 396 native
tests. All six optional native tests passed separately. The five history scenarios used a local-only
copy with 800 commits, 5,161 refs and 2,040 tags. The signing case used an isolated keyring.

- Covered reopening comparison from different entry points, changing repository, cancelling reads,
  errors in the nested commit picker, long recovery subjects and zero/nonzero per-side counts.
- Checked selected, hidden, removed and duplicate targets, tag-only plans and an empty tag set.
  A 120-branch selection showed five mappings and the remainder while submitting all 120.
  When a transfer failed after switching branches, a manual Pull retry used the refreshed HEAD.
- Local test repositories exercised differently named Push and Pull branches, multiple push URLs,
  stale destinations, a conditional URL change on checkout, nested remote names and custom fetch
  mappings. Checked actual refs and files, including the source that must remain untouched.
- Initial and total compressed desktop assets measured 49,532 / 61,440 and 1,065,346 / 1,126,400
  bytes. Website JS and CSS measured 49,071 / 49,152 bytes. These measurements cover build output,
  not process memory. The existing lazy chunk size and Vite config loader warnings remain.

In optimized macOS Dev, the pre-amend Chinese subject was fully visible and aligned with the first
row. The preview matched Git at two files (+1, −3). Branch comparison, review, swapped review and
working-tree comparison in one window showed 3, 2, 1 and 0 files respectively. The graph switched
between upstream, origin and all sources. Push updated on remapping, adding tags and switching
remotes. Pull refreshed just upstream, tested read access and retained the selected release branch
after opening remote management.

In the disposable demo, recovery created a new branch at `7d5b2b5b8` without changing HEAD. Pushing
only this branch wrote the same full object ID to origin and mirror, leaving upstream untouched.
Pulling the existing ancestor of the current branch returned to the same HEAD, still one commit
ahead. Removed the temporary branch and verified the original config and clean worktree. Production
repositories, hosted credentials, Windows and Intel Mac GUI runs were outside this acceptance.

## Branch review, recovery and project remotes

On Apple Silicon with Git 2.50.1, the working tree based on `a93a60e` passed `pnpm verify:local`.
There were 955 frontend tests, 58 script tests and 390 native tests in the main run. All six
opt-in native cases then passed separately. Five used a disposable copy of GitGT history
expanded with 650 synthetic commits (800 total), 5,161 refs, 2,040 tags and a local-only remote.
The signing test used a temporary GnuPG keyring. The fixture was removed after the run.

- Compared both review directions and guarded ambiguous, disconnected and shallow history.
  Checked cancellation, image previews, counts, file paging, direct comparison and worktree mode.
- Read previous reflog tips across page boundaries, including reset, amend and rebase scenarios.
  Creating a rescue branch preserved the checked-out HEAD, staging and worktree.
- Covered management from Push and Pull, a renamed or removed selection, temporary single-source
  Fetch, stale first-push plans and multiple destinations. File-only repositories exercised a
  complete and a partially successful push. Tests checked hidden credentials, tag cache
  invalidation and the isolation of overlapping remote names during filtering, Fetch and repair.
- Desktop initial and total compressed JS and CSS measured 49,533 and 1,063,460 bytes. The initial
  baseline was 49,535 bytes and total was 1,045,903 bytes. The website measured 49,004 of 49,152
  bytes. These are asset measurements only. No Windows or Intel Mac acceptance, authenticated
  hosting-provider writes, installer or two-version update was exercised for this change.

The macOS optimized Dev app opened a separate two-remote demonstration repository. Pull selected
upstream, opened the same settings editor, passed a local read probe and retained the selection.
Push independently selected origin and displayed both local destinations. Selecting upstream in
the history graph hid origin decorations and retained local branches. Restored all sources.
Direct comparison showed three paths (+4, −2), review showed two (+3, −1), and swapping sides
showed just the main-line change (+1, −1), consistent with Git. The recovery dialog opened on
the pre-amend entry and displayed a two-path preview. The UI run did not execute a recovery write.

The automated window capture once showed an empty Git view after a dismissal. Switching tabs also
showed no Git view until the window became visible. The Dev error log was empty. Both full-screen
and regular foreground dismissals then returned to the graph. The exact visibility sequence was
not recorded. Added two tests for both orders of native and document visibility restoration after a
dialog closes while hidden. Both passed in the subsequent 58-case targeted frontend run, along with
type checking, script tests and runtime contract checks. No runtime code changed after the full gate.

## Index selection, branch safety and workspace regression

On Apple Silicon, the working tree based on `766cf7b` passed `pnpm verify:local`.
The gate included 925 tests across 134 frontend suites, script and runtime checks, eight
languages, Rust formatting and compilation, 371 native tests and both builds. Desktop JS and
CSS measured 49,535 bytes initially and 1,045,903 bytes total after gzip. The website used
49,095 of 49,152 bytes. Vite reported large lazy chunks and future native config-loader
compatibility warnings. The configured budgets were unchanged.

After incorporating the documentation and website changes in `a861484`, the complete
`pnpm verify:local` run passed again with 925 frontend, 58 script and 371 native tests.
The website used 48,895 of 49,152 gzip bytes and the desktop sizes were unchanged.

All six opt-in tests passed separately using a local GitGT clone extended with 650 synthetic
commits (795 total), 5,223 refs, 2,021 tags, file-only remotes and an isolated GnuPG keyring.
The run covered pagination, staging, commits, stash, tags, conflicts, worktrees, reset and rebase
recovery, and signing. Focused tests also covered file/directory swaps in both directions,
paused merges, shallow undo, stale branch choices, partial Fetch failure, tab close races,
HTTP stream cancellation, late Stars responses and missing release installers.

These are source and isolated repository checks. This run did not exercise native GUI sessions,
Windows or Intel hardware, live Agent requests, real remote writes or signed upgrades.

## Antigravity CLI

On Apple Silicon, a temporary copy of the official Antigravity CLI 1.6.2 passed archive
checksum and code signature checks. In a disposable home, the version and ACP help commands
worked. The server negotiated ACP v1 over stdio, advertised session loading and returned
authentication required for a new session without a login. No prompt was sent to Google.
Simulated servers covered model-specific reasoning options, session restoration, mode selection,
permission denial, streaming and usage. UI tests covered detection, unsupported versions,
connection-test routing, project settings and restored routes after CLI removal or downgrade.
Signed-in Antigravity inference remains unverified.

## Documentation and website after v0.1.20

In an isolated checkout of `766cf7b` with the documentation and catalog updates, the local
source gate passed on Apple Silicon. It ran 899 frontend tests, 58 script tests and 362 native
tests. Six opt-in native tests were excluded. The website used 48,842 of 49,152 gzip bytes
for JavaScript and CSS. Both READMEs and the updated guides passed local link and image checks.

Headless Chrome loaded the built site at 390 and 1,440 pixels with both unreleased summaries
in a local download fixture. All eight locales showed the Agent and Git descriptions, two
installer links, six FAQs and the expected release-note language. The four summary headings
and all 26 entries appeared in each locale. Theme switching worked at both widths without
horizontal overflow. The fixture did not publish an update or exercise a live deployment.

## Whole-project regression and application isolation

The working tree based on `ebed6db` passed `pnpm verify:local` on Apple Silicon, including
899 frontend tests in 134 files, 58 script tests, 362 native tests and the eight-language
catalog checks. A separate run passed all six opt-in native tests in a disposable clone with
794 commits, 5,223 refs, 2,021 tags, local remotes and a temporary signing keyring.
The Intel macOS target passed `cargo check --tests`. Knip reported no unused candidates.
Clippy retained 23 argument-count warnings. Desktop JS and CSS measured 49,581 bytes at
startup and 1,045,252 bytes total after gzip. The website measured 49,000 of 49,152 bytes.

| Area                                                       | Checks and scope                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project shell, tabs, settings, native menus                | Reviewed view release, workspace persistence, application identity, backup names, updater and cleanup. Tested ownership boundaries, retention of future fields, log rotation and settings recovery.                                                                              |
| AI, assistant and automatic drafts                         | Compared two installed Codex versions on the same login using application launch arguments and metadata only. Tested structured failures, model and provider selection, delayed restoration, worktree history, token display data, cancellation, task limits and stream cleanup. |
| Status, staging, commits, stash and hooks                  | Exercised temporary Git repositories, selected-line changes, dirty index handling, commits, hook policy, stash recovery and signing. Tested filtered batch selection and preview errors.                                                                                         |
| Branches, tracking, sync, tags and Git-flow                | Covered same-name tags and branches, exact remote mapping, Fetch switches, Push option creation, late settings reads and cancelled branch location.                                                                                                                              |
| History, graph, comparisons, file previews and search      | Tested filters, rename pagination, literal paths, missing blobs, directories replacing files, preview retry, cancellation and graph location.                                                                                                                                    |
| Conflict resolution, merge, rebase, recovery and worktrees | Exercised conflict strategies, rebase sides, reset recovery and worktree guards. Tested separate paths containing pattern characters and markers spanning read boundaries.                                                                                                       |
| Nested repositories, Actions, external processes           | Verified literal submodule and subtree operations, exact leftover registration cleanup, config output larger than a pipe, byte-split UTF-8, late output and task disposal. Reviewed LFS and external-tool paths.                                                                 |
| Website, build and release tooling                         | Tested eight languages, theme switching, download controls and page width in headless Chrome at 390 and 1,440 pixels with a disposable profile and local assets. Ran runtime contracts, workflow checks, packaging helper and asset-budget tests.                                |

In the optimized macOS Dev window, a local simulated Codex protocol returned a stale configured
model, a conflicting debug list and two account models. The settings and chat controls agreed
on the default. The fixture recorded the chosen model and effort for each request. It rejected
the explicit second model, kept the input and prior messages, then succeeded on manual retry
after switching back. Closing search and reopening the panel restored six messages. Loading
removed a four-day-old message while retaining one-day-old messages. The second worktree's
file stayed untouched. Redetection and a simulated settings connection test added no chat turns.

The same window navigated conflicts in both directions, loaded two pages of ten code matches,
opened a Push target list and cancelled. Git tracing showed one fetch for each of two local
remotes with Refresh enabled, no extra fetch when disabled and no push. After fixture teardown
of the remotes, status, HEAD, refs and stash matched the baseline. The production application
kept its original PID and the sampled production preference and AI files kept their sizes and
modification times. Normal window close completed cleanup after a macOS termination request
timed out. No other application was terminated.

Temporary executable fixtures verified that explicit Codex and Claude paths take precedence,
missing paths and directories fall back to the search order, and exchanging the search
directories changes the selected executable and child PATH. No fixture program ran.
Two Codex installations returned different catalogs on the same ChatGPT login. After the
terminal was configured separately, its App Server listed the configured default and
started a read-only ephemeral thread with it. GitGT does not select a CLI by version.

After restarting the normal optimized Dev profile, Settings reported the desktop CLI version
and the expected default. The project chat menu showed all nine models plus the checked
default, and seven localized reasoning levels plus the default. Redetection in Settings and
reopening the project picker preserved the same choices. No model prompt was submitted.
The production process and sampled files were unchanged after restart.

This is a module review and selected end-to-end acceptance. Windows hardware, Intel GUI,
live model inference, real remote writes and signed installer upgrades were not exercised.
The [Windows Agent detection issue](windows-performance-checklist.md#agent-detection)
is still open. Git repositories and user-installed CLI accounts remain external shared resources.

## Earlier regression review since v0.1.20

The test base was `ebed6db`. All six optional native tests ran separately with an isolated GnuPG
keyring and a disposable clone containing 794 commits, 5,223 refs and 2,021 tags. The history
fixture used 650 synthetic commits and file-only remotes. It exercised pagination, selected lines,
commits, stash, tags, branch operations, conflict resolution, worktrees, rebase and reset recovery.
Targeted tests also followed renames across a page boundary, compared files with replacement
directories, and cancelled pending AI turns during project and window closure.

The complete local gate passed 879 frontend tests, 55 script tests and 345 regular Rust tests.
The initial and total desktop JS/CSS gzip sizes were 49,398 and 1,043,501 bytes. Website assets
measured 48,836 bytes against the 49,152-byte JS/CSS budget. Knip reported no unused candidates.
Clippy retained 23 argument-count warnings. The installed compiler was Rust 1.95. Compatibility
checks found and removed three calls requiring 1.91, without a separate 1.90 toolchain build.

An isolated optimized Apple Silicon Dev window exercised two-way conflict navigation between
two files, file filtering, a 105-entry history spanning a rename and two pages, and a Stash
text diff. A literal history search found the single occurrence-count change. Regex search
showed ten results, appended ten more and opened the chosen commit with its matching patch.
Status, HEAD, refs and stash entries matched the fixture baseline afterward.

On Apple Silicon, a Node fixture compared model options and effort choices to `ebed6db` with
12 providers, 40 models each and 64 local models. The 545 menu entries and effort options matched.
One construction read the effort field 64 times, down from 61,568. Median time over 31 samples
after nine warmups was 0.015 ms versus 2.299 ms. This measures option construction only.

The Intel macOS target passed Rust checking with tests. The Windows x64 target stopped in
`ring` because the host lacks the Windows SDK header `assert.h`. The reported Windows CLI
[detection issue](windows-performance-checklist.md#agent-detection) requires a Windows machine.
No Windows or Intel GUI acceptance, live model calls or signed update tests were run here.

## Fetch all remotes on refresh

Component tests exercised the toolbar, menu and MeiMei with the option on and off, overlapping
requests, switching projects and closing the workspace. The Git configuration tests checked global
and project settings and verified that editing another option preserves the inherited value.
Disposable Git repositories verified that one Refresh fetched both main and topic from two local
remotes configured to track only main. It honored tag and prune preferences and preserved HEAD and
the project configuration file.

An optimized macOS Dev build opened a disposable project in an isolated profile. With background
fetch disabled and standalone Fetch set to a single remote, the toolbar fetched both remotes once
each. Disabling the global switch left local changes visible and produced no Fetch in the Git trace.
Enabling the project override and clicking Refresh twice in quick succession fetched each remote
once and updated the tracking refs. The global value stayed off and HEAD stayed unchanged.

## AI and Git motion

An isolated optimized Apple Silicon macOS build used a simulated Agent and two disposable
repositories. The conversation retained its content through resizing and a rapid close/reopen.
Expanding and removing a quote returned focus to the composer on removal. A streamed reply
displayed its complete emoji sequence. MeiMei reopened the panel with reduced motion enabled.
The sidebar preview returned keyboard focus to the count on Escape. Code search displayed ten
matches and appended ten more. The worktree comparison included an untracked file. Expanding and
collapsing the two predicted conflicts followed by cancellation left the preview cache empty.
Conflict navigation moved from alpha.txt to beta.txt and back. Both repositories retained their
original status, refs and object statistics. No live Agent call or frame-rate measurement was made.

A separate headless Chromium fixture sampled the window glow and border at 21 points in each
of the light and dark themes. It checked synchronized movement, transparent loop endpoints,
click-through, activation over an existing loading effect, pause on hide, reduced motion and
cleanup. This fixture measured CSS state, not rendering throughput.

## History search feedback and submission

On Apple Silicon macOS an isolated optimized build opened a disposable repository with 3,000
commits. Clicking the accented magnifier before the clock and pressing Enter returned the same
first ten matches. Selecting a recent code query filled the input without running a search.
Escape after a button click preserved the previous results. Normal search still filtered while
typing and its recent list contained only the normal query. Repository status, refs and object
statistics matched the initial snapshot after exit. Deferred-response component tests checked
the loading indicator inside each search field, duplicate submission prevention, late responses
and the separate paging indicator.

## Pending commits, comparisons, merge prediction and code history

On Apple Silicon macOS an optimized build with a separate identifier opened two disposable Git
repositories and a local upstream. Hovering over the sidebar count showed the two outgoing commits.
Opening the other count showed the single incoming commit. Selecting an entry located its SHA.
The comparison dialog showed two selected commits, branches in both directions, their exclusive
commits, a working copy with an untracked file, and two tags. Closing it kept the history selection.

The Merge dialog predicted both conflicting paths. The test cancelled the dialog, then navigated
between those files in a separate, already conflicted checkout. Both index entries remained
unmerged. The object counts were unchanged and the merge preview directory was empty on exit.
Remote synchronization populated the fixture's missing origin/HEAD. Removing that temporary
symbolic reference restored both repositories' original refs and status.

The 43-match fixture exercised literal search, manual paging through the fifth page and back,
branch choices after page eviction, a ten-result regular expression page and Escape cancellation.
Single clicks showed details. Double clicks in both search modes cleared the unlocked search and
selected the intended SHA. A focused regression test covers suppressing redundant menu tooltips
observed during this pass. Windows and Intel Mac GUI acceptance remain untested for these changes.

## Conflict block navigation and copying commit messages

The local source gate passed 826 frontend, 55 script and 323 ordinary native tests on Apple
Silicon macOS. Six opt-in native tests were skipped by this gate. Desktop JS and CSS measured
49,238 / 61,440 initial and 1,031,406 / 1,126,400 total gzip bytes. Website JS and CSS measured
49,015 / 49,152 gzip bytes and screenshots measured 754,792 / 1,048,576 bytes.

An optimized Dev build with an isolated application identifier opened two disposable local Git
repositories. Using the commit row menu, Copy commit message only pasted the exact subject, blank
line and multiline body including Chinese, indentation and emoji into an empty draft. The draft
survived opening and closing a linked worktree and returning via the project chooser. The worktree
remained on disk. Both history and file status showed the before and after WebP images.

A three-block merge exercised previous and next in Conflict resolution and navigation in Unified.
The highlighted block moved without expanding context. Choosing incoming for the middle block
and both for the last reduced the count from three to two to one. The single locator remained
available after the background view was released and restored. Choosing current for the first
removed the controls. Git confirmed no unmerged entries and the staged file retained all three
choices. No merge commit was made. Command history showed the successful stage. Escape closed
the open selector and returned focus to its trigger, then closed the dialog on the next press.
Chinese branch text was pasted and cancelled. IME composition and WebKit key code 229 were
covered in automated tests. No Windows or Intel Mac GUI was exercised in this pass.

## Keyboard, file previews and command history

On Apple Silicon macOS, focused tests exercised composition keys (including 229), nested dismissal,
disabled options, keyboard focus, file/directory replacements, image reads, pending history after
cache eviction and bounded serialized transcripts. Website tests used delayed responses to exercise
gallery focus, FAQ state and disposal. The local gate passed 821 frontend, 55 script and 323
ordinary native tests and the desktop asset budget. The website exceeded its runtime budget on
the first build. After removing five unreferenced keys from each catalog, the website build
passed at 48,942 / 49,152 gzip bytes with 754,792 / 1,048,576 image bytes. Website formatting,
catalogs, type checking, 38 website tests, script tests and contracts passed on the revised files.

All six optional native cases passed separately. Signing used a temporary GnuPG keyring. The
other five used a disposable local clone of GitGT at `e6e004e` with 650 additional synthetic
commits and synthetic refs (783 commits, 5,222 refs and 2,021 tags in total). These exercised
three 200-commit pages, file and line staging, stash, branches, tags, rebase, recovery, conflicts
and worktree safeguards. All Git transports in the fixtures were local.

Rust checking passed for x86_64-apple-darwin. The Windows
x64 MSVC cross-check stopped while compiling ring because the Windows SDK C header `assert.h`
was unavailable. These checks do not exercise Intel or Windows GUI, installation or signed upgrades.
The optimized Apple Silicon GitGT Dev bundle launched with its existing session. A read-only
check of the dark History window confirmed the first 200-row page, file list, commit details
and diff were visible. No Git mutation was performed in the restored workspace.

## Renamed branch destinations

React tests cover the Push destination menu, mixed selection, Track, select-all, existing and missing remote names, manually selected targets and identical local and remote display names. Commit and Pull tests check changed tracking and fallback choices. A native test uses two disposable local Git repositories to rename a tracked branch, reject a stale request, publish the new name and verify both the new upstream and the unchanged old remote tip.

## AI operations and task models

Frontend tests with simulated Agent and Git responses exercise plan rejection, route inheritance,
settings reset, project switching, cancellation, failed writes, risk stops and manual commit handoff.
Native tests exercise task and scope validation and use a disposable Git repository to distinguish
same-path edits, untracked changes and changed index contents. Live model, desktop interaction and
cross-platform acceptance of these additions remain separate.

## MeiMei interaction and motion

Frontend tests exercise single and double clicks with AI enabled and disabled, long presses,
reduced motion, holiday cast changes, queued refreshes, project switches and interrupted exits.
An isolated macOS WKWebView used the local AoraBot bundle, a simulated project and synthetic
clicks. Both double clicks requested refresh and Fetch. Only the AI-enabled single click toggled
chat. The interrupted exit did not dispose the reopened character. Activation, exit and reopening
preserved the sampled position and opacity at the handoff. Across two runs including footer
walking, median animation frame callback intervals were 13 ms, with 95th percentiles of 15 and
14 ms and maxima of 72 and 26 ms. These are local callback samples from a focused window.

## AI drafts, retries and provider isolation

On Apple Silicon macOS, isolated Git fixtures exercised partial staging across files, staged files
with further edits and untracked files. A local HTTP fixture checked model discovery for Codex,
Claude and OpenCode without a real account. Simulated ACP updates checked session isolation.
Frontend tests used mocked IPC for connection failures, provider edits during discovery, retries,
queued attachments, stopping before paint and draft cleanup. These checks do not exercise live
model providers or native Windows behavior.

## AI branch comparison and check labels

Native fixtures covered identical commits, different commits with identical trees, a one-line
change beside a large shared file, pure renames, staged edits and excluded sensitive files.
Frontend tests checked the AI check prompt and that identical branch content bypasses Agent
execution. These tests use isolated repositories and mocked frontend IPC.

## AI worktree isolation and cancellation

On macOS, focused frontend tests used mocked IPC to exercise two concurrent worktrees, stop
and resend, late replies, view disposal, draft recovery and reuse, and release events. Native
tests covered per-worktree history locks, request ownership, cancelled slots, preflight gaps and
pipe shutdown with the peer still open. The Windows pipe interruption binding passed a standalone
Rust type check. Cross-compiling the app stopped in ring because the Windows SDK headers were
unavailable. The checks did not exercise installed Agents or Windows runtime behavior.

## AI review and conflict prompts

Focused tests inspect outgoing prompts for impact-based triage, brief low-risk conclusions and
focused checks of interacting edits. They simulate Agent responses for staged review, selected
excerpts, result summaries and conflict candidates. Summary-only, truncated and redacted inputs
must disable automatic conflict application. These tests cover the request and application policy,
not the accuracy of a particular model.

## AI request and streaming regression

On macOS, 25 native AI tests and 18 focused frontend tests covered draft preemption,
cancellation cleanup, login cache refresh, stale Codex events, first-chunk rendering,
long replies and saved history. These checks used fixtures and mocked frontend IPC.
The installed package was not timed against Dev.

## v0.1.19 Agent startup regression

On macOS, a minimal desktop environment with only the system PATH and basic user variables
reproduced the missing credentials under a non-interactive login shell. An interactive login
shell supplied the required variables. A local Codex App Server returned a reply to the read-only
connection test using GitGT's launch and protocol code before model discovery. Regression tests
cover delayed opt-in persistence, cached rows, prompt expansion, safe diagnostics and overlapping
MeiMei movement. This check uses the local Codex configuration and does not establish signed
installer or upgrade acceptance.

## v0.1.18 source verification

Local Apple Silicon verification covered the 40-second idle cadence, a four-second caption,
non-repetition and suspension during updates or window hiding. The full source gate passed with
756 frontend tests, 55 script tests and 301 native tests (six optional tests ignored). Desktop
JS/CSS gzip measured 47,641 bytes initially and 1,009,636 overall. This release reuses the
preceding UI acceptance. The revised website copy is checked separately against the site budget.

## MeiMei feedback and conversation quotes

The full local source gate passed on Apple Silicon with 756 frontend tests in 129 suites, script
and native checks, and desktop and website asset budgets. The optimized Dev build measured 47,662
initial and 1,009,647 total JS/CSS gzip bytes. Tests checked 21 palettes against five presets and
one custom black-to-white gradient, with text contrast of at least 4.5:1. Eight languages passed
phrase count and uniqueness checks. Simulated events covered update progress, gesture cancellation,
foreground idle time, multiline Unicode quotes and queued replies.

In the macOS Dev project dialog, the violet-blue title was visible and a long quote expanded into
a scrollable composer preview. Removing it returned focus to the input. MeiMei closed and reopened
the dialog. These checks used one dark theme in the live window. Update states were simulated.

## AI motion and foreground lifecycle regression

The sequential local verification passed on Apple Silicon with 751 frontend tests across 128 suites,
55 script tests and 301 native tests (six optional tests ignored). The production desktop JS/CSS
gzip totals were 47,573 initial and 992,162 overall. The website JS/CSS gzip total was 47,874 bytes.

Regression cases covered repeated dismissals and reopening, cancellation of a pending flight and
an activation sweep, native hide without WebView focus loss, and a simulated stream reset followed
by 500 chunks while unfocused. The displayed text resumed with the latest content. These checks
exercise lifecycle and rendering behavior under simulated events, without measuring GPU frame time.
The optimized macOS Dev build was reopened. The AI button opened the project dialog, consecutive
close and reopen actions left it visible, and the footer character then closed it. Both controls
remained available.

## MeiMei and AI motion refinement

The sequential local verification passed on Apple Silicon, including 746 frontend tests across
127 suites, eight-language catalog checks, script and native tests, desktop and website builds and
their budgets. The optimized Dev build measured 47,580 initial and 991,897 total JS/CSS gzip bytes.
The character, styles and all six selected holiday packages were present in the local assets.

In macOS Dev, the footer companion opened and closed the project dialog. The header matched
the footer portrait. Turning MeiMei off and on preserved AI availability. Turning AI off left
the companion visible. Reactivation showed the violet-blue window sweep and the returning
character, and the complete settings label used the selected accent. Both switches were restored.
The walkthrough covered one dark theme. It did not measure frame timing or test every palette.

## AI motion and MeiMei — 2026-12-24

On Apple Silicon, the frontend source checks passed with 126 suites and 734 tests, plus 55 script
tests. Rust formatting and type checks passed, and 301 native tests passed with six optional tests
ignored. The new Git fixture covers staging, editing after staging, unstaging, staged deletion and
the first commit in an unborn repository. The frontend regression verifies that a new staged
snapshot with the same draft identity reuses the suggestion without a model request. The final
caption translation and view changes passed type and locale checks and 54 targeted tests.

The desktop and website production asset checks passed. The optimized Dev build loaded the AI
settings with the independent MeiMei switch directly below AI and the MeiMei control present in
the application footer. The final Dev JS/CSS gzip came to 47,191 bytes initially and 989,364 bytes
in total. The older Dev quit normally and the new bundle stayed open for acceptance. The desktop
automation connection timed out after the initial settings walkthrough, so full in-window motion
timing, reduced-motion interaction and Windows behavior are still acceptance checks.

## Local AI Agent integration — 2026-12-23

The complete sequential `pnpm verify:local` gate passed on Apple Silicon, including format and
eight-language catalog checks, desktop and website typechecks, 119 frontend suites / 710 tests,
55 script tests, Rust format/check and 286 native tests (six existing optional tests ignored),
and both production build budgets. New regression
coverage includes provider-source identity, gradient validation, context limits, stream EOF,
timeout and cancellation, Codex session recovery and usage de-duplication, ACP tool-permission
denial and stale conflict candidates with CRLF preservation.

The approved desktop JS/CSS gzip ceilings are 60/600 KiB, retaining five direct runtime
dependencies. This source build measures 43,645/536,972 bytes against 61,440/614,400 bytes.
Website JS/CSS measures 47,326/49,152 bytes; configured screenshot bytes remain 484,630/1,048,576.

On this host Codex CLI 0.134.0 completed a minimal actual App Server turn with an OK reply.
Claude Code 2.1.352 completed Stream JSON communication and returned HTTP 403 from its network
access path; a successful model reply requires a permitted connection. OpenCode, Gemini CLI,
GitHub Copilot and Cursor CLI were unavailable on this host. Shared ACP protocol behavior is
covered by a local simulated peer. On macOS Apple Silicon, the isolated GitGT Dev bundle was
used to verify the default-off setting, local Agent discovery and selection, successful Codex
connection, generation of a staged-file commit draft matching recent commit-message conventions,
Tab insertion into the editable commit field, and a streamed risk review with file and follow-up
actions. The optimized one-shot build was then launched and exercised on a synthetic staged diff.
One commit suggestion repeated an earlier subject; generated drafts remain editable and can be
regenerated. A snapshot-based review correctly described the changed export and potential
consumer compatibility risks, reporting 16,821 tokens compared with 72,152 in the earlier
small-diff review. These are individual CLI-reported usage observations. The rebuilt Dev bundle
is 9.66 MiB and was opened for user acceptance. The acceptance worktree contained synthetic code
and no real project data. Native GUI
and model-provider acceptance for the other Agent versions, Intel macOS and Windows require
their actual environments.

### AI interaction follow-up — 2026-12-23

The full sequential `pnpm verify` passed after the interaction changes, including 119 frontend
suites / 712 tests, 55 script tests, Rust formatting, check and native tests, desktop and website
build budgets. New regressions cover selection ranges in displayed order, legacy unsupported Agent
preferences and icon normalization, and bounded context compaction retaining display history while
releasing the native session. Desktop production gzip measured 44,015 / 549,164 bytes against
61,440 / 614,400 bytes; website gzip measured 47,461 / 49,152 bytes.

A local Codex App Server catalog/config query returned five public model choices and a configured
model outside that catalog. The active native model provider advertised 33 entries from its metadata
endpoint. Discovery uses the actual endpoint list, enriches matching CLI capabilities and excludes
the internal review-only model; an unavailable endpoint retains the bounded CLI/config fallback.
Dev acceptance caught a native HTTPS initialization panic before the updater had installed its TLS
crypto provider. The startup path now initializes the already-linked ring provider once, and the
regression tests cover HTTPS client construction with updating disabled.

In the rebuilt Dev application the native model directory was visible, reasoning labels localized,
Agent logos and five icon previews rendered, advanced settings expanded, and the right-aligned Test
returned success. On the synthetic worktree, automatic commit generation displayed the inline loading
hint and gold footer outline, reproduced the historical `[FED-0]feat(demo)` format, and accepted the
message using Tab. Shift-selected staged files opened the context menu and returned a real Codex
review of both files, including a public API compatibility risk. The usage details and manual
compression succeeded while retaining the visible review. The subsequent interaction fixes cover
outside dismissal, confirmation priority, configurable retention, and Action draft follow-ups.

The final `pnpm verify:local` source gate passed with 120 frontend suites / 716 tests, 55 script
tests, Rust formatting, check and native tests, all eight locale catalogs, and both production build
budgets. The new regressions exercise valid and invalid retention values, timestamped compacted
context expiry, complete bounded Action scripts, subsequent draft revisions, stale manual edits and
late responses after the editor closes. Production desktop initial / total gzip is 44,305 / 548,705
bytes against 61,440 / 614,400 bytes. Website gzip is 47,556 / 49,152 bytes; screenshot budget is
484,630 / 1,048,576 bytes. The local verification lifecycle removed its generated outputs before
starting the final optimized Dev build.

In the final optimized Dev build, the three-day retention selector showed all five options. The
clear button used danger styling, its confirmation appeared unobstructed, cancel restored the
conversation, and outside clicking dismissed it. The Test button disabled during the actual Codex
request and re-enabled on success. Settings and chat were inspected in dark and eye-care light
themes. A temporary Action draft generated `echo hello`; a second chat request appended
`echo done` and both lines were observed in the editor. The draft was discarded after the test.

The availability follow-up passed the complete source gate again with 120 frontend suites /
717 tests, 55 script tests and 291 passing native tests (six existing optional tests ignored).
The regression matrix covers missing, uninstalled, unsupported and selected Agents; a rendered
Actions editor hides its AI entry when detection reports no available Agent and restores it after
redetection. The native status menu uses the same detected selection rule. Production desktop
gzip is 44,607 / 550,522 bytes against 61,440 / 614,400 bytes, and website gzip is 47,592 / 49,152
bytes. Selected icon previews now use the same accessible gradient adjustment as project AI icons.

In the restarted optimized Dev, the AI switch displayed an accessible help icon. Clearing the
Agent selection while leaving AI enabled disabled the model, reasoning and Test controls and hid
the project AI footer and history summary button. Selecting Codex again restored both project
entries. The installed Agents remained unchanged during this check.

The context and behavior review follow-up passed `pnpm verify:local` with 121 frontend suites /
719 tests, all 55 script tests, Rust format/check/native tests, all eight locale catalogs,
and desktop and website production budgets. Desktop initial / total gzip is 44,730 / 552,810 bytes
against 61,440 / 614,400 bytes; website gzip is 47,592 / 49,152 bytes.
Added regressions cover full diff identity beyond the visible excerpt, bounded project metadata,
recent intent and outcome retention, session/context recovery classification, final streamed item
reconciliation, missing usage and model-catalog invalidation. The rendered Actions test verifies
that two successful draft fills produce two project behavior records and stale or closed drafts
produce none. The source gate cleaned its generated outputs before starting a new optimized Dev.

The optimized Apple Silicon Dev generated a real Codex draft against a disposable two-file
staged snapshot, following the fixture's recent Conventional Commit and issue-prefix format.
The persisted project usage recorded 13,326 input tokens, including 11,008 cached tokens,
and 103 output tokens; this is the Agent's reported usage, including its own prompt overhead.
The fixture's history also recorded a `commitDraftAccepted` behavior without a new Git commit.
After the next Dev restart, a real Codex chat recovered the exact previously accepted draft from
the fixture's behavior record and correctly stated that the editor fill had created no commit.
A follow-up question correctly returned the two staged files. Comparing the reply usage against
the associated synthetic Codex session's actual token events exposed replayed cumulative usage
on resume: the second turn reported 14,234 input tokens (14,018 cached) and five output tokens,
while the earlier UI incorrectly included the first turn in its total. The adapter now persists
the native cumulative baseline, filters other-turn replay notifications and reports only the
current turn's increment. A protocol regression covers the observed values both with and without
a persisted baseline.

After the native Token accounting correction, Rust formatting/check and all native regressions
passed (298 passing, six existing optional tests ignored). The previously verified frontend
and website sources were unchanged by this native-only correction.

The foreground scheduling follow-up passed `pnpm verify` with 123 frontend suites / 722 tests,
55 script tests, 297 passing native tests (six existing optional tests ignored), eight locale
catalogs and both production build budgets. Desktop initial / total gzip is
45,439 / 553,156 bytes against 61,440 / 614,400 bytes. Website gzip is 47,592 / 49,152 bytes.
Regressions verify automatic draft cancellation on blur, matching-fingerprint reuse on return,
native hiding with an unchanged WebView visibility state, retention of explicit AI tasks while
hidden, release after completion and coalescing of passive Git refreshes when focus returns.
The source gate ran while the existing packaged Dev was in use; local cleanup and the new
acceptance launch were deferred until it could exit normally.

The old Dev exited normally, its generated outputs and temporary fixtures were cleaned through
the lifecycle, and a final optimized Dev with the native Token accounting correction launched.
The AI settings and installed Agent list were visible. The final live token-correction retest
was paused when the user resumed interacting with the app; the exact observed prior/next-turn
usage numbers are covered by the native protocol regression.

The provider settings follow-up passed `pnpm verify` with 124 frontend suites / 724 tests,
55 script tests, 300 passing native tests (six existing optional tests ignored), eight locale
catalogs and both production build budgets. Desktop initial / total gzip is
45,663 / 557,616 bytes against 61,440 / 614,400 bytes. Tests cover local unsaved provider drafts,
validating and storing only completed metadata, write-only keys, testing a provider bound to a
different Agent from the default, disabled competing tests, progress and independent
success/failure state. A native regression verifies the rootless test route and the shared
worktree job lock across windows.

The final optimized Apple Silicon Dev launched successfully. Inspected the provider selector,
labelled settings rows, shared Agent dropdown, write-only key input, editable model rows,
separate provider test and save/cancel/delete controls. Adding a provider displayed an unsaved
draft and cancel restored the existing list. The real default Codex connection request displayed
the disabled loading state, then a green success result. Provider-specific routing and red failure
state were verified by the rendered regression without using a user credential or external test
endpoint. Closed the two stale disposable repository tabs after lifecycle cleanup.

The provider-layout follow-up passed eight targeted frontend suites / 22 tests, including all
eight language catalog key and placeholder checks. A local browser fixture rendered the actual
provider controls with zero, one and twelve providers, up to 40 models each, long names, the
900-pixel minimum desktop width, 16-pixel UI typography, Chinese dark and Russian light themes.
The selected provider was visible within two scrollable rows, the Add button remained visible,
and the selector had no horizontal overflow. Switching an offscreen provider restored its
labelled form and kept the selected control's keyboard focus. The fixture was removed. The
optimized macOS Dev UI was inspected read-only for the provider settings, project conversation,
searchable model menu, Token detail panel, outside dismissal, empty commit state, history and
branch menus and the Actions editor. No live conflict or error task was generated in this pass.
The source checks cover the AI accent names in multiple languages, while the actual desktop
layout stress fixture is a browser rendering check. Intel macOS and Windows GUI acceptance
remain separate.
The final optimized Dev build measured 45,815 / 558,777 bytes initial / total JS/CSS gzip and
was restarted. The localized color choices, aligned provider controls and complete six-Agent
list were confirmed in the native window.

| Target                         | User-confirmed functional hardware acceptance | Latest source review                                                                 |
| ------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| macOS Apple Silicon (M-series) | Passed, 2026-12-21                            | Source gate rerun on arm64 macOS 15.7.9                                              |
| macOS Intel                    | Passed, 2026-12-21                            | Previous hardware confirmation retained; current Intel GUI/installer was not rerun   |
| Windows                        | Passed, 2026-12-21                            | Previous hardware confirmation retained; current Windows GUI/installer was not rerun |

## Release isolation and local cleanup — 2026-12-22

Separated tag verification from signing/packaging into independent read-only runners. Workflow
contract regressions exercise immutable source pinning, required target gates, cache isolation,
verification permissions and rejection of test or local cleanup commands in packaging. Test fixture
configuration and temporary data use an invocation-owned directory removed on success or failure.

On the Apple Silicon host, `pnpm verify:local` completed the full source gate, including 118 frontend
suites / 705 tests, script tests, Rust format/check/tests, desktop and website build budgets. The local
skill consistency and Knip checks passed with zero unused candidates after registering the dynamically
discovered script-test entrypoints. Focused workflow and cleanup tests passed after the final changes.

`pnpm app:acceptance` built and launched a 9.42 MiB ad-hoc-signed GitGT Dev bundle. The running
application's Dev identifier and bundle path were confirmed and its strict signature check passed.
Normal quit returned control to the lifecycle and removed the bundle and generated frontend output.
The production installation was preserved. Windows uninstall and the redesigned signed release
workflow require their actual target environments; no new publication was triggered by this change.

## Release readiness and code review — 2026-12-22

Compared the current source against published remote tag `v0.1.16` (the configured application
version is still 0.1.16). Reviewed the graph's topology and geometry decisions, paging and cancelled
reads, Git operation recovery, index/branch/ref reconciliation, command output and hook detection,
menu/diff state, workspace and update ownership, dependency reachability and build artifact paths.
The focused fixes in this pass separate standalone Commit/Push failures from sequencer recovery,
including a blocked Push during an active conflicted operation; keep interactive rebase recovery
data within Git's own rebase state directory after the sequence editor; and correctly identify
both-added and both-deleted unmerged paths in the history list/preview. A final same-file diff
refresh check also found that failed reads could re-enable outdated hunk actions; both unified
and split previews now release that patch and resume only after a new successful read.
All six synchronized skills passed, and both advisory and strict Knip runs reported zero candidates.
Preserved the documented logo generator, Windows icon generator, acceptance tools and referenced
graph review evidence. Added `pnpm clean:generated` with tests for build profiles, cache preservation,
external symlinks and idempotence; removed two obsolete isolated fixture directories.
Also removed 73 obsolete local diagnostic, capture and review-script files. Two earlier source
backups were retained outside the repository because their exact file contents could not all be
reconstructed from reachable Git objects.

The complete sequential `pnpm verify` passed 703 frontend tests in 118 suites, 51 script tests,
Rust formatting/checks and 277 native tests. All six opt-in native tests were then run explicitly
and passed. Five large-history tests used an independent synthetic 1,000-commit / 5,002-ref /
2,001-tag repository and local mirror; worktree, conflict, rebase, selected-line, commit, tag and
paging checks completed. OpenPGP used an isolated disposable keyring. The before/after preparation
snapshots matched, the synthetic source's working tree remained clean after testing, and both
fixtures and keyring were cleaned.

After the final diff-refresh fix, the complete affected frontend/script gate passed again, now
with 705 frontend tests in 118 suites and 51 script tests. The native source and website had not
changed since their successful complete gate. The strict Knip check was rerun on the final source.

Final production desktop initial/total JS/CSS gzip measured 40,950/513,761 bytes against the
40,960/524,288-byte limits. Website JS/CSS gzip was 46,444/49,152 bytes and screenshots
484,630/1,048,576 bytes. Existing Vite chunk-size and native-config-loader migration warnings
remain nonblocking. Eight-language catalog checks, release/runtime contracts and the bilingual
release-note length check passed. The English and Chinese notes, README, website copy, graph and
hook behavior documentation and development cleanup workflow were reconciled with the current
source. No version, tag, signing credentials or publication were changed by this review.

Before final acceptance, ran `clean:generated` and built a fresh 9.42 MiB macOS Dev `.app`.
Strict local ad-hoc signature verification passed and the rebuilt app was launched on the current
Apple Silicon host. Only its current native bundle and desktop build output remain; site-generated
outputs, superseded bundles and disposable test directories were absent. This is a local Dev
launch for user acceptance, separate from a signed release package or a new Intel/Windows GUI run.

## v0.1.17 release runner recovery — 2026-12-22

Release run 51035488926 passed preparation, the shared source check and Windows x64, but its
macOS Universal native test step failed two hook-recovery cases because a disposable fixture
initialized the runner's default branch (`master`) and later switched to `main`. Reproduced both
failures locally with `init.defaultBranch=master`. The unchanged tagged source passed all 277
ordinary native tests with the test-only Git configuration `init.defaultBranch=main`. The main
branch fixture now explicitly initializes `main`; with the host's default forced back to `master`,
all 277 ordinary native tests passed again (six opt-in cases ignored in each run).

The release workflow supplies the deterministic initial-branch setting for the native test step
only, retaining both target gates and the original `v0.1.17` tag and source commit. The retry uses
the unpublished draft's existing tag via the main workflow's manual dispatch.

## Commit attribution and command history — 2026-12-22

The sequential `pnpm verify` gate passed 691 frontend tests in 116 suites, 50 script tests, Rust
formatting/checks and 274 native tests, with six opt-in native cases ignored. Production desktop
initial/total JS and CSS gzip were 40,676/509,265 bytes within the 40,960/524,288-byte limits.
Website JS/CSS gzip and screenshots were 45,634 and 484,630 bytes, within their budgets.

A real Git reword in a disposable repository preserved the original author and author date while
recording a different committer and later commit date. Regression tests cover the selected graph
commit, file-history and stash attribution, the reword history label and literal Git transcript,
read cancellation, accent text after the checked-out branch changes, and whole-row focus visibility
at both edges of a scrollable menu. With autosquash and branch updates enabled in a disposable
repository, interactive rebase applied the planned squash and reword, kept an unrelated fixup
commit separate and left the other local branch pointing to its original tip. A read-only check
of the reported commit confirmed that both the identities and timestamps differ in the Git object.

The rebuilt macOS Dev app displayed both identities and dates for the reported commit. The history
filter showed accent text for Current branch and the checked-out branch, and the commit context
menu displayed both revised Simplified Chinese actions. Windows UI and installer acceptance were
outside this run.

## Conflict recovery and independent actions — 2026-12-22

The complete sequential `pnpm verify` passed: 116 frontend suites / 680 tests, 50 script tests,
Rust formatting/checks and 272 native tests passed; six opt-in native cases were ignored by that
gate. The isolated OpenPGP/key-metadata case was then run explicitly and passed. The five
real-history-copy acceptance cases were not run in this pass.

Regression coverage includes external content edits with unchanged porcelain status, external
staging/completion, both diff layouts, repeated explicit refreshes, late preview cancellation,
independent toolbar/native-menu actions and retaining drafts/options without an early push.
Disposable Git repositories cover native Stash marker semantics, independent upstream pushes,
message/identity/sign-off and explicit signing choices for Merge, Cherry-pick, Revert, AM and
both Rebase backends. All six continuation paths produced verifiable SSH signatures; signing
failures retained recoverable operation state. A restored branch without an upstream opens first-push
selection instead of silently configuring tracking.

Existing history-hook behavior passed its Amend, reword/interactive rebase, Merge/Pull,
Cherry-pick/Revert, Git-flow and continuation regressions. Review found Skip could replay remaining
commits outside that policy; it now uses the same invocation-only bypass. A three-operation native
property verifies the remaining commit is produced without firing hooks or changing configuration.
Ordinary new-commit hooks and Push hook/retry behavior remain covered separately.

Reviewed selected-preview ownership, request cancellation (including the native status probe),
late replies, current-status reconciliation, write serialization and error/partial-progress paths.
There is one bounded selected conflict snapshot, released on selection/view disposal; no new polling
or retained conflict-content cache was added.

Production desktop initial/total JS/CSS gzip measured 40,668/508,401 bytes against 40,960/524,288
limits. Website JS/CSS gzip measured 45,634/49,152 bytes; screenshots 484,630/1,048,576 bytes.
Existing Vite chunk-size and future native-config-loader warnings remain nonblocking.
This was source/native-Git acceptance on macOS, without a GUI relaunch, Windows GUI, installer or
signed two-version-upgrade run. No version, tag or release was changed.

## Delivery review — 2026-12-21

Rebased onto `b9a6971`, including its worktree-read cancellation acceptance case. Reviewed
history layout/navigation, status/ref refresh concurrency, settings persistence and shutdown,
update ownership/install barriers, bounded native reads and the release pipeline. Fixed owner
closure while waiting for queued status publication or native install preparation. Two regressions
exercise public install calls and assert no installer, confirmation or late 60-second timer remains.

`pnpm check:ai` passed six synchronized skills and reported no Knip candidates. The sequential
`pnpm verify` gate passed 650 frontend tests in 116 files, 50 script tests and 267 Rust tests.
Desktop initial/total gzip measured 40,671/507,192 bytes within 40,960/524,288 limits.
Website gzip measured 45,634/49,152 bytes. The existing Vite native-config migration warnings remain.
All five isolated ds-web acceptance cases passed, including the incoming cross-window read
cancellation case. Isolated OpenPGP signing also passed. The source repository snapshot was
identical after the run. Disposable fixtures were removed.
English and Chinese notes now cover the same worktree, graph, persistence and lifecycle changes.
The configured version is 0.1.16 and its release tag already exists. This review keeps that version
and tag intact. Publishing a subsequent release requires a new version under the release workflow.

## Aligned transfer shoulders and history menus — 2026-12-21

The sequential source gate passed 651 frontend tests, 50 script tests and 267 native tests.
A replay of 30,678 ds-web commits plus the working row matched path identity, color and command
sequences between both date directions at three densities (92,037 row/density pairs).
Isolated transfers now share the incoming boundary and complete in one row with tangent short
shoulders. Regression properties check common shoulder coordinates, ordered spacing, page cuts
and crossings. A context-menu regression checks that unrelated detail scrolling leaves the menu
open while its owning history scroll closes it. Desktop initial/total gzip measured
40,667/506,980 bytes. Changes remain local for user acceptance.

## Compact fan horizons and baseline regression — 2026-12-21

Reviewed the history/menu changes against the actual published `v0.1.16` tag. The
current changes remain in graph geometry and the history menu's scroll ownership;
Git command contracts and mutation handling are unchanged by this patch. Default
newest-first and explicit remembered oldest-first remain covered by navigation tests.
The sequential `pnpm verify` gate passed 660 frontend tests in 116 files, 50 script
tests and 267 Rust tests (six opt-in cases were not rerun in this pass). Production
desktop initial/total gzip: 40,672/507,024 bytes; website: 45,634 bytes, all within budgets.

Replayed 30,678 real commits plus the working row in both directions at 22/28/36 px:
92,037 row/density pairs preserve path identity, colors and command sequences.
Equal one-lane packets use parallel cubics. Dense isolated transfers finish on the
fan's node horizon, then continue vertically, including a single survivor or an
unrelated new outer tip in the next row. Regression properties check aligned
shoulders, monotone ordered centerlines and real endpoints; dense colored strokes
may overlap as requested. Occupied destinations keep their existing route.
Menu coverage includes asynchronous detail scroll, owning and ancestor scroll,
internal menu scroll, Escape, outside click, resize, default unscoped callers and
listener disposal after unmount.

Cleaned previous generated outputs and rebuilt the macOS Dev app using pinned
pnpm 10.20.0. Strict local ad-hoc signature verification passed. In the restarted
native app, searched and double-clicked into full history for `03ea4999` and
`53c5e52e`; visually checked aligned half-row fan horizons and uniform narrow
cubics. The first right-click on an unselected row opened its menu, which remained
open after asynchronous detail resolution and a detail-diff scroll. Escape closed
it normally. The app remains open on `53c5e52e` in newest-first full history for
user acceptance. These changes remain local; no release was published.

## Shared shoulder polish — 2026-12-21

Replayed the actual `ac0c2557` and `d9c4f00e` neighborhoods and all 30,678
ds-web commits plus the working row at 22/28/36 px in both directions. The
92,037 row/density pairs preserved path IDs, colors and command sequences.
The compact fan and survivor packet retain common start and finish horizontals;
one span-limited radius now reaches at most 1 CSS px to soften their shared
shoulders. Existing geometry properties cover lane order, crossing count,
seams and endpoints across both date directions and row heights.

The sequential `pnpm verify` gate passed 660 frontend tests in 116 files, 50
script tests and 267 Rust tests (six opt-in cases ignored). Production desktop
initial/total gzip was 40,667/507,045 bytes, and website gzip was 45,634
bytes, all within configured budgets. Default newest-first history and explicit
oldest-first preference remained covered by the navigation suites. The Dev app
was rebuilt and restarted for acceptance after this gate.

## Complete source gate

Run `rtk proxy pnpm verify`. It executes formatting, TypeScript, frontend/script tests, runtime
contracts, Rust formatting/check/tests, desktop production build/budget and website build/budget
sequentially. Do not run Rust and TypeScript gates concurrently.

### 2026-12-20 Worktree endpoints and aligned cubic bends

Replayed 30,678 ds-web commits and the working row. At 22, 28 and 36 CSS px, both directions
produced matching path IDs, colors and command sequences for all 92,037 row/density pairs.
The checked-out HEAD occupied lane zero. At 28 px, 0bbb3448 and 53c5e52e had four and six
outer cubic shifts. The eight paths at 3bc00198, three at ac0c2557 and fourteen at 4a276ce9
used the next resident row to finish the bend. SourceTree showed the working row on the
left of newer remote tips in the same repository under All Branches and Date Order.
Regression cases cover split cubic tangents, clearance and replay on both sides of HEAD.

### 2026-12-20 History paging and desktop recovery

The sequential macOS source gate passed 648 frontend, 50 script and 267 native tests.
Paging tests walk backwards from unaligned windows at both page sizes, including 30,678 commits.
Working-file coverage includes 5,000 staged paths repeated as unstaged changes. Other regressions
check the data submitted on retry, later edits to failed settings and late updater events.
Initial and total desktop JS/CSS gzip measured 40,668 and 506,838 bytes. Existing Vite warnings remain.
The five isolated ds-web scenarios passed in 79.39 seconds. Isolated OpenPGP signing passed separately.

### 2026-12-20 Oldest-first worktree and lane replay

On macOS, replayed the newest 600 and oldest 200 commits of a ds-web query with 30,678 commits.
With a dirty worktree, both directions gave the same SHA, column and color for every sampled row.
The two leftmost vertical history edges never shared color zero in either sample. The newest sample
includes HEAD at position 269. Geometry tests cover the 03ea4999 and 50a0cd18 fans at 22, 28 and
36 px in both directions, delayed separated joins and the constant horizontal gap of one-lane moves.
Navigation tests cover switching direction with a selected commit, going to the final working row,
returning to the oldest page, and Blame jumps through search and a concurrent clean status.

The full gate passed (645 frontend, 50 script and 266 native tests). All six opt-in tests also
passed, including isolated signing and real Git mutation and recovery. The macOS Dev build passed
strict local signature verification. In the running app, the oldest page began with Initial commit
9ae7f66c and the final page ended with the uncommitted working row. Opened the file status,
worktree picker, appearance settings and About views. Release installations and signed upgrades
require separate platform acceptance.

### 2026-12-19 Open worktrees and update checks on Apple M4

The sequential source gate passed with 644 frontend tests in 115 suites, 50 script tests and
266 native tests. Initial and total desktop JS/CSS gzip were 40,623 and 506,575 bytes.
Website JS/CSS gzip was 45,634 bytes. The existing Vite warnings below remain.

All six opt-in tests passed separately, including isolated OpenPGP signing and five real-history
cases in 75.24 seconds. The fixture builder discarded an inconsistent first copy. The second
snapshot was stable during copying. The live source continued changing afterwards. Mutating tests
used only the disposable copy. Native tests registered two window owners and verified worktree
removal and dirty rejection. Separate frontend tests covered active and inactive tabs, retries,
manual update checks during cooldown and oversized multilingual notes. Two-window OS deletion and signed
upgrades were outside this automated run.

### 2026-12-19 Apple M4 delivery review

Compared the local delivery tree at `7476ef9` plus work in progress to `origin/main` at `2f3e487`.
Main had no unique commits. The delivery branch had 15. Production startup initially exceeded the
40,960-byte limit by 586 bytes. Loading configuration transfer controls with Settings restored the
budget without changing limits.

- The sequential source gate passed with 115 frontend suites (638 tests), 50 script tests and
  263 native tests. Desktop initial and total JS/CSS gzip were 40,596 and 506,401 bytes.
  Website JS/CSS gzip was 45,634 bytes and screenshots were 484,630 bytes. Vite still reports
  large lazy chunks and a future site configuration loader compatibility warning.
- After removing the obsolete peer-close listener and covering non-owner progress and disposal,
  both TypeScript projects and 29 focused window/update tests passed. An incomplete hook exit is
  rejected. Local Git tests exercised three commit hooks, changed staged content, pre-push,
  stale retries, operation continuation and configuration preservation.
- Ran all six opt-in cases separately. GnuPG used an isolated keyring. The other five used a
  disposable real-history mirror with local-only transport, 7,563 refs and 1,975 tags. The tests
  passed in 76.39 seconds across 600 unique commits, filtering and SHA search, staged lines, commit
  and amend, stash, tags, branches, worktrees, conflict resolution, rebase and reset recovery.
  The source HEAD, refs, status, index and edited files matched the pre-test snapshot.
- Sourcetree on the same repository showed All Branches, Show Remote Branches and Date Order.
  HEAD was commit 320 in a 200-row page traversal. An anonymized 19-commit regression checks
  the observed columns in both directions with several tips sharing an offscreen parent.
  The worktree continuation in newest-first mode must remain vertical until the target is known.

After removing the previous generated outputs and bundle, rebuilt the 9.17 MiB arm64 Dev app.
Strict local code-signature verification passed. On macOS 15.7.9, the live Dev window restored
the selected HEAD. Return to top showed the uncommitted node and uninterrupted gray vertical
stroke on the left, followed by the same first remote tips and interleaved columns as the visible
Sourcetree viewport. Switching to the linked worktree and back restored that first screen.
At roughly 40 seconds the native process had a 32.2 MiB physical footprint (33.9 MiB peak).
The three WebKit processes starting alongside it had a combined raw RSS of about 258 MiB.
Timing correlates these processes but does not establish exclusive ownership. Raw RSS counts
shared mappings. This is a short sample, not a leak or frame-time measurement. Windows GUI,
installers and signed production upgrades were not exercised.

### 2026-12-18 Windows source Dev and simulated Git acceptance

Verified the fetched `origin/delivery/gitgt-graph-polish` checkout at `a4c72acb` on Windows 11 Pro
(build 26200), Intel Core i5-13500H, 16 GiB RAM, Node 24.22.3, pnpm 10.20.0, Git 2.44.0 and Rust
1.95.0. The checkout remained detached; no branch was created and no change was committed or pushed
to the real remote. RTK was unavailable, so the explicitly allowed direct-command fallback was used.

The sequential source checks passed: `pnpm check` (i18n: 5 catalogs / 8 languages / 1,262 entries;
TypeScript; 114 frontend test files / 616 tests; 50 script tests; runtime contracts), `pnpm check:rust`,
and `pnpm test:rust` (235 passed, 5 environment-dependent history cases skipped). `pnpm build:assets`
passed with desktop initial JS/CSS gzip at 40,766 / 40,960 bytes and total JS/CSS at 499,600 / 524,288
bytes. `pnpm site:build` passed with website JS/CSS gzip at 45,605 / 49,152 bytes and screenshots at
484,630 / 1,048,576 bytes. `pnpm verify` was not run as one command; its constituent checks above
were run in sequence. Rust emitted an existing `unused_mut` warning; test compilation also emitted
unused-import and dead-code warnings.

Built and launched the source Dev app with the Windows x64 Visual Studio Build Tools environment. On
a disposable local fixture and its temporary bare remote, manually exercised Fetch, Pull, file diff,
stage, stash/unstash, commit, branch creation and push, tag creation, plus GUI worktree creation/open
and branch-occupied status. Closing the worktree tab left its Git worktree registered as designed.
The path-alias close/removal and safe-bare-repository failure regressions that motivated this run
passed in Rust tests and focused rechecks. All Git writes and the test push were confined to the
disposable fixture.

The synthetic history fixture had about 1,534 commits and 111 refs. Git CLI medians were 99.7 ms for
status, 85.7 ms for refs and 103.6 ms for the first 60 history entries. Vite became ready in about
1,104 ms. The Dev process tree contained GitGT and six WebView2 processes; over 30 seconds idle,
combined working set changed from about 619.4 to 620.0 MiB, private bytes from 311.2 to 311.7 MiB,
and CPU increased by about 1.5 seconds. These samples do not measure frame time, long-term leaks or
production-package startup. No Mac parity is inferred.

This was source-level plus targeted Windows interaction acceptance, not a manual walkthrough of
every dialog/action. Installer signing, installation, two-version upgrade and external authenticated
remotes were not tested. The five skipped Rust cases require external real-history fixtures.

### 2026-12-18 Rebased graph branch verification and macOS Dev restart

Rebased `delivery/gitgt-graph-polish` onto the fetched `origin/main` at `d4a70dac`. A final fetch
before push confirmed that `origin/main` had not advanced. The complete sequential
`rtk proxy corepack pnpm verify` passed: formatting, i18n (5 catalogs / 8 languages / 1,245 source
entries), TypeScript, 114 frontend suites / 594 tests, script and runtime/workflow checks, Rust
format/check/tests, and desktop and website builds and budgets. Desktop initial JS/CSS gzip measured
40,404 / 40,960 bytes and total JS/CSS 495,086 / 524,288 bytes; website JS/CSS gzip measured
45,356 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes.

`rtk proxy corepack pnpm app:build:dev -- --bundles app` built the 9.08-MiB macOS Dev bundle.
`codesign --verify --deep --strict --verbose=2` passed. Notarization was skipped because Apple
signing credentials are not configured. GitGT Dev was launched from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` and its process was confirmed
running; the installed production app remained open. Manual interaction acceptance is left to the
user.

### 2026-12-18 SourceTree ordering and lane comparison follow-up

Compared the same clean `/Users/bexhe/WorkSpace/ds-web` repository in SourceTree and GitGT Dev,
read-only. With All Branches and remote branches visible, SourceTree's original `Ancestor Order`
starts with `4c92aa5fda`, labelled `origin/uat`, on lane 0; the checked-out local `master` is on a
separate lane. Temporarily switching SourceTree to `Date Order` produced the same first 20 commit
SHAs as GitGT's existing `--date-order` query. The original `Ancestor Order` preference was restored
after the comparison. Its first 20 SHAs match `git log --all --topo-order`; `Date Order` matches
`git log --all --date-order`.

At the visible `94278359` merge, both apps keep the first-parent uat path on lane 0 and route the
master parent on the next lane. The comparison supports the adopted rules: the query's first real
commit determines lane 0; refs label their commit rather than allocate lanes; each real parent edge
is preserved; and inactive lanes are reused without changing another active path's relative order.
This records observed UI behavior, not SourceTree's unpublished internal routing implementation.

The focused `GitGraphView` and `gitGraphLayout` suites passed 59/59. Prettier, both TypeScript
projects, and `git diff --check` passed. The optimized 9.08-MiB macOS Dev app rebuilt successfully;
`codesign --verify --deep --strict` passed. Notarization was skipped because Apple signing credentials
are not configured. Its frontend resource totals were 40,407 / 81,920 bytes initial JS/CSS gzip and
495,419 / 524,288 bytes total JS/CSS. GitGT Dev is running from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` on the same `ds-web` checkout,
with `origin/uat` commit `4c92aa5f` selected at the top of History. SourceTree is restored to
`Ancestor Order`. The reference worktree is clean, so this run did not visually exercise a dirty
working-tree marker; that route is covered by the focused layout/component regressions. No commit or
push was made.

### 2026-12-18 New history defaults and working-tree lane follow-up

History with no saved sort preference now opens newest-first, including fresh projects and worktrees.
A saved oldest-first choice remains in effect. Focused `GitGraphView` and `gitGraphLayout` suites
passed 79/79, covering the default and saved-order cases along with the working-tree lane behavior.
The complete `rtk proxy pnpm verify` gate passed: 114 frontend test files / 602 tests, 50 script tests,
runtime/workflow checks, Rust checks and tests, plus desktop and website builds and budgets.

The 9.08-MiB macOS Dev bundle was rebuilt with `rtk proxy corepack pnpm app:build:dev -- --bundles
app`; `codesign --verify --deep --strict --verbose=2` passed. Notarization was skipped because Apple
signing credentials are not configured. GitGT Dev was restarted from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` and confirmed running. The installed
production app remained open. No commit or push was made; manual UI acceptance remains with the user.

### 2026-12-18 Light-emphasis colors, Actions alignment and dropdown focus

The shared light-emphasis tone is derived from the active theme's foreground and muted colors at
74% / 26%; primary emphasis remains the foreground and the theme accent is unchanged. Actions project
and branch controls now share an intrinsic-width localized label column, with the branch count inside
its full-width input. Shared scrollable menu rows inset keyboard focus outlines. The repository menu
already used an inset outline; enhanced select popups keep focus on the padded trigger and mark the
active row, so no matching clipped border was found there.

The focused `GitActionsDialog` and `ContextMenu` suites passed 9/9. Prettier and `git diff --check`
passed. `rtk proxy corepack pnpm app:build:dev -- --bundles app` rebuilt the 9.08-MiB macOS Dev app;
the `codesign --verify --deep --strict --verbose=2` check passed. Notarization was skipped because
Apple signing credentials are not configured. GitGT Dev was restarted from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` and confirmed running; production
GitGT remained running. No commit or push was made. Manual UI acceptance remains with the user.

### 2026-12-18 v0.1.16 release preflight

`rtk proxy corepack pnpm check:ai` passed: six project skills passed consistency checks. Knip first
reported four exported TypeScript aliases that had only internal callers; removing their unnecessary
`export` modifiers preserved the IPC and transfer object shapes, and the repeated report was clean.
`rtk proxy corepack pnpm verify` passed: formatting, i18n (eight languages / 1,229 source entries),
TypeScript, 111 frontend test files / 538 tests, 47 script tests, runtime/workflow contracts, Rust
format/check, and 240 Rust tests (234 passed, six environment-dependent tests ignored). Desktop initial
JS/CSS gzip measured 40,416 / 40,960 bytes and total runtime 484,564 / 524,288 bytes; website JS/CSS
gzip measured 45,071 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes. UI review was skipped
at the user's request; target OS packaging and installation remain CI/OS checks.

### 2026-12-18 Actions and input-focus follow-up

`rtk proxy pnpm verify` passed: formatting, i18n (eight languages / 1,229 source entries), TypeScript,
111 frontend test files / 538 tests, 47 script tests, runtime contracts, Rust format/check, and 240
Rust tests (234 passed, six environment-dependent tests ignored). Desktop initial JS/CSS gzip measured
40,408 / 40,960 bytes and total runtime 484,477 / 524,288 bytes; website JS/CSS gzip measured
45,071 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes. Regression coverage confirms
Actions appears only in the workspace toolbar, remains there while switching between files and history,
and is absent from the history graph toolbar. Input and textarea caret behavior is covered. No UI or
target-OS acceptance was included in this source gate.

### 2026-12-17 Actions trigger multi-select and branch menu follow-up

`rtk proxy corepack pnpm verify` passed: formatting, i18n (eight languages / 1,222 source entries),
TypeScript, 111 frontend test files / 536 tests, script tests and runtime contracts, Rust
format/check/tests (234 passed, six environment-dependent tests ignored), and desktop/website builds
and budgets. Desktop JS/CSS gzip measured 40,095 / 40,960 bytes and total runtime 481,565 / 524,288
bytes; website JS/CSS gzip measured 45,071 / 49,152 bytes and screenshots 484,630 / 1,048,576
bytes. Seven focused suites passed 41 tests for trigger matching, overflow, project multi-select,
branch menus, trigger prompts and configuration import. The 9.06 MiB macOS Dev app was rebuilt with
ad-hoc signing; notarization was skipped because Apple signing credentials are unavailable. The Dev
app restarted and restored the open repository. Desktop interaction acceptance remains with the user.

### 2026-12-16 v0.1.14 release source gate

`pnpm release:prepare 0.1.14` validated the English and Chinese summaries and synchronized the
application, package, Cargo and Tauri versions. The versioned `rtk proxy pnpm verify` passed: i18n
(eight languages / 1,155 source entries), TypeScript, 106 frontend test files / 521 tests, 47 script
tests and runtime contracts, Rust format/check/tests, and desktop/website builds and budgets. Desktop
JS/CSS gzip measured 39,888 / 39,936 bytes and total runtime 457,934 / 524,288 bytes; website JS/CSS
gzip measured 45,071 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes. Existing Vite
native-config compatibility notices remain within budget. Per the user's direction, this release pass
did not repeat Knip or run UI, installer or target-OS acceptance.

### 2026-12-16 Interactive rebase and coverage audit

Interactive rebase now presents the plan newest-first while preserving Git's oldest-first replay
order. Squash text stays portable and editable; row and squash-group double-click open message editing.
The Select column is removed while row selection highlight and the separate Edit action remain.

`rtk proxy pnpm verify` passed: i18n (eight languages / 1,155 source entries), TypeScript, 106
frontend test files / 521 tests, script and runtime-contract tests, Rust format/check/tests, desktop
and website builds and budgets. Desktop JS/CSS gzip measured 39,897 / 39,936 bytes and total runtime
457,977 / 524,288 bytes; website JS/CSS gzip measured 45,071 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Existing Vite native-config compatibility notices remain within budget.
After adding focused UI coverage, `GitHistoryDialogs.test.tsx` passed 5/5; targeted Prettier and
`git diff --check` passed. Knip's advisory and strict unused-code commands both exited successfully
without findings. Static source scan found no TODO/FIXME/XXX markers. Knip covers JS/TS, not Rust
reachability or the safety of deleting registered native IPC commands.

The SourceTree menu/code comparison confirms the main local Git flows are covered, with known gaps in
patch-file import/export, external diff/merge tool integration, repository archive, pull-request
creation and Bitbucket migration. Mercurial/Hg-flow is outside GitGT's Git-only scope. Per the user's
direction, this audit did not repeat desktop interaction acceptance or installer testing.

### 2026-12-16 Error-log boundary and keyboard-focus follow-up

The error-log writer now redacts credentials for every source, including uncaught global errors.
Warnings and recoverable fallbacks remain excluded. Git operation failures store only their sanitized
error summary; Git commands and stdout/stderr remain in the separate per-repository command-history
store. Left-opened repository and branch menus focus the first enabled action, and group deletion count
tags align to the right edge of each row.

Focused regression passed: six files, 80 tests across error capture, Git error reporting, branch menus,
the branch picker and workspace shell. Targeted Prettier and `git diff --check` passed. The development
app build passed TypeScript, Vite budgets and Rust compilation; its ad-hoc macOS signature verified.
The rebuilt Dev app was restarted and confirmed running. Manual UI acceptance remains with the user.

### 2026-12-16 Keyboard context menus and deletion dialog polish

Group count tags use a pointer cursor. Local-folder deletion uses one shared compact warning sentence
without repeating project names or paths. Enabling Force delete fills the branch Delete action with
the danger color. In repository and branch result lists, Left opens the active row's context menu;
Left or Right closes keyboard-opened menus, while Up and Down remain available for menu navigation.
Mouse-opened menus retain their existing behavior. The focused workspace, All Branches, branch-dialog
and sidebar suites passed 93/93.

`rtk proxy pnpm verify` passed: formatting, i18n (eight languages / 1,152 entries), TypeScript,
106 frontend test files / 509 tests, 47 script tests and runtime contracts, Rust formatting/check and
233 native tests (six existing environment-dependent acceptance tests ignored), plus desktop and
website builds and budgets. Desktop JS/CSS gzip measured 39,902 / 39,936 bytes; website JS/CSS gzip
measured 45,071 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes. Existing Vite large-chunk
and website native-config compatibility notices remain under budget.

`rtk proxy corepack pnpm app:build:dev -- --bundles app` rebuilt the 8.95-MiB macOS Dev app. Its
ad-hoc code signature verified, the app was gracefully restarted, and the new process was confirmed
running. Notarization is unavailable because Apple signing credentials are not configured; manual UI
acceptance remains with the user.

### 2026-12-16 Release polish, branch Enter checkout and error logging

Group and project deletion dialogs now use compact aligned selection controls, clear bordered actions,
and reusable text-sized local-folder confirmations. Group count tooltips emphasize project names and
show paths as secondary text. Force push keeps its normal fill and uses a 2px red border; only the
history graph's ahead/behind badges lose their borders. All Branches Enter directly checks out the
selected local or remote branch while pointer and context-menu confirmation behavior stays unchanged.
The native menu label capacity now accommodates the 65 active labels, and recoverable menu-sync
failures and other non-error conditions no longer enter `error.log`.

`rtk proxy pnpm verify` passed: formatting, i18n across eight languages / 1,152 entries, TypeScript,
106 frontend test files / 506 tests, 47 script tests and runtime contracts, Rust formatting/check and
233 native tests (six existing environment-dependent acceptance tests ignored), plus desktop and
website builds and budgets. Desktop JS/CSS gzip measured 39,885 / 39,936 bytes; website JS/CSS gzip
measured 45,071 / 49,152 bytes. Existing Vite large-chunk and website native-config compatibility
notices remain under budget. The rebuilt macOS Dev app's signature was verified and the app was
restarted; its process is running. Manual UI acceptance remains with the user.

### 2026-12-16 Related history with a deleted upstream

The failure was traced to a local branch whose configured upstream no longer had a corresponding
remote-tracking ref. Related mode passed that stale name to Git's revision walk; one bad revision
aborted the entire query, including otherwise reachable HEAD. The graph now intersects configured
upstreams with live refs from a bounded, refname-ordered snapshot. The regression covers both initial
page loading and exact HEAD location while a stale upstream and a valid upstream coexist.

The ordered source gate passed: `pnpm check` (format, i18n across eight languages / 1,152 entries,
TypeScript, 106 frontend test files / 501 tests, 47 script tests and runtime contracts),
`pnpm check:rust`, `pnpm test:rust` (231 passed; six existing environment-dependent acceptance tests
ignored), `pnpm build` (initial JS/CSS 39,762 / 39,936 bytes; total runtime 454,917 / 524,288 bytes),
and `pnpm site:build` (JS/CSS 44,649 / 49,152 bytes; screenshots 484,630 / 1,048,576 bytes).
Vite still reports existing large lazy chunks and the website's native-config compatibility notice;
all configured budgets pass. Development-app restart and GUI interaction acceptance are recorded
separately after launch.

### 2026-12-15 related remote reference visibility and dependency audit

`rtk proxy pnpm check:ai` passed: all six project skills passed metadata/link/Codex-copy checks, and
Knip reported no unused candidates. The focused graph-state and `GitGraphView` suites passed 29/29;
coverage includes exact remote badge name/kind/SHA matching, the legacy local scope, and Related-mode
jumps in both date orders. The bounded preference parser regression constructs adversarial RawValue
nesting within the 128-KiB cap and verifies it fails safely.

`rtk proxy pnpm verify` passed: formatting, i18n (1,144 source entries), both TypeScript projects,
105 frontend suites / 486 tests, 47 script tests and runtime contracts, Rust formatting/check and 229
native tests passed (six existing real-history/GnuPG environment tests ignored), plus desktop and
website builds and budgets. Desktop startup JS/CSS gzip measured 38,480 / 39,936 bytes and total
runtime JS/CSS 447,234 / 524,288 bytes. Website JS/CSS gzip measured 44,604 / 49,152 bytes and
screenshots 484,630 / 1,048,576 bytes. Existing large-chunk and website native-config compatibility
warnings remain under budget.

`rtk proxy pnpm audit --audit-level=moderate` reported no known JavaScript dependency vulnerabilities.
OSV querybatch scanned 523 Cargo.lock registry crates and found three `serde_json` advisories on
1.0.154; the lock is now on fixed version 1.0.157, and the post-update scan cleared those findings.
Seven remaining OSV records are unmaintained notices or the duplicate glib unsoundness advisory; the
affected glib/GTK and zbus crates are absent from the macOS/Windows release target graphs. The
`cargo audit` subcommand is not installed in this environment; OSV was used for the Rust lockfile.

`rtk proxy corepack pnpm app:build:dev -- --bundles app` built the current source as GitGT Dev.app
(8.94 MiB, ad-hoc signed; notarization skipped because Apple signing credentials are unavailable).
The bundle signature verified and the app was reopened with the `gitgt` repository history visible;
manual interaction acceptance remains with the user.

### 2026-12-15 shared history locator and filter recovery

`rtk proxy pnpm verify` passed: formatting, i18n (1,144 source entries), both TypeScript projects,
105 frontend suites / 485 tests, script tests and runtime contracts, Rust formatting/check and 228
native tests (six existing real-history environment tests ignored), plus desktop and website builds
and budgets. Desktop startup JS/CSS gzip measured 38,476 / 39,936 bytes and total runtime JS/CSS
447,246 / 524,288 bytes. Website JS/CSS gzip measured 44,604 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Existing Vite chunk-size and website native-config compatibility
advisories remain under budget.

The focused graph-state and `GitGraphView` suites passed 28/28. They cover commit and ref jumps
through the same cancellable read path, ordered minimum filter relaxation, retaining explicit scope
and unrelated visibility, leaving filters unchanged when no exact SHA is found, and rejecting stale
reference badges when deciding whether a target is already visible. The macOS Dev app and DMG were
built; ad-hoc app signature verification and DMG CRC verification passed. Notarization was skipped
because Apple signing credentials are not configured. The app bundle was relaunched and its process
confirmed running; manual interaction acceptance remains with the user.

### 2026-12-15 first-open location, HEAD follow and exact-name regression gate

`rtk proxy corepack pnpm verify` passed the complete sequential source gate: Prettier, i18n (five
catalog groups, eight languages, 1,144 entries), both TypeScript projects, 105 frontend suites / 484
tests, 47 script tests and runtime contracts, Rust formatting/check and 228 native tests (six
existing real-history environment tests ignored), plus desktop and website production builds and
budgets. Desktop startup JS/CSS gzip measured 38,482 / 39,936 bytes and total runtime JS/CSS
447,307 / 524,288 bytes. Website JS/CSS gzip measured 44,604 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Existing Vite chunk-size and website native-config compatibility
advisories remain under budget.

The focused `GitGraphView.test.tsx` suite passed 15/15. Coverage verifies first-open HEAD selection
and scrolling with both the no-preference oldest-first default and a saved newest-first preference;
it also preserves a saved selected SHA when returning to a graph with no row anchor. The shared
post-refresh locator is covered across Pull entry points, Reset, Cherry-pick, Revert and other HEAD
changes, including stale in-flight reads, commits outside the viewport and targets hidden by active
filters. Casing regressions verify exact mixed-case values for project rename, group creation and
rename, clone, worktree name/branch and branch rename. Tag, Git-flow, remote, author and other
reference-name entry fields disable automatic capitalization and correction.

`rtk proxy corepack pnpm app:build:dev` built the macOS Dev app and DMG (8.94 MiB and 5.07 MiB).
Ad-hoc app signature verification and DMG CRC verification passed. The local Dev build skipped
notarization because Apple signing credentials are not configured. The rebuilt app was relaunched,
and the user confirmed the File menu and project-title context menu both open the shared repository
picker.

### 2026-12-15 workspace entry and branch keyboard source gate

`rtk proxy corepack pnpm verify` passed the complete sequential source gate: Prettier, i18n
(five catalog groups, eight languages, 1,141 entries), both TypeScript projects, 103 frontend suites
/ 443 tests, script tests and runtime contracts, Rust formatting/check and 228 native tests (six
existing opt-in environment tests ignored), plus desktop and website production builds and budgets.
Desktop startup JS/CSS gzip measured 38,211 / 39,936 bytes and total runtime JS/CSS
444,585 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Existing Vite large-chunk and native-config compatibility advisories
remain under budget.

Regression coverage includes the shared project chooser from the tab + menu, project title and status
path; search, arrow navigation and Enter-to-open; group Open all ordering and individual project
entries; context menus retaining their project chooser; and branch-list arrow navigation, Enter
checkout and Right-arrow history location. The same gate covers Pull location after refreshed HEAD,
startup restoration, directory scan/import, and prior worktree and branch protections. This source
gate does not establish desktop GUI behavior; current-host Dev restart and interaction acceptance
are recorded separately.

### 2026-12-15 workspace interaction follow-up

`rtk proxy pnpm check` passed formatting, i18n (five catalog groups, eight languages, 1,144 source
entries), both TypeScript projects, 104 frontend suites / 453 tests, 47 script tests and runtime
contracts. Rust checks were not rerun because this follow-up changed no Rust source. The optimized
macOS Dev app built with pinned pnpm 10.20.0; frontend startup JS/CSS gzip measured 38,455 / 79,872
bytes and total runtime JS/CSS 446,266 / 524,288 bytes. The existing Vite large-chunk advisory remains
under budget.

The rebuilt Dev app launched from its workspace bundle. Its startup first showed the welcome surface
while repository initialization was pending, then restored the most recently used open
`ds-web` worktree and loaded its history. The running window is ready for user acceptance; this smoke
check does not claim manual acceptance of the new dialogs or updater behavior.

### 2026-12-15 Pull location follow-up

`rtk proxy corepack pnpm check` passed formatting, i18n (1,144 source entries), both TypeScript
projects, 104 frontend suites / 457 tests, 47 script tests and runtime contracts. The focused Pull
refresh and graph suites passed 27 tests. Regression coverage confirms that an in-flight older status
read cannot supply Pull's destination and that following the refreshed HEAD lands immediately at the
target row without smooth-scroll animation.

`rtk proxy corepack pnpm app:build:dev` built the macOS Dev app and DMG. Initial JS/CSS gzip measured
38,392 / 79,872 bytes and total runtime JS/CSS 446,288 / 524,288 bytes. The existing Vite large-chunk
advisory remains under budget. The rebuilt app was restarted and restored the open `ds-web` project
with its history visible. Pull was not executed against the user's working repository; its real remote
interaction remains for user acceptance.

### 2026-12-15 chooser and group move GUI acceptance

The focused chooser/workspace suites passed 48 tests. `rtk corepack pnpm app:build:dev` rebuilt the
macOS Dev app with the pinned pnpm 10.20.0; the running process was quit and the workspace bundle
relaunched. The project chooser showed the compact rows and upper-right close control; the close
control dismissed it. Dragging `gitgt` from group `1` to Default updated the visible group counts
from 4/2 to 5/1 without a stale-group error. The project remained available and was returned to
group `1` through its group menu; counts returned to 4/2, and `gitgt` remained selected there.

### 2026-12-14 v0.1.11 release source gate

After preparing version 0.1.11, `pnpm verify` passed formatting, i18n (five catalogs, eight
languages, 1,135 source entries), both TypeScript projects, 103 frontend suites / 435 tests, 44
script tests, runtime contracts, Rust formatting/check and 228 native tests; six opt-in native
acceptance tests remained ignored. Desktop and website builds passed their configured budgets.
Desktop startup JS/CSS gzip measured 37,759 / 39,936 bytes and total runtime JS/CSS 442,169 /
524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and screenshots 484,630 /
1,048,576 bytes. Vite reported the existing large lazy chunk and native-config compatibility advisories.
The timestamp regression test was renamed to satisfy Rust naming style and passed again individually.

Regression coverage includes mixed first-push intent, same-name virtual destination styling in the
accent color with a warning-yellow creation annotation, cancellation synchronization, current-branch
emphasis across branch and Push dialogs, worktree timestamp/name validation, occupied-branch guards,
branch ordering and independent project-tab sorting/group drops. UI review and Knip were skipped at
the user's explicit request. Native GUI, installers, signed upgrades and the release workflow have
not yet been accepted by their target environments.

### 2026-12-14 first-push and worktree branch-guard source gate

The `pnpm check` stage passed formatting, i18n (five catalogs, eight languages, 1,133 source
entries), both TypeScript projects, 101 frontend suites / 423 tests, 44 script tests and runtime
contracts. The first composite `pnpm verify` run stopped at Rust formatting because the new regression
tests needed rustfmt. After formatting, `pnpm check:rust`, `pnpm test:rust` (224 passed, six existing
opt-in acceptance tests ignored), `pnpm build` and `pnpm site:build` passed in sequence. The top-level
command was not rerun because its earlier frontend stages had already passed and the correction only
changed Rust formatting/test code.

Desktop production startup JS/CSS gzip measured 37,570 / 39,936 bytes and total runtime JS/CSS
439,648 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Vite's native-config compatibility notice remains non-blocking under the
configured budgets.

Frontend regressions cover an untracked current branch's mixed after-commit Push control, muted
same-name remote target, tracking on first opt-in, Push-dialog unchecking and manually selected
destinations. Branch-dialog regressions cover yellow local-only/worktree suffixes, disabled deletion
even with Force, and a muted “new on remote” destination. Native tests cover branch checkout from
the files and history entry points, rename, forced single/batch deletion, preflight of all batch
targets before mutation, existing-branch worktree creation and Git Flow finish. Existing cleanup and
Reset Return protections were also reviewed. The optimized macOS Dev app was rebuilt with pinned
pnpm 10.20.0, the previous process was quit, and the new workspace app bundle was launched and
confirmed running. GUI interaction acceptance remains with the user; no GUI behavior is claimed as
tested by this source gate.

### 2026-12-14 branch ordering and project-tab drag follow-up

The follow-up passed `pnpm format:check`, i18n (five catalogs, eight languages, 1,134 source entries),
TypeScript for both projects, all 103 frontend suites / 430 tests, and 44 script tests. Rust formatting
and `cargo check` passed; Rust tests passed 224 tests with six opt-in environment tests ignored. The
development desktop app was rebuilt and relaunched from the workspace bundle after removing `dist/`
and the unused DMG output.

Regression coverage verifies current/worktree/other/remote branch ordering, the yellow occupancy icon
in the sidebar and Branch search popup, and worktree suffixes plus delete protection in the Branch
dialog. Workspace coverage distinguishes same-group tab reordering from moving a tab into a group,
ignores cross-group project-tab targets even when the rendered target is stale, ignores a stale group
drop target, and verifies the new Move left/Move right menu actions. The focused workspace/drop suites
passed all 35 tests after the follow-up. Manual GUI acceptance remains pending; the running Dev app is
ready for review.

### 2026-12-14 v0.1.10 recovery and graph-color source gate

`pnpm check:ai` passed. The complete sequential `pnpm verify` gate passed formatting, i18n (five
catalog groups, eight languages, 1,126 source entries), both TypeScript projects, 101 frontend suites
/ 421 tests, 43 script tests, runtime contracts, Rust formatting/check and 220 native tests; six
existing opt-in native acceptance cases remained ignored. Desktop and website production builds and
all configured budgets passed. Desktop startup JS/CSS gzip measured 37,577 / 39,936 bytes and total
runtime JS/CSS 436,897 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and
screenshots 484,630 / 1,048,576 bytes. The builds reported the existing non-blocking Vite large
lazy-chunk and native-config compatibility advisories.

Tag run #21 passed preparation, source checks and macOS packaging; Windows packaging stopped because
the runner lacked its x64 MSVC/Windows SDK environment. That environment is now initialized before
packaging. Recovery run #22 passed release preflight and found the existing draft, then returned HTTP
403 at `/repos/biugle/gitgt/releases/481061096` while preparing the already correct `v0.1.10` draft
(tag and commit `1a42b57`). The recovery path now preserves that release record and only validates it
by tag, cleans draft assets and builds from the unchanged tag SHA. A source regression rejects release
edits during preparation. This source gate does not establish that the resumed GitHub run or
publication succeeded. The graph-color regression keeps all twelve seed values and changes only the
order: sky blue is lane 0, red is lane 1, and the other ten retain their relative order. Semantic
action blue remains unchanged.

### 2026-12-13 v0.1.10 release-candidate source gate

`pnpm check:ai` passed: all six project skills matched their metadata, links and Codex copies, and
Knip reported no unused JS/TS candidates. `pnpm verify` passed formatting, both TypeScript projects,
the i18n gate (five catalog groups, eight languages, 1,126 source entries), 101 frontend suites /
419 tests, 43 script tests, runtime contracts, Rust formatting/check and 220 native tests; six
existing opt-in native cases remained ignored. Desktop and website production builds and all
configured budgets passed. Desktop startup JS/CSS gzip measured 37,577 / 39,936 bytes and total
runtime JS/CSS 436,581 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and
screenshots 484,630 / 1,048,576 bytes.

The earlier `dead_code` warnings were traced to `AppState::tab_owner` and
`window_activation::window_for_project`. A repository-wide call-site review confirmed neither had a
production caller; the Dock action already resolves an open project using its captured window label.
Both helpers and the test that only exercised `tab_owner` were removed. The Rust source gate passed
after that cleanup. Vite still reports a non-blocking large lazy Git chunk and website native-config
compatibility advisories; the production byte budgets pass.

The history transition regression covers remote-source, remote-branch visibility and tag visibility
changes. During each pending read, the current rows and graph paths remain together, loading is
announced without blocking filter controls, and the replacement appears together after the read.
Git-snapshot recovery retains the selected SHA anchor and keeps the resident result until recovery
finishes. The full gate also covers the commit-option border markers and English error-log labels
while preserving non-English error details. This is source-level evidence; no GUI frame-time or
animation-latency measurement was made in this run.

After the Worktree location fix, the combined graph regression was repeated 10 times across both date
orders. It switches between local branch scopes, jumps to another local branch, filters out the
selected tip, and locates the Worktree HEAD; each cycle ends with the target row selected and the
pending jump cleared only after that row is present in the committed graph layout.

### 2026-12-14 date-order location regression

`rtk proxy pnpm exec vitest run src/features/git/components/GitGraphView.test.tsx -t "keeps the selected commit located when sorting a paged history"` passed. The mounted view uses a 450-commit history, switches newest→oldest→newest, and verifies each replacement locates the selected SHA in the full active query, keeps its row selected and visible, and does not fall back to a plain offset-zero page read. This is frontend regression evidence with a mocked native boundary; the real current-host Dev interaction check is recorded below.

The complete `rtk proxy pnpm verify` gate then passed: formatting, i18n (five catalog groups, eight
languages, 1,126 source entries), both TypeScript projects, 101 frontend suites / 420 tests, script
and runtime-contract tests, Rust formatting/check/tests, and desktop plus website production builds
and budgets. Desktop startup JS/CSS gzip measured 37,574 / 39,936 bytes and total runtime JS/CSS
436,769 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes and screenshots
484,630 / 1,048,576 bytes. Vite's large lazy chunk and native-config compatibility advisories
remain non-blocking under the configured budgets. This source gate does not claim GUI acceptance.

### Earlier 2026-12-13 working-tree baseline

The 2026-12-13 local working-tree source gate passed in the same sequence: formatting, both
TypeScript projects, 100 frontend suites / 404 tests, 37 script tests, runtime contracts, Rust
formatting/check and 217 native tests; six existing opt-in native cases remained ignored. Desktop
and website production builds and configured budgets passed. Desktop startup JS/CSS gzip measured
37,544 / 39,936 bytes and total runtime JS/CSS 434,423 / 524,288 bytes. Website JS/CSS gzip measured
43,672 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes. The Rust check reported two
existing `dead_code` warnings (`AppState::tab_owner` and
`window_activation::window_for_project`); Vite reported non-blocking chunk-size and native-config
compatibility advisories. Graph regressions cover successive branch-color overlays on the muted
working-tree baseline in both date directions, all three row heights, full and partial viewports,
and confirm that overlay layers do not change parent targets or lane assignment. They also cover
the initial-tip connector boundary and graph-view error isolation. A macOS Dev visual recheck is
recorded separately below.

## 2026-12-13 macOS Dev graph recheck

Built the optimized development app with the project-pinned pnpm and restarted it through the
in-app restart action. Reopened the existing `ds-web` All branches history and selected real merge
`d862234d`; its displayed parents were `14cb5621` and `50a0cd18`, with `50a0cd18` also shown as
HEAD. The graph rendered at the merge and neighboring rows without a graph error, and the app was
left open on that merge for user acceptance. This is a current-host GUI smoke check, not a
pixel-by-pixel SourceTree comparison.

### 2026-12-13 macOS Dev Date-order transition recheck

In the open `ds-web` history, switched Date order in All branches and Current branch scopes. While
each replacement page was pending, the Date header showed loading feedback and the resident rows
and graph kept the same order; each replacement then updated both together. In Current branch,
oldest-first began at the initial commit with its single branch lane continuous, and newest-first
returned to the checked-out tip with the working-tree marker connected. No graph error appeared.
This verifies visible behavior on the current host; it is not a pixel comparison or a latency
measurement.

### 2026-12-13 macOS Dev Worktree filter-and-location recheck

In the real `ds-web` Worktree tab, tested oldest-first with Graph filtered to a different local
`VEHICLE-181__hank_20261211` branch. Clicking the Worktree's `LINEHAUL-835__jarvis` branch and
using Locate current branch both completed the pending history read, widened the Graph scope to
All branches, and selected the Worktree HEAD row `6014a40d`. Commit details showed `HEAD`,
`LINEHAUL-835__jarvis` and `origin/LINEHAUL-835__jarvis`. The rows, selection and graph remained
available after the filter transition. The newest-first Worktree path was also checked in the same
Dev run. This is a current-host GUI interaction check, not a pixel comparison or a frame-time
measurement.

## 2026-12-14 macOS Dev sort-and-location recheck

Built the optimized development app with the pinned pnpm 10.20.0 and restarted it through the
in-app restart action. Reopened the real `ds-web` Worktree history, initially oldest-first and
filtered to `VEHICLE-120__hank_20260908`. Switching to newest-first located the selected `Initial
commit` on page 10,400–10,410; switching back returned it to page 0–200 with the same row selected
and visible. From that filtered view, Locate current branch expanded the scope to All branches and
selected Worktree HEAD `6014a40d` (`LINEHAUL-835__jarvis`) on page 30,200–30,400. Switching date
order again kept that SHA selected and visible on page 200–400. No graph fault appeared. The app is
left open on the Worktree history for user acceptance. This is a current-host UI check, not a pixel
comparison or frame-time measurement.

### 2026-12-14 macOS Dev viewport-anchor sort recheck

In the real `ds-web` Worktree History view with All branches, kept `Initial commit` selected in the
details pane and scrolled the graph to the 2023-09-01 history region. Toggled oldest-first to
newest-first and back. The first visible row (`98600d84`, 2023-09-01 11:35:37) stayed at the same
viewport edge while the surrounding rows reversed; the page indicator moved to 30,400–30,550 and
returned to 0–200. The `Initial commit` detail selection remained unchanged throughout. The app is
left open in the Worktree History view, oldest-first. This is current-host GUI evidence, not a pixel
comparison or frame-time measurement.

### 2026-12-14 macOS Dev oldest-first single-branch filter recheck

The GitGraphView suite passed 10/10 tests, including a 40-commit Worktree case where filtering out
the Worktree HEAD must select and scroll to the single branch tip at the tail of an oldest-first page.
The viewport regression also checks that filtering preserves the visible selected row's screen offset.
`prettier --check` and `git diff --check` passed. `rtk proxy corepack pnpm app:build:dev` built the
optimized Dev app with pnpm 10.20.0.

Restarted the real `ds-web` Worktree tab with Date order set to Oldest first. Locate current branch
selected Worktree HEAD `6014a40d` on page 30,200–30,400. Selecting the single Graph scope
`SAS-2358__hank_20261112` loaded page 10,600–10,666 and selected its actual tip `2ead47f0` at the
page end; commit details showed the local and matching origin references. From that filtered scope,
Locate current branch expanded to All branches and returned to `6014a40d`. Reapplying the single
branch filter returned to `2ead47f0`, and the app was left open on that result for acceptance. This
is current-host GUI evidence, not a pixel comparison or frame-time measurement.

The complete sequential `rtk proxy pnpm verify` gate passed after this regression was added:
formatting, i18n (five catalog groups, eight languages, 1,126 source entries), both TypeScript
projects, 101 frontend suites / 421 tests, 43 script tests, runtime contracts, Rust formatting/check
and 220 native tests; six existing opt-in native cases remained ignored. Desktop and website builds
and all configured budgets passed. Desktop startup JS/CSS gzip measured 37,584 / 39,936 bytes and
total runtime JS/CSS 436,898 / 524,288 bytes. Website JS/CSS gzip measured 44,495 / 49,152 bytes
and screenshots 484,630 / 1,048,576 bytes. Vite's large lazy Git chunk and native-config
compatibility advisories remain non-blocking under the configured budgets. This source gate does
not replace user acceptance of the running Dev app.

The 2026-12-12 local source gate (v0.1.9 working tree) passed formatting, both TypeScript projects,
96 frontend suites / 391 tests, 37 script tests, runtime contracts, Rust formatting/check, and 212
native tests; six existing opt-in native cases remained ignored. The graph suite includes a 1000-commit
repeated-merge history. Palette regression covers all 21 bundled themes, four custom
light/dark/mid-tone backgrounds, all twelve lane colors, branch-label foreground contrast, neutral tag
badges, and independent ahead/behind markers. Desktop startup/total gzip measured 34,518 / 39,936 and
428,692 / 524,288 bytes. Website JS/CSS was 43,672 / 49,152 bytes and the refreshed six Demo
screenshots were 484,630 / 1,048,576 bytes. Vite emitted non-blocking chunk-size and native-config-loader
advisories; Rust reported two `dead_code` warnings for `AppState::tab_owner` and
`window_activation::window_for_project`. All configured budgets passed.

The 2026-12-11 local source gate on v0.1.9 passed formatting, both TypeScript
projects, 96 frontend suites / 387 tests, 37 script tests, runtime contracts, Rust formatting/check,
211 native tests, and desktop and website builds; six opt-in native cases remained ignored. The graph
layout suite includes a 1000-commit repeated-merge history. Palette regression covers all 21 bundled
themes, four custom light/dark/mid-tone backgrounds, all twelve lane colors, branch-label foreground
contrast, neutral tag badges, and independent ahead/behind markers. Desktop startup/total gzip measured
34,522 / 39,936 and 428,425 / 524,288 bytes. Website JS/CSS was 43,672 / 49,152 bytes and the six
reviewed screenshots were 514,234 / 1,048,576 bytes. Vite emitted non-blocking chunk-size and
native-config-loader advisories; configured budgets passed. The unused-code report initially found
one internal-only exported type; its export was removed and the follow-up report was clean.

The 2026-12-10 macOS source-Dev review compared SourceTree and GitGT on the same repository and merge
row with all branches, remote branches, tags and newest-first order visible. After restarting Dev from
source, the sticky graph header stayed opaque above the lines while scrolling, lane continuations
remained connected across rows, and SHA search/selection returned to the full history. On 2026-12-11,
SourceTree was refreshed before comparing its All Branches / Show Remote Branches / Date Order view.
The first 1000 commit SHAs matched the GitGT All query with remote branches and tags enabled (zero
sequence differences). Passing those real commits and parent SHAs through the graph layout produced
1001 rows including the leading `*`, kept the working marker and HEAD on lane 0, validated 1054 parent
edges, and kept all 23,683 row-local path segments within one 28 CSS px row; 234 segments were real
lane-change curves. SourceTree was visually compared at a dense merge viewport; the working-row lane
measurement is from GitGT's layout output, not an observed SourceTree dirty-view placement. This was a
complete row-order/topology check with visual viewport samples, not a pixel comparison of every row. The native
command-history regression verifies the configured shared 99-entry cap. Rebase UI regression covers
the stacked current/base layout and full-name tooltip targets. Five large-history cases and OpenPGP
acceptance remain outside the ordinary gate. The 0.1.5 acceptance
separately passed all five on a synthetic 1000-commit / 5002-ref / 2001-tag fixture and passed OpenPGP
signing in an isolated temporary keyring. The first-release regression also reran all five successfully
against an isolated 7438-ref / 1951-tag copy, without mutating the source repository. Private raw logs
remain outside published source.

An earlier local gate on 2026-12-09 (0.1.8 working tree) passed 85 frontend suites / 308 cases,
31 script cases and 180 native tests; six existing opt-in native cases remained ignored. The five
explicitly enabled large-history cases plus opt-in OpenPGP acceptance were outside that gate. Those
six extra cases were not counted among its 180 passing native tests.

| Resource                      | Measured bytes | Approved ceiling |
| ----------------------------- | -------------: | ---------------: |
| Desktop startup JS/CSS gzip   |         34,518 |           39,936 |
| Complete desktop JS/CSS gzip  |        428,692 |          524,288 |
| Website JS/CSS gzip           |         43,672 |           49,152 |
| Six reviewed Demo screenshots |        484,630 |        1,048,576 |

These are compressed resource sizes, not process memory measurements. Re-run the production gate
for the exact release commit; CI runs it on every release target before publication.

The disposable Git acceptance fixture keeps its bare local origin isolated from network remotes.
When Git is configured with `safe.bareRepository=explicit`, access that owned bare directory with
`git --git-dir=<path>`; do not weaken user-level bare-repository trust to prepare a fixture.

## Windows source development

Start the application from the current source with `pnpm app:dev`; a prebuilt installer does not verify
the working tree. Native commands require the Node range in `package.json` and its pinned pnpm version.
Tauri also launches the frontend through a nested `pnpm dev`, so the caller and child must resolve the
same Node runtime. `scripts/native.mjs` checks the running Node/pnpm pair before `configure` can rewrite
host-specific Tauri metadata, then puts the validated Node directory first in the child `PATH`.
On Windows, `pnpm.ps1` and `pnpm.cmd` can invoke the `node.exe` beside the launcher, even when another
Node directory appears earlier in `PATH`. Check `where.exe node`, `where.exe pnpm`, and their versions;
use Corepack through the intended Node runtime or keep the launcher and Node installation aligned.
The x64 linker is resolved from `VCToolsInstallDir\bin\Hostx64\x64` first, then from `PATH`; the
Windows SDK `rc.exe` is resolved from `WindowsSdkDir\bin\WindowsSDKVersion\x64`. Both directories
are added to the child `PATH`. Some valid VS 2022 installations expose the toolchain variables
without adding their tools to `PATH`.
Use nvm or another version manager if needed; adding Node only to pnpm's launcher runtime does not
make it available to Tauri's nested `pnpm dev` process.

Windows Rust builds need Visual Studio 2022 Build Tools with the C++ x64 tools and a Windows SDK.
Launch `pnpm app:dev` from an x64 Native Tools prompt or after calling `VsDevCmd.bat -arch=x64`;
`VCToolsInstallDir`, `WindowsSdkDir`, and `WindowsSDKVersion` must resolve to installed toolchains. If a check fails, compare
`node --version`, `pnpm --version`, `where.exe node` and `where.exe pnpm` before retrying. A host-specific
`src-tauri/tauri.conf.json` diff after a successful `configure` is generated platform metadata; review
it separately from product/source changes.

The Rust test command uses four test threads. Native cases spawn local Git processes and isolated repos;
the default high-core Windows test parallelism saturated process and disk I/O enough to trip the same
20-second read deadline under test, even though the large-reference cases passed individually. This
test-runner cap keeps those fixtures representative without weakening the application timeout.

### Windows source runtime smoke

The verified source session used `pnpm app:dev`, not an installer. Vite became ready in 556 ms and
the incremental native Dev build completed in 13.36 seconds. In the running app, a disposable
37-commit repository loaded its history, two local branches, status and diff. Switching to
`feature/windows-check` completed in 840 ms and preserved the existing modified and untracked files.
Creating a local tag completed in 460 ms (exit code 0). Manual Fetch against that fixture's local bare
origin completed in 909 ms, followed by `remote set-head` in 239 ms (both exit code 0); no network
remote was used. Settings appearance, general and configuration pages loaded. Observed native-process
RSS while the repository was open ranged from 95.4–102.6 MB; this excludes WebView2 helper processes.

The first status/history screen captures took 523–552 ms through the computer-use screenshot and
accessibility pipeline; the content was complete on the next capture. Those figures include capture
overhead and are not UI frame or standalone interaction latency. This host has no comparable macOS
run, so Windows-to-Mac parity remains unmeasured. Use the process counts and Git timings in
[performance](performance.md) as evidence for reduced startup overhead, not as a claimed end-to-end
percentage improvement.

After the complete source gate passed, the final Windows source restart again used Node 24.22.3,
pnpm 10.20.0 and VS 2022 Build Tools 17.14.46 x64. Vite was ready in 490 ms and the incremental
native Dev build completed in 7.79 seconds. The visible `GitGT Dev` welcome screen displayed version
0.1.9 and 47.2 MB native-process RSS (excluding WebView2); the source Dev window remains open for
human acceptance.

## Actual Git regression

Native tests use disposable repositories and owned local remotes. They check resulting objects,
refs, index entries and working files, rather than merely checking command construction.

| Area                | Exercised behavior and boundaries                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| History             | Paging, filters, ordering, exact branch-tip location, ref priority/ellipsis, excessive refs and bounded retained pages                                                                     |
| Files and commits   | Stage/unstage, selected-line patches, stale-preview refusal, batch operations, sign-off, author overrides, amend, hooks and configured signatures                                          |
| Branches and tags   | Local/remote checkout, editable tracking branches, rename/delete, paged local/remote tag sources, stale cache refusal, leased remote deletion and local bare pushes                        |
| Pull/Fetch          | Ahead/behind native `git pull` with rebase, Fetch without integration, option-gated tags, pruning, local tag retention and remembered project overrides                                    |
| Stashes and rebase  | Apply/pop/delete, stale stash SHA, conflicts preserving stash, cherry-pick, interactive multi-selection squash and operation recovery                                                      |
| Conflicts and reset | Per-block current/incoming/both, remaining-block resolution, ordinary surrounding diff, CRLF/diff3, deletion/executable/binary variants, manual resolution and stale destructive preflight |
| Worktrees           | New/existing branch modes, occupied/locked/open worktree refusal, retained directories on tab close, repair/prune and confirmed deletion                                                   |
| Optional tools      | Rename-following file history, resumable feature/release/hotfix Git-flow, installed local LFS object operations and explicit Quick Look process cleanup                                    |
| Resources           | Abandoned read cancellation/reaping, classified output limits, streaming reset fingerprints, write completion after disposal and inactive-view reclamation                                 |
| Configuration       | Atomic persistence, future fields, safe transfer allowlist, inherited project/global values, extended Git modes and no writes for untouched defaults                                       |

Git LFS is optional. Acceptance used an installed extension and initialized only disposable repositories;
application startup and opening the LFS dialog neither install nor initialize it. No regression pushed
refs to a user remote or reset a user repository. Large-history preparation and privacy boundaries are
in [the regression workflow](../changes/git-acceptance.md).

The user-selected Disable SSL certificate validation default is on for managed Git network processes
without an explicit rule. Tests verify child-only defaults, explicit global/local/URL SSL precedence
and unchanged Git files. Updater HTTPS and package signatures remain independent.

## UI and lifecycle acceptance

Actual macOS acceptance used a newly packaged GitGT with only invented Demo commits, paths and authors.
English/Default Light and Chinese/Default Dark views exercised history, staging and conflict previews,
branch navigation, selected lines, input copying, shared popups, configuration groups and normal/filled/
disabled actions. Pull/Fetch dialogs closed after successful operations without a redundant prompt;
reopening Fetch retained the chosen options. All 21 palette primary/destructive normal/hover pairs
pass contrast tests. Checkbox/icon/file-text grids and single-line configuration navigation were checked.

Frontend regressions cover 5000-row virtualized keyboard navigation, selection scope, A→B→A late reads,
hidden/show draft retention, deferred reclamation during writes/dialogs and unchanged snapshot reuse.
An explicit external edit retaining the same Git M status reloaded after Refresh. These checks exercise
specific resource boundaries; they cannot establish the absence of every possible memory leak.

Development and production previously ran simultaneously with distinct bundle/configuration/WebView
identities. Development updates stayed disabled. Quick Look started an owned historical-file preview;
application exit reaped the child and removed its directory. The system preview's contents were not
visually inspected by automation.

The 2026-12-09 source regression added a mounted graph-view test proving Oldest first requests the
active query from offset zero after a previously saved page offset. The branch dialog regression
verifies that the header selects eligible local branches only, “select loaded” also includes remote
branches, and remote/force deletion choices start unchecked, render with danger text and leave Push
Tags in normal text. Input fields use the theme foreground and medium weight. The isolated GitGT Dev
application was restarted after the final source gate, with the Vite server returning HTTP 200. This
restart is for human acceptance; it does not repeat visual OS inspection. The new UI behavior is
covered by frontend regression, not automated visual acceptance.
The same source run covers the tag refresh/filter placement and list alignment, source-qualified remote
types, Push's searchable remote-branch picker (including a new destination), and checkbox palette
contrast plus the history filter's explicit `--c-accent-fg`, 14px mark and 3.5-unit stroke. The source
test catches its former undefined foreground fallback. These additions are source-level regressions;
they do not substitute for visual acceptance of the restarted native app.

Current user preferences were restored byte-for-byte from a persistent private backup after the earlier
normal exit. Global Git configuration hashes were unchanged. Temporary fixtures and superseded build
outputs were removed after that acceptance.

The independent website exercised desktop/mobile and light/dark layouts, English/Chinese/French copy,
actual Demo screenshots, looping previous/next navigation, retained zoom and one active image. The
unpublished state stayed honest, and resize-burst regression passed without console warnings. Screenshot
capture and encoding do not alter UI contents; only reviewed Demo WebP images enter source.

On 2026-12-12, the isolated `GitGT Demo` v0.1.9 application was restarted, reopened the Demo project,
and loaded the first 200 history rows. The visible graph puts uncommitted changes before HEAD, keeps
the main path on lane 0, shows parallel branches and their refs, and retains the ahead marker. The
All branches menu exposed only Delete other local branches; the Tag menu exposed Sync tags; a tracked
non-current branch exposed the accent Pull action immediately after Jump to commit. The native Git
menu showed Refresh first, grouped Stash actions, and Reset previous commit before Reset All. No Pull
or tag synchronization was run because the Demo origin is deliberately `example.invalid`; native tests
exercise those mutations against isolated local remotes.

Two post-restart footer samples reported 69.2 MB and 66.6 MB native-process RSS while the history view
was loaded. A nearby `ps` sample measured the native process at 67,248 KiB; the three WebKit XPC
processes launched with the Demo measured 27,424 KiB (GPU), 60,192 KiB (Web Content) and 12,336 KiB
(Networking). Their raw RSS sum is 167,200 KiB (about 163 MiB) and can double-count shared pages, so it
is not a unique physical-memory total. `vmmap` reported a 28.3 MB native-process physical footprint.
This is a short post-restart idle sample, not a frame-time benchmark or a leak guarantee.

## Local macOS packages

The current macOS Universal App and DMG built for x86_64 and arm64. Complete local ad-hoc App signature,
DMG checksum, read-only mounted signature, matching binary and Applications link passed. The actual
updater archive verified against the configured project public key using the updater's existing
minisign verification library and a fixed-size streaming buffer. Local ad-hoc signing verifies
integrity; it is not Apple Developer ID signing or notarization.

Observed small-Demo native RSS varied around 60–80 MiB, excluding WebView helper processes. Do not
report it as total application memory or infer a fixed saving. Footer sampling explicitly reports
native RSS and pauses when hidden/unfocused. Local raw measurements and package hashes stay in ignored
acceptance artifacts, which never enter installers or published source.

## Release acceptance boundaries

A pushed version tag now builds macOS Universal, Windows x64 NSIS and Linux x64 AppImage. Publication
waits for every target and verifies all updater signatures before creating a single manifest.
The [v0.1.0 release workflow](https://github.com/biugle/gitgt/actions/runs/46933590122) passed preparation,
the complete source gate and packaging on all three targets, then verified updater signatures and
published the [release](https://github.com/biugle/gitgt/releases/tag/v0.1.0) from commit `5263790`.
The downloaded public installers matched SHA256SUMS and download metadata; the macOS, Windows,
AppImage and deb updater signatures also verified locally with a fixed 64 KiB streaming buffer.
The Universal application contains x86_64/arm64 and its complete ad-hoc signature verifies. The
stable updater feed returns HTTP 200 and version 0.1.0 after explicitly setting the Latest label.
The public DMG checksum and read-only mounted signature passed; its binary matches the updater
archive and its Applications link is present. The prior process exited normally, and the verified
public application launched visibly with the user's saved preferences. Its actual native update
check returned “You are up to date.” The local website displayed version 0.1.0, all four installer
links and their SHA-256 values. The application is left on Welcome for human review.
The first legacy-label publication exposed a missing Latest designation; the next-release workflow
now serializes explicit semantic selection, with a regression for initial/newer/slower-older versions.
Those selection tests do not claim a second release or a real two-version upgrade was performed.

Windows/Linux interactive installation and upgrades, Intel macOS GUI, and Developer ID/notarization
have not been exercised locally. CI build completion is separate
from manual target-OS installation and GUI acceptance. Never describe those unrun checks as passed.

## Published updater acceptance

On 2026-12-03, a disposable local 0.0.9 macOS Release application upgraded through the real GitHub
feed to the published Universal 0.1.0 archive. No extra public version, tag, feed or signing key was
created. The lower version was built from the release source in an ignored isolated folder, with
updater artifact generation disabled only for that initial local package.

- The live `latest.json`, `releases.json`, `downloads.json` and `CHANGELOG.md` endpoints returned
  HTTP 200 and the expected release contents.
- The installed application discovered 0.1.0, showed its actual update notes, and downloaded by
  clicking the footer version. Signature verification completed before Install update appeared.
- Explicit installation replaced only the disposable application and restarted automatically into
  a different process running 0.1.0. The installed binary matched the public application exactly;
  the complete ad-hoc signature, Universal architectures and 0755 bundle permissions passed.
- With only the temporary last-check timestamp cleared, startup automatically checked the feed and
  reported the current version without a manual check. Current-version update notes were hidden.
- Application preferences stayed byte-identical through the upgrade. The automatic-check timestamp
  test was restored byte-for-byte afterward, and the original public application remained unchanged.
  The original application was reopened on Welcome; disposable source/build/application copies were
  removed. Private raw evidence remains in ignored acceptance artifacts.

The four updater UI regressions also passed: safe notes rendering, separated download/install,
waiting for pending saves, and blocking installation/restart after a save failure. The actual
upgrade above was exercised on Apple Silicon; Windows/Linux upgrade execution and Intel GUI remain
separate target-environment checks.

## Bilingual release-note verification

The full source gate passed after adding independent Chinese/English release notes. Regressions
cover all eight locale choices, legacy English-only metadata, malformed/oversized data, CRLF GitHub
bodies and preserving authored Chinese notes when archiving an older English-only record. The
desktop update UI switched between Simplified Chinese, Traditional Chinese, English and French
without another updater check or download.

An explicitly local website acceptance preview displayed Chinese notes in both Chinese interfaces
and English notes in English/French. A disposable Git fixture generated both Markdown files and
both release-history variants, then archived both fragments while retaining fresh changes in each
language. Fixture repositories and preview copies/processes were removed.

The public 0.1.0 GitHub release body was supplemented with the two marked language sections and
verified against the authored source through the public API. Its published installers and tag remain
unchanged. The new desktop display logic and automatic bilingual release-asset generation are source
changes for the next packaged release; they are not claimed to be present in the existing 0.1.0 binary.

## One installer per platform

The source gate passed with macOS defaults `app,dmg`, Windows NSIS and Linux AppImage. The macOS
application target produces the required updater archive; DMG remains its only manual installer.
A website regression loaded a historical release containing DMG/ZIP, EXE/MSI and AppImage/deb
variants and confirmed exactly three download cards: DMG, EXE and AppImage. Published 0.1.0 assets
were retained; reduced packaging applies to subsequent releases.

## Current website and preference refinements

The current source gate passes after the headline/slogan, bounded shared Markdown renderer, separate
Git language, removed lightweight setting and revised compatibility/project defaults. Browser
acceptance used the real published v0.1.0 body/assets as a local fallback because the public GitHub
API was rate-limited. Chinese and English showed actual lists without language comments; light/dark
views and the Chinese phone/intermediate headline were checked. Linux showed AppImage only.
Git configuration UI regression saves a draft language only through Save and verifies the shell
language stays unchanged; native regression verifies default preferences without rewriting Git files.
These source changes have not replaced the immutable published v0.1.0 binaries or confirmed a new
Vercel production deployment. No new OS installer or signed upgrade acceptance is claimed for them.

## Localized dialog layout review

On 2026-12-03, browser layout acceptance rendered the actual React interactive-rebase, Pull, Fetch,
Push, Tags and shared-tool dialogs with disposable in-memory Demo read responses. All eight locales
passed at 1000×800/light and 500×740/dark (96 combinations): bounded modal rectangles, single-line
titles and rebase headers, full header tooltips, centered rebase checkboxes and bounded action widths.
Normal English and narrow French views were visually inspected. Other modal shells, settings, stash,
commit pickers and nested-module forms were reviewed in source for the same constraints. Temporary
fixture pages and the extra dev server were removed; private layout/gate records remain in artifacts.
The full source gate passed again (213 frontend, 28 script, 156 native tests). These checks do not
claim a new native OS GUI/installer acceptance or a replacement of published v0.1.0 binaries.

## Latest source and website review

The latest full sequential gate passed the counts and budgets above. Explicit OpenPGP acceptance
used a disposable short-path keyring to generate a signing key, read public metadata, create and
verify a signed commit, and refuse a bad key without moving HEAD/index. SSH acceptance also passed.
Neither check changed user keyrings/global Git configuration. Paging regressions cover scroll-only
reads, burst serialization, three-page eviction/backward reads, stale-query/root cancellation and
identity-safe keyboard activation after eviction.

The latest website was inspected in all eight languages at 1280px and 390px widths, in light and
dark themes (32 combinations). A Japanese narrow-screen title overflow was fixed and retested.
No page horizontal overflow or console errors/warnings remained. Six screenshots cycled through
next/previous wrap with one active preview image; the system-Git FAQ and ten feature groups appeared.
Current source changes are unpublished; prior three-platform package/update evidence applies to
the published version only. Windows/Linux interactive acceptance and Vercel domain deployment
remain separate target-environment/user deployment steps.

The latest standalone macOS arm64 GitGT Dev bundle built and its complete ad-hoc signature passed.
Actual native acceptance verified a visible window, default fonts, light/dark themes, English
shell/Git controls, safe Git export selected by default, the shared date picker and retained focus,
clean commit state, and branch/tag scrolling beyond the initial page against an isolated Demo.
Development uses its own settings path and updater remains disabled. This current bundle is arm64;
the earlier Universal and three-platform distribution evidence above applies to published v0.1.0.

## Final memory and code review

A second focused pass ran 21 frontend resource/lifecycle cases and six native boundaries: resident
read cancellation and child reaping, streaming large reset fingerprints, truncated mutation logs,
large binary conflict-side checkout, and the exited-helper pipe regression. All passed; the last
case fixes regular Unix command readers waiting on inherited pipes after Git exits. The complete
source gate and isolated OpenPGP signing were rerun afterward.

Native RSS samples in the same warm Demo process decreased from 63.22 MiB to 55.53 MiB after
workspace/history/file/settings/welcome transitions and idle reclamation. Earlier footer readings
were around 61–69 MiB during those transitions. This reports the native process only, excluding
WebView helpers; it is a scoped observation rather than proof of no leak in every workload.
The empty file state now retains the lower commit form; this presentation change introduces no
new submission constraints. Rebase/history timestamp tracks were widened to show common full
formats by default, preserving manual narrow columns and complete time tooltips.

## Shared AI workflow validation

On 2026-12-03 the complete source gate passed on an isolated proposed-change source snapshot with
the counts and budgets above. No product source, dependency versions, lockfile or Actions gate was
changed by the AI workflow setup. This adds no native GUI, installer or signed-upgrade acceptance.

All six project skills passed metadata validation. Skillshare 0.20.20 synchronized local Codex,
Claude and Cursor targets; a fresh snapshot without a sync manifest retained the identical checked-in
Codex copies and created the other targets successfully. A portable copy manifest lets the wrapper
adopt and update those copies without forcing local edits. The consistency checker accepted matching
copies and rejected changed contents, missing/external links, invalid names and extra target files.
An isolated sync test updated a changed canonical skill from a fresh checkout, then verified that
a local target edit was preserved and rejected before another source update could overwrite it.

Pinned on-demand Knip completed without configuration hints and reported 42 existing candidates:
one file, 25 exports, 15 exported types and one duplicate export. No candidate was removed. These
local opt-in checks and the optional UI review remain outside Actions and `pnpm check`/`pnpm verify`.

## v0.1.2 macOS walkthrough

The current optimized arm64 GitGT Dev 0.1.2 application built as an 8.56-MiB bundle and its complete
ad-hoc signature verified. Actual macOS acceptance used a disposable repository with 450 invented
commits, 82 initial local branches, 40 tags and one local bare remote. It exercised canonical-path
tab deduplication, nonresident branch-tip navigation, staging two files, successful local commit,
clean upper file state with the lower commit form retained, branch checkout without a redundant
prompt, worktree creation, tab close retaining the worktree, reopening, and confirmed full restart.
English Default Dark/Light, search alignment and local/source tag distinction were inspected.

Observed native-process RSS during this walkthrough was approximately 44–71 MiB. Valid native UI
actions returned without a confirmed freeze; one nonresident navigation measurement was 886 ms,
including automation/accessibility overhead. These are scoped observations, not full WebView memory
or a cross-platform latency/leak guarantee. Windows/Linux GUI profiling and Intel macOS interaction
remain target-environment checks. Source review confirmed normal Windows reads do not launch taskkill;
timeouts/cancellation still terminate live children, and Unix pipe-helper cleanup remains.

The process exited normally, the original development preferences were restored byte-for-byte, and
the global Git configuration file hash matched its pre-walkthrough value. The owned Demo repository
and worktrees were removed; production preferences and user repositories were not used for mutations.

Website regressions cover Android/iPhone/unknown-system detection, disabled unavailable downloads and
manual selection through the visible shared dropdown. Real browser acceptance at desktop and 390px
width switched Windows/Linux links, found no horizontal overflow, and confirmed disc list markers
for published Chinese update notes. This is browser-width acceptance, not an actual Android device run.

## Current history and workspace regression

The latest arm64 GitGT Dev bundle built at 8.59 MiB and passed complete ad-hoc signature verification.
Actual macOS checks used an isolated Demo with 1501 invented commits, 65 local branches, 35 remote
branches, 40 tags and 16 stashes. The first history page showed separate complete branch/tag counts
with solid lane-colored and faint dashed neutral borders. Footer Tags/Stashes opened their existing
browsers; copying the footer path and pasting into the search produced the expected canonical root.
The project-tab folder action opened that same Demo directory. The terminal action was invoked, but
the automation tool disallows inspecting Terminal, so its GUI contents are not claimed as verified.

Resident sidebar navigation selected the correct commit; nonresident navigation loaded the 200–400
page and selected its target. Switching to the linked worktree and back restored that target and
page, and Locate current branch returned to the main tip. Linked tabs retained dashed borders and
omitted Worktree creation. Reset All preflight displayed the current main branch; it was cancelled
without discarding the fixture's changes. The current native gate exercised actual attached,
detached, rebase-conflict and repair-reset outcomes, with ignored-file preservation and fresh-state
checks. Frontend regressions cover interactive overflow selection/scroll/dismissal, exact counter
width fallback, and one append read for same-frame bottom wheel events.

Native RSS observed during these focused checks was approximately 73–80 MiB, excluding WebView
helpers. This is a short scoped observation, not a leak or Windows speed guarantee. Windows/Linux
interactive profiling remains unrun locally. The test application exited normally before restoring
the original development preferences and removing the owned fixtures; the production app remained
running throughout. The latest development bundle is retained for human acceptance.

## v0.1.3 focused release regression

The 2026-12-03 source gate completed on version 0.1.3 with the counts and budgets above. Five
new frontend regressions first reproduced stale forced branch refreshes, premature status-refresh
completion, cross-repository read invalidation, late bulk-close selection replacement and same-root
release/reopen overlap; all passed after their targeted fixes. Repeated forced reads coalesce,
disposal clears only its root, and unrelated tab navigation does not wait for a native close.

Real disposable Git repositories exercised Reset All after post-conflict edits and during a
multi-commit cherry-pick: pending changes/ordinary untracked files were cleared, the confirmed branch
and completed commits remained, and the operation ended. Rebase restoration, stale confirmations,
ignored/nested protection, worktree occupancy/deletion, ordinary surrounding conflict diff,
per-block resolution, graph ordering/location and bounded process cleanup passed in the full gate.
The no-op always-true shell navigation placeholder and its redundant checks were removed without
changing navigation behavior. No runtime dependency, polling schedule or resource limit was added.

The user accepted the preceding macOS UI walkthrough; this preflight adds source/native regression
evidence, not a new installer, signed upgrade or Windows/Linux GUI run. Optional UI/copy review,
Knip and AI checks were explicitly skipped for this release. Required source gates were preserved.
Owned obsolete frontend/test outputs were cleaned; necessary documentation, licenses, compiler
caches and the accepted development application were retained.

## Clone and configuration save regression

The current source gate passed with the counts and budgets above. A real disposable clone fixture
verified that pure destination planning, cancelled requests and invalid arguments create no parent
directory; the explicit clone then created missing parents and copied the committed file. Existing
destinations remained protected. Frontend regression confirms source validation only fills the
destination and does not start clone. Configuration regressions verified a single Save across edited
visited groups, retained drafts after navigation, skipped unchanged values, failed application/Git
persistence without a success toast, and successful retry. Unvisited groups do not fetch configuration
data; visited forms and their listeners/reads are released with the dialog. This adds source/native
evidence, not new target-OS GUI or installer acceptance.

## Version 0.1.4 source acceptance

The complete sequential source gate passed on the prepared 0.1.4 sources. Newly added regression
coverage exercises clean checkout across added/renamed/deleted branch trees, preservation of actual
user changes, refusal to overwrite them, stale unrelated history HEAD checkout, moved-ref/rewrite
guards, branch confirmation/cancellation, detached HEAD follow, filter fallback and retained graph
content during query replacement. Clone planning/invalid/cancelled requests create no destination;
explicit clone creates it. Configuration saves edited visited sections together, skips unchanged
values and reports failed writes with retryable drafts.

The run corrected test-fixture issues before all stages passed. Six existing opt-in native cases
remain ignored. No new Windows/Linux GUI timings, installer acceptance or signed upgrade was run.
Knip, AI consistency and optional UI/copy review were skipped at the user's explicit request.

## Version 0.1.5 release recovery

Version 0.1.4 CI stopped in the frontend retained-history test before platform builds. The test
incorrectly required the first commit to be mounted after a deep scroll. It now compares the actual
visible virtual rows while an explicitly pending replacement query waits, then completes that read.
No production Git or rendering behavior changed for this recovery. The complete prepared 0.1.5
source gate passed: 75 suites / 267 frontend cases, 31 script cases and 171 native cases, with the
same six opt-in native cases ignored. Desktop/website builds and budgets passed. The previous tag
remains unchanged; the correction uses a new release tag.

## Version 0.1.5 stability acceptance

The original 0.1.5 CI attempt exposed a native test fixture that inherited the host's initial branch
name. The checkout regression now explicitly names its disposable branch and passes with global and
system Git configuration disabled. No test was removed or native gate bypassed. The final local
source gate passes 75 suites / 270 frontend cases, 31 script cases and 171 native cases (six existing
opt-in cases ignored), with production resource budgets unchanged.

A newly built isolated macOS App used two invented repositories with 452 commits and one local bare
remote. Actual UI checks exercised sidebar/footer checkout confirmation and cancellation, tag/detached
HEAD positioning, blocking-search fallback, several tab returns with restored history position,
staging/commit/local push, conflict colors and per-block resolution, Reset All during merge, and
worktree creation/tab-close retention. The final App confirmed that reset removes only an untouched
automatic operation message; user drafts and closed-view restoration have targeted regressions.

The observed native RSS varied from approximately 40 to 84 MB during startup and those operations
and did not grow monotonically. These samples exclude OS WebView helpers, do not establish absence
of every leak and are not Windows/Linux GUI latency benchmarks. No Windows/Linux GUI or installer
acceptance was performed on this Mac. Production preferences stayed unchanged; development preferences
were restored byte-for-byte and the owned repositories/temporary output were removed.

The user explicitly requested completion as 0.1.5 after its failed draft. Recovery checks the failed
publication state and the exact remote tag object, updates only that unissued tag with a scoped lease,
and keeps main fast-forward and every published version immutable. The existing tag workflow owns
draft cleanup, three-platform verification, signing and publication.

The Windows target also exposed the clone fixture's dependence on inherited autocrlf. The fixture
now commits an explicit Markdown LF attribute before cloning; exact content assertions remain intact.
Production clone honors each repository's attributes and the user's Git line-ending configuration.
This fixture correction does not force line-ending settings in the application.
The corrected clone test also passed under explicit `core.autocrlf=true`; the complete native suite
was rerun without changing production code or skipping target gates.

## Version 0.1.5 additional isolated regression

All five opt-in large-history cases passed on a completely synthetic fixture with 1000 commits,
5002 references and 2001 tags. They exercised graph/page/search limits, selected-line staging,
commit/stash/tag/branch mutations, conflict strategies, rebase/reset recovery, worktree lifecycle
and guards. Recovery and worktree fixtures now commit their own baseline text file; branch filtering
uses the actual prepared branch and passed with `main`. This removes test-only dependencies on a
particular source project without weakening the assertions or changing production binaries.

The explicit OpenPGP case generated, signed, verified and inspected key metadata using a temporary
independent keyring. No user keys or Git configuration were changed. The extra five large-history
cases and one signing case are recorded separately from the ordinary source gate. Their owned
repositories, result files and temporary keyring were removed after acceptance.

## Version 0.1.5 published delivery

The [complete release run](https://github.com/biugle/gitgt/actions/runs/47142190609) succeeded and
published [v0.1.5](https://github.com/biugle/gitgt/releases/tag/v0.1.5) from commit `a8010da`.
macOS Universal, Windows x64 and Linux x64 each passed their native gates and packaging. Publication
verified updater signatures, public artifacts/checksums and bilingual notes before the bot archived
history and the website snapshot to main. The published tag remains pinned to that production commit.

An independent public-endpoint check confirmed that the stable feed exactly matches 0.1.5 metadata,
manual downloads contain one Universal DMG, one x64 EXE and one x64 AppImage, and both Apple
architectures share the Universal update archive. The Chinese/English note files match the update
and download manifests, decode as valid UTF-8 and select correctly for all eight supported locales.
The completed publish job is the checksum/signature evidence; this endpoint check does not claim
another full installer download or an installation/upgrade run.

The actual macOS operation walkthrough above establishes only its exercised environment.
Windows/Linux GUI speed, installation and signed two-version upgrades, Intel macOS interaction and
Developer ID/notarization still require their real target environments. Source and package success
does not certify zero leaks or a fixed latency on every machine.

## Version 0.1.6 source acceptance

The complete sequential source gate passed on the prepared 0.1.6 source: 75 frontend suites / 277
cases, 31 script cases and 171 native cases, with the same six opt-in cases ignored. Desktop and
website production builds remain within the budgets above. Local skill consistency passed all six
skills; Knip reported the same 42 advisory candidates, without deleting stable contracts or adding
ignores. The previously declined optional formal UI/copy pass was not restarted.

Frontend regressions verify sidebar local-branch double-click/context-menu checkout without a
confirmation, while shared local/remote picker clicks and picker context menus retain confirmation
and cancellation. A nonresident detached HEAD is located and selected when choosing Current branch;
native disposable repositories verify its exact page in both ascending and descending order.
The query still retains named local tips and does not change Git state.

Controlled updater integration verifies that footer progress remains visible through page changes,
About and the footer expose matching primary Install update buttons after download, and installation
from either surface waits for pending saves. Existing download-failure, signature-failure and
save-failure boundaries passed. Progress painting reuses existing controls under the unchanged
100-ms throttle, without remounting Git or adding listeners/timers per chunk. The project path and
Copy button now share a right-aligned 4px-gap group with bounded, selectable, tooltip-backed text.

These source/integration checks do not constitute an actual 0.1.6 signed upgrade or fresh
Windows/Linux GUI and installer acceptance. Platform package results are established separately
by the version's release workflow, not inferred from local source checks.

## 0.1.7 local acceptance — 2026-12-05

The local source gate covers both frontend builds, locale parity, script/release contracts and native
Git tests. Explicit OpenPGP acceptance passed using an isolated temporary keyring. Five historical
fixture-only native cases remain excluded from the normal gate; they require their named history
fixture and are not claimed as newly exercised. Optional full UI/copy review was not run.

An optimized macOS Apple Silicon GitGT Dev 0.1.7 application (8.64 MiB, ad-hoc signed) was built and
walked with two invented Demo repositories and local bare remotes. Actual operations included branch
sidebar locate/direct checkout, confirmed picker checkout, remote picker locate with the popup kept
open, tab return, remote mixed state, recent search/result global locate, tag locate/cleanup preview,
stash preview/controls, grouped folder submenus, dark configuration/title menu and aligned Push.
A merge conflict plus ordinary README change were visible together. Confirmed Reset All removed merge
state and left clean main without dropping its completed commit. A GUI push to the local bare origin
completed and its branch tip matched main. The original development preferences were restored and
the owned Demo directories removed. No user repository or global Git configuration was modified.

Native RSS displayed roughly 74–85 MB during this short walkthrough, including settings and multiple
modal visits. It excludes OS WebView helpers. This observation is not a heap/leak proof, a Windows
latency benchmark or a whole-app memory measurement. Bounded reads, cache eviction, cancellation,
tracking equality and disposal were checked separately in source/runtime regressions.

Current distribution supports macOS Universal and Windows x64. Windows GUI speed/caption acceptance,
Intel macOS GUI and a real signed two-version upgrade remain target-environment checks; source or CI
packaging does not establish them. Published historical Linux packages remain historical evidence only.

The final source results are 78 frontend suites / 287 tests, 31 script tests, and 174 regular native
tests, plus the explicit OpenPGP acceptance above. The 32-KiB desktop startup, 512-KiB runtime,
48-KiB website and 1-MiB screenshot gates passed. Local AI consistency passed; 42 advisory unused
candidates were retained rather than deleting stable contracts to make the report empty.

Requirement coverage: rounded surfaces/title notices and path opening; selected-group defaults,
rename/nested group tools and default-group protection; Windows three-control/F11 state tests;
bilingual product copy and two-target release contracts; Reset/Undo/previous-stash menu routes;
Push mapping/tracking; fetch-tags default off; branch/tag/search navigation and recent searches;
three-state/filter fallback; portable settings/identity/text/groups/system Actions; guarded clear
operations and their entrypoints; title-menu integration; bounded history handoff/layout reuse and
independent native tip verification. Implementation details live in spec.md and owning domain docs.

## Navigation/menu/import follow-up — 2026-12-05

The sequential source gate passed 82 frontend suites / 296 tests, 31 script tests and 175 regular
native tests, with six existing opt-in cases ignored. Final frontend checks also passed after the
minimal-reference proof-before-widen adjustment; unchanged native/website evidence was reused.
The rebuilt current-host application passed local ad-hoc signing and retains its production settings
namespace. Local acceptance disables updater-archive generation; CI still owns updater signing.

Actual macOS checks verified an inactive project folder from Welcome without mounting its Git view,
the complete title/Git menus with disabled operation/conflict actions, and directory scan selection
with individual group assignment. The second confirmation listed only the selected project and its
chosen group. Cancelling it imported nothing; the disposable scan directories were removed.
The latest scan header keeps its label and checkbox on the same baseline as the other headings;
row checkboxes are centered. Header selection cleared all five fixture choices, and scanning an
already recorded project showed no importable repository with confirmation disabled. Actual title
Git submenu inspection matched the native action order and exposed ready actions without reopening
the project. In-place enablement changes and listener disposal are covered by shell-menu regressions.
History regressions exercise resident tag/remote visibility, selected offscreen anchoring and
scroll clamping after replacement rows render. They verify that branch navigation does not enable
tags and that a hidden remote badge does not force an otherwise compatible branch range. These are
rendered integration/source checks, not a Windows GUI latency measurement. ICO checks
cover eighteen native size frames. Windows taskbar appearance and Windows GUI latency were not tested
on a Windows machine in this follow-up.

## Version 0.1.8 release gate — 2026-12-05

The final `pnpm verify` passed after the outside-click and title-menu localization fixes: 83 frontend
test suites / 302 cases, 31 script cases, 175 Rust tests passed with six existing opt-in tests ignored,
plus formatting, TypeScript, native compilation and desktop/website production builds. Resource gates
passed at 32,765 / 32,768 bytes for desktop startup, 397,836 / 524,288 bytes for all desktop runtime
JS/CSS, 43,572 / 49,152 bytes for the website and 514,234 / 1,048,576 bytes for reviewed screenshots.

The added regressions verify that menus and modal surfaces dismiss only when the backdrop itself is
pressed, that branch dialogs remain open during Git work, and that the title Git submenu uses semantic
English and Simplified Chinese translations. The local AI consistency check passed; Knip still reports
advisory unused candidates that were retained. The release workflow builds and signs platform packages;
this host run did not exercise Windows GUI behavior or signed target installers.

## Git operation and history filter follow-up — 2026-12-09

The complete sequential `pnpm verify` passed: 89 frontend suites / 322 tests, 31 script tests and
186 native tests passed with six opt-in fixture tests ignored. Formatting, TypeScript, Rust check,
desktop production build, website build and the configured resource budgets all passed. Desktop
startup measured 32,768 / 32,768 gzip bytes, full desktop JS/CSS 403,898 / 524,288 bytes, and the
website 43,572 / 49,152 bytes with screenshots at 514,234 / 1,048,576 bytes.

Disposable native Git fixtures verified upstream-only Push independent of `push.default`, ordinary
branch Rebase independent of Pull's `pull.rebase=merges`, per-operation Merge commit/log choices,
repository commit-hook execution, and the Stash guard during an unfinished conflict. Frontend
regressions cover default/project Merge options, yielding a failed in-progress operation back to its
recovery UI, history control order and distinct density icons. The Date sort control spans the full
column header; right-clicking offers both sort orders and checks the active choice. The focused graph
suite passed all four tests. GitGT Dev was rebuilt and restarted for human acceptance; this confirms
startup, not a new automated visual walkthrough. No user repository or global Git configuration was
used.

The isolated demo repository also completed successful Merge, conflicted Merge, conflicted Rebase,
Abort, Reset All, and Stash save/apply flows. The SourceTree-opened project was not used for Git writes.
The Date sort control now spans the full column header; right-clicking the header opens both sort
choices with the active order checked. Its focused graph-view regression suite passed all 4 tests
after this adjustment; the complete source gate above includes this UI change.

## Version 0.1.9 release gate — 2026-12-09

The final sequential `pnpm verify` passed: 90 frontend suites / 329 tests, 31 script tests, and 195
native tests passed with six existing opt-in tests ignored. Formatting, TypeScript, Rust check, desktop
production build, website build and budgets all passed. Desktop startup gzip was 32,771 / 39,936 bytes;
all desktop JS/CSS was 408,898 / 524,288 bytes; website JS/CSS was 43,572 / 49,152 bytes and reviewed
screenshots were 514,234 / 1,048,576 bytes. The website build emitted Vite native-config compatibility
warnings for extensionless imports and JSON import attributes, but completed successfully.

`pnpm check:ai` passed skill metadata/link/synchronized-copy checks. Knip's one remaining candidate,
`releaseHistoryMarkdown`, is consumed by `scripts/archive-release-bot.cjs` through a `pathToFileURL`
dynamic import and is retained as a static-analysis false positive. The confirmed unused path utility
file, dead helpers and orphaned header controls were removed without changing active workflows.

Per the user's instruction, no additional UI walkthrough or target installer/upgrade acceptance was
run during this release gate. This record covers source/build evidence only, not a new native GUI pass.

## Version 0.1.9 cross-platform Rust test follow-up — 2026-12-09

The first tag workflow passed preparation, source checks and Rust compilation, but the macOS and
Windows jobs failed the same isolated stash/merge test: it switched to a hard-coded `main` even though
those runners initialized the disposable repository on a different default branch. The test now
captures the branch created by `git init` and switches back to that exact ref. The complete Rust suite
passed locally with `init.defaultBranch=master` forced for child Git processes (195 passed, 6 opt-in
tests ignored), exercising the CI-specific case. Retry workflow [#16](https://github.com/biugle/gitgt/actions/runs/48305177275)
passed preparation, source checks, Windows x64, macOS Universal and publication. The `v0.1.9` Latest
release is public with 18 assets. This confirms CI packaging/signature/publication gates; it does not
replace interactive installation or upgrade acceptance on each target OS.

## Windows Dev post-restart smoke recheck — 2026-12-10

Started the source Dev app with `corepack pnpm app:dev` (Node 24.22.3, project-pinned pnpm 10.20.0,
and the VS 2022 x64 Build Tools environment); this was not an installed package. Reopened the isolated
acceptance repository and confirmed all 35 history entries, commit metadata, changed-file list and
patch render. Selecting another commit showed the explicit file/diff loading state in the immediate
capture; a capture after a 1-second wait showed the file list and patch populated. The automation
captures include their own overhead and are not frame-timing measurements. The app remained
interactive while switching commits.

After selecting a multi-file release commit, the Dev process tree contained the native app and six
WebView2 processes. Working set/private bytes were 557.4/292.3 MB at the first sample and 552.7/287.5
MB after 30 seconds idle; the native process changed from 52.8/27.4 MB to 53.0/27.5 MB. This short,
idle, point-in-time sample showed no continuing growth, but does not prove the absence of a long-term
leak. It is a Windows host observation and has no same-machine macOS comparison.

## Windows large-repository follow-up and full source gate — 2026-12-10

The complete sequential `corepack pnpm verify` passed: 90 frontend suites / 334 tests, 37 script tests,
and 186 native tests passed with five opt-in history-fixture tests ignored. Rust formatting/checks,
desktop and website builds, and their budgets passed. Desktop startup JS/CSS gzip was 32,770 / 39,936
bytes and total runtime JS/CSS was 409,286 / 524,288 bytes; website JS/CSS gzip was 43,572 / 49,152
bytes with screenshots at 514,234 / 1,048,576 bytes. The Windows regression confirms that an exited
child is not sent to process-tree termination. Git tree cleanup no longer launches `taskkill` after
the owned child has exited, and its output is suppressed. The site build still reports Vite native
config warnings for extensionless imports and JSON import attributes; the build and budgets pass.

On this host (13th Gen i5-13500H, 16 logical processors, 15.5 GiB visible RAM), available memory was
1.5 GiB and CPU load 83% while the first source-gate run and Dev were active; after stopping Dev and
finishing verification, a later sample showed 2.7 GiB available and 40% CPU load. These are system
snapshots, not a controlled hardware benchmark. A read-only walk of an already-open large repository
showed 32k reachable commits and 5.5k refs; status took about 1.1 seconds, ref enumeration 2.8 seconds,
and a full history count 5.5 seconds during the loaded sample. Selecting a visible history row returned
from UI input in 118 ms, the following accessibility capture took 227 ms, and file/diff content was
present in the capture after a 1-second wait. Those are automation timings, not frame timings or a
macOS comparison. A Pull on that highly divergent branch ended after 25.5 seconds in a paused rebase
while replaying 225 commits; this is Git/network/integration work, distinct from history rendering.
The app's short process samples do not establish a long-term no-leak guarantee.

## Windows ds-web interaction follow-up — 2026-12-10

Rechecked the running source Dev window on the user's `ds-web` repository. The visible history page
showed the commit table, branch graph, selected commit metadata, changed-file list and diff. Selecting
`8e7d800c` and `53c5e52e` populated their file and diff panes; returning to `ada115e1` restored its
five-file view. The Windows input calls returned in 116–129 ms for history rows and 140 ms for the
File Status navigation. Accessibility snapshots take about 211 ms and can capture the previous
selection while the new native Git read is pending; a later screenshot showed the new commit's file
and diff content. Screenshots take about 1.3 seconds to capture and are not paint-time measurements.
The project remained interactive. These observations do not provide frame-time data or a same-machine
macOS comparison.

A separate 30-second idle sample of this Dev process tree (native app plus six WebView2 processes)
was 579.7 to 579.0 MB working set and 297.8 to 296.7 MB private bytes; native working set was
65.6 to 65.5 MB. Tree CPU increased by 1.4 seconds. At a later system snapshot, CPU samples ranged
from 7.4% to 15.6% with 2.0 GiB free RAM on this 16-logical-processor, 15.5-GiB host. This shows no
growth during the short idle sample; it cannot rule out a longer-term leak. Earlier source-gate
contention reached 83% CPU and 1.5 GiB free RAM, so measurements taken while building should not be
compared directly with the idle UI sample.

The Pull experiment stopped with a rebase paused after one todo command and 224 remaining. The saved
rebase original tip matched `refs/heads/test`, and the working tree was clean with no unmerged paths.
The experiment was then aborted to restore the exact pre-Pull tip (`9bddca49`); final status is clean
on `test`, still 257 commits ahead and 3038 behind `origin/test`. No user file changes were present
or discarded. A successful Pull on this deeply divergent user branch remains unverified; use a
disposable repository for Git integration acceptance. The Dev window is open on History.

## Dock recent projects and history UX follow-up — 2026-12-10

The complete source-gate stages passed sequentially after fixing formatting and a graph-continuity
regression found during the run: 90 frontend suites / 335 tests, 31 script tests, and 202 Rust tests
passed; six existing opt-in Rust tests remain ignored. Formatting, TypeScript, Rust compilation,
desktop and website builds, and configured budgets passed. Desktop startup JS/CSS gzip measured
33,294 / 39,936 bytes and total desktop JS/CSS measured 413,452 / 524,288 bytes. Website JS/CSS gzip
measured 43,572 / 49,152 bytes and screenshots measured 514,234 / 1,048,576 bytes. The website build
emitted its existing Vite native-config compatibility warnings and completed successfully.

Native regressions verify Dock project extraction, deduplication, newest-first recent ordering, the
ten-entry cap and display-width truncation. The native menu implementation presents open and recent
projects in flat headed sections and routes open-project actions to their owning windows. Graph
regressions cover a continuous single-branch baseline across row heights, shared side-branch ancestry,
oldest-first lane stability and SVG overlap across row boundaries. Frontend regressions verify uniform
detail-label styling and copying all detail refs separately from only the visible row refs. The macOS
Dock right-click menu, native tooltip appearance and actual window activation still need interactive
acceptance; no automated Dock GUI run is claimed. The dev app was restarted with isolated development
identity/settings after the source gate; the already-running packaged app was left untouched.

## Graph fan-in and menu follow-up — 2026-12-11

The focused graph-layout, title-menu and sidebar tests passed 44/44. The graph suite checks aligned fan-in
control points in both date directions and all three row heights, preserves separate source lanes/colors and
real parent-node arrivals, and includes a synthetic 1000-commit repeated-merge viewport-path case.

The complete sequential `corepack pnpm verify` passed: 96 frontend suites / 387 tests, 37 script tests,
runtime contracts, Rust formatting/checks and 211 native tests passed; six opt-in acceptance cases remain
ignored. Desktop startup JS/CSS gzip measured 34,521 / 39,936 bytes and total runtime JS/CSS 428,382 /
524,288 bytes. Website JS/CSS measured 43,672 / 49,152 bytes and reviewed screenshots 514,234 /
1,048,576 bytes. The Rust check reported two existing dead-code warnings; the website build reported its
existing Vite native-config compatibility warnings and completed successfully.

For macOS visual comparison, SourceTree and GitGT Dev were open on the user's `ds-web` history with the
same selected commit (`f3fb43b8`) and All Branches view. The visible merge region was compared directly.
SourceTree reported a 100-row loaded table and GitGT showed its 0–200 page; this confirms a matching
visible segment, not a manual visual walk through 1000 rows. The 1000-row result above is a synthetic
layout/viewport regression, not a claim that 1000 real SourceTree viewports were visually aligned.

After packaging and restarting the current macOS Dev bundle, the running executable resolved to
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app/Contents/MacOS/gitgt`. SourceTree and
GitGT were compared on `ds-web` with All Branches, remote branches and tags visible, and newest-first
date order. At `d862234d`, both showed the merge node on lane 7 of 8, with the first parent continuing
on lane 7 and the existing second-parent path entering from lane 0. At `dec46763` (the 409th displayed
row including the leading working-tree row), both showed the merge node on lane 3 of 25; its parents
were `4c70865e` and `b9400309`, routed to lanes 3 and 0 respectively. The commit IDs and parent IDs
matched in both applications, and the 25-lane graph span matched the SourceTree viewport. This
confirms the rebuilt app is active and the reused-parent-lane correction is visible in a real merge.

The updated layout was also run against the first 1000 real `ds-web` commits from the same
date-ordered All Branches ref query. It produced 1001 rows including the working-tree marker, kept
both `*` and HEAD on lane 0, and checked 1054 in-range parent edges with zero unreachable arrivals;
28 parent commits fall outside this 1000-commit input range. Its 23,073 row paths all stayed
within one 28 CSS px row, including 451 lane-change curves. These geometry counts supersede the
earlier layout counts above, which were measured before the current parent-lane reuse iteration.
SourceTree's first-1000 SHA sequence comparison remains the 2026-12-11 check recorded above; this
restart added a direct visual comparison at the two real merge viewports, not a pixel-by-pixel walk of
all 1000 rows.

## File-list alignment and workspace interaction follow-up — 2026-12-16

The complete sequential `corepack pnpm verify` passed after the graph-route and 1px optical-lift
changes: formatting, 5 catalogs across 8 languages, TypeScript, 106 frontend suites / 514 tests,
47 script tests, Rust formatting/checks and 233 Rust tests passed; six opt-in Rust acceptance tests
remain ignored. The production desktop measured 39,898 / 39,936 bytes initial JS/CSS gzip and
456,445 / 524,288 bytes total JS/CSS. The website measured 45,071 / 49,152 bytes JS/CSS gzip and
484,630 / 1,048,576 bytes of screenshots.

The graph regression checks an actual HEAD placed beyond the initial 200 rows, preserves the muted
lane-0 route through partial and complete history at 22/28/36px row heights, and ends at the real
HEAD node. The macOS Dev app was rebuilt with `corepack pnpm app:build:dev`; its ad-hoc signature
passed `codesign --verify --deep --strict`. Notarization was skipped because no Apple signing
credentials were configured. The bundle was relaunched from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` (PID 98890). File-list path line
height follows the selected UI font with a 1px optical lift; semantic theme colors are preserved.
The app is ready for visual acceptance.

## Graph polish geometry and restart follow-up — 2026-12-16

Fetched `origin/main` at `cbec3cf9`; it is already an ancestor of
`delivery/gitgt-graph-polish` (`3be7cd7`), so no rebase replay was needed. No remote branch was
updated. The local branch remains separate from its stale `origin/delivery/gitgt-graph-polish`
tracking ref.

Reviewed the final [aligned-shoulders fixture](git-graph-review/aligned-shoulders.html) and SVG.
The geometry regression now covers safe isolated lane compaction with straight center spans and
short rounded shoulders, while preserving curves where nearby paths, node crossings, fan-out, or
incoming corridors make the straight route unsafe. It checks both date directions, 22/28/36px row
heights, lane order and spacing, adjacent joins, page boundaries, and avoidance. The detail request
regression also confirms that a SHA can load its details before the graph snapshot arrives, then
refresh its reference labels when the snapshot is available.

The complete sequential `rtk proxy corepack pnpm verify` passed after that detail-loading fix:
575 frontend tests, 50 script tests, and 247 Rust tests passed; five environment-dependent Rust
acceptance cases were ignored. Desktop and website builds and configured budgets passed. The macOS
Dev bundle was rebuilt at 8.97 MiB and its ad-hoc signature verified. GitGT Dev was restarted from
`src-tauri/target/development/release/bundle/macos/GitGT Dev.app` and confirmed open on the local
`delivery/gitgt-graph-polish` history page. This is a macOS source-Dev launch and graph smoke check;
Windows GUI and installed-package acceptance were not run.

The macOS interaction smoke searched for a known SHA: one click selected it while keeping the query,
and a double-click cleared the query and selected the same commit in full history. A read-only look at
an already-open multi-branch history showed continuous colored lanes through a real merge; GitGT Dev
was then returned to the delivery branch. This did not manually traverse every Git dialog.

The same Rust gate covers the worktree safety contract: deletion and stale-registration cleanup
refuse an open view or logical tab from any window, a removal reservation blocks new views/tabs until
the Git operation finishes, and force cannot bypass main, locked, stale or open-worktree checks.

## Real-history fan-in straightness follow-up — 2026-12-17

The `03ea4999` and `50a0cd18` real-history viewports were revisited against the aligned-shoulders
HTML/SVG fixture. Safe fan-in paths now use a shared 0.5 CSS px shoulder, leaving a longer straight
middle segment and more even-looking spacing. Existing lane order, parent arrivals and obstacle
clearance rules are unchanged; paths still curve when a straight route would cross another lane or
node.

`gitGraphGeometry.test.ts` passed 19/19. After rebasing against the fetched `origin/main` at
`cbec3cf`, the complete sequential `rtk proxy pnpm verify` passed: Prettier, i18n (5 catalogs,
8 languages, 1,171 source entries), TypeScript, 109 frontend suites / 577 tests, 50 script tests,
runtime contracts, Rust format/check, and 241 of 247 Rust tests; 6 Rust tests were ignored.
Desktop and website builds and budgets passed. Desktop initial JS/CSS gzip measured 39,901 /
39,936 bytes and total JS/CSS 468,409 / 524,288 bytes; website JS/CSS gzip measured 45,356 /
49,152 bytes and screenshots 484,630 / 1,048,576 bytes. The separate `pnpm check:unused` gate
also passed with no findings.

The macOS Dev bundle was rebuilt at 8.97 MiB and passed `codesign --verify --deep --strict`.
Notarization was skipped because Apple signing credentials are not configured. GitGT Dev was
restarted and visually checked at both exact commits in the `ds-web` full-history viewport; the
straightened fan-in segments and lane spacing are visible in both. The app is left open on
`50a0cd18` (viewport 30400–30600) for acceptance.

## Updater resource cleanup and Apple Silicon Dev restart — 2026-12-18

Audited the installed Tauri updater 2.14.1 implementation. macOS installs the signed update by
staging/replacing the `.app` and removes the staged old bundle after success; it keeps a recovery
copy only if rollback also fails. The downloaded archive is held in the webview's native resource,
not Downloads. Tauri closes the downloaded-byte resource after install; GitGT also releases the
remaining update resource. Download failure/retry and webview disposal release both resources.
Windows keeps the extracted installer under the exact `GitGT-<version>-updater-<random>` temp
prefix. GitGT removes only matching, non-symlink directories older than 15 minutes on startup;
recent/locked entries are left for a later launch. This is deferred disk cleanup for the installer,
not a retained in-memory package. The focused updater and graph suites passed 62/62, and the native
Windows temp-cleanup unit tests passed 3/3.

The sequential source gate passed after these changes: 114 frontend suites / 620 tests, 50 script
tests, 254 Rust tests passed with 6 existing environment-dependent cases ignored, plus formatting,
i18n, TypeScript, Rust check, desktop and website builds and configured budgets. Production desktop
initial JS/CSS gzip measured 40,779 / 40,960 bytes and total runtime 499,622 / 524,288 bytes;
website JS/CSS gzip measured 45,605 / 49,152 bytes and screenshots 484,630 / 1,048,576 bytes.

After removing only generated `dist/`, `site-dist/`, `site/.generated/` and the superseded Dev
bundle, `rtk proxy corepack pnpm app:build:dev -- --bundles app` rebuilt a 9.11-MiB arm64 app.
`codesign --verify --deep --strict --verbose=2` passed. On macOS 15.7.9 / arm64 / 16 GiB RAM,
the relaunched process had 31.3 MiB physical footprint (32.5 MiB peak) at a two-minute idle sample;
the native RSS was 79,264 KiB. The matching WebKit GPU, Web Content and Networking XPC processes
had a raw RSS sum of 160.8 MiB; this can double-count shared mappings and is not a unique physical
memory total. This short sample is not a frame-time or long-term leak benchmark.

Dev uses a separate identity and reports `updatesReady=false`, so it cannot perform a real signed
feed download or two-version install. The production updater is verified here by source audit,
regression tests and compilation; signed install/rollback still needs a production-signed target
package. The audit also found an open multi-window gap: each webview owns a separate updater
controller/resource and five-minute cooldown, so multiple windows can check/download the same
update; installation only waits for the initiating window's saves and Git work. The single-window
flow is covered, but app-wide deduplication and an all-window install-idle barrier are not yet
established. No commit or push was made.

## Commit-graph alignment and short curves — 2026-12-22

The accepted geometry uses a shared row-boundary-to-commit-center interval for confirmed incoming
and compaction groups. Short shoulders and straight spans are the default. A contiguous group with
a single incoming path, equal displacement, clear corridors and sufficient computed centerline
spacing may share a cubic within the same interval. Surviving lanes retain their order and colors;
new outer parents use the remaining capacity. The current [graph specification](git-graph.md)
records the decision order, control parameters and spacing bound.

The focused graph layout, geometry, history view and navigation suites passed 96/96.
`pnpm typecheck` passed. Read-only date-order replay of two real reference histories (30,740 and
9,332 rows), in both date directions and all three supported row heights, compared the final short
curve change with the preceding accepted geometry. Only 39 rows used the new uniform-group curve
profile (26 and 13 respectively), with identical remaining path geometry and logical layout.
The nine previously requested alignment cases also remained identical.

The source macOS Dev bundle rebuilt successfully (9.19 MiB), including the frontend asset budget
check, and was relaunched. The user accepted the result. The full sequential release gate and
other target platform GUI acceptance were outside this focused check.

Before committing, `pnpm check` passed (116 frontend suites / 694 tests, 50 script tests,
formatting, i18n, TypeScript and runtime contracts). Rust formatting also passed.

## v0.1.20 macOS demo and UI review

The optimized macOS build ran under an isolated bundle identifier with four fictional repositories and
a local Codex protocol fixture. Checked light and dark history, filter lock/unlock, staged and unstaged
diffs, automatic commit suggestions, Tab acceptance, draft retention across projects and a real Git merge
conflict. Verified local Agent discovery and connection testing, pre-commit review, follow-up chat, quote
preview, search controls, expanded conversation, history summary, and the Actions prompt and cancellation.
Captured eight complete windows for the website and READMEs. This run used simulated model output.
