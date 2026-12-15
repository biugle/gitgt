# Unreleased

- Restore the most recently used open repository at startup. After Pull and other branch-changing operations, locate the refreshed HEAD; repositories without a saved order open history oldest-first at the current HEAD.
- Search for repositories from the tab menu, project title, Git footer and File menu. Use keyboard navigation, group submenus, directory scanning, and import-only or import-and-open flows.
- Improve project groups with safe deletion choices, a compact closeable picker and moves merged against the latest workspace state.
- Improve branch and history navigation with stable Git branch order, keyboard controls and precise commit/reference jumps across filters and date orders; keep Related filters when the target remote branch is already visible.
- Preserve typed capitalization for repository, group, worktree, branch, tag, remote and Git-flow names.
- Add timestamps to Blame hover details, compact the project title, keep one clickable Git footer path, and expose complete long status text on hover.
- Respect automatic update download preferences at startup and after manual update checks.
- Update the native JSON parser to a patched release so crafted input cannot trigger known deserialization failures.
