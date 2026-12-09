---
name: gitgt-ui-review
description: Review or polish a named GitGT desktop or website surface when the user explicitly requests UI review, visual refinement, layout, accessibility or design consistency. Review reports findings; polish edits only the agreed UI scope.
---

# GitGT UI review

Use after the user accepts an offered UI pass or explicitly requests one. Ordinary feature work follows
the existing design rules without starting this pass. Read root `AGENTS.md`, `PRODUCT.md`, and the
owning `DESIGN.md` (root for desktop, `site/DESIGN.md` for website). Resolve project paths from the
repository root, even when using a synchronized copy of this skill.

## Choose the requested mode

- **Review / audit / critique:** inspect the named surface and report evidence and proposed fixes.
  Do not edit product code merely because the review found something.
- **Polish / optimize UI:** implement the agreed presentation changes. Preserve Git operations,
  settings contracts, save behavior, filters, data limits and destructive confirmations. Report
  functional defects separately unless the user also authorized their repair.

Use the target supplied by the user. Otherwise use the current task's UI diff, including staged and
new files; ask for a target if there is no meaningful UI scope. Do not broaden into a whole-product
redesign. Read [the adapted design lens](references/design-lens.md) for hierarchy, layout and finish.
Read [copy review](../gitgt-ui-copy/SKILL.md) when wording is part of the request.

For a full review, combine GitGT's product/design contract with two complementary references:

- Use the pinned Apple Design Skill only for relevant Human Interface Guidelines, accessibility,
  keyboard/pointer behavior and platform conventions. Read a small set of applicable pages and cite
  their file/heading. Apply macOS-specific guidance to macOS; translate only genuinely shared principles
  to Tauri/WebView and do not impose Mac controls on Windows.
- Use GitGT's adapted Impeccable design lens for information hierarchy, spacing, typography, contrast,
  responsive constraints, interaction feedback and finish. Do not import its web defaults or make it
  a new product identity.

Reconcile every recommendation with GitGT's existing `PRODUCT.md`, `DESIGN.md`, tokens and neighboring
controls. A full review is read-only: provide a scoped, evidence-backed, prioritized plan with affected
tasks and risks, then wait for the user's selection before broad polish. Implement narrow fixes the user
has named directly. Do not install upstream engines, hooks, live overlays, catalogs or telemetry.

## Evidence and priorities

Inspect shared components, tokens and neighboring surfaces before judging a local implementation.
Source review can establish ownership and likely defects; screenshots establish only visible states.
Use the actual rendered surface when the requested review includes visual acceptance. Desktop
acceptance uses GitGT Dev and isolated Demo repositories; browser mocks cannot prove native Git actions.

Consider light/dark, normal/narrow/wide layouts, long translations, empty/loading/error/disabled states,
keyboard focus, tooltip names, text selection and reduced motion as applicable to the target.
Do not change platform control sizes, palettes, fonts or navigation to match a generic web aesthetic.

Rank findings by user impact: blocked action/data loss; difficult or misleading interaction;
local inconsistency; optional refinement. For each finding give a location, evidence, affected task
and smallest fix. Separate observed defects from questions requiring rendered evidence. Avoid a
decorative numeric score or declaring an unobserved state passed.

## Finish

For edits, run checks appropriate to the touched UI and its catalogs. Perform requested rendered
acceptance in the available target environment and report its exact scope. A source-only pass is not
GUI acceptance. Update the owning design/behavior document when the contract changes and both
unreleased summaries when relevant. Remove temporary captures and fixtures before delivery.

This adapted skill contains no upstream engine, hooks, live overlay, telemetry or remote catalog.
Its references, pinned snapshots and licenses are recorded in [SOURCES.md](SOURCES.md).
