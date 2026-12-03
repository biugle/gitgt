# Unreleased

- Keep the commit form and draft visible below the empty file/diff state; show common full timestamps by default and retain Today/Yesterday with complete time tooltips.
- Improve localized modal headers, table alignment, input focus and button contrast across light/dark themes; long labels remain bounded with full tooltips.
- Load branch/tag selector pages on scroll, retain bounded pages in both directions, cancel obsolete reads and preserve exact selected references and highlights across eviction.
- Add a shared date-format preference and independently saved Git language; retain recommended defaults, user overrides and Fetch tags off by default.
- Search installed OpenPGP signing-key metadata, show fingerprints and validity, and resolve installed GPG executables without modifying user keyrings or Git configuration. Explicit signing failures never produce unsigned commits.
- Remove the lightweight-mode control while keeping automatic virtualization, read limits and inactive-view reclamation; load checkbox, clone and settings-only styles on demand.
- Reap Unix Git helpers that retain output pipes after their parent exits, without changing successful Git write results or adding process launches to normal Windows reads.
- Render bilingual update notes as safe Markdown: Simplified/Traditional Chinese use Chinese and all other locales use English. Preserve separate download/install controls and place installation beside the version.
- Provide one manual installer per platform: macOS Universal DMG, Windows x64 EXE and Linux x64 AppImage; retain the signed assets required by automatic updates.
- Select the latest stable release through serialized version comparison, preventing older builds from replacing a newer update feed.
- Expand website features and FAQs, add Chinese/English product READMEs and a separate development guide, and preserve verified public downloads/notes when GitHub's anonymous API is rate limited.

- Refresh website GitHub Stars on visits and foreground return instead of trusting an hour-old count; unavailable responses show a dash and no background polling is added.
