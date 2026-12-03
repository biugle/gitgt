---
name: gitgt-ui-copy
description: Review and simplify GitGT UI wording when the user requests copy review, fewer hints, 优化文案 or 精简文案. Preserve actions, state, recovery, risk, accessibility and synchronized translations.
---

# GitGT UI copy

This full pass requires a user request or acceptance of an offer. Normal wording changes follow
the root design rules without scanning unrelated screens. Read root `AGENTS.md`, the owning
`DESIGN.md` and `docs/settings.md`; resolve these paths from the repository root.

Review only the named surface or current task's visible copy: actions, labels, placeholders,
empty states, dialogs, errors, tooltips and accessible names. Include a backend message only when
it reaches the UI. Documentation, logs and unrelated existing text are outside this pass.

For each string, decide what the user needs to do, understand, decide or recover from:

- Keep action names, necessary state, disabled reasons, error causes, recovery, warnings and
  destructive consequences. Keep accessible action names and full-value tooltips.
- Remove duplicated headings, obvious control descriptions, decorative text and filler.
- Merge repeated descriptions into one useful message; use direct verbs and standard Git terms.
- If removal creates ambiguity, inspect grouping and labels before adding another explanation.
  Do not put every deleted description into a tooltip.

Shell/website keys are readable Chinese semantic keys. Keep the shared locale registry and all
registered catalogs/placeholders synchronized. Git catalogs retain their migrated key contracts
and lazy per-locale loading. Never rename IPC or JSON preference fields while editing a label.
Do not delete keys until all uses are gone; do not hardcode replacement UI text.

In review mode, report proposed changes. In an authorized edit mode, apply the smallest changes
and appropriate locale checks. Report a compact before/after mapping and the risk/recovery text
preserved. UI review does not authorize version changes, commits, publication or a functional redesign.

Adapted from Tide's `polish-ui-copy` workflow at snapshot
`4a176088a498da05714e81bd75831644765f9a68`; source attribution is in root `NOTICE.md` and `LICENSE`.
