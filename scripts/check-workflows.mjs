import { readFileSync } from 'node:fs'

export function checkWorkflowTriggers(release, website) {
  const trigger = (source) => source.match(/^on:\n([\s\S]*?)(?=^\S)/m)?.[1] ?? ''
  if (!/^  push:\n    tags: \[(['"]?)v\*\1\]\s*$/.test(trigger(release)))
    throw new Error('Release must trigger only on pushed v* tags')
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
    !release.includes('actions/github-script@v7') ||
    !release.includes('archive-release-bot.cjs') ||
    release.indexOf('Archive release metadata with bot') <
      release.indexOf('node scripts/verify-public-release.mjs')
  )
    throw new Error('The archive bot must run after public release verification')
}
export function checkWorkflows() {
  checkWorkflowTriggers(
    readFileSync('.github/workflows/release.yml', 'utf8'),
    JSON.parse(readFileSync('vercel.json', 'utf8')),
  )
}
