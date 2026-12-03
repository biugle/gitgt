# Contributing

Read [AGENTS.md](AGENTS.md), [code standards](docs/code-standards.md) and the domain doc before changing
code. Keep the application lightweight, portable and independent of your development checkout.

AI tools use the same policy and project skills; see [AI workflow](docs/ai-workflow.md).
Edit only the canonical `.skillshare/skills/` source and synchronize/review Codex copies after changes.
UI review and unused-code analysis are local user-triggered workflows, outside CI.

1. Install Node.js 22.12+, pnpm 10, Rust 1.90+ and the OS-specific Tauri prerequisites in README.md.
2. Run `pnpm install --frozen-lockfile`, then `pnpm app:dev` or `pnpm site:dev`.
3. Implement one coherent change, update meaningful tests, its owning docs and `changes/unreleased.md`.
4. Run `pnpm format`, `cargo fmt --manifest-path src-tauri/Cargo.toml`, then `pnpm verify`.
5. Include validation and a screenshot for visible UI changes in the pull request. Follow DESIGN.md
   and preserve accessibility, alignment and responsive behavior.

Use Chinese semantic localization keys and update all supported catalogs. Explain proposed dependencies
and resource-budget changes before introducing them. Keep generated bundles, secrets, global tool hooks
and machine-specific paths out of commits. Follow [release guidance](docs/releases.md) for publishing.
