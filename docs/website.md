# Product website

The hero chooses one recommended installer for the selected platform: macOS Universal DMG, Windows x64 EXE or Linux x64 AppImage. The download section lists every verified manual installer in each platform column, including both Linux AppImage and amd64 DEB, with separate sizes and SHA-256 controls. Each installer has a stable filename-based focus identity, so locale or metadata updates cannot move focus from DEB to AppImage. AppImage is portable and includes more runtime dependencies; DEB targets Ubuntu/Debian-family package installation with system-managed dependencies. State those choices beside the links and in the FAQ. Updates on Linux remain manual.

Skip automatic platform selection for mobile and unsupported Linux architectures. If a platform has no installer, retain its unavailable state. Update archives, signatures and metadata are not manual installer choices. The website reads the public release feed independently of the signed updater.

Release notes share the desktop selection rule: Simplified and Traditional Chinese display Chinese,
and all other languages display English. GitHub release bodies carry two marked language sections;
download snapshots retain both note variants. Selecting a website language does not refetch downloads.

The GitGT website lives in `site/` and uses the existing Vite/TypeScript toolchain. It has no native bridge or desktop runtime dependency. `pnpm site:dev` serves port 1432; `pnpm site:build` produces `site-dist/`. Desktop and website caches and outputs are separate.

Vite configuration imports use explicit extensions and JSON import attributes. The TypeScript
configuration rewrites relative TypeScript extensions when emitting JavaScript for the metadata
handlers. Shared controls and the site include only their own icons. Desktop-only icons stay out
of the website budget.

The page follows a project from remote review through local staging, commits, sync and conflict
resolution. It covers parallel worktrees and optional local Agents before downloads, release notes and FAQs. Each feature change updates all eight website catalogs,
both READMEs and the owning documents. Compare their defaults and limitations with the implementation
during release preflight. Language and theme follow the system until the visitor chooses otherwise.
The shared selector supports keyboard selection, Escape and focus restoration.
Anchor destinations reserve space for the wrapped sticky navigation at tablet and phone widths. Check that destination headings remain below the header at 320, 390, 900 and desktop widths, including long Japanese and Spanish navigation, without horizontal page overflow.
Feature rows lead with common tasks: remote review without cloning, parallel hotfix worktrees, staging selected changes, branch review and recovery, sync previews, conflict resolution, optional local Agents and optional UTF-8 editing/text comparison. Keep defaults and important boundaries visible: protected cleanup, confirmed deletion, the full index in commits, read-only issues, platform-specific actions and explicit AI writes. Detailed steps and all supported Agent commands belong in the bilingual README guides.

The FAQ covers free use and AI costs, Git versus API authorization, system Git, supported systems, Linux package selection and size, migration, existing update behavior and local data/AI provider boundaries. Both READMEs use the same package table, task navigation, separate editor section and related questions. Neither install size nor a source build is a memory or target-GUI acceptance claim.
Use a direct, welcoming answer for personal use: it is always free, with source available for use, study, modification and sharing under `LICENSE`. Say separately that commercial reuse needs authorization. AI is optional and uses the visitor’s installed local Agent; GitGT provides no built-in AI service and charges no AI fees. Agent/model-provider charges depend on the visitor’s account and plan. Do not imply that all providers are free or that a local Agent is necessarily offline. Keep the existing license and its official-client permissions unchanged.

The footer places a localized related-project link immediately after the license text, followed by AoraBot. The AI introduction and footer open the repository from `app.config.json.aoraRepository` in a new tab with `noopener noreferrer`.
`site/site.config.json.relatedProject` owns its label and URL; it opens in a separate tab with no
opener/referrer access and does not fetch project metadata or enter the desktop bundle.

Only actual GitGT captures belong in `site/public/screenshots/`. Reference application captures must not appear as GitGT product evidence. `site/site.config.json` records image paths, dimensions and light/dark alternatives. Without captures the product feature section remains usable; when captures exist the two-row wall and enlargement are available. Visible unattended screenshot motion pauses on hover, focus, hidden/offscreen pages, detail mode and reduced motion. No frame loop or desktop animation service is introduced.

`app.config.json → repository` supplies repository/release links and optional bounded GitHub Stars. Empty configuration creates no fabricated repository links. `site/site.config.json → url` accepts a public credential-free HTTPS website URL and enables generated robots/sitemap files.

Published downloads come from actual `downloads.json`/GitHub releases. Assets are classified by OS/architecture, with SHA-256 copying and unconfigured/loading/empty/error recovery. No version, package URL or checksum is invented. `SITE_DOWNLOADS_FILE` can provide a trusted published manifest during static builds. `pnpm site:acceptance` packages a locally built current macOS .app solely for acceptance, never as a published release.

## Vercel deployment

Import `biugle/gitgt` into Vercel through its Git integration. Keep Root Directory at the repository root,
Framework Preset **Other**, Production Branch **main**, and Node.js **22.x**. `vercel.json` defines
`pnpm install --frozen-lockfile`, `pnpm site:build`, and output `site-dist`. Website source imports shared
modules above `site/`, so selecting `site/` as the root would break those imports/toolchain paths.

`git.deploymentEnabled` allows main and disables every other branch. Tags do not trigger Vercel's Git
integration. There is no website Actions workflow, Vercel CLI, Pages deployment or preview branch
build. Git provider integration must remain enabled in the Vercel project.

Each visit reads the latest stable GitHub release once. Valid static snapshot metadata, when supplied,
remains a fallback on API failures; a normal Vercel build can start with empty metadata and obtains real
release data at runtime. Local acceptance packages never query public releases. Nothing polls releases.

Bind the public domain and DNS in Vercel yourself. Then set `site/site.config.json.url` to its full HTTPS
origin with a trailing slash and push main; this generates robots/sitemap with the actual public URL.
Until that address is known, the URL remains empty and no placeholder domain is published. Vercel's
root-site deployment uses relative asset paths, without the former GitHub Pages `/gitgt/` base path.
Keep product images, downloads and generated release history out of the desktop frontend.

## Demo screenshot production

Website screenshots come from the latest packaged GitGT, restarted before capture. Capture only an
isolated Demo workspace: invented commits, branch names, files and author identities; no user project
or real credentials. Light and dark captures use the same scenario and canonical UI. Resize/encode the
window capture as WebP without changing its contents. `src` is light, `darkSrc` is dark, so the two-row
wall displays separate theme rows. Native settings and workspace used for capture are restored afterward.
All screenshots and brand images share the 1 MiB image budget. Original captures and acceptance artifacts
remain outside the desktop/source distribution. Only reviewed Demo WebP images belong in `site/public/screenshots`.
Six paired scenes show local history, remote history with tags, branch review with Blame,
staging and commit suggestions, an AI review with a follow-up question, and conflict resolution.
The twelve 1918 × 1200 WebP files total 1,002,136 bytes. The packaged macOS Demo build uses
the desktop renderer with isolated Git repositories, invented authors at `example.invalid`,
simulated GitHub responses and a local mock Agent. Keep fixtures and capture tools out of the app.
The gallery illustrates the main branch. Download metadata follows the latest published release.
Screenshot-wall resize notifications coalesce into one cancellable layout frame outside observer
delivery, avoiding recursive resize warnings. This is event-driven work, not a continuous frame loop.
The enlarged preview provides previous/next buttons and an image counter. Navigation cycles through
each configured light/dark capture once, wraps at both ends, retains the chosen zoom mode, and resets
the new image's scroll position. Closing restores the original wall target. A single capture hides
navigation. Only the current preview image is mounted; no slideshow timer or preload service is added.

Website locale catalogs are independent modules under `site/src/messages/`. English plus the selected
locale load on demand. Production translations store values in the order of the English keys to avoid
shipping those keys eight times. Tests cover reordered catalogs, gallery labels, FAQ pairs and placeholders. Website imports only public
product fields and the small HTML escaping helper, excluding native settings/update keys and palettes.

The hero connects remote review and local commits in one GitGT window. Examples cover a hotfix
in a separate worktree and staging only a fix while leaving debug logs out. AI is off by default.
Git operations work without model tokens. Both READMEs link to the website and the original video,
offer a task index and keep detailed instructions in expandable sections.

The showcase starts with screenshots. Its Video demo tab creates a single [Bilibili player](https://player.bilibili.com/)
only on activation. Focus, arrow keys, Home and End never request it. The iframe and the direct
watch link use the same `presentation.demoBvid` in `site/site.config.json`, without share parameters.
The embedded player loads its own resources from Bilibili, with autoplay and scrolling comments off.
Keep the watch link available even if embedding fails. Theme, language and download changes preserve
the player. Returning to screenshots or disposing the page removes it. While it is mounted, the
screenshot wall is hidden and paused independently of the visitor's pause preference.

Website and desktop update notes share a bounded Markdown presentation subset (headings, lists with wrapped continuation, emphasis, code and HTTP(S) links). Internal language markers are hidden; external HTML and images cannot execute or load.

The ten feature groups, six FAQs and closing architecture section cover the same workflows in all eight languages.

- Lead with remote groups and collaboration. Explain when a remote project loads, how to open
  an imported copy, and which actions require platform permissions. Distinguish SSH and HTTPS
  transport from API access and identify the limits of GitHub public read-only access.

- Keep Refresh with repository controls. Refresh and double-clicking MeiMei fetch all remotes by
  default, independently of AI. The switch lives in Git settings.
- Explain that a branch without an upstream defaults to local commits. Switching to it or removing
  tracking restores the mixed Push checkbox. The READMEs explain when the first push needs review.
- Describe sidebar ↑ and ↓ previews, literal and regex code search in cancellable batches of ten,
  read-only comparisons, background merge estimates and navigation across conflicted files.
- Cover hunk and line staging, filtered selections, changed-line Blame, file renames, graph density,
  copying commit information and the different hook defaults for new commits and rewrites.
  Explain List, Tree and Group in staging and history. Group sorts each type in List order.
  In file status, group headings can stage or discard matching unstaged files and unstage or
  select matching staged files. Selecting a group expands it without changing Git state.
  Describe how the menus beside Stage all and Unstage all apply to filtered changes by type
  and can skip new files and copies. Hovering over a count badge or focusing a menu item previews
  the affected files and statuses. Discard requires confirmation and applies to unstaged changes.
- Name DeepSeek Harness, ZCode and Pi among the per-task Agent choices. The READMEs identify their
  local commands (`dsh`, the `zcode` Agent CLI and `pi`) and the lack of GitGT endpoint overrides.
  Keep Antigravity CLI (`agy acp`) and Gemini CLI distinct in names and icons. Describe the CLI and
  account behind the Codex catalog and confirmation for assistant writes. The storage FAQ distinguishes
  Dev and production and gives the default three-day history per worktree.
- Keep system Git requirements, optional Git LFS, macOS menu bar access, appearance, reduced motion,
  preference transfer and updates consistent with the desktop app.

After the FAQ, explain how Tauri 2 uses the system WebView, Rust bounds Git output and the client
pages history, renders visible rows and releases inactive views. Both READMEs share the site's
[architecture diagram](../site/public/brand/architecture.svg) and [poster](../site/public/brand/gitgt.webp).
The site loads these images lazily outside the screenshot wall. Keep them separate from desktop assets.

Both READMEs use the same six pairs with theme-aware `picture` elements and localized alt text.
They link to the [development guide](development.md), [release process](releases.md) and this deployment guide.
Only published releases or explicit local acceptance builds supply download metadata.

Website visits first read `/api/github-release`, which fetches the current published `downloads.json`
through GitHub's public release-asset URL without an API token. This avoids anonymous REST API quota
limits and retains checksums and both languages. The response has a 60-second CDN cache, an eight-
second deadline and 512-KiB cap; disconnected reads cancel. There is no release polling. Static hosts
or temporary failures fall back to the GitHub release API and then the validated build snapshot.

On Vercel, `pnpm site:build` automatically obtains the same public manifest for the generated snapshot.
`SITE_FETCH_RELEASE=true` enables this for other production builders. Offline local/source checks
remain deterministic. `SITE_DOWNLOADS_FILE` takes precedence and local acceptance stays isolated.
The checked-in `site/published-release.json` is a bootstrap fallback only, scoped to its repository;
the release bot refreshes the source fallback automatically; no manual per-release edit, Vercel token or deployment hook is required. Newly published
versions appear through the live endpoint even before the next main deployment.

GitHub Stars reads the repository on each visit with browser caching disabled. Returning to the
foreground can refresh it after a 60-second request-deduplication interval. No interval or idle
polling is scheduled; hidden pages do not request, and disposal cancels reads and event listeners.
The obsolete one-hour session count no longer suppresses a live request. A failed/unavailable
response shows a dash, while a genuine GitHub zero remains zero. Locale/theme rerenders retain
the latest fetched value without starting extra requests.

The same-origin `/api/github-stars` Vercel Function reads only the configured public repository and
returns its count, with a 60-second CDN cache. It bounds responses to 64 KiB and requests to five
seconds, cancels disconnected reads, and returns an unavailable status on failures. The browser
can fall back to the public GitHub API when this endpoint is unavailable. Local dev/preview uses
the same handler. No runtime dependency, desktop API, idle timer or user credential is added.
Optional `GITHUB_API_TOKEN` can be configured in the Vercel server environment to avoid GitHub
anonymous rate limits; never prefix it with `VITE_` or put it in the repository/client bundle.

Existing verified downloads remain usable while the live metadata request is pending. Metadata changes refresh only download and release content. Changing the platform updates the primary action and highlighted platform in place. Both preserve screenshot zoom, scroll position, focus and expanded FAQ entries. Disposing the page aborts pending metadata requests and skips further fetches. A cached
older release cannot replace a newer verified snapshot. If GitHub lists a release without any
usable installers, keep the available snapshot with its own version and notes. Failed HTTP
responses release their bodies. The Stars endpoint returns 503 on timeout even if a late count
arrives and never writes after disconnection.

Android, iOS and unknown systems start without an automatic desktop selection. The platform selector
remains available for manual macOS, Windows or Linux choice. Without a verified package, the main download
control is a disabled button with an explanatory tooltip and no fallback URL; choosing a platform
with an available asset restores its real download link. Selecting platforms does not refetch metadata.

Branch organization descriptions retain the four-entry model; the READMEs name the sidebar branch-heading, All branches and footer branch context menus, plus the Branch dialog header. Preserve the merge-target, selection, confirmation and worktree protection descriptions in all eight languages.

## Hosted workspaces

The eight group descriptions use one Add account entry for GitHub, Gitee, GitLab and Gitea. Keep self-hosted instance support, on-demand loading and the local-only Gitea Blame limitation consistent with the shared authentication form.

All eight catalogs describe one account flow, on-demand loading without cloning, GitHub owned/shared/organization repositories, read-only issues and the local-copy path for edits. The authorization FAQ distinguishes SSH/HTTPS Git access from platform API tokens, self-hosted GitLab/Gitea and public versus private access. Full authentication, paging, token controls and export recovery instructions remain in both READMEs.

Production builds pack the lazy translations in English catalog key order. The website reconstitutes their keyed form on demand. The round-trip test compares each reconstructed catalog with its source.

Both README guides retain account-list reuse, token-page selection, paging, platform restrictions, optional highlighting and all supported local Agent commands. The website summarizes the same capabilities without repeating every control label.
