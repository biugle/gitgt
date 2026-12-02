# Product website

The GitGT website lives in `site/` and uses the existing Vite/TypeScript toolchain. It has no native bridge or desktop runtime dependency. `pnpm site:dev` serves port 1432; `pnpm site:build` produces `site-dist/`. Desktop and website caches and outputs are separate.

The page introduces repository tabs/groups, Git file status/history and worktrees, then provides platform downloads, real release notes and FAQ. Appearance and language start from the visitor's system; explicit choices persist. The shared select control preserves keyboard choice, Escape and focus.

Only actual GitGT captures belong in `site/public/screenshots/`. SourceTree reference captures and Appbox sample captures must not appear as GitGT product evidence. `site/site.config.json` records image paths, dimensions and light/dark alternatives. Without captures the product feature section remains usable; when captures exist the two-row wall and enlargement are available. Visible unattended screenshot motion pauses on hover, focus, hidden/offscreen pages, detail mode and reduced motion. No frame loop or desktop animation service is introduced.

`app.config.json → repository` supplies repository/release links and optional bounded GitHub Stars. Empty configuration creates no fabricated repository links. `site/site.config.json → url` accepts a public credential-free HTTPS website URL and enables generated robots/sitemap files.

Published downloads come from actual `downloads.json`/GitHub releases. Assets are classified by OS/architecture, with SHA-256 copying and unconfigured/loading/empty/error recovery. No version, package URL or checksum is invented. `SITE_DOWNLOADS_FILE` can provide a trusted published manifest during static builds. `pnpm site:acceptance` packages a locally built current macOS .app solely for acceptance, never as a published release.

## Vercel deployment

Import `biugle/gitgt` into Vercel through its Git integration. Keep Root Directory at the repository root,
Framework Preset **Other**, Production Branch **main**, and Node.js **22.x**. `vercel.json` defines
`pnpm install --frozen-lockfile`, `pnpm site:build`, and output `site-dist`. Website source imports shared
modules above `site/`, so selecting `site/` as the root would break those imports/toolchain paths.

`git.deploymentEnabled` allows main and disables every other branch. Tags do not trigger Vercel's Git
integration. There is no website Actions workflow, Vercel CLI, token, Pages deployment or preview branch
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
Screenshot-wall resize notifications coalesce into one cancellable layout frame outside observer
delivery, avoiding recursive resize warnings. This is event-driven work, not a continuous frame loop.
The enlarged preview provides previous/next buttons and an image counter. Navigation cycles through
each configured light/dark capture once, wraps at both ends, retains the chosen zoom mode, and resets
the new image's scroll position. Closing restores the original wall target. A single capture hides
navigation. Only the current preview image is mounted; no slideshow timer or preload service is added.

Website locale catalogs are independent modules under `site/src/messages/`. English plus the selected
locale load on demand; placeholder parity is checked for every language. Website imports only public
product fields and the small HTML escaping helper, excluding native settings/update keys and palettes.
