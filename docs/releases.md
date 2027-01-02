# Updates and releases

## First configuration

GitGT's public repository is [biugle/gitgt](https://github.com/biugle/gitgt). The stable feed is
`https://github.com/biugle/gitgt/releases/latest/download/latest.json`. The production configuration embeds the project public verification key. Release builds sign artifacts using Actions secrets.
Development builds use their own identity and keep updates disabled.
The user's automatic check preference defaults on, but unconfigured/debug builds never check.

Before the first release:

1. Generate a unique updater key outside the repository with
   `rtk proxy pnpm exec tauri signer generate -w /safe/location/gitgt.key`.
2. Put the public key in `GITGT_UPDATER_PUBLIC_KEY`, private key contents in
   `TAURI_SIGNING_PRIVATE_KEY`, and its password, if used, in `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
   Add these in GitHub Settings → Secrets and variables → Actions. Keep a secure backup. Never send
   private material in chat or commit it. The public key can be baked into local production configuration
   with `pnpm configure --updater-key "PUBLIC_KEY" --updates`.
3. Import biugle/gitgt in Vercel using its Git integration, repository root directory, Other framework
   and main production branch. `vercel.json` supplies install/build/output configuration. Bind the domain
   in Vercel; no Vercel token or GitHub Pages setup is needed.

Updater signing is required; OS signing is separate and optional. macOS distribution uses base64 `.p12`
`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`; notarization additionally
requires `APPLE_ID`, `APPLE_PASSWORD` (app-specific password), `APPLE_TEAM_ID`. Windows Authenticode
uses base64 `.pfx` `WINDOWS_CERTIFICATE` and `WINDOWS_CERTIFICATE_PASSWORD`, imported into the ephemeral
runner certificate store. Partially configured signing groups fail instead of silently producing an
unsigned package. Unsigned OS packages can show platform warnings. No personal access token is required;
the workflow uses GitHub's scoped `GITHUB_TOKEN`.

## Current hardware acceptance

As of 2026-12-21, the user reports passing real-device acceptance on Apple Silicon Mac (M-series),
Intel Mac and Windows. This updates the current functional platform status in
[verification](verification.md#current-platform-acceptance). Preserve historical records with their
original scope. Signed two-version upgrade and notarization records require their own build details.

For subsequent source preflight, compare against the latest actual published semantic tag. A
configuration version equal to an existing published tag cannot identify a new release; version
selection and `release:prepare` belong to an explicitly authorized release. Full source gates,
user-confirmed functional hardware testing, signed package verification and upgrade acceptance
are recorded independently. The local acceptance cleanup command is documented in
[development](development.md#运行与开发); obtain fresh packages for a new acceptance run.

## Local packages and window acceptance

`pnpm app:dev` and `pnpm app:build` await host configuration before launching Tauri. A source check or
debug executable is separate from a distributable application bundle. On macOS, build the actual app
and installer with:

```sh
rtk proxy pnpm app:build -- --bundles app,dmg
```

The current-host app is emitted under `src-tauri/target/release/bundle/macos/`, with its disk image under
`src-tauri/target/release/bundle/dmg/`. Universal builds also require both Apple Rust targets and
`--target universal-apple-darwin`; a host ARM64 build does not establish Intel acceptance. Windows NSIS
builds run on their own supported target environments. OS signing, notarization
and two-version signed-update acceptance remain separate checks.

Launch the built `.app` through Finder or `open`, then verify the visible window, repository-tab close, window close, and the native close button. With an independent repository window
open, close the main window and reopen the app from the Dock or a second launch: the surviving window
must come forward. Close the last window and confirm the app process ends. A window close waits for
preferences and in-flight writes; closing a repository tab retains its worktree.

Build and acceptance outputs stay outside the desktop frontend. `dist/`, `site-dist/`,
`src-tauri/target/`, `artifacts/`, and `site/.generated/` are ignored local outputs. Website preparation
clears only its own generated dev/build public directory; local acceptance prefers the current native
build over an exported `artifacts/` copy and checks its bundle version and actual architecture before
creating a ZIP. A normal website build regenerates published/unconfigured downloads separately.
Preserve the app or installer needed for review, remove obsolete exported copies and superseded
acceptance archives, and retain compiler caches only as local tooling. Do not remove a user repository
or worktree as build cleanup.

## Linux packages

Each tag builds Linux x64 in a read-only job pinned to the same resolved commit as the signed builds.
The website and GitHub release Assets show both AppImage and amd64 DEB. AppImage is portable across distributions and includes more runtime dependencies; make it executable before opening. DEB installs through Ubuntu/Debian-family package managers, which obtain its system dependencies. Package download size is not a runtime-memory measurement.
Compare the SHA-256 digest with `SHA256SUMS.txt`. Install the DEB with `sudo apt install ./GitGT_*_amd64.deb`
or make the AppImage executable with `chmod +x ./GitGT_*_amd64.AppImage`. Both require system Git.
Linux packages are unsigned and upgrades are manual. The signed automatic updater covers macOS and Windows.

To reproduce on Ubuntu 22.04 x86-64, install the system packages listed in
[linux.yml](../.github/workflows/linux.yml), Rust stable and the Node/pnpm versions specified by
`package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm app:build --bundles deb,appimage`.
Look in `src-tauri/target/release/bundle/deb/` and `src-tauri/target/release/bundle/appimage/`.
A desktop session with a Secret Service provider is needed for stored credentials. Verify both
installers on Linux before claiming hardware acceptance.

The same read-only **Linux packages** workflow can be started separately from Actions for testing.
Manual runs upload only a 14-day artifact and never publish. The release job checks artifact identity
and SHA-256 before adding the two installers to the draft. It does not pass release secrets to Linux.

## Automated pipeline

GitHub Releases publish a macOS Universal DMG, Windows x64 NSIS EXE, Linux x64 AppImage and amd64 DEB. Local bundles use the same formats. macOS also builds the application
bundle because its signed `.app.tar.gz` is required by the updater. Windows updates using
its EXE directly. The `.sig` files and JSON/history/checksum metadata support verification
and updates; they are not additional installers. Historical published packages remain unchanged.

The selected `.github/workflows/release.yml` starts normal releases **only on pushed `v*` tags**.
An explicit manual dispatch can start or resume an unpublished release for an existing version tag.
It creates a draft only after checking the tag, signing configuration and bilingual notes; a published
version is refused. The selected workflow resolves the tag and checks its product version. Verification, release notes,
packaging and release records use the exact immutable tag commit, even for manual dispatch from main. It never moves a tag.
Branch pushes, PRs and schedules do not build releases. Optional Check/Dependabot examples stay
inactive.

Before tagging, compare the changes since the previous release with both READMEs, the project
specification, the affected domain documents, all eight website catalogs and both release summaries.
Check entry points, defaults, setup and limitations against the running behavior. Correct omissions
and stale descriptions, then verify the website build and locale checks.

Use `pnpm release:prepare <version>` in GitGT's own Git checkout first. It validates semantic version/tag
reuse, prepares actual notes and synchronizes product/Cargo/lock/Tauri metadata. It does not commit, tag
or push. Local preparation and release generation start the commit range at the newest earlier
semantic tag merged into the source and recorded in `changes/releases.json`. A failed tag alone
does not truncate the next release. Without a published base, include all reachable commits.
The script combines the English summary with those commit subjects, filters automatic
release-archive commits before formatting and validates both languages before changing version files.
The final note limit is 16,000 characters per language, with a 512-character reserve for the release
commit. Shorten the summaries before tagging when the preflight reports an overflow. Review
`changes/unreleased.md`, run `pnpm verify:local`, clean locally, then commit/push main and push the reviewed `vX.Y.Z` tag
when authorized.

1. Resolve the immutable tag SHA and validate the tag's product version. Call `verify.yml` with that
   SHA. Source and macOS/Windows native jobs run with read-only permissions, no signing secrets,
   isolated Git test config, separate Rust cache keys, fresh pnpm installations and no uploaded test artifacts. Tests remain release
   gates; a failed check prevents draft preparation and signing.
2. In fresh runners, restore published history and generate bilingual release metadata from the tag,
   validate the signing configuration, create or resume the draft, and build macOS Universal and
   Windows x64 NSIS. A read-only Ubuntu job builds Linux x64 DEB and AppImage in parallel. Packaging uses only release-owned history artifacts and a separate Rust cache;
   never run test, Dev launch or local cleanup commands in this stage. macOS CI uses four compiler
   jobs and Windows two. The Tauri build compiles the desktop frontend and native application normally.
3. Wait for every target. Verify every updater archive's minisign signature against the configured
   public key. Generate one `latest.json`, `downloads.json` and `SHA256SUMS.txt` from actual artifacts.
4. Upload metadata, `releases.json`, `CHANGELOG.md` and `release-fragment.md`, then publish the draft.
   Stable releases use semantic latest selection. Prereleases remain outside the stable updater feed.

A failed packaging build leaves a draft; fix the cause and rerun. If verification or preparation fails before a draft exists,
push the workflow/source fix to main and use the manual input for the existing unpublished tag. That
run starts a draft after the same preflight, or reuses an existing draft without changing its title or
notes; it builds the unchanged tag commit. Published releases are refused, and published tags cannot
be reused or moved.
After publication the same run checks public installer/update URLs, exact generated metadata,
checksums, both note files and the stable feed when promoted. A post-publication verification failure
reports failure without deleting or republishing the already public version.

Preparation automatically downloads the previous stable release history and both fragments, merges
records and removes only the exact previously published summary from the runner checkout. New
unreleased notes survive. Generated cumulative changelogs/history ship as release assets. After public verification,
`github-actions[bot]` archives both changelogs, history, consumed summaries and the stable website
snapshot back to main through non-forced Git Data API updates. Concurrent main changes are
reread and merged; newer snapshots and unpublished notes survive. No manual archive commit is
required. The bot never changes versions or tags. Main pushes still follow the Vercel integration;
the website live endpoint also works independently of deployment timing.

An initial repository push sends main before the release tag so GitHub can register its workflow.
Text files check out with LF on every OS; icons, fonts and screenshots retain binary attributes.
When preparation is rerun for an unpublished draft, it rechecks draft state by tag, removes only that
draft's old assets by name through `gh release`, and builds from the unchanged tag commit. It preserves
the existing release title, notes and tag binding instead of issuing a redundant `gh release edit`.
Recovery run #22 reached the draft preparation step and failed at the numeric release endpoint even
though the draft was correctly bound to `v0.1.10` and its original commit; preparation now leaves that
release record untouched. Publication still requires every current target and signature; published
releases are never cleared or reused.
Run #24 stopped before draft creation because the English summary and tag-range commits totaled 16,141
characters. The archive-commit filter had been applied after the subjects were joined, so it did not
remove that commit. Filtering individual subjects, shortening the overlong summary and validating with
headroom in `release:prepare` prevent the same late failure. Release actions now run on Node 24; the
build runtime stays on Node 22 to meet the product's engine requirement.

Draft database IDs are resolved through `gh release view` and validated before they enter job outputs.
Use tag-addressed `gh release` commands for the recovery guard and stale-asset lookup/deletion. Do not
add a redundant numeric release-record request during preparation; it is unnecessary for the Tauri
uploader, which still receives the validated ID, or the existing final publication step. A failed
lookup stops preparation rather than passing error output to the builder.
The matrix invokes `scripts/native.mjs` through `pnpm exec`, matching local builds and preserving the
pinned package-manager/runtime identity checked by the native preflight. Empty optional Apple secret
variables are removed before invoking the bundler; nonempty caller signing settings and an empty
updater-key password remain unchanged. Without an OS identity macOS uses an ad-hoc signature, while
updater signatures are still required. Developer ID/notarization remain separate optional credentials.
Before native Windows packaging, `ilammy/msvc-dev-cmd@v1` initializes the x64 Visual Studio
environment. `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24` also covers older third-party actions that still
declare Node 20, without changing the project's Node 22 build runtime.
The macOS matrix explicitly selects `app,dmg`: a DMG-only Tauri build cleans the temporary app and
does not emit its signed updater archive. The source gate protects this target selection; publication
also requires exactly one actual macOS updater archive and its signature before it can proceed.

Vercel Git integration deploys only main pushes, as constrained by `vercel.json`. The public website queries the latest stable
release when visited; it does not need redeployment after a tag. Its last deployed trusted download
snapshot is a fallback for network failures or GitHub API rate limits.

The feed belongs to the configured repository, never this template's source. Runtime defaults to updates
off when repository/key setup is absent. Debug builds never check. A manual check only checks. The
footer version downloads an available update explicitly. Download progress is synchronized in About
and beside the footer version, including across page navigation. After signature verification,
matching primary “Install update” actions appear in both places and install/restart on selection.
Both actions share the same controller and wait for settings saves and Git writes before installation.
Checks time out after 15 seconds. Explicit downloads use a separate five-minute deadline rather than
inheriting that short check timeout. Progress feedback is deduplicated and throttled to 100 ms, with
completion retained. It updates existing controls without remounting the repository or rebuilding
version controls on each chunk; disposed windows release resources without attaching late update controls.

About displays the offered update notes and bounded local published release records. Full history stays in the repository
and release assets. No generated `latest.json`, private keys, installers or historical archives enter the
frontend bundle. The manifest is created once after all matrix builds to avoid concurrent upload races.
Stable publication serializes its final job and explicitly selects Latest only when no higher published
stable version exists. This covers the first release and prevents a slower older build from replacing
a newer version. GitHub's legacy label left the first release without a Latest designation in actual
acceptance; explicit selection keeps the updater feed and website API available. Website download
classification and build-time generation share the same pure module.

## Chinese and English release notes

Maintain English changes in `changes/unreleased.md` and Chinese changes in
`changes/unreleased.zh.md`. Release preparation and CI require a nonempty Chinese summary;
English notes also retain the actual commit range. Do not append untranslated commit subjects to
the Chinese notes. Both source summaries remain independent of the interface language catalogs.
Keep these summaries concise and user-facing: combine related improvements and omit internal
implementation or workflow detail that does not help users understand a change. The English output adds actual tag-range commit
subjects automatically; the Chinese output uses the authored summary only. The local preparation
check reserves 512 characters for its release commit and ignores automatic archive commits when
measuring the final notes.

Publication emits `release-notes.en.md`, `release-notes.zh.md`, `CHANGELOG.en.md` and
`CHANGELOG.zh.md`. The GitHub release body contains both languages in marked sections. A separate bilingual Linux package table follows those sections, explaining AppImage versus DEB, system Git, checksums and the existing manual-update requirement. It stays outside the marked change notes, so updater feeds and archived change summaries retain their authored text. An explicitly requested clarification may append this guide to an already published release description without changing its tag, assets or signed update metadata. The updater,
download metadata and release records retain English `notes` for compatibility and add
`notesByLanguage: { en, zh }`. Simplified and Traditional Chinese display the same Chinese notes;
all other locales display English. Changing the interface language selects the retained metadata
without another network check. Old English-only records remain readable; the 0.1.0 source history
has been backfilled with authored Chinese notes.
The bounded Markdown renderer converts hyphen, asterisk, plus and copied bullet markers into actual
lists, including tab/NBSP separators and wrapped lines. Explicit list markers survive CSS resets in
both desktop and website; external HTML remains escaped.

The workflow archives both release fragments automatically. For optional local history recovery use
`rtk proxy node scripts/archive-release.mjs /path/release-fragment.md /path/releases.json /path/release-fragment.zh.md`.
The optional third argument keeps older English-only archival commands compatible. English
`CHANGELOG.md` remains a compatibility alias. These Markdown files and full histories stay outside
the desktop runtime bundle; only the offered update metadata is retained by the updater.

## Verification before publishing

For an explicitly requested local AI release preflight, follow
[gitgt-release-check](../.skillshare/skills/gitgt-release-check/SKILL.md): run local `pnpm check:ai`
and the existing source gate once. Knip candidates are checked against real callers and contracts;
clear behavior-preserving dead code may be removed, while unresolved ownership or compatibility stays
for user decision. Release intent
alone prompts a scoped optional UI review and runs no checks; accepted UI work follows the owning
design record. AI checks/reports/reviews do not run in Actions or the CI-used `check`/`verify` scripts.
The [release skill](../.skillshare/skills/gitgt-release/SKILL.md) uses the existing preparation script,
stages only the authorized tested scope and leaves packaging/publication to the selected workflow.

Run `pnpm verify:local`, review [changes/unreleased.md](../changes/unreleased.md), check branding/key setup,
and test installation/update between two signed versions on each target OS. Local checks here do not prove
Windows packaging or real signed upgrades; those need their CI/OS test environments.

For a self-hosted feed, configure `--update-endpoint "https://example.com/latest.json"` and a signing public key. The manifest must contain a version, notes/date and per-platform actual URL/signature. Keep the stable endpoint HTTPS and credential-free. Never publish an unsigned update or a fabricated download manifest.

## Local macOS acceptance packages

When no `APPLE_SIGNING_IDENTITY` is provided, `pnpm app:build` applies an
ad-hoc signature to the complete macOS application. A caller-provided distribution identity is
preserved. Ad-hoc signing verifies local package integrity; it is not Developer ID signing or
notarization.

For unattended DMG creation use:

```sh
rtk proxy env CI=true TAURI_BUNDLER_DMG_IGNORE_CI=false pnpm app:build -- --ci --bundles app,dmg
```

Tauri uses `CI=true` to skip the Finder AppleScript layout step, which can time out on a desktop with
unavailable automation. The resulting DMG still contains the application and Applications link.
Verify its read-only mount, application signature and launch separately.

Hide retains the active independent window and process. Finder/Dock reopen and single-instance events
share the last active window, including repeated activation events; a closed window clears its remembered
label. Application restart remains a separate confirmed action that replaces the process.

## Development and production coexistence

`app.config.json.development` owns GitGT Dev and its distinct reverse-DNS identifier. `pnpm app:dev`
and `pnpm app:build:dev` apply an in-memory Tauri config overlay without changing checked-in production
metadata. Development builds use `src-tauri/target/development`, distinct OS settings/WebView directories,
first-paint/browser keys and single-instance socket/mutex/D-Bus names. Update artifacts are disabled and
native updater initialization also requires the actual production identifier. Separate windows inherit
the running build's name. Normal `pnpm app:build` and the tag workflow remain production.

Application data is isolated; user-selected Git repositories and system Git configuration remain real
shared Git data. Neither channel silently changes refs, copies credentials or bypasses Git locks to run
alongside the other. Development tests use isolated fixture repositories.

The local generated key pair is outside the project. Only the public key belongs in product metadata.
For an unencrypted key pair, the password Secret is optional. Keep the same private key for future
releases and back it up securely. GitHub Secrets cannot prove an artifact signature until a build runs;
the release workflow verifies signatures before it publishes.

## Post-release update acceptance

The production feed and release-history/download assets must be reachable publicly after the Latest
label is set. Enabled automatic checks run at launch and when Settings opens, with a shared
five-minute cooldown. Manual checks are immediate. Offered update notes appear with a newer version and are
hidden when the application is current.

The first macOS release was tested using a disposable locally packaged 0.0.9 application and the real
public 0.1.0 updater archive. Discovery, notes, signature-verified download, explicit installation,
automatic restart and preference retention passed. The initial package did not generate updater
artifacts; its runtime retained the real feed and public key. Production files and tags were kept
unchanged, and the temporary test copies were removed. This does not establish Windows/Linux or Intel
GUI upgrade acceptance; see [verification](verification.md).

Version 0.1.1 was published by the tag workflow after macOS Universal, Windows x64 and Linux x64
source/build gates succeeded. Publication verified every updater signature before exposing the
stable feed. Public `latest.json` and download metadata were checked at version 0.1.1 with
Chinese/English notes and one installer per platform. The downloaded macOS update application
reports the production identifier/version, contains both arm64 and x86_64, and passes strict
local code-signature validation. These checks do not establish Windows/Linux GUI installation,
macOS notarization or a new signed two-version GUI upgrade.

Updater manifests retain `notesByLanguage` and also carry marked bilingual sections in `notes`.
This supports clients exposing only the update body. The UI extracts Chinese for Simplified/Traditional
Chinese and English for other locales; raw manifest notes remain available when the plugin omits body.
