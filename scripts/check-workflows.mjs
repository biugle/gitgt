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
  const mac = release.match(/- name: macOS Universal\n([\s\S]*?)(?=\n          - name:)/)?.[1]
  if (!mac || !/^\s+bundles: app,dmg\s*$/m.test(mac))
    throw new Error('macOS must build app and DMG to emit the signed updater archive')
  const linux = release.match(/- name: Linux x64\n([\s\S]*?)(?=\n    name:)/)?.[1]
  if (!linux || !/^\s+bundles: appimage\s*$/m.test(linux))
    throw new Error('Linux releases must provide one AppImage installer')
  if (
    !release.includes('group: release-publication') ||
    !release.includes('node scripts/select-release-latest.mjs') ||
    release.includes('make_latest=legacy')
  )
    throw new Error('Stable publication must serialize semantic latest selection explicitly')
  if (release.includes('git push'))
    throw new Error('Release must not push automatic source commits')
}
export function checkWorkflows() {
  checkWorkflowTriggers(
    readFileSync('.github/workflows/release.yml', 'utf8'),
    JSON.parse(readFileSync('vercel.json', 'utf8')),
  )
}
