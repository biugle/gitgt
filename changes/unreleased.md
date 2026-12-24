# Unreleased

- Isolate tag verification, test Git configuration and temporary fixtures from signed release packaging. Clean generated outputs and installed Dev packages before and after local acceptance and verification.
- Open text conflicts in a focused block preview with expandable context, independent block choices and an ordered file resolution bar.
- Add opt-in local AI Agents with per-worktree conversations, commit suggestions, review, conflict assistance, custom model providers and Actions drafts.
- Raise the separate text-conflict preview limits and show unavailable previews in red.

- Refine AI controls, model discovery, multi-selection context attachments and compactable context usage.
- Dismiss AI conversations on outside click, keep confirmations accessible, configure context retention, and iteratively revise Actions drafts in chat. Hide project AI controls until an installed supported Agent is selected.
- Reduce repeated AI context and preserve recent decisions during recovery. Record actual commit draft, Actions, conflict and patch outcomes in each worktree session, reconcile streamed final responses and report missing usage.
- Suspend automatic AI requests and passive Git refreshes in inactive or hidden windows, revalidate cached drafts on return and preserve explicitly started AI tasks during temporary window hiding.
- Count only the current Codex turn's token usage when a resumed session replays earlier cumulative usage.
- Refine custom-provider editing with labelled fields, a shared service icon, a bounded scrolling selector, model rows and an independent connection test. Use theme success and danger colors for test results.
- Keep AI provider labels and generation hints compact at narrow widths, and localize AI accent previews and color validation.
- Improve AI conversation UX with streamed Markdown, expandable/searchable conversations, reply quoting, queued follow-ups, retryable failures and visible task scope.
- Add accent-colored summary conclusions and danger-colored risk banners to AI reviews, with single, multi-select and whole-history analysis.
- Simplify custom-provider testing with semicolon-separated deduplicated model IDs, multi-Agent compatibility and default-model testing. Show a blue detecting state for local Agent redetection.
- Mark AI tasks with an accent-colored bracketed label separate from context attachments, tint commit, file, branch, conflict and mixed attachments by semantic type, and add an AI results-and-suggestions action that reports applied changes, suggestions, risks and follow-ups.
- Refresh custom-provider capabilities after a successful test, remove explicitly unsupported Agents, merge discovered model IDs and show a subtle settings notice while retaining legacy provider fields.
- Mark conflict files directly when their text is already resolved but Git still reports them as unmerged.
- Add localized five-level pre-commit risk results, 0–100 AI summary scores, and conflict completion counts with confirmation status.
- Reuse the bounded commit context between preflight and Agent execution, shorten automatic commit suggestion debounce, and make the commit prompt follow recent project subjects and clearly identifiable issue IDs from the current branch without copying unrelated messages.
- Add MeiMei, an independently switchable, default-on companion powered by the locally bundled Aora Bot engine. MeiMei reacts to Git, AI and update progress, mirrors the chat portrait and offers a random greeting and gesture every 40 seconds while idle.
- Add theme-aware AI and loading animations, reduced-motion support and foreground-only rendering. Keep quoted replies readable above the composer and include them in queued messages.
- Reuse commit suggestions when staging changes without editing files. Resolve template IDs using the branch or an editable example matching the project convention.
