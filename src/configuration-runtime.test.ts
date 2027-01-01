import { afterEach, expect, it, vi } from 'vitest'
import { installConfigurationRuntime } from './configuration-runtime'
import { renderSettings } from './views/settings'
import product from '../app.config.json'
import { DEFAULT_PREFERENCES } from './lib/settings'
vi.mock('./lib/api', () => ({ native: false, api: {} }))
afterEach(() => document.body.replaceChildren())
it('enables URL import only for a valid credential-free HTTPS source', () => {
  const controller = new AbortController(),
    root = document.createElement('div')
  root.innerHTML =
    '<form><input id="settings-url" type="url" required maxlength="2048"><button data-url-submit disabled>Import</button></form>'
  document.body.append(root)
  installConfigurationRuntime(controller.signal, root, vi.fn())
  const input = root.querySelector('input')!,
    button = root.querySelector('button')!
  for (const [value, disabled] of [
    ['', true],
    ['http://example.com/config.json', true],
    ['https://user:password@example.com/config.json', true],
    ['https://example.com/gitgt-config.json', false],
  ] as const) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(button.disabled).toBe(disabled)
  }
  controller.abort()
})
it('shows the complete preferences path and no historical changelog without an offered update', () => {
  const root = document.createElement('div')
  document.body.append(root)
  root.innerHTML = renderSettings({
    preferences: { ...DEFAULT_PREFERENCES, builtinTextEditor: true },
    info: {
      name: 'GitGT',
      version: '0.1.0',
      platform: 'macos',
      architecture: 'aarch64',
      debug: false,
      updatesReady: false,
      preferencesPath: '/test/config/preferences.json',
    },
    section: 'about',
    loadFailed: false,
    updateState: 'idle',
    updateVersion: '',
    updateNotes: '',
    updateProgress: '',
    transferBusy: false,
    configurationUrl: '',
  })
  expect(root.querySelector('[data-preferences-path]')?.textContent).toBe(
    '/test/config/preferences.json',
  )
  expect(root.querySelector('[data-preferences-path][role], [data-use-editor]')).toBeNull()
  const viewLog = root.querySelector<HTMLButtonElement>('[data-view-error-log]')
  expect(viewLog?.textContent).toContain('(error.log)')
  expect(viewLog?.classList.contains('text-button')).toBe(true)
  expect(viewLog?.classList.contains('primary')).toBe(false)
  expect(viewLog?.disabled).toBe(true)
  expect(viewLog?.getAttribute('data-tip')).toBeTruthy()
  expect(root.querySelector('.release-notes')).toBeNull()
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.repository-link')]
  const project = `https://github.com/${product.repository || product.repositoryPlaceholder}`
  expect(links.map((link) => link.href)).toEqual([project, project + '/issues'])
  expect(links.map((link) => link.dataset.repositoryLink)).toEqual(['project', 'issues'])
  expect(
    links.every((link) => link.target === '_blank' && link.rel === 'noopener noreferrer'),
  ).toBe(true)
})
