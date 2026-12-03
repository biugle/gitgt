# GitGT design lens

Adapted and substantially rewritten for GitGT on 2026-12-03 from Paul Bakaus's Impeccable
`reference/layout.md`, `reference/polish.md` and `reference/critique-rubric.md`.
Copyright 2025 Paul Bakaus. Licensed under Apache-2.0; see [the retained license](../LICENSE).

GitGT's root and website design records are authoritative. Use this lens to notice inconsistencies,
not to select a new visual identity or add capabilities.

## Hierarchy and task

Identify the user's current task, the data needed for it, and the primary action. Check whether
layout and emphasis make those relationships visible. Group related controls by proximity before
adding cards, subtitles or dividers. Dense Git tables and graph controls should retain recognizable
structure and stable dimensions across refreshes.

Review the same task from an experienced Git user's perspective and from keyboard-only navigation.
Check discoverability, selection, focus, status and recovery. Standard Git terminology is useful
domain vocabulary; do not replace it with vague friendly wording.

## Layout and typography

Compare rows, forms, menus and dialogs with shared components and the owning design record.
Distinguish a missing shared token, a duplicate custom control and a local alignment defect.
Fix at the narrowest owner that serves the actual callers. Same-role controls share tracks, spacing,
type and truncation behavior; similar-looking controls with different jobs need not be identical.

Check long branches, paths, commit subjects and translated actions inside existing bounded columns.
Preserve full-value tooltips and selectable content. Narrow desktop layouts use bounded scrolling;
the website also reflows for phones. Visual order and focus order should agree.

## Color and states

Use the existing semantic palette properties and maintain Git status/diff/conflict meanings.
Check normal, hover, selected, focused, disabled and error foreground/background pairs in light and
dark themes. Color alone must not be the only description of status or an action.
Keep icons within the current vocabulary and align them optically after inspecting the rendering.

## Finish and restraint

Polish preserves the current product concept, content and behavior. Do not hide a redesign in a
spacing pass. Desktop ordinary surfaces stay flat; overlay depth belongs to transient surfaces.
Do not add fonts, gradients, blur, illustrations, animations or dependencies to demonstrate polish.
Respect native editing, control navigation and reduced motion.

Check loading, empty, unavailable and recovery paths where they exist. Keep warnings and destructive
consequences even when they occupy more space than ordinary labels. Do not move deleted filler into
tooltips. An automated scan is defect evidence, not proof of visual quality or native acceptance.
