import { act } from 'react'
import { expect, it, vi } from 'vitest'
import { showManualDiff } from './manual-diff-entry'
import { applyLocale } from './i18n'
vi.mock('./store/settings', async (load) => ({
  ...(await load<typeof import('./store/settings')>()),
  loadGitSettings: async () => 'en',
}))

it('opens without a project, preserves scratch text on repeat, and releases the host on close or teardown', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const lifetime = new AbortController()
  applyLocale('en')
  await import('../editor/CompareEditor')
  const fields = () => document.querySelectorAll<HTMLElement>('[data-manual-diff] .cm-content')
  try {
    let session!: Promise<void>
    await act(async () => {
      session = showManualDiff('en', lifetime.signal)
    })
    await vi.waitFor(() => expect(fields()).toHaveLength(2))
    const first = fields()[0]
    await act(async () => showManualDiff('en', lifetime.signal))
    expect(fields()[0]).toBe(first)
    await act(async () => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await session
    })
    expect(fields()).toHaveLength(0)
    await act(async () => {
      session = showManualDiff('en', lifetime.signal)
    })
    await act(async () => {
      lifetime.abort()
      await session
    })
    expect(document.querySelector('.git-workspace')).toBeNull()
  } finally {
    lifetime.abort()
    vi.unstubAllGlobals()
  }
})
