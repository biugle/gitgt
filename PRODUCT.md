# GitGT

GitGT is a desktop Git GUI for people working across multiple repositories and parallel worktrees. The
target platforms are macOS, Windows x64 and Linux x64. Linux uses AppImage or DEB packages and manual upgrades. The implementation uses a lightweight Tauri
platform shell and an isolated Git rendering domain, with one shared desktop visual system.

## Operating context

The default window opens a welcome page with the product version and recent repositories. Repository groups occupy the first row; repository tabs occupy the second. Most repositories share one window; an explicit context action opens a separate window. File status is a dedicated staging/diff/commit surface; history uses a commit graph and details.

Remote groups use a GitHub, Gitee, GitLab or Gitea identity managed in Git configuration. Open a project
to load its history, changes and collaboration data on demand. Keep only the group and selected
project configuration on disk. Platform access is separate from Git push and pull credentials.
A matching imported repository opens locally, and cloning stays available.

Worktrees are real Git worktrees. Closing a tab only releases its view. Worktrees can be reopened from the original repository, assigned to another group, and deleted with confirmation. Conflict actions use Git's actual status, and ours/theirs wording explains the active operation's sides.

The sidebar previews outgoing and incoming commits from local refs. Refresh fetches all remotes by
default after reloading local state. Git settings can limit it to the local refresh. History supports
text and code search, commit details and read-only comparisons with other revisions or the working
tree. Merge estimates run in the background. Conflict navigation follows the filtered file list.

[Local AI Agents](docs/ai.md) are optional. A user-installed CLI supplies its own account and
available models. Users can override the model by task and keep separate conversations in parallel
worktrees. AI operations require separate opt-in and confirmation of each write. Commits and pushes
remain user actions. MeiMei can show progress and refresh a project with AI disabled.

## Product principles

Use the operating system WebView and local/system fonts. Start with the welcome shell; load the Git rendering island on demand. Retain only bounded metadata for inactive tabs, cancel abandoned reads, discard hidden graph/diff content, serialize native writes and avoid idle polling. Theme/language/settings belong to the shell, Git belongs to a feature boundary, and website assets stay outside the desktop bundle.

GitGT defines the desktop visual system. Appearance mode selects independently saved day/night palettes
from the local 21-palette registry. UI and code/diff typography have separate controls, using system UI
fonts and packaged or installed code fonts. The native shell owns platform behavior and application lifetime.

Respect platform chrome and input conventions. Preserve focus, keyboard access, reduced motion, visible destructive consequences and recovery paths. System defaults apply on first use, with explicit preferences taking precedence.

## Evidence on hand

The supplied source checkouts and reference captures informed repository creation/grouping, the Git
toolbar, navigation, history graph, file-state layout and commit identity. They are design evidence;
published screenshots show GitGT in an isolated Demo workspace with fictional projects, authors, remote responses and Agent replies.

## Distribution

Product identity and budgets live in app.config.json. The repository is biugle/gitgt and the website deploys through Vercel. Source development updates remain disabled until a public signing key is configured; the automatic-check preference defaults on for configured release builds. The website serves users with product features, real screenshots, platform downloads and release notes; developer instructions stay in this repository. Normal releases run only on version-tag pushes; an explicit workflow dispatch can resume an existing draft from its unchanged version tag. Vercel Git integration deploys the website only on main pushes. Optional CI and dependency automation remain inactive templates.
