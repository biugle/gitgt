import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const workflowValue = (expression) => '$' + '{{ ' + expression + ' }}'
const shellVariable = (name) => '$' + '{' + name + '}'

export function checkWorkflowTriggers(
  release,
  website,
  releaseApi = readFileSync('scripts/release-github.mjs', 'utf8'),
) {
  const trigger = release.match(/^on:\n([\s\S]*?)(?=^permissions:)/m)?.[1] ?? ''
  const triggerNames = Array.from(trigger.matchAll(/^  ([\w-]+):/gm), (match) => match[1])
  if (
    triggerNames.join(',') !== 'push,workflow_dispatch' ||
    !/^  push:\n    tags: \[(['"]?)v\*\1\]\s*$/m.test(trigger) ||
    !/^  workflow_dispatch:\n    inputs:\n      tag:\n        description: .+\n        required: true\n        type: string\s*$/m.test(
      trigger,
    )
  )
    throw new Error('Release must use version-tag pushes and explicit existing-draft recovery only')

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
  if (release.includes('uploadUpdaterJson:') || !release.includes('includeUpdaterJson: false'))
    throw new Error('Tauri matrix builds must leave updater metadata to publication')
  if (!release.includes('tauriScript: pnpm exec node scripts/native.mjs'))
    throw new Error('Release builds must run the native launcher through the pinned pnpm runtime')

  const prepareJob = release.match(/^  prepare:\n([\s\S]*?)(?=^  source:)/m)?.[1] ?? ''
  const publishJob = release.match(/^  publish:\n([\s\S]*)$/m)?.[1] ?? ''
  if (
    !/^permissions:\n  contents: read\s*$/m.test(release) ||
    !/^    permissions:\n      contents: write\s*$/m.test(prepareJob) ||
    !/^    permissions:\n      contents: write\s*$/m.test(publishJob) ||
    !prepareJob.includes('GITHUB_TOKEN: ' + workflowValue('github.token')) ||
    !publishJob.includes('GITHUB_TOKEN: ' + workflowValue('github.token'))
  )
    throw new Error(
      'Only release preparation/publication may receive a write token, scoped to contents',
    )

  const sourceShaRef = 'ref: ' + workflowValue('needs.prepare.outputs.source_sha')
  const workflowToolsCheckout =
    'ref: ' + workflowValue('github.sha') + '\n          path: .workflow-tools'
  if (
    !release.includes('github.event.inputs.tag || github.ref') ||
    !release.includes('refs/heads/' + shellVariable('DEFAULT_BRANCH')) ||
    !release.includes('node .workflow-tools/scripts/release-github.mjs prepare') ||
    !release.includes(workflowToolsCheckout) ||
    !release.includes('cd .workflow-tools') ||
    !release.includes('node scripts/check-workflows.mjs') ||
    !release.includes(
      'GITHUB_REF_NAME="' + shellVariable('tag') + '" node scripts/release-preflight.mjs',
    ) ||
    !release.includes('source_sha: ' + workflowValue('steps.prepare.outputs.source_sha')) ||
    release.split(sourceShaRef).length - 1 !== 3
  )
    throw new Error('Recovery must use current workflow tools and build the immutable tag commit')

  if (
    !releaseApi.includes("'/releases/tags/' + encodeURIComponent(tag)") ||
    !releaseApi.includes("this.request('GET', path, { allowNotFound: true })") ||
    !releaseApi.includes("this.request('POST', this.repositoryPath + '/releases'") ||
    !/this\.request\(\s*'PATCH',\s*this\.repositoryPath \+ '\/releases\/' \+ releaseId/m.test(
      releaseApi,
    ) ||
    !/this\.request\(\s*'DELETE',\s*this\.repositoryPath \+ '\/releases\/assets\/' \+ id/m.test(
      releaseApi,
    ) ||
    !releaseApi.includes('makeLatest') ||
    !/transport\(\s*endpoint,\s*\{\s*method: 'POST'/m.test(releaseApi) ||
    !releaseApi.includes('uploads.github.com') ||
    /graphql/i.test(releaseApi) ||
    releaseApi.includes("this.request('GET', this.repositoryPath + '/releases/'")
  )
    throw new Error(
      'Draft reads must use the tag endpoint; release mutations must use REST writes without numeric-ID reads',
    )

  const build = release.match(/^  build:\n([\s\S]*?)(?=^  publish:)/m)?.[1] ?? ''
  const publish = release.match(/^  publish:\n([\s\S]*)$/m)?.[1] ?? ''
  const artifactName = 'name: release-assets-' + workflowValue('matrix.target')
  const tagOutput = 'tagName: ' + workflowValue('needs.prepare.outputs.tag')
  const draftTagDownload = 'gh release download "v' + shellVariable('VERSION') + '"'
  if (
    !build.includes('steps.bundle.outputs.artifactPaths') ||
    !build.includes('scripts/release-artifacts.mjs') ||
    !build.includes('TARGET_TRIPLE: ' + workflowValue('matrix.target')) ||
    !build.includes('actions/upload-artifact@v4') ||
    !build.includes(artifactName) ||
    build.includes('releaseId:') ||
    build.includes(tagOutput) ||
    build.includes('releaseDraft:') ||
    build.includes('GITHUB_TOKEN:')
  )
    throw new Error('Platform builds must stage artifacts without accessing the draft release')
  if (
    !publish.includes('actions/download-artifact@v4') ||
    !publish.includes('pattern: release-assets-*') ||
    !publish.includes('node .workflow-tools/scripts/release-github.mjs upload-assets') ||
    !publish.includes('node .workflow-tools/scripts/release-github.mjs publish') ||
    publish.includes(draftTagDownload) ||
    publish.includes('gh release upload') ||
    publish.includes('gh api --method PATCH') ||
    publish.includes('release_id=$(gh release view')
  )
    throw new Error(
      'Publish must upload staged artifacts and transition the draft without REST reads',
    )
  if (
    !publish.includes('needs: [prepare, build]') ||
    !publish.includes('group: release-publication') ||
    !publish.includes('node scripts/select-release-latest.mjs') ||
    !publish.includes('node scripts/make-downloads.mjs release-assets') ||
    !publish.includes('node scripts/verify-public-release.mjs') ||
    publish.includes('make_latest=legacy')
  )
    throw new Error(
      'Publication must wait for the full matrix and select the stable latest release',
    )

  const mac = release.match(
    /- name: macOS Universal\n([\s\S]*?)(?=\n          - name:|\n    name:)/,
  )?.[1]
  if (!mac || !/^\s+bundles: app,dmg\s*$/m.test(mac))
    throw new Error('macOS must build app and DMG to emit the signed updater archive')
  const windows = release.match(/- name: Windows x64\n([\s\S]*?)(?=\n    name:)/)?.[1]
  if (!windows || !/^\s+bundles: nsis\s*$/m.test(windows) || release.includes('- name: Linux'))
    throw new Error('Releases require exactly macOS Universal and Windows x64 installers')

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

  if (!release.includes('name: Restore published history'))
    throw new Error('Publication must restore authoritative release history')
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) checkWorkflows()
