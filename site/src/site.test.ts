import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { catalogs, loadCatalog, type Key } from './i18n'
import { LOCALES } from '../../src/shared/locale'
let dispose: (() => void) | undefined
beforeEach(() => {
  vi.resetModules()
  vi.doMock('../site.config.json', async () => {
    const original = await vi.importActual<{ default: Record<string, unknown> }>(
      '../site.config.json',
    )
    return {
      relatedProject: original.default.relatedProject,
      default: {
        ...original.default,
        screenshots: [
          {
            id: 'welcome',
            label: '欢迎界面',
            src: 'screenshots/welcome.jpg',
            darkSrc: 'screenshots/welcome-dark.jpg',
            width: 1440,
            height: 900,
          },
          {
            id: 'history',
            label: '暂存与历史',
            src: 'screenshots/history.jpg',
            width: 1440,
            height: 900,
          },
        ],
      },
    }
  })
  localStorage.clear()
  document.body.innerHTML = '<div id="site"></div>'
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-CN'])
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Macintosh; Intel Mac OS X 14_0')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }))
})
it('shows the product features without a screenshot wall when captures have not been configured', async () => {
  vi.doMock('../site.config.json', async () => {
    const original = await vi.importActual<{ default: Record<string, unknown> }>(
      '../site.config.json',
    )
    return {
      relatedProject: original.default.relatedProject,
      default: { ...original.default, screenshots: [] },
    }
  })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  expect(document.querySelectorAll('.screenshot-wall')).toHaveLength(0)
  await vi.waitFor(() =>
    expect(document.querySelector('#features')?.textContent).toContain('并行 worktree'),
  )
  expect(document.querySelector('#download')).not.toBeNull()
  for (const [selector, text] of [
    ['#features', 'Powered by AoraBot'],
    ['footer', 'AoraBot'],
  ]) {
    const link = document.querySelector<HTMLAnchorElement>(
      `${selector} a[href="https://github.com/sam70361/aora-bot"]`,
    )!
    expect(link.textContent).toBe(text)
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
  }
})
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('uses real platform downloads and retains the selected OS when the wall is inspected', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            version: '0.1.0',
            local: true,
            assets: [
              { name: 'GitGT-arm64.app.zip', url: 'downloads/GitGT-arm64.app.zip', size: 1000 },
            ],
          }),
        ),
    ),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('[data-primary-download]')?.getAttribute('href')).toContain(
      'downloads/',
    ),
  )
  const select = document.querySelector<HTMLSelectElement>('[data-platform]')!
  select.value = 'windows'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(document.querySelector<HTMLButtonElement>('[data-primary-download]')?.disabled).toBe(true)
  expect(document.querySelector('[data-primary-download]')?.hasAttribute('href')).toBe(false)
})
it.each([
  'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
  'Unknown operating system',
])(
  'lets unsupported systems choose a desktop download through the visible selector: %s',
  async (userAgent) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              version: '0.1.0',
              local: true,
              assets: [
                { name: 'GitGT_x64-setup.exe', url: 'downloads/GitGT_x64-setup.exe', size: 1000 },
              ],
            }),
          ),
      ),
    )
    dispose = (await import('./main')).disposeWebsite
    await vi.waitFor(() =>
      expect(document.querySelector('#download .download-link')).not.toBeNull(),
    )
    expect(document.querySelector<HTMLButtonElement>('[data-primary-download]')!.disabled).toBe(
      true,
    )
    expect(document.querySelector('[data-primary-download]')?.hasAttribute('href')).toBe(false)
    const trigger = document.querySelector<HTMLButtonElement>('button[data-platform]')!
    expect(trigger.disabled).toBe(false)
    trigger.click()
    const option = Array.from(
      document.querySelectorAll<HTMLElement>('.select-menu [role="option"]'),
    ).find((item) => item.textContent === 'Windows')!
    option.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }))
    option.click()
    expect(document.querySelector<HTMLSelectElement>('select[data-platform]')!.value).toBe(
      'windows',
    )
    expect(document.querySelector('[data-primary-download]')?.getAttribute('href')).toBe(
      'downloads/GitGT_x64-setup.exe',
    )
    expect(document.querySelector('.platform[data-current-platform] h3')?.textContent).toBe(
      'Windows',
    )
    expect(
      document
        .querySelector<HTMLButtonElement>('button[data-platform]')
        ?.getAttribute('aria-expanded'),
    ).toBe('false')
  },
)
it('keeps website Chinese keys and language placeholders aligned', async () => {
  await Promise.all(LOCALES.map((locale) => loadCatalog(locale.id)))
  const keys = Object.keys(catalogs['zh-CN']!) as Key[]
  for (const key of keys) expect(key).toMatch(/[\u3400-\u9fff]/)
  for (const locale of LOCALES) {
    expect(Object.keys(catalogs[locale.id]!).sort()).toEqual([...keys].sort())
    for (const key of keys)
      expect(catalogs[locale.id]![key].match(/\{\w+\}/g) ?? []).toEqual(
        catalogs['zh-CN']![key].match(/\{\w+\}/g) ?? [],
      )
  }
})

it('separates release notes from downloads, escapes remote notes and exposes the FAQ', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            version: '0.1.0',
            local: true,
            assets: [],
            notes: '# Changes\n- <script>alert(1)</script>\n- Improved settings',
          }),
        ),
    ),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('#changelog .release-content')?.textContent).toContain(
      'Improved settings',
    ),
  )
  expect(document.querySelector('#download .release-content')).toBeNull()
  expect(document.querySelector('#changelog script')).toBeNull()
  expect(document.querySelector('#changelog')?.textContent).toContain('<script>alert(1)</script>')
  expect(
    Array.from(document.querySelectorAll('.site-header nav a'), (node) => node.textContent),
  ).toEqual(['主页', '下载', '更新日志', '常见问题'])
  expect(document.querySelectorAll('#qa details')).toHaveLength(6)
})
it('shows only one preferred installer per platform even for historical multi-format releases', async () => {
  const names = [
    'GitGT_universal.dmg',
    'GitGT.app.zip',
    'GitGT_x64-setup.exe',
    'GitGT_x64.msi',
    'GitGT_amd64.AppImage',
    'GitGT_amd64.deb',
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            version: '0.1.0',
            local: true,
            assets: names.map((name) => ({
              name,
              size: 100,
              url: `https://github.com/biugle/gitgt/releases/download/v0.1.0/${name}`,
            })),
          }),
        ),
    ),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelectorAll('#download .download-file')).toHaveLength(2),
  )
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('#download .download-link'),
    (node) => node.href,
  )
  expect(links.map((url) => url.split('/').pop())).toEqual([
    'GitGT_universal.dmg',
    'GitGT_x64-setup.exe',
  ])
})
it('opens wall images in the shared detail view, pauses the flow and restores a visible return target', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('.release-state')?.textContent).not.toContain('正在读取'),
  )
  const original = document.querySelector<HTMLButtonElement>('[data-wall-original]')!
  original.click()
  expect(document.querySelector('.lightbox')?.hasAttribute('open')).toBe(true)
  expect(document.querySelector('.lightbox img')?.getAttribute('src')).toBe(
    original.querySelector('img')?.getAttribute('src'),
  )
  document.querySelector<HTMLButtonElement>('[data-close-zoom]')!.click()
  expect(document.activeElement).toBe(document.querySelector('[data-wall-row="0"]'))
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  original.focus()
  original.click()
  document.querySelector<HTMLButtonElement>('[data-close-zoom]')!.click()
  expect(document.activeElement).toBe(original)
  const pause = document.querySelector<HTMLButtonElement>('[data-wall-autoplay]')!
  pause.click()
  expect(pause.getAttribute('aria-pressed')).toBe('false')
  expect(pause.getAttribute('aria-label')).toBe('继续截图滚动')
})
it('defaults to system language, theme and platform without saving an implicit preference', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP'])
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  )
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('color-scheme'),
    addEventListener: vi.fn(),
  }))
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() => expect(document.documentElement.lang).toBe('ja'))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(document.querySelector<HTMLSelectElement>('select[data-platform]')!.value).toBe('windows')
  expect(localStorage.length).toBe(0)
})
it('cycles every distinct light/dark image in place, preserves zoom and restores the original focus target', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('.release-state')?.textContent).not.toContain('正在读取'),
  )
  const original = document.querySelector<HTMLButtonElement>('[data-wall-original]')!
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  original.focus()
  original.click()
  const dialog = document.querySelector<HTMLDialogElement>('.lightbox')!
  const next = dialog.querySelector<HTMLButtonElement>('[data-next-zoom]')!
  const previous = dialog.querySelector<HTMLButtonElement>('[data-previous-zoom]')!
  const viewport = dialog.querySelector<HTMLElement>('.lightbox-viewport')!
  const source = () => dialog.querySelector('img')!.getAttribute('src')
  expect(dialog.querySelector('.lightbox-position')?.textContent).toBe('1 / 3')
  dialog.querySelector<HTMLButtonElement>('[data-detail-zoom]')!.click()
  viewport.scrollLeft = 80
  viewport.scrollTop = 50
  next.focus()
  next.click()
  expect(source()).toContain('welcome-dark.jpg')
  expect(dialog.querySelector('.lightbox-title')?.textContent).toBe('欢迎界面 · 深色')
  expect(dialog.dataset.detail).toBe('true')
  expect(document.activeElement).toBe(next)
  expect(viewport.scrollLeft).toBe(0)
  expect(viewport.scrollTop).toBe(0)
  next.click()
  expect(source()).toContain('history.jpg')
  next.click()
  expect(source()).toContain('welcome.jpg')
  expect(dialog.querySelector('.lightbox-position')?.textContent).toBe('1 / 3')
  previous.click()
  expect(source()).toContain('history.jpg')
  expect(dialog.querySelector('.lightbox-position')?.getAttribute('aria-label')).toBe(
    '第 3 张，共 3 张',
  )
  expect(document.querySelector('.lightbox')).toBe(dialog)
  expect(dialog.open).toBe(true)
  expect(dialog.querySelectorAll('img')).toHaveLength(1)
  dialog.querySelector<HTMLButtonElement>('[data-close-zoom]')!.click()
  expect(document.activeElement).toBe(original)
})

it('hides image navigation for a single capture and ignores navigation while closed', async () => {
  vi.doMock('../site.config.json', async () => {
    const original = await vi.importActual<{ default: Record<string, unknown> }>(
      '../site.config.json',
    )
    return {
      relatedProject: original.default.relatedProject,
      default: {
        ...original.default,
        screenshots: [
          {
            id: 'welcome',
            label: '欢迎界面',
            src: 'screenshots/welcome.jpg',
            width: 1440,
            height: 900,
          },
        ],
      },
    }
  })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() => expect(document.querySelector('[data-wall-original]')).not.toBeNull())
  document.querySelector<HTMLButtonElement>('[data-next-zoom]')!.click()
  expect(document.querySelector('.lightbox')?.hasAttribute('open')).toBe(false)
  document.querySelector<HTMLButtonElement>('[data-wall-original]')!.click()
  expect(document.querySelector<HTMLElement>('.lightbox-navigation')!.hidden).toBe(true)
  expect(document.querySelector<HTMLButtonElement>('[data-next-zoom]')!.disabled).toBe(true)
  document.querySelector<HTMLButtonElement>('[data-next-zoom]')!.click()
  expect(document.querySelector('.lightbox img')!.getAttribute('src')).toContain('welcome.jpg')
})
it('keeps a single caption-free image wall and preserves language focus through metadata reloads', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(async () => new Response(JSON.stringify({ version: null, assets: [] }))),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('.release-state')?.textContent).not.toContain('正在读取'),
  )
  expect(document.querySelectorAll('.screenshot-wall')).toHaveLength(1)
  expect(document.querySelectorAll('.wall-row')).toHaveLength(2)
  expect(document.querySelectorAll('.wall-card > span')).toHaveLength(0)
  expect(document.querySelector('.image-stage')).toBeNull()
  expect(document.querySelectorAll('a[href="./guide.html"]')).toHaveLength(0)
  const trigger = document.querySelector<HTMLButtonElement>('button[data-site-locale]')!
  trigger.focus()
  const select = document.querySelector<HTMLSelectElement>('select[data-site-locale]')!
  select.value = 'en'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(document.activeElement).toBe(document.querySelector('button[data-site-locale]'))
  expect(document.querySelectorAll('.screenshot-wall')).toHaveLength(1)
  await vi.waitFor(() =>
    expect(document.querySelector('[data-wall-original]')?.getAttribute('aria-label')).toBe(
      'Welcome',
    ),
  )
})
