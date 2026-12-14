import { readFileSync } from 'node:fs'

export function checkWorkflowTriggers(release, website) {
  const trigger = release.match(/^on:\n([\s\S]*?)(?=^permissions:)/m)?.[1] ?? ''
  const triggerNames = Array.from(trigger.matchAll(/^  ([\w-]+):/gm), (match) => match[1])
  if (
    triggerNames.join(',') !== 'push,workflow_dispatch' ||
    !/^  push:\n    tags: \[(['"]?)v\*\1\]\s*$/m.test(trigger) ||
    !/^  workflow_dispatch:\n    inputs:\n      tag:\n        description: .+\n        required: true\n        type: string\s*$/m.test(
      trigger,
    )
  )
    throw new Error('Release must use version-tag pushes and explicit unpublished-tag dispatch')
  if (
    website.git?.deploymentEnabled?.main !== true ||
    website.git?.deploymentEnabled?.['*'] !== false ||
    Object.keys(website.git.deploymentEnabled).length !== 2
  )
    throw new Error('Vercel must deploy only main pushes')
  if (website.buildCommand !== 'pnpm site:build' || website.outputDirectory !== 'site-dist')
    throw new Error('Vercel must deploy the independent website output')
  if (
    !release.includes('needs: [prepare, build]') ||
    !release.includes('node scripts/verify-updater-assets.mjs release-assets')
  )
    throw new Error('Publication must await every build and verify updater signatures')
  if (
    release.includes('uploadUpdaterJson:') ||
    !release.includes('includeUpdaterJson: false') ||
    !release.includes('releaseDraft: true')
  )
    throw new Error(
      'Matrix uploads must preserve the draft and leave updater metadata to publication',
    )
  if (!release.includes('tauriScript: pnpm exec node scripts/native.mjs'))
    throw new Error('Release builds must run the native launcher through the pinned pnpm runtime')
  const recovery = release.match(
    /^          if \[\[ "\$\{GITHUB_EVENT_NAME\}" == "workflow_dispatch" \]\]; then\n([\s\S]*?)\n          else\n([\s\S]*?)\n          fi/m,
  )
  const prepare = release.match(/^  prepare:\n([\s\S]*?)(?=^  source:)/m)?.[1] ?? ''
  if (
    !release.includes('ref: ${{ github.ref }}') ||
    !recovery ||
    !recovery[1].includes('gh release create') ||
    !recovery[1].includes('This version is already published') ||
    !recovery[2].includes('gh release create') ||
    prepare.includes('gh release edit') ||
    !release.includes('GITHUB_REF_NAME="${tag}" node scripts/release-preflight.mjs') ||
    !release.includes('git fetch origin "refs/tags/${tag}:refs/tags/${tag}"') ||
    !release.includes(
      'RELEASE_SOURCE_SHA="${source_sha}" node scripts/release-notes.mjs "${version}"',
    ) ||
    !release.includes('tagName: ${{ needs.prepare.outputs.tag }}') ||
    !release.includes('source_sha: ${{ steps.prepare.outputs.source_sha }}') ||
    (release.match(/ref: \$\{\{ needs\.prepare\.outputs\.source_sha \}\}/g) ?? []).length !== 3
  )
    throw new Error(
      'Manual dispatch must start or resume an unpublished tag and build its immutable commit',
    )
  if (
    !release.includes('gh release view "${tag}" --json assets --jq \'.assets[].name\'') ||
    !release.includes('gh release delete-asset "${tag}" "${asset_name}" --yes') ||
    release.includes('gh api "repos/${GITHUB_REPOSITORY}/releases/${release_id}"') ||
    release.includes('releases/${release_id}/assets')
  )
    throw new Error(
      'Draft recovery must inspect and clean assets through the tag-based release CLI',
    )
  const mac = release.match(
    /- name: macOS Universal\n([\s\S]*?)(?=\n          - name:|\n    name:)/,
  )?.[1]
  if (!mac || !/^\s+bundles: app,dmg\s*$/m.test(mac))
    throw new Error('macOS must build app and DMG to emit the signed updater archive')
  const windows = release.match(/- name: Windows x64\n([\s\S]*?)(?=\n    name:)/)?.[1]
  if (!windows || !/^\s+bundles: nsis\s*$/m.test(windows) || release.includes('- name: Linux'))
    throw new Error('Releases require exactly macOS Universal and Windows x64 installers')
  if (
    !release.includes('group: release-publication') ||
    !release.includes('node scripts/select-release-latest.mjs') ||
    release.includes('make_latest=legacy')
  )
    throw new Error('Stable publication must serialize semantic latest selection explicitly')
  if (release.includes('git push'))
    throw new Error('Release history must use non-forced bot API updates')
  const shared = release.match(/^  source:\n([\s\S]*?)(?=^  build:)/m)?.[1] ?? ''
  if (
    !release.includes('needs: [prepare, source]') ||
    !release.includes('      - run: pnpm check:rust') ||
    !release.includes('      - run: pnpm test:rust') ||
    !shared.includes('      - run: pnpm check\n') ||
    !shared.includes('      - run: pnpm site:build')
  )
    throw new Error('Release requires shared source checks and every target native gate')
  if (
    !release.includes('node scripts/verify-public-release.mjs') ||
    !release.includes('name: Restore published history')
  )
    throw new Error('Publication must restore authoritative history and verify public metadata')
  if (
    !release.includes('actions/checkout@v6') ||
    !release.includes('actions/setup-node@v6') ||
    !release.includes('actions/upload-artifact@v6') ||
    !release.includes('actions/download-artifact@v7') ||
    !release.includes('actions/github-script@v8') ||
    !release.includes('pnpm/action-setup@v5') ||
    /uses: actions\/(?:checkout|setup-node|upload-artifact)@v[1-5](?:\s|$)|uses: actions\/download-artifact@v[1-6](?:\s|$)|uses: actions\/github-script@v[1-7](?:\s|$)|uses: pnpm\/action-setup@v[1-4](?:\s|$)/m.test(
      release,
    ) ||
    !release.includes('archive-release-bot.cjs') ||
    release.indexOf('Archive release metadata with bot') <
      release.indexOf('node scripts/verify-public-release.mjs')
  )
    throw new Error('Use Node 24 Actions and archive only after public release verification')
}
export function checkWorkflows() {
  checkWorkflowTriggers(
    readFileSync('.github/workflows/release.yml', 'utf8'),
    JSON.parse(readFileSync('vercel.json', 'utf8')),
  )
}
