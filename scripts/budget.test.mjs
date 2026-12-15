import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

test('desktop budget counts boot assets once, nested lazy chunks only in total, and enforces both ceilings', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'gitgt-budget-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const dist = join(cwd, 'dist')
  mkdirSync(join(dist, 'assets', 'nested'), { recursive: true })
  const asset = (name, body) => {
    writeFileSync(join(dist, name), body)
    return gzipSync(body).length
  }
  const initial =
    asset('theme-boot.js', 'applyTheme()') +
    asset('assets/main.js', 'start()') +
    asset('assets/style.css', 'body { margin: 0 }')
  const total = initial + asset('assets/nested/lazy.js', 'openSettings()')
  asset('assets/font.woff2', 'not part of JS/CSS')
  const html = `<script src="/theme-boot.js"></script>
    <link rel="preload" href="./theme-boot.js?v=1" as="script">
    <script type="module" src="/assets/main.js"></script>
    <link rel="stylesheet" href='assets/style.css'>`
  asset('index.html', html)
  const run = (initialGzipBytes, totalGzipBytes, development = false) => {
    writeFileSync(
      join(cwd, 'app.config.json'),
      JSON.stringify({ budgets: { initialGzipBytes, totalGzipBytes } }),
    )
    return spawnSync(process.execPath, [fileURLToPath(new URL('./budget.mjs', import.meta.url))], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, VITE_GITGT_DEVELOPMENT: String(development) },
    })
  }
  const exact = run(initial, total)
  assert.equal(exact.status, 0, exact.stderr)
  assert.ok(
    exact.stdout.includes(`gzip: ${initial} / ${initial} bytes; total: ${total} / ${total} bytes`),
  )
  assert.match(run(initial - 1, total).stderr, /Initial JS \+ CSS exceeds/)
  assert.equal(run(initial - 1, total, true).status, 0)
  assert.match(run(initial, total - 1, true).stderr, /Total runtime bundle exceeds/)
  writeFileSync(join(cwd, 'outside.js'), 'not a packaged file')
  asset('index.html', html + '<script src="../outside.js"></script>')
  assert.match(run(initial, total).stderr, /Missing initial desktop asset/)
})
