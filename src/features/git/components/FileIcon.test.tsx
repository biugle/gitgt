import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { resolveFileIcon, FileIcon, FileIconSprite } from './FileIcon'
import atlas from '../lib/file-icons.json'
it('uses consistent extension glyphs and generic folders', () => {
  expect(resolveFileIcon('src/module.ts')).not.toBe(resolveFileIcon('src/module.js'))
  expect(resolveFileIcon('component.tsx')).not.toBe(resolveFileIcon('component.vue'))
  expect(resolveFileIcon('package.json')).toBe(resolveFileIcon('data.json'))
  expect(resolveFileIcon('src', true)).toBe(resolveFileIcon('dist', true))
  expect(resolveFileIcon('src', true)).not.toBe(resolveFileIcon('src', true, true))
  expect(resolveFileIcon('unknown.extension')).toBe(atlas.defaultFile)
})
it('keeps the bundled symbol atlas inert and includes source view boxes', () => {
  for (const [key, svg] of Object.entries(atlas.sprite)) {
    expect(svg).not.toMatch(/<script|<foreignObject|\bon[a-z]+=|(?:href|src)=["']https?:/i)
    expect((atlas.viewBoxes as Record<string, string>)[key]).toMatch(
      /^-?[0-9.]+ -?[0-9.]+ [0-9.]+ [0-9.]+$/,
    )
  }
})

it('uses markdown for README files and mounts only visible icon types, releasing unused symbols', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  expect(resolveFileIcon('README.md')).toBe(resolveFileIcon('notes.md'))
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <>
          <FileIconSprite />
          <FileIcon name="README.md" />
          <FileIcon name="a.ts" />
          <FileIcon name="b.ts" />
          <FileIcon name="unknown.zz" />
        </>,
      ),
    )
    expect(host.querySelectorAll('symbol')).toHaveLength(3)
    expect(host.querySelectorAll('symbol path').length).toBeLessThan(20)
    await act(async () =>
      root.render(
        <>
          <FileIconSprite />
          <FileIcon name="README.md" />
        </>,
      ),
    )
    expect(host.querySelectorAll('symbol')).toHaveLength(1)
    await act(async () => root.render(<FileIconSprite />))
    expect(host.querySelectorAll('symbol')).toHaveLength(0)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
