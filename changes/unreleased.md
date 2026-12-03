# Unreleased

- Refresh website GitHub Stars on visits and foreground return instead of trusting an hour-old count; unavailable responses show a dash and no background polling is added.

- Remove redundant Windows taskkill launches and remote URL probes from history reads; reuse resident commit rows for navigation without changing Git mutations or filters.
- Share release source checks, retain all target native gates, improve CI crate caching and macOS compiler concurrency. Automatically restore published history and validate public installers, update metadata, checksums and bilingual notes.
- Read current published website downloads through a bounded public endpoint and generate Vercel snapshots automatically, with non-forced GitHub Actions bot archival instead of manual release commits.
- Preserve Chinese/English notes for body-only updater clients and retain raw notes when the plugin omits the body.
- Reserve full trailing-action gutters in history and password inputs, prevent placeholder overlap, and keep complete search text available on hover.
- Always show remote-tag source prefixes, including a single remote, while keeping local tags unprefixed and preserving reference priority.
- Render copied Markdown bullets as actual update-note lists in desktop and website, with visible list markers after CSS resets.
- Give update downloads a separate five-minute deadline and coalesce progress feedback while preserving completion and resource cleanup.
- Deduplicate confirmed repository path aliases without losing tab groups, pinning or linked worktree metadata.
- Disable unavailable website downloads while retaining manual desktop-platform selection on Android, iOS and unknown systems.
- Document the complete GitGT product/development specification, interaction and resource boundaries, and current delivery refinements.
