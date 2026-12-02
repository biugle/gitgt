import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const n = (value) => Number(value.toFixed(6))
const point = (x, y) => ({ x, y })

/** Circular construction in node-radius units; no hand-fitted Bezier curves. */
export function logoGeometry() {
  const phi = (1 + Math.sqrt(5)) / 2
  const radius = 1
  const innerRing = phi ** 2
  const outerRing = phi ** 3
  const upperAngle = 0
  const lowerAngle = Math.PI / 6
  const upper = point(innerRing * Math.cos(upperAngle), innerRing * Math.sin(upperAngle))
  const lower = point(outerRing * Math.cos(lowerAngle), outerRing * Math.sin(lowerAngle))
  const nodes = [point(0, 0), point(-upper.x, upper.y), upper, point(-lower.x, lower.y), lower]
  const upperJoint = point(0, innerRing)
  const lowerJoint = point(0, outerRing)
  const upperIntersectionAngle = 2 * Math.asin(radius / (2 * innerRing))
  const upperEnds = [
    point(
      -innerRing * Math.cos(upperIntersectionAngle),
      innerRing * Math.sin(upperIntersectionAngle),
    ),
    point(
      innerRing * Math.cos(upperIntersectionAngle),
      innerRing * Math.sin(upperIntersectionAngle),
    ),
  ]
  const intersectionAngle = 2 * Math.asin(radius / (2 * outerRing))
  const arcAngle = lowerAngle + intersectionAngle
  const arcEnds = [
    point(-outerRing * Math.cos(arcAngle), outerRing * Math.sin(arcAngle)),
    point(outerRing * Math.cos(arcAngle), outerRing * Math.sin(arcAngle)),
  ]
  const stroke = 2 / phi ** 2
  const width = 2 * (lower.x + radius)
  const bottom = width - radius
  const base = {
    width: 2 * phi ** 2,
    height: stroke,
    radius: stroke / phi ** 3,
    top: bottom - stroke,
    center: bottom - stroke / 2,
    bottom,
  }
  const trunks = [-radius / 2, radius / 2].map((x) => ({
    x,
    top: Math.sqrt(outerRing ** 2 - x ** 2),
    bottom: base.center,
  }))
  const crossbar = {
    left: trunks[0].x,
    right: trunks[1].x,
    top: lowerJoint.y + stroke / 2,
    bottom: base.top,
  }
  crossbar.y = (crossbar.top + crossbar.bottom) / 2
  const frame = { origin: 1.125, size: 21.75, radius: 21.75 / phi ** 3 }
  const macos = { scale: 0.9, inset: (24 * (1 - 0.9)) / 2 }
  const artworkSize = frame.size / Math.sqrt(phi)
  const scale = artworkSize / width
  const edge = (24 - artworkSize) / 2
  const transform = { x: 12, y: edge + scale * radius, scale }
  return {
    phi,
    radius,
    innerRing,
    outerRing,
    upperAngle,
    lowerAngle,
    nodes,
    upperJoint,
    lowerJoint,
    upperEnds,
    arcEnds,
    stroke,
    width,
    base,
    trunks,
    crossbar,
    frame,
    macos,
    artworkSize,
    padding: (frame.size - artworkSize) / 2,
    transform,
  }
}

export function logoMarkup(ink = 'currentColor') {
  const g = logoGeometry()
  const line = `M0 1V${n(g.outerRing)}${g.upperEnds.map((e, i) => `M0 ${n(g.innerRing)}A${n(g.innerRing)} ${n(g.innerRing)} 0 0 ${i === 0 ? 1 : 0} ${n(e.x)} ${n(e.y)}`).join('')}${g.arcEnds.map((e, i) => `M0 ${n(g.outerRing)}A${n(g.outerRing)} ${n(g.outerRing)} 0 0 ${i === 0 ? 1 : 0} ${n(e.x)} ${n(e.y)}`).join('')}${g.trunks.map((t) => `M${n(t.x)} ${n(t.top)}V${n(t.bottom)}`).join('')}M${n(g.crossbar.left)} ${n(g.crossbar.y)}H${n(g.crossbar.right)}`
  return `<g transform="translate(${n(g.transform.x)} ${n(g.transform.y)}) scale(${n(g.transform.scale)})" fill="${ink}" stroke="none"><path d="${line}" fill="none" stroke="${ink}" stroke-width="${n(g.stroke)}" stroke-linecap="round" stroke-linejoin="round"/>${g.nodes.map((c) => `<circle cx="${n(c.x)}" cy="${n(c.y)}" r="1"/>`).join('')}<rect x="${n(-g.base.width / 2)}" y="${n(g.base.top)}" width="${n(g.base.width)}" height="${n(g.base.height)}" rx="${n(g.base.radius)}"/></g>`
}

function generate() {
  const g = logoGeometry()
  const frame = `<rect x="${g.frame.origin}" y="${g.frame.origin}" width="${g.frame.size}" height="${g.frame.size}" rx="${n(g.frame.radius)}" fill="#292832"/>`
  for (const [file, ink, background] of [
    ['icon.svg', '#f1f0f4', true],
    ['logo.svg', '#f1f0f4', false],
    ['logo-monochrome.svg', '#000', false],
  ]) {
    writeFileSync(
      resolve(root, 'assets', file),
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24">\n${background ? frame : ''}\n${logoMarkup(ink)}\n</svg>\n`,
    )
  }
  writeFileSync(
    resolve(root, 'assets/icon-macos.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24"><g transform="translate(${n(g.macos.inset)} ${n(g.macos.inset)}) scale(${g.macos.scale})">${frame}${logoMarkup('#f1f0f4')}</g></svg>\n`,
  )
  const icons = resolve(root, 'src/lib/icons.ts')
  const source = readFileSync(icons, 'utf8')
  if (!/  gitgt:\n    '[^\n]*',/.test(source)) throw new Error('GitGT icon slot was not found')
  writeFileSync(
    icons,
    source.replace(/  gitgt:\n    '[^\n]*',/, `  gitgt:\n    '${logoMarkup()}',`),
  )
  const archive = resolve(root, 'design/logo')
  mkdirSync(resolve(archive, 'iterations'), { recursive: true })
  writeFileSync(resolve(archive, 'geometry.json'), JSON.stringify(g, null, 2) + '\n')
  const circles = [g.innerRing, g.outerRing]
    .map((r) => `<circle cx="0" cy="0" r="${n(r)}"/>`)
    .join('')
  const corners = [-1, 1]
    .flatMap((x) =>
      [g.base.top + g.base.radius, g.base.bottom - g.base.radius].map(
        (y) =>
          `<circle cx="${n(x * (g.base.width / 2 - g.base.radius))}" cy="${n(y)}" r="${n(g.base.radius)}"/>`,
      ),
    )
    .join('')
  const guides = `<g transform="translate(${n(g.transform.x)} ${n(g.transform.y)}) scale(${n(g.transform.scale)})" fill="none" stroke="#60a5fa" stroke-width=".04" opacity=".65">${circles}${g.nodes.map((c) => `<circle cx="${n(c.x)}" cy="${n(c.y)}" r="1"/>`).join('')}${corners}<path d="M0 -5V${n(g.base.bottom)}M${n(-g.width / 2)} 0H${n(g.width / 2)}M${n(-g.width / 2)} ${n(g.outerRing / 2)}H${n(g.width / 2)}" stroke-dasharray=".12 .12"/></g>`
  const square = `<rect x="${n((24 - g.artworkSize) / 2)}" y="${n((24 - g.artworkSize) / 2)}" width="${n(g.artworkSize)}" height="${n(g.artworkSize)}" fill="none" stroke="#fbbf24" stroke-width=".05" stroke-dasharray=".2 .15"/>`
  writeFileSync(
    resolve(archive, 'construction.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" fill="#17171f"/>${frame}${logoMarkup('#f1f0f4')}${guides}${square}</svg>\n`,
  )
  const transform = `translate(${n(g.transform.x)} ${n(g.transform.y)}) scale(${n(g.transform.scale)})`
  const centerMarks = g.nodes
    .map((c) => `<path d="M${n(c.x - 0.18)} ${n(c.y)}h.36M${n(c.x)} ${n(c.y - 0.18)}v.36"/>`)
    .join('')
  const skeleton = logoMarkup('#202028')
    .replace(`fill="#202028" stroke="none"`, 'fill="none" stroke="#202028" stroke-width=".045"')
    .replace(`stroke-width="${n(g.stroke)}"`, 'stroke-width=".045"')
  writeFileSync(
    resolve(archive, 'wireframe.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" fill="#fff"/>${guides}${skeleton}<g transform="${transform}" fill="none" stroke="#202028" stroke-width=".035">${centerMarks}</g>${square}</svg>\n`,
  )
  writeFileSync(
    resolve(archive, 'iterations/03-circular-canopy.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24">${frame}${logoMarkup('#f1f0f4')}</svg>\n`,
  )
  console.log(
    `Generated circular tree; equal padding ${g.padding.toFixed(6)}, frame/artwork bounding-square area ratio ${g.phi.toFixed(6)}`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate()
