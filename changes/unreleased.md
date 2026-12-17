# Unreleased

- Actions now preserve a custom order, support per-action title colors, and include project and global environment variables. Project values override global values when scripts run.
- Configuration import/export includes Actions scripts and environment values. Environment values can be restored across platforms; scripts remain limited to matching operating systems. Project settings are shared by linked worktrees and projects with the same directory name, including projects added after an import.
- The output switch opens a compact live result dialog when enabled. External Actions menus run directly after confirmation, while running from the editor keeps it open. Every completed run also shows a short green success, red failure, or yellow stopped notice in the top message area, regardless of the output switch.
- The result dialog remains open until explicitly closed after execution finishes. Its log can be copied with one click or selected and copied as text. The output switch is saved immediately and included in cross-platform configuration import/export.
