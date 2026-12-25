<p align="center"><img src="assets/icon.svg" width="96" height="96" alt="GitGT logo"></p>
<h1 align="center">GitGT</h1>
<p align="center"><strong>Every repository, elegantly in its place!</strong><br>GitGT · Git Turbo — manage everything Git in one window</p>
<p align="center"><strong>English</strong> · <a href="README.md">简体中文</a></p>
<p align="center"><a href="https://github.com/biugle/gitgt/releases/latest">Download</a> · <a href="https://github.com/biugle/gitgt/releases/latest/download/CHANGELOG.en.md">Changelog</a> · <a href="https://github.com/biugle/gitgt/issues">Report an issue</a></p>

GitGT is a lightweight Git desktop client for macOS and Windows. Manage repositories, branches, commits, diffs and worktrees in a clear workspace for everyday Git work.

## Why GitGT

- **Lightweight architecture**: uses the system WebView and installed Git. Git views load on demand, resize updates are batched per frame, long lists are virtualized, and inactive projects release history, diffs and images. Reads are cancellable and bounded; writes retain Git validation and lock protection.
- **Repositories and windows**: two rows of groups and project tabs support dragging, pinning and ordering. Switch projects in one window, or open a project or a whole group in its own window. The optional macOS menu bar item offers ten monochrome presets and direct project, terminal and folder access.
- **Everyday Git workflows**: stage, commit, fetch, pull, push, branches, tags, stashes, merge, rebase, cherry-pick, reset, submodules and subtrees. New commits run configured project hooks by default; existing-commit rewrites and integration bypass them per invocation, with explicit recovery for confirmed blocking hook failures.
- **History and diffs**: preserve Git date order and real parent links in stable lanes, with aligned straight groups and short curves for clear, uniform transitions. Choose among three graph densities, navigate branches, lock filters, inspect distinct authors and committers, and follow renamed files. Stage hunks or selected lines in unified and side-by-side diffs, highlight changes in Blame, compare text, images and SVGs, and resolve individual or remaining conflict blocks.
- **File-type icons**: recognize common source, configuration, document, image and archive formats at a glance. Unknown types have a clear fallback, with change status shown separately.
- **Parallel worktrees**: suggested branch names and directories, retained worktrees after tab close and easy reopening. Git-flow, optional Git LFS and macOS Quick Look are available when needed.
- **Local AI Agent**: opt in through Settings to use installed Codex, Claude Code, OpenCode, Gemini CLI, GitHub Copilot or Cursor Agent with their existing accounts or custom model providers. Independent worktree conversations offer commit suggestions, change review, conflict assistance, branch comparison, error analysis and Actions script drafts.
- **Refined UI and UX**: aligned controls, rounded surfaces, smooth branch navigation and fast project switching across both systems and light/dark themes.
- **Appearance and languages**: light/dark themes, 21 local palettes and separate interface/diff fonts. Choose shell and Git operation languages independently.
- **One-step preference transfer**: export and import app preferences, optionally including safe common Git settings. Include Git name/email, common text, groups and same-system scripts. Project paths, SSH, credentials and signing keys are excluded.
- **Automatic updates**: check for releases at launch and automatically download and verify signatures by default. Confirm installation and restart in the app, with automatic downloads configurable in Settings.

## See the interface

### Light

![GitGT light commit history](site/public/screenshots/history-light.webp)

### Commit suggestions

![GitGT commit suggestion with Tab or double-click to accept](site/public/screenshots/commit-light.webp)

### Dark

![GitGT dark AI Agent pre-commit risk review](site/public/screenshots/ai-dark.webp)

Screenshots show a fictional repository and responses from a local mock Agent.

## Get started

Download the macOS Universal DMG, Windows x64 EXE from Releases. **Git must be installed separately**; an existing working installation is sufficient. Install and enable Git LFS only if you need it.

Open an existing repository, clone one or create a repository, then organize projects from Welcome and grouped tabs. Credentials and SSH unlocking remain with system Git, credential managers and agents.

AI is off by default. Enabling AI automatically detects local Agents. Choose an installed Agent, model and reasoning effort in Settings, use Test to check the connection, then open the project conversation from the Git workspace footer. MeiMei ([Powered by AoraBot](https://github.com/sam70361/aora-bot)) is on by default and has a separate switch below AI. The companion shows Git and update progress even when AI is off. Its thinking bubble stays visible while an AI task runs in the active project. In the foreground, it greets you with a random gesture every 40 seconds while idle. With AI available, click MeiMei to toggle the conversation. Expand or remove quotes above the composer and queue replies with their attachments while a task runs. Press Tab or double-click to accept a commit suggestion. Summaries explain the purpose and impact of changes. Pre-commit review grades risks in staged files. Context retention defaults to three days and is configurable. Conversations reuse unchanged project context and support Token usage, compaction and session recovery. Revise Actions scripts through follow-up messages and fill the editable draft. Actual commit draft acceptance, script filling, conflict resolution and patch application inform subsequent project conversations.

## Learn more

[Product specification](docs/spec.md) · [AI Agent](docs/ai.md) · [Git behavior and hooks](docs/git.md) · [Commit graph specification](docs/git-graph.md) · [Development and builds](docs/development.md) · [Releases](docs/releases.md) · [Website deployment](docs/website.md) · [Hardware and source verification](docs/verification.md) · [Architecture](docs/architecture.md)

GitGT is licensed under [MIT](LICENSE). Third-party sources and required notices are in [NOTICE.md](NOTICE.md).

<p align="center"><sub>Keeping pace with VS Code, SourceTree, and GitKraken—and aiming beyond.</sub></p>
