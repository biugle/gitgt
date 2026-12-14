# Unreleased

- Make branch and worktree management safer: surface the current and worktree-used branches first, label local-only branches, and check worktree conflicts before checkout, rename, deletion, batch cleanup or Git Flow completion.
- Clarify first-push choices for branches without an upstream. Show a virtual destination until the push succeeds, keep Push and Track selections in sync, and preserve editable remote and branch targets.
- Generate shorter, timestamped worktree and branch names from validated input; show the generated destination as read-only.
- Fix project-tab drag sorting alongside group moves, and add direct Move left and Move right actions to project menus.
- Keep history navigation anchored to the selected commit when filters, date order or pages change. Improve graph lane stability, merge paths, overflow handling and loading feedback.
- Improve commit and recovery workflows with explicit confirmation for empty messages, safer conflict-file actions, clearer Git error details and a more useful command history.
- Reduce redundant Git work during repository activation and Fetch, and improve diff loading and process cancellation on Windows.
- Add background update downloads, a persistent local error log and easier access to recent projects. Improve contrast and branch indicators across themes.
