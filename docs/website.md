# Product website

Each platform card exposes one installer: Universal DMG for macOS and x64 EXE for Windows.
Historical releases with multiple formats keep their original assets, while the
website selects only the preferred format. Update archives, signatures and metadata are not manual
installer choices.

Release notes share the desktop selection rule: Simplified and Traditional Chinese display Chinese,
and all other languages display English. GitHub release bodies carry two marked language sections;
download snapshots retain both note variants. Selecting a website language does not refetch downloads.

The GitGT website lives in `site/` and uses the existing Vite/TypeScript toolchain. It has no native bridge or desktop runtime dependency. `pnpm site:dev` serves port 1432; `pnpm site:build` produces `site-dist/`. Desktop and website caches and outputs are separate.

The page introduces repository tabs/groups, Git file status/history, worktrees and the opt-in local AI Agent workflows, then provides platform downloads, real release notes and FAQ. The AI introduction covers local Agents, separate worktree chats and MeiMei’s independent Git and update feedback ([Powered by AoraBot](https://github.com/sam70361/aora-bot)). Each feature change updates the eight website catalogs alongside both READMEs and the owning documents. Release preflight checks these descriptions against the shipped behavior. Appearance and language start from the visitor's system; explicit choices persist. The shared select control preserves keyboard choice, Escape and focus.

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
The image budget is 1 MiB across all configured screenshots. Original captures and acceptance artifacts
remain outside the desktop/source distribution; only reviewed Demo WebP images belong in `site/public`.
The v0.1.20 set shows history, commit suggestions, AI pre-commit review with a follow-up question,
and conflict resolution in both themes. The eight 1918 × 1200 WebP files total 754,792 bytes.
The packaged macOS app used isolated demo repositories, invented authors with `example.invalid`
addresses, and a local mock Agent. Both READMEs use images from the same gallery.
Screenshot-wall resize notifications coalesce into one cancellable layout frame outside observer
delivery, avoiding recursive resize warnings. This is event-driven work, not a continuous frame loop.
The enlarged preview provides previous/next buttons and an image counter. Navigation cycles through
each configured light/dark capture once, wraps at both ends, retains the chosen zoom mode, and resets
the new image's scroll position. Closing restores the original wall target. A single capture hides
navigation. Only the current preview image is mounted; no slideshow timer or preload service is added.

Website locale catalogs are independent modules under `site/src/messages/`. English plus the selected
locale load on demand; placeholder parity is checked for every language. Website imports only public
product fields and the small HTML escaping helper, excluding native settings/update keys and palettes.

The hero introduces elegant repository organization and the GitGT · Git Turbo slogan. Website and desktop update notes share a bounded Markdown presentation subset (headings, lists with wrapped continuation, emphasis, code and HTTP(S) links). Internal language markers are hidden; external HTML and images cannot execute or load.

Product content includes ten feature groups and six FAQs, explicitly explaining system Git and
optional Git LFS requirements, on-demand architecture, icons, updates, preference transfer and
window management. The same eight locale catalogs describe the optional macOS menu bar, hunk and
line staging, changed-line Blame, the aligned graph and invocation-scoped Git hook recovery.
The website's public download metadata always comes from a real published release or an explicit
local acceptance build. README.md and README.en.md are product introductions with one light and one dark
capture each; setup, build, Vercel and release instructions belong in docs/development.md.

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

Existing verified downloads remain usable while the live metadata request is pending. A cached
older release cannot replace a newer verified snapshot.

Android, iOS and unknown systems start without an automatic desktop selection. The platform selector
remains available for manual macOS/Windows choice. Without a verified package, the main download
control is a disabled button with an explanatory tooltip and no fallback URL; choosing a platform
with an available asset restores its real download link. Selecting platforms does not refetch metadata.
