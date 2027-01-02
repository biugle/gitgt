# GitGT — development rules

Follow the user's RTK command policy: prefix shell commands with `rtk`; use `rtk proxy` when no specialized adapter exists. RTK's official source is [rtk-ai/rtk](https://github.com/rtk-ai/rtk). If RTK is unavailable, follow the user's explicit fallback for that task; do not block work on an optional command wrapper.
Read [architecture](docs/architecture.md) first and only the touched domain: UI → [DESIGN.md](DESIGN.md), Git → [Git behavior](docs/git.md), resources → [performance](docs/performance.md), release → [releases](docs/releases.md), website → [website](docs/website.md), settings → [settings](docs/settings.md), AI Agent → [AI specification](docs/ai.md). All changes follow [code standards](docs/code-standards.md).

## Shared AI workflows

Read [AI workflow](docs/ai-workflow.md) when using or maintaining project skills. Edit skills only in
`.skillshare/skills/`; `.agents/skills/` is the checked-in Codex copy. Skillshare synchronizes local
Claude/Cursor copies. Every agent uses this policy and the same owning documents; skills do not grant
extra scope or override product contracts.

- Ordinary work follows the existing UI/code standards. A full UI review/copy polish is opt-in:
  offer the named surface when the user shows release intent or asks about UI quality, and run
  [UI review](.skillshare/skills/gitgt-ui-review/SKILL.md) or
  [copy review](.skillshare/skills/gitgt-ui-copy/SKILL.md) only after acceptance. Preserve an accepted
  or declined decision in the session; the optional pass does not block technical release readiness.
- A requested full UI review combines GitGT's product/design rules with the pinned Apple Design Skill
  and Impeccable references. Report a scoped, evidence-backed, prioritized improvement plan first;
  wait for the user's choice before broad polish. An explicitly named small UI fix remains directly
  authorized. Keep platform guidance appropriate to each OS and do not install external engines, hooks
  or telemetry.
- Explicit verification → [verify](.skillshare/skills/gitgt-verify/SKILL.md); explicit release preflight →
  [release check](.skillshare/skills/gitgt-release-check/SKILL.md); explicit release →
  [release](.skillshare/skills/gitgt-release/SKILL.md). Future release intent alone starts no checks,
  version changes, commits or publication.
- Code simplification → [code cleanup](.skillshare/skills/gitgt-code-cleanup/SKILL.md). During an
  authorized Knip pass, autonomously verify and remove findings that are clearly unused and safe; ask
  only when behavior, compatibility or ownership cannot be determined. Never add blanket ignores or
  delete contracts to make a report green.
- Skill consistency and Knip run locally on explicit requests or within an explicitly requested
  local release flow. Keep them out of Actions and the CI-used `pnpm check`/`pnpm verify` commands.

## Product and delivery rules

- Keep the native platform shell independent of the Git rendering domain. Load Git on demand, cancel abandoned reads, bound graph/diff/process data and release inactive views. No idle polling outside the explicitly enabled active-project refresh schedule, bundled browser, hidden WebView, or bundled AI runtime/service, remote fonts or production telemetry. The optional single-file editor loads only when an editable worktree file or a supported configuration file is opened. Enabling it only exposes entry points. The opt-in AI integration uses user-installed Agent CLIs and follows [its specification](docs/ai.md) for per-worktree isolation, task permissions, token limits, lazy loading and process cleanup. Development error reports may use an explicitly configured `VITE_ERROR_BEACON`; production builds must never send them.
- Product identity, version, window, update feed and budgets belong to `app.config.json`; preferences have one schema/default source. Preserve future preference fields and default missing fields independently. Ask before exceeding approved budgets.
- Shell i18n uses readable Chinese semantic keys and synchronized catalogs/placeholders. Preserve stable migrated Git IPC and JSON contracts. Translate at UI boundaries, escape external content and never execute remote rendering code.
- Custom native calls go through typed API modules. Shell owns official Tauri window/updater integrations. Grant minimum capabilities, validate repository/ref/path inputs, pass command arguments as data and never expose arbitrary shell/filesystem access.
- Treat a paused Git operation as repository state, not a blanket lock. Enable unrelated commands,
  browsing and editable options according to their actual inputs and effects; share the same policy
  across toolbar, native menu, context menu and backend. Keep real write serialization and Git's own
  preconditions. Explicit Stash follows Git semantics, including clearing operation markers. After
  success, failure, partial progress or explicit Refresh, reconcile worktree, index, refs and active
  operation from Git; external resolution/staging/continuation must reach the same usable next state.
- Existing commits skip project hooks by default while being edited, replayed or integrated. Amend,
  Edit message/reword, interactive rebase/edit/squash, Merge/Pull, Cherry-pick, Revert, Git-flow finish
  and Continue/Skip that resume replay use the shared one-invocation empty `core.hooksPath` policy. Do not persist
  that override or silently re-enable hooks when a conflict resumes. Keep an existing Bypass control
  checked by default for continuation, allow an explicit opt-out and honor it for that invocation.
  Ordinary new commits run configured hooks
  unless the user selects Bypass; Push keeps its own hook/retry contract. Bypassing hooks never bypasses
  conflicts, signatures, leases or destructive-action confirmation.
- Give conflict text its own bounded preview limits above the ordinary diff defaults. Show the complete file within those limits with collapsible context; use danger text when a safe preview is unavailable. Keep binary, path and write validation in force.
- Native writes are bounded and serialized; settings persistence is atomic. Recheck actual Git status after mutations. Destructive discard/reset/worktree deletion requires a clear confirmation and cannot silently add force flags.
- Tab close releases the view and keeps the worktree; worktree deletion is a separate confirmed action. After confirmed removal succeeds, clear matching tabs in every window. Refuse main, locked or stale worktrees and open nested projects with recovery information.
- Reuse the shared settings and Git control components for equivalent interactions, including dropdown, selection, disclosure, tooltip, and modal behavior. Extend the shared component when a new common capability is needed.
- Keep progress, cancellation controls and transient messages in the upper-left title area of the
  surface that owns the action. Workspace actions such as ZIP export use the application title bar.
  Independent dialogs such as Actions, Git settings and commit recovery show their own feedback in
  their headers. Avoid duplicate messages in the shell, content, footers or centered overlays.
  Preserve confirmations, detailed logs and local state such as search loading where users need them.
- All clickable controls use cursor: pointer; selectable text and editable fields use cursor: text. Search fields do not include decorative magnifying-glass icons. Omit unsolicited settings descriptions. Do not register application shortcuts; retain native text editing, standard control keyboard navigation and selection modifiers.
- Keep Select All, Cut, Copy and Paste together in custom text menus. One Paste gesture must
  insert plain text once in the requesting editor. On macOS use the focused window's native
  `paste:` action and the same paste event as ⌘V. Never call or fall back to Web Clipboard
  reads there: WebKit can show a second “Paste” prompt. Cover the file editor and every manual
  comparison pane, including read-only, failed paste and multi-cursor behavior.
- Preserve the existing layout for scoped fixes and express defaults through existing editable
  controls. Do not replace a checkbox with unsolicited policy notices, add explanatory rows or add
  extra interactions when the user can already make the choice in place.
- Match platform chrome, system language/theme, pointer/text/disabled cursors, keyboard focus and reduced motion. UI copy must explain actions, necessary state, errors, recovery and destructive consequences without repeating layout.
- Every icon-only button must have an accessible action name and a hover/focus tooltip. Every ellipsized text must expose its complete text in a tooltip. Use the shared tooltip layer, including disabled controls and modal surfaces.
- Keep website images, downloads, documentation and developer tooling outside the desktop bundle. Website screenshot motion runs only for visible/unattended configured images and pauses on interaction, hidden/offscreen state and reduced motion.
- Run appropriate checks sequentially; `pnpm verify` is the complete source gate. Do not run Rust and TypeScript gates simultaneously. OS GUI, installer and signed two-version upgrade acceptance require their actual target environments; never call unrun checks passed.
- Update the owning behavior document and [changes/unreleased.md](changes/unreleased.md). Preserve necessary licenses and source records, remove unused scaffold/examples and temporary output before delivery.
- Commit, push, tag, publish and install global tools/hooks only when requested. Never store signing secrets in the project. Repository automation is opt-in and remains in `templates/github/` until selected for activation.
- Pull with rebase before starting work and again before committing; preserve concurrent contributions and avoid unnecessary merge commits. Pull with rebase again immediately before pushing. After each pull, review incoming changes against the local diff for overlaps, conflicts and behavior regressions; resolve them and rerun affected regression checks before proceeding. Recheck remote main before pushing; never force-push shared history or move published tags.
- Keep small changes local to their owning component/domain. Before a broad or cross-domain change, identify affected behavior and regression scope, then confirm that scope with the user unless the user has already authorized it. Reuse shared behavior when multiple callers have the same contract; avoid one-off copies that can drift.
- Favor flexible, composable engineering: keep modules cohesive and interfaces small, keep domains loosely coupled, and derive decisions from typed state and target data. Encode genuine product rules once in an owned policy instead of scattering literals, action-name switches or per-entrypoint exceptions. Avoid speculative abstractions; new callers should reuse established behavior without coupling unrelated domains.
- After fixing a reported issue, inspect sibling entry points and related states that share its user contract. Generalize the invariant, use shared behavior for equivalent actions, and cover representative variants so the fix does not stop at the first screen or operation.
- For Git history navigation, use one cancellable locator and one ordered filter-candidate policy for commit, reference and HEAD jumps. Probe from current filters outward, preserve unrelated choices and explicitly selected scope, and apply only a candidate whose lookup returns the exact target SHA. If no candidate finds it, leave filters unchanged; do not add entrypoint-specific jump or filter fallback paths.
- Turn every fixed bug into a regression property that captures the invariant across representative inputs and states. Prefer property-based coverage over a single example assertion; keep the test focused on observable behavior rather than implementation details.
- Code reviews explicitly inspect memory/resource lifetimes and processing logic: listeners, timers,
  tasks, subprocess pipes, cancellation/disposal, retained caches/collections, bounds, races, error paths,
  state invalidation and recovery. Add focused regression properties for defects found and fixed.
- On Windows, each AI coding session should check the [open Agent detection issue](docs/windows-performance-checklist.md#agent-detection)
  until a fix is verified on a Windows machine. Record the result without blocking unrelated work.
- Windows performance investigations follow [the reusable checklist](docs/windows-performance-checklist.md):
  separate Git/IPC/UI paint/automation capture and host-load measurements, count the WebView2 process tree,
  use source Dev, and keep mutating Git performance tests in disposable repositories. Do not claim Mac parity
  or frame latency from click-call/screenshot timing alone.
- Separate local development, tests and formal release. Verification runs on the resolved immutable tag SHA in read-only runners without signing secrets or release artifacts. Packaging starts from a fresh tagged checkout and its own cache, consumes only release-owned metadata and never runs test/local cleanup commands or inherits fixture, Dev or test Git configuration. Keep all verification gates ahead of signing/publication.
- Use `pnpm app:acceptance` (optimized Dev), `pnpm app:dev` (source Dev), or `pnpm site:acceptance` for local sessions. Run `pnpm clean:local` before manual acceptance builds/restarts, after acceptance and immediately before commit/push; use `pnpm verify:local` for the complete local pre-commit gate. These lifecycle commands clean before work and after exit/failure, including generated scripts/captures in `.local-acceptance/`, native bundles/installers, site/desktop outputs and verified installed GitGT Dev packages. Quit Dev normally before removing it. Preserve production installations, user data, source, licenses and useful compiler caches. Put temporary diagnostic scripts and disposable output in the owned scratch directory; remove obsolete tracked scripts/documents only after checking callers and record value.
- For every feature or behavior change, update [the project specification](docs/spec.md), the owning domain documents, both READMEs and the product website together. Keep the eight website languages consistent. Before release, compare these descriptions, defaults and limitations against the implementation and both release notes. Correct omissions and stale claims before tagging.
- Whenever a feature is added, changed or removed, update the [video storyboard and bilingual script](docs/video-storyboard.md) in the same change. Keep the affected shots, on-screen steps, Chinese and English narration, and timing in sync across all applicable cuts. Remove obsolete footage instructions and references.
- Prefer `rg` and focused reads. Do not edit the supplied reference source checkouts as a side effect of GitGT work.
