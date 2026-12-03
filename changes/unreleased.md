# Unreleased

- Delay clone directory creation until the explicit Clone action, including missing parent paths.
- Save all edited configuration groups together, preserve drafts, skip unchanged settings and show success/failure toasts.
- Keep ordinary branch checkout independent of a stale history HEAD; refresh changed history reads asynchronously while preserving destructive-operation guards.
- Shorten the interactive rebase Edit heading and tighten its columns while retaining full tooltips.
- Refine both README layouts with a centered logo/title, slogan, language navigation, feature overview, screenshots and getting-started guidance.

- Synchronize branch and tag checkout with actual HEAD navigation, confirm sidebar/footer checkout, and retain history while replacing filters. Avoid redundant graph-node and search-layout rendering.
- Fix the retained-history regression to validate visible virtual rows during an explicitly pending filter read, independent of platform scroll position.
- Clear obsolete automatic merge/rebase messages after abort/reset while preserving user drafts, including restored tabs; make checkout regression fixtures independent of global branch defaults.
- Make clone regression content checks independent of inherited Windows autocrlf using repository-owned attributes; keep user line-ending preferences unchanged.
