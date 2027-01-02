import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const workflow = readFileSync('.github/workflows/linux.yml', 'utf8')

test('Linux packaging requires an explicit, read-only run independent of signed publication', () => {
  assert.equal(workflow, readFileSync('templates/github/workflows/linux.yml', 'utf8'))
  assert.match(
    workflow,
    /^on:\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  package:/m,
  )
  assert.equal(workflow.match(/^  \S.*:$/gm)?.join(','), '  workflow_dispatch:,  package:')
  assert.match(workflow, /ref: \$\{\{ github.sha \}\}\n +persist-credentials: false/)
  assert.doesNotMatch(
    workflow,
    /secrets\.|write-all|:\s*write\b|\bgh release\b|git push|uses: \.\/|tauri-action|rust-cache|actions\/cache|release-assets|latest\.json|downloads\.json/,
  )
  for (const name of ['release', 'verify']) {
    const signed = readFileSync(`.github/workflows/${name}.yml`, 'utf8')
    assert.doesNotMatch(signed, /workflows\/linux\.yml|linux-x64|appimage|linux-packages/i)
  }
})

test('Linux artifact upload follows the native build and requires both package formats', () => {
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
