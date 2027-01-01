# Component scope and source records

GitGT owns a lightweight native shell, shared desktop design and isolated Git rendering domain.
The shell owns windows, preferences, native menus and signed updates. The Git domain owns status,
staging, commits, references, history, differences, worktrees and explicit Git workflow tools.

Single-file editing is optional and loads on first edit. No AI service, embedded terminal or unrelated task system is included. System terminal and
file-manager actions are explicit native integrations. Local palettes, font resources and compact
file-type icons retain their required licenses. Builds do not depend on a reference checkout.

Legal source snapshots and attribution live in [NOTICE.md](../NOTICE.md) and [LICENSE](../LICENSE).
Behavior, resource boundaries and actual verification live in [architecture](architecture.md),
[Git behavior](git.md), [performance](performance.md) and [verification](verification.md).
