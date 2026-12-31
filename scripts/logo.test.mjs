import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { logoGeometry, logoMarkup } from './logo.mjs'

test('the standalone generator reproduces the shipped artwork without editing application code', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'gitgt-logo-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'scripts'))
  mkdirSync(join(root, 'assets'))
  const cli = join(root, 'scripts/logo.mjs')
  copyFileSync(new URL('./is-main.mjs', import.meta.url), join(root, 'scripts/is-main.mjs'))
  copyFileSync(new URL('./logo.mjs', import.meta.url), cli)
  execFileSync(process.execPath, [cli], { cwd: root, stdio: 'pipe' })
  for (const file of [
    'assets/icon.svg',
    'assets/icon-macos.svg',
    'assets/logo.svg',
    'assets/logo-monochrome.svg',
    'design/logo/construction.svg',
    'design/logo/wireframe.svg',
    'design/logo/iterations/03-circular-canopy.svg',
  ]) {
    assert.equal(
      readFileSync(join(root, file), 'utf8'),
      readFileSync(new URL('../' + file, import.meta.url), 'utf8'),
      file,
    )
  }
  assert.deepEqual(
    JSON.parse(readFileSync(join(root, 'design/logo/geometry.json'), 'utf8')),
    logoGeometry(),
  )
})

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)
test('the circular tree has equal four-sided padding and a golden bounding-area ratio', () => {
  const g = logoGeometry(),
    { x, y, scale } = g.transform
  const left = x - (g.width / 2) * scale,
    right = x + (g.width / 2) * scale
  const top = y - g.radius * scale,
    bottom = y + g.base.bottom * scale
  for (const gap of [
    left - g.frame.origin,
    g.frame.origin + g.frame.size - right,
    top - g.frame.origin,
    g.frame.origin + g.frame.size - bottom,
  ])
    close(gap, g.padding)
  close(g.frame.size ** 2 / g.artworkSize ** 2, g.phi)
  close(right - left, bottom - top)
})
test('branch centerlines meet endpoint circles and use exact concentric circular construction', () => {
  const g = logoGeometry()
  g.upperEnds.forEach((p, i) => {
    close(Math.hypot(p.x, p.y), g.innerRing)
    close(Math.hypot(p.x - g.nodes[i + 1].x, p.y - g.nodes[i + 1].y), g.radius)
  })
  g.arcEnds.forEach((p, i) => {
    close(Math.hypot(p.x, p.y), g.outerRing)
    close(Math.hypot(p.x - g.nodes[i + 3].x, p.y - g.nodes[i + 3].y), g.radius)
  })
  for (const trunk of g.trunks) {
    close(Math.hypot(trunk.x, trunk.top), g.outerRing)
    close(trunk.bottom + g.stroke / 2, g.base.bottom)
  }
  close(g.outerRing / g.innerRing, g.phi)
  close(g.base.width / g.base.height, g.phi ** 4)
  close(g.base.height / g.base.radius, g.phi ** 3)
})
test('the delivered mark retains only five equal nodes and a subtly rounded base', () => {
  const svg = logoMarkup()
  assert.equal((svg.match(/<circle /g) ?? []).length, 5)
  assert.equal((svg.match(/ r="1"/g) ?? []).length, 5)
  assert.match(svg, /<rect[^>]+rx=/)
  const g = logoGeometry()
  assert.ok(g.base.radius > 0 && g.base.radius < g.base.height / 4)
})

test('the small crossbar bisects the visible worktree opening without extending its silhouette', () => {
  const g = logoGeometry()
  close(g.crossbar.y - g.crossbar.top, g.crossbar.bottom - g.crossbar.y)
  close(g.crossbar.left, g.trunks[0].x)
  close(g.crossbar.right, g.trunks[1].x)
  assert.ok(g.crossbar.y - g.stroke / 2 > g.crossbar.top)
  assert.ok(g.crossbar.y + g.stroke / 2 < g.crossbar.bottom)
})

test('node centers coincide with the axis and horizontal construction-circle intersections', () => {
  const g = logoGeometry()
  for (const node of g.nodes.slice(0, 3)) close(node.y, 0)
  for (const node of g.nodes.slice(1, 3)) close(Math.abs(node.x), g.innerRing)
  for (const node of g.nodes.slice(3)) {
    close(node.y, g.outerRing / 2)
    close(Math.hypot(node.x, node.y), g.outerRing)
  }
})
