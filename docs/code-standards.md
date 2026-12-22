# Code standards

GitGT is a foundation to replace and extend, not a catalogue of unrelated product features. Keep the
smallest coherent implementation that fulfills the requested behavior.

## Ownership and readability

- One module owns one responsibility. Separate views, preference normalization, native boundaries,
  downloads, release metadata and lifecycle management. Keep public interfaces small.
- Prefer direct code, descriptive names and early returns. Extract a shared abstraction only when real
  callers share a contract; avoid speculative frameworks, duplicate defaults and generic managers.
- Keep functions readable and failures actionable. Never swallow persistence, import, update or release
  errors; optional first-paint caches may fail without blocking authoritative settings.
- Remove unused code, imports, obsolete assets and abandoned generated files with a change. Avoid
  commented-out implementations, accidental empty directories, broad `any`, unsafe casts and ignored
  type errors. Explain a necessary exception beside its owner.
- Prettier owns TypeScript/JavaScript/CSS/HTML/JSON/Markdown/YAML formatting. Rust uses rustfmt.
  `pnpm format:check` and `cargo fmt --check` run before committing or publishing. Do not weaken checks.
  `.gitattributes` keeps text checkouts at LF on every OS, including Windows with autocrlf enabled;
  packaged icons, screenshots and fonts retain binary attributes.

## Configuration and localization

- Product identity/version/window/update/budgets/appearance choices belong to `app.config.json`; website
  assets/domain belong to `site/site.config.json`. Runtime versions and links use those sources or actual
  release assets, never copied literals. Stable protocol identifiers and documented design tokens may be
  constants; do not turn every internal detail into an option.
- Use Chinese semantic i18n keys: `t('欢迎使用', { name })`. Keys describe intent and remain stable when copy
  changes. Update every registered language together; keep placeholder names identical. Put new
  catalogs behind the shared locale registry. `pnpm check:i18n` checks all registered app, feature,
  workspace-scan, repository and website catalogs for key/placeholder parity, blank or draft copy, and
  obvious untranslated English sentences; it is part of `pnpm check` and the release source gate.
- First-use defaults read the user's system language, OS and color scheme. Match supported regional
  languages, preserve manual choices, and never save an implicit website language as a manual override.
- JSON preference names and IPC commands are stable machine contracts. Do not translate them when
  changing a UI label. Normalize known fields independently; preserve future fields and versions.
- Escape external strings before HTML rendering. A settings file, URL response or release body is data.
  It must never contain executable rendering logic or run as remote JavaScript.

## Resource and platform discipline

- Use the OS WebView, system/local fonts and authored SVG icons. Check configured budgets before adding
  runtime packages; explain and confirm an exception with the developer.
- Allocate bounded input buffers, serialize persistence and write atomically. Dispose native/web
  listeners and pending work. Use timeouts and cancellation for explicit requests, never idle polling.
- Keep the website's screenshots, display effects, tooling, docs and download archives out of the desktop
  package. Measure release artifacts and state exactly which processes a memory measurement includes.
- Respect platform window conventions. Prefer official Tauri primitives and minimal capabilities; a
  native file picker can expose only the file the user selects, not arbitrary application filesystem APIs.
- Every icon-only button needs an accessible action name and a hover/focus tooltip; ellipsized text
  must expose its complete value through the shared tooltip layer, including modal and disabled targets.
- Dropdown and filter triggers must stay within a bounded width. Truncate long selected values on one
  line and show the complete value with the shared tooltip. Keep full option labels readable in the
  opened menu, and scroll long option lists within the viewport instead of expanding parent layout.
- UI actions use pointer, text editing uses text, disabled actions use not-allowed, image inspection uses
  zoom-in, and split controls use resize cursors. Preserve focus, alignment, contrast and reduced motion.
- Error details ignore backdrop and Escape dismissal and keep both the header X and footer Close button.
  Git Actions editing and Edit message dialogs must ignore backdrop and Escape dismissal; keep their
  explicit X/Close controls available and let any nested confirmation handle Escape on its own.
- Reuse the shared select control for shell and website dropdowns; keep native value/form/change behavior,
  keyboard choice/cancel, disabled state and focus restoration. Dispose its listeners with its page.

## Commit messages

Use a Conventional Commit subject with a required type prefix and an optional concise scope:
`<type>(<scope>): <summary>`. Keep the type and scope lowercase, use a short verb-led summary without
terminal punctuation, and keep one coherent behavior or documentation change in each commit. The
summary may be English or Chinese. Use `feat` for user-visible capability, `fix` for a defect, `perf`
for a measured or structurally clear efficiency improvement, `refactor` for behavior-preserving code
structure, `docs` for documentation, `test` for tests, `build` for build tooling, `ci` for automation,
`chore` for maintenance/release preparation, and `revert` for a reversal. Examples:

```text
feat(git-graph): keep merge lanes tied to parent SHA
fix(i18n): reject missing translated catalog entries
perf(history): bound resident graph geometry
docs(release): describe the 0.1.10 workflow
```

For incompatible contracts, mark the subject with `!` and explain the migration in the body using
`BREAKING CHANGE:`. Do not add a local/global commit hook or a commit-lint dependency as a side effect;
the repository's release scripts and source gates remain the delivery controls.

## Tests and delivery

Project AI workflows share the root policy and owning domain documents. Author skills in
`.skillshare/skills/` and synchronize their checked-in Codex copies; see [AI workflow](ai-workflow.md).
Full UI review is opt-in and uses GitGT's design system plus the Apple Design Skill and Impeccable
references. Present a scoped, prioritized plan and wait for the user's selection before broad polish;
perform exact, explicitly requested fixes directly. During an authorized Knip pass, clean findings
autonomously only when real call sites, native registrations and compatibility contracts show they are
unused and behavior can be preserved. Ask only when that evidence is ambiguous; never add blanket ignores
or remove stable contracts to satisfy a report.
AI consistency/unused-code checks stay outside Actions and the CI-used source gate.

- Test user behavior, malformed inputs, schema compatibility, limits, races and release integrity. Avoid
  tests that simply restate the implementation. Keep type, formatting, runtime budget and script gates.
- Run checks in sequence. User-requested `pnpm verify` covers the complete source gate and both frontend
  builds; OS GUI acceptance and real signed two-version upgrades are separate validation.
- Update the owning docs and `changes/unreleased.md` with behavior changes. Before release, require real
  notes; `pnpm release:prepare` backfills an empty fragment from the actual reachable commit range.
- Pull with rebase before starting repository work and again before committing. Recheck the remote
  before pushing, preserve others' changes, and avoid unnecessary merge commits or force shared history.
- Keep small fixes local to their owning domain. For broad or cross-domain work, map affected behavior
  and regression scope for user confirmation unless that scope is already authorized. Reuse shared
  implementations when callers share a contract instead of maintaining drifting copies.
- After fixing a reported issue, inspect sibling entry points and related states that share its user
  contract. Generalize the invariant, route equivalent actions through shared behavior, and cover the
  representative variants so the fix does not stop at the first screen or operation.
- Convert each fixed bug into a regression property that checks its invariant across representative
  inputs and states. Test visible behavior rather than mirroring implementation details.
- Review memory/resource ownership and control flow explicitly: timers, listeners, subscriptions,
  asynchronous tasks, subprocesses and pipe readers, cancellation, disposal, retained collections,
  data/output bounds, races, failure handling, stale-state invalidation and recovery. Add a regression
  property for each fixed defect.
- Separate test execution from release packaging. Tests own disposable Git configuration and temporary
  directories. Release verification uses read-only runners pinned to the same immutable tag commit as
  packaging; packaging uses fresh workspaces and its own cache, with only release-owned metadata and
  signing credentials. Never run local acceptance cleanup, test commands or fixtures in packaging.
- Use the local acceptance and verification lifecycle commands in [development](development.md).
  Clean before/after acceptance and before commit/push, including the verified Dev installation,
  generated packages and disposable scripts/captures. Preserve user data, the production app, licenses,
  required source records and compiler caches; remove obsolete tracked scripts only after checking callers.
- Keep `docs/spec.md` as the concise current feature/behavior overview for new developers and AI tools;
  update it and the owning domain document when a feature or contract changes, without private data.
- Published version tags are immutable. Build every target before publishing one signed update manifest;
  preserve concurrent history changes and use non-forced archival. Never claim unrun CI/OS checks passed.
- Do not commit, tag, push, publish, install global hooks or add external integrations without the user's
  authorization. Credentials stay in CI secrets; only public metadata belongs in the product configuration.
