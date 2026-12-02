export const isImagePath = (path: string) => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(path)
export function safeSvg(source: string): string {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('Unsupported SVG')
  const xml = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = xml.documentElement
  if (root.localName !== 'svg' || xml.querySelector('parsererror')) throw new Error('Invalid SVG')
  const allowed = new Set([
    'svg',
    'g',
    'path',
    'rect',
    'circle',
    'ellipse',
    'line',
    'polyline',
    'polygon',
    'text',
    'tspan',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
    'mask',
    'use',
    'title',
    'desc',
  ])
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (!allowed.has(el.localName)) {
      el.remove()
      continue
    }
    for (const attr of [...el.attributes]) {
      if (
        /^on/i.test(attr.name) ||
        ['style', 'class'].includes(attr.name) ||
        (/href$/i.test(attr.name) && !attr.value.startsWith('#')) ||
        /(?:https?:|file:|data:|javascript:|@import)/i.test(attr.value) ||
        (/url\s*\(/i.test(attr.value) && !/^url\(\s*#[\w.-]+\s*\)$/.test(attr.value))
      )
        el.removeAttribute(attr.name)
    }
  }
  const box = (root.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const width = parseFloat(root.getAttribute('width') || '') || box[2] || 512
  const height = parseFloat(root.getAttribute('height') || '') || box[3] || 512
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096 || width * height > 16_777_216)
    throw new Error('SVG dimensions exceed preview limit')
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  return new XMLSerializer().serializeToString(root)
}
