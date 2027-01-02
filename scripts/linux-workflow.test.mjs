import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const workflow = readFileSync('.github/workflows/linux.yml', 'utf8')

test('manual and tagged Linux builds share a pinned read-only job without signing keys', () => {
  assert.equal(workflow, readFileSync('templates/github/workflows/linux.yml', 'utf8'))
  assert.match(
    workflow,
    /^on:\n  workflow_dispatch:\n  workflow_call:\n    inputs:\n      source_sha:\n        required: true\n        type: string\npermissions:\n  contents: read\njobs:\n  package:/m,
  )
  assert.match(
    workflow,
    /ref: \$\{\{ inputs\.source_sha \|\| github\.sha \}\}\n +persist-credentials: false/,
  )
  assert.doesNotMatch(
    workflow,
    /secrets\.|write-all|:\s*write\b|\bgh release\b|git push|uses: \.\/|tauri-action|rust-cache|actions\/cache|release-assets|latest\.json|downloads\.json/,
  )
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const job = release.slice(release.indexOf('  linux:\n'), release.indexOf('  publish:\n'))
  assert.match(job, /needs: prepare/)
  assert.match(job, /contents: read/)
  assert.match(job, /uses: \.\/\.github\/workflows\/linux\.yml/)
  assert.ok(job.includes('source_sha: ${{ needs.prepare.outputs.source_sha }}'))
  assert.doesNotMatch(job, /secrets:|contents: write/)
  const publish = release.slice(release.indexOf('  publish:\n'))
  const steps = [
    'needs: [prepare, build, linux]',
    'name: GitGT-linux-x64-${{ needs.prepare.outputs.source_sha }}',
    'sha256sum -c SHA256SUMS.txt',
    'cp -- linux-packages/*.deb linux-packages/*.AppImage release-assets/',
    'node scripts/make-downloads.mjs release-assets',
    'gh release upload "v${VERSION}" linux-packages/*.deb linux-packages/*.AppImage',
    '--draft=false',
    'node scripts/verify-public-release.mjs',
  ]
  let cursor = -1
  for (const step of steps) {
    const at = publish.indexOf(step)
    assert.ok(at > cursor, step)
    cursor = at
  }
})

test('Linux artifact upload follows the native build and requires both package formats', () => {
  assert.match(workflow, /dpkg-deb --field .* Version/)
  assert.ok(workflow.includes('_${version}_amd64.AppImage'))
  const build = workflow.indexOf('pnpm app:build --bundles deb,appimage')
  const verify = workflow.indexOf('sha256sum -- *.deb *.AppImage > SHA256SUMS.txt')
  const upload = workflow.indexOf('uses: actions/upload-artifact@')
  assert.ok(build >= 0 && build < verify && verify < upload)
  assert.match(workflow, /pnpm install --frozen-lockfile/)
  assert.match(workflow, /\$\{#deb\[@\]\} != 1 \|\| \$\{#image\[@\]\} != 1/)
  assert.match(workflow, /dpkg-deb --field .* Architecture.*amd64/)
  assert.match(workflow, /file -b .*x86-64/)
  assert.match(
    workflow,
    /path: src-tauri\/target\/release\/bundle\/packages\/\n +if-no-files-found: error/,
  )
})
