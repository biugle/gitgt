# Unreleased

## Git

- Simplify Git Actions trigger labels and validation feedback; align project and branch controls to localized label widths, place the branch count inside the full-width input, normalize branch input after one idle second, and compact the timeout field. Use one slightly softer light-emphasis tone for today's commit times, grouped-sidebar icons, and memory status while leaving primary emphasis and theme accent unchanged. Keep first and last options' keyboard focus borders visible in shared dropdowns.
- Default every history view without a saved user choice to newest-first, including newly opened projects and worktrees; preserve oldest-first only when the user selected it.
- Start clean-history lanes at the first commit returned by the active query, including a remote tip. In a dirty view, put the future `*` marker and its in-scope HEAD ancestry in lane 0, keeping side paths in their relative order to the right; connect only when the exact HEAD path is loaded. Reserve a filtered baseline only when its exact SHA is present.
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
