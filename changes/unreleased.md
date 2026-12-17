# Unreleased

## Git

- Polish the history graph with grouped, aligned diagonal turns and short rounded corners while preserving commit and parent identities. Use a theme-aware 20-color cycle starting with blue, purple, green, yellow, and cyan.
- Keep history lines straight between short, aligned corners when neighboring commits both merge and split multiple paths.
- Prefer shared shoulders of at most 0.5 CSS px for multi-lane fan-ins, and straighten only when the full bundle clears neighboring routes; use a larger radius only when it passes the same avoidance checks, and preserve the whole fan's curves at page edges or when any route is blocked.
- Prefer rounded shoulders of at most 0.5 CSS px and straight spans for isolated, parallel lane compaction, including one-lane shifts, only with both adjacent rows present and lane order, node clearance, incoming corridors, and a 2 px minimum gap proven safe; retain the current curve at page edges or when clearance is uncertain.
- In dense interleaved graph rows, straighten only complete outside route groups that pass per-path crossing and clearance checks; keep blocked fan-in and compaction routes on their existing curves.
- Generate theme-aware graph lane colors only when the lazy Git view mounts, keeping the graph palette out of shell startup assets.
- Keep history column measurements, tooltips, and working-row navigation aligned across search, sorting, resizing, and automatic reset.
- Selecting a history row keeps single-click behavior; double-click a search result to locate it in the full history.
- Preserve literal ampersands in macOS Dock project names, wait for native menu translation catalogs, and provide clearer errors when Git cannot verify a working repository.
- Record explicit local tag deletion attempts in command history without storing transaction input.
- Refuse worktree removal and stale-registration cleanup while any window still has the worktree open; force deletion cannot bypass main, locked, stale or open-worktree guards.
