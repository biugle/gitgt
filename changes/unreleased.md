# Unreleased

- Persist caught software operation errors across the shell, settings, Git and task flows in the local error log; keep Git command history and its normal output separate.
- Restore remembered group tabs, keep deleted-on-disk tabs selectable, and clear workspace references after successful Worktree removal, including tabs that were open at confirmation.
- Improve group management and deletion confirmation, add Copy project name, skip confirmation for All Branches Enter checkout, and locate HEAD when reselecting the current local branch.
- Tighten group/project selection and deletion dialog alignment, add emphasized scrollable group tooltips, soften history tracking-tag borders, outline Force push, accept the complete native menu label set, and keep recoverable warnings out of `error.log`.
- Keep Related branch history resilient to deleted upstream refs so one stale tracking config cannot abort the full history query or hide HEAD.
- Make group count tags pointer-ready, reuse a compact text-only confirmation for local folder deletion, fill the branch Delete action when Force delete is enabled, and make keyboard-opened repository/branch menus close on Left or Right while preserving Up/Down navigation.
- Redact all error-log write paths consistently and right-align group deletion count tags; Left-opened context menus focus the first enabled action.
- Give group deletion rows slightly more breathing room, place batch-deletion paths below project names, and center file-list status marks and icons while keeping path line height responsive to interface font size with a 1px optical lift.
- Keep the uncommitted graph route on the reserved current-HEAD lane when date-order history places that HEAD beyond the initial page.

- Add a tooltip-labeled history graph footer button before Load more to request the last matching history page directly and scroll to its end without loading intermediate pages.
