import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { agentImages, monochromeAgent } from './icons'
import { AI_AGENTS } from './preferences'

const logos = import.meta.glob<string>('./agent-icons/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})

it('uses the one-color Antigravity icon from the Google press kit', () => {
  // Pin the upstream download so a generic flight symbol cannot silently replace it.
  const source = logos['./agent-icons/antigravity.svg'].replaceAll('\r\n', '\n')
  expect(createHash('sha256').update(source).digest('hex')).toBe(
    'b647daaf2b074ecb05b552e7cc3bd60f6dbf8311f8b9e29a91b916295d24ff5e',
  )
})

it('keeps the original Gemini gradient star in full color alongside Antigravity', () => {
  const source = logos['./agent-icons/gemini.svg'].replaceAll('\r\n', '\n')
  expect(createHash('sha256').update(source).digest('hex')).toBe(
    '5c6295a4d9692896d47b496d54bd8d9d26dfd27b4e6a4d5c26a1fb6a68704f3f',
  )
  expect(monochromeAgent('gemini')).toBe(false)
  expect(monochromeAgent('antigravity')).toBe(true)
})

it('provides a distinct static local mark for every supported Agent', () => {
  expect(Object.keys(agentImages).sort()).toEqual([...AI_AGENTS].sort())
  const shapes = new Set<string>()
  for (const id of AI_AGENTS) {
    const source = logos[`./agent-icons/${id}.svg`]
    expect(agentImages[id], id).toBeTruthy()
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
    expect(svg.documentElement.localName, id).toBe('svg')
    expect(svg.documentElement.hasAttribute('viewBox'), id).toBe(true)
    for (const element of svg.querySelectorAll('*')) {
      expect(['svg', 'title', 'path', 'defs', 'linearGradient', 'stop'], id).toContain(
        element.localName,
      )
      for (const { name, value } of element.attributes) {
        expect(name, id).not.toMatch(/^(?:on|style|(?:xlink:)?href)/i)
        if (/url\(/i.test(value)) expect(value, id).toMatch(/^url\(#[\w-]+\)$/)
      }
    }
    const shape = [...svg.querySelectorAll('path')].map((path) => path.getAttribute('d')).join('')
    expect(shape, id).toBeTruthy()
    expect(shapes.has(shape), id).toBe(false)
    shapes.add(shape)
  }
})
