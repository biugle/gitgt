# Unreleased

## Git

- Polish the history graph with grouped, aligned diagonal turns and short rounded corners while preserving commit and parent identities. Use a theme-aware 20-color cycle starting with blue, purple, green, yellow, and cyan.
- Keep history lines straight between short, aligned corners when neighboring commits both merge and split multiple paths.
- Keep history column measurements, tooltips, and working-row navigation aligned across search, sorting, resizing, and automatic reset.
- Selecting a history row keeps single-click behavior; double-click a search result to locate it in the full history.
- Preserve literal ampersands in macOS Dock project names, wait for native menu translation catalogs, and provide clearer errors when Git cannot verify a working repository.
- Record explicit local tag deletion attempts in command history without storing transaction input.
