import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { catalogs, loadCatalog, packCatalog, unpackCatalog, type Catalog, type Key } from './i18n'
import { LOCALES } from '../../src/shared/locale'
import site from '../site.config.json'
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
            label: '提交历史',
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
  const sections = new Map(
    [...document.querySelectorAll('#features .feature-row')].map((row) => [
      row.querySelector('h2')?.textContent,
      row.querySelector('p')?.textContent,
    ]),
  )
  expect(sections.get('远程仓库')).toContain('无需克隆')
  expect(sections.get('远程协作')).toContain('PR/MR')
  expect(sections.get('分支审查')).toContain('找回旧提交')
  expect(sections.get('多远端同步')).toContain('↑↓')
  expect(document.querySelector('#qa')?.textContent).toContain('SSH')
  const figures = document.querySelectorAll<HTMLImageElement>('#qa + #architecture a img')
  expect(figures).toHaveLength(2)
  for (const [index, figure] of [...figures].entries()) {
    const { src, width, height, alt } = site.brand[index]
    expect(figure.src).toBe(new URL(src, document.baseURI).href)
    expect(figure.closest('a')?.href).toBe(figure.src)
    expect(figure.getAttribute('loading')).toBe('lazy')
    expect([figure.width, figure.height, figure.alt]).toEqual([width, height, alt])
  }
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
  select.value = 'linux'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(document.querySelector('[data-primary-download]')?.hasAttribute('href')).toBe(false)
  expect(document.querySelector('.platform[data-os="linux"] .unavailable')).not.toBeNull()
  select.value = 'windows'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(document.querySelector<HTMLButtonElement>('[data-primary-download]')?.disabled).toBe(true)
  expect(document.querySelector('[data-primary-download]')?.hasAttribute('href')).toBe(false)
})
it.each([
  'X11; Linux aarch64',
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

it('packs each lazy translation independently of message order and keeps hosted group guidance', async () => {
  for (const { id } of LOCALES) {
    await loadCatalog(id)
    const catalog = catalogs[id]!
    expect(catalog.首页介绍).toContain('Rust')
    expect(catalog.轻量设计说明).toContain('WebView')
    expect(catalog.轻量设计说明).toContain('Rust')
    const reordered = Object.fromEntries(Object.entries(catalog).reverse()) as Catalog
    expect(unpackCatalog(packCatalog(reordered))).toEqual(catalog)
    for (const host of ['GitHub', 'Gitee', 'GitLab', 'Gitea']) {
      expect(catalog.仓库分组说明).toContain(host)
    }
  }
})

it('translates the configured gallery titles and FAQ pairs in every language', async () => {
  const labels = [
    '查看截图',
    '演示视频',
    '在哔哩哔哩观看',
    ...site.screenshots.map(({ label }) => label),
    ...site.faq.flatMap(({ question, answer }) => [question, answer]),
  ]
  for (const { id } of LOCALES) {
    await loadCatalog(id)
    for (const label of labels)
      expect(catalogs[id]?.[label as Key]?.trim(), id + ' ' + label).toBeTruthy()
  }
})

it('lets keyboard users choose a showcase tab without loading video on focus', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({})),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() => expect(document.querySelectorAll('[role="tab"]')).toHaveLength(2))
  const [gallery, demo] = document.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  expect(gallery.getAttribute('aria-selected')).toBe('true')
  expect([gallery.tabIndex, demo.tabIndex]).toEqual([0, -1])
  gallery.focus()
  for (const [key, target] of [
    ['ArrowRight', demo],
    ['ArrowRight', gallery],
    ['ArrowLeft', demo],
    ['Home', gallery],
    ['End', demo],
  ] as const) {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    expect(document.activeElement).toBe(target)
    expect(document.querySelector('iframe')).toBeNull()
  }
  demo.click()
  expect(demo.getAttribute('aria-selected')).toBe('true')
  expect([gallery.tabIndex, demo.tabIndex]).toEqual([-1, 0])
  for (const tab of [gallery, demo]) {
    const panel = document.getElementById(tab.getAttribute('aria-controls')!)!
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
    expect(panel.hidden).toBe(tab === gallery)
  }
  const player = document.querySelector('iframe')!
  const url = new URL(player.src)
  expect(url.origin + url.pathname).toBe('https://player.bilibili.com/player.html')
  expect(url.searchParams.get('bvid')).toBe(site.presentation.demoBvid)
  expect(url.searchParams.get('autoplay')).toBe('0')
  expect(player.title).toContain('演示视频')
  expect(player.allowFullscreen).toBe(true)
  const link = document.querySelector<HTMLAnchorElement>('#showcase a')!
  expect(link.href).toBe(`https://www.bilibili.com/video/${site.presentation.demoBvid}/`)
  expect(link.hidden).toBe(false)
  expect(link.rel).toBe('noopener noreferrer')
  gallery.click()
  expect(player.isConnected).toBe(false)
  expect(link.hidden).toBe(true)
  expect(document.querySelector<HTMLElement>('#screenshots')!.hidden).toBe(false)
})

it('keeps the active video across page updates and unloads it on tab exit or disposal', async () => {
  let finish!: (response: Response) => void
  const snapshot = new Promise<Response>((resolve) => (finish = resolve))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url.endsWith('downloads.json') ? snapshot : Response.json({}))),
  )
  dispose = (await import('./main')).disposeWebsite
  const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click()
  await vi.waitFor(() => expect(document.querySelector('#video-tab')).not.toBeNull())
  click('[data-wall-autoplay]')
  click('#video-tab')
  const player = document.querySelector('iframe')!
  expect(document.querySelector<HTMLElement>('[data-wall-autoplay]')!.hidden).toBe(true)
  expect(document.querySelector<HTMLElement>('.screenshot-flow')!.dataset.running).toBe('false')
  finish(
    Response.json({
      local: true,
      version: '1.0.0',
      assets: [{ name: 'GitGT.exe', size: 32, url: 'downloads/GitGT.exe' }],
    }),
  )
  await vi.waitFor(() => expect(document.querySelector('.download-link')).not.toBeNull())
  click('#video-tab')
  click('[data-site-theme]')
  const language = document.querySelector<HTMLSelectElement>('select[data-site-locale]')!
  language.value = 'en'
  language.dispatchEvent(new Event('change', { bubbles: true }))
  await vi.waitFor(() => expect(player.title).toContain('Video demo'))
  expect(document.querySelector('iframe')).toBe(player)
  expect(document.querySelector('#video-tab')?.getAttribute('aria-selected')).toBe('true')
  click('#screenshots-tab')
  expect(document.querySelector('iframe')).toBeNull()
  expect(document.querySelector('[data-wall-autoplay]')?.getAttribute('aria-pressed')).toBe('false')
  click('#video-tab')
  expect(document.querySelectorAll('iframe')).toHaveLength(1)
  dispose()
  expect(document.querySelector('iframe')).toBeNull()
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
  expect(document.querySelectorAll('#qa details')).toHaveLength(site.faq.length)
})
it.each([false, true])(
  'exposes every published installer independently of asset ordering (reversed=%s)',
  async (reversed) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('X11; Linux x86_64')
    const names = [
      'GitGT_universal.dmg',
      'GitGT.app.zip',
      'GitGT_x64-setup.exe',
      'GitGT_x64.msi',
      'GitGT_amd64.AppImage',
      'GitGT_amd64.deb',
    ]
    if (reversed) names.reverse()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              version: '0.1.0',
              local: true,
              assets: names.map((name, index) => ({
                name,
                size: 100,
                url: `https://github.com/biugle/gitgt/releases/download/v0.1.0/${name}`,
                sha256: String(index).repeat(64),
              })),
            }),
          ),
      ),
    )
    dispose = (await import('./main')).disposeWebsite
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#download .download-file')).toHaveLength(names.length),
    )
    expect(document.querySelector('a[href*="/actions/workflows/linux.yml"]')).toBeNull()
    expect(document.querySelector('.platform[data-os="linux"] small')?.textContent).toContain('x64')
    expect(document.querySelector('.platform[data-current-platform] h3')?.textContent).toBe('Linux')
    expect(document.querySelectorAll('.platforms [data-os]')).toHaveLength(3)
    const image = document.querySelector<HTMLAnchorElement>(
      '[data-installer="GitGT_amd64.AppImage"]',
    )!
    const deb = document.querySelector<HTMLAnchorElement>('[data-installer="GitGT_amd64.deb"]')!
    expect(image.getAttribute('href')).toMatch(/\.AppImage$/)
    expect(image.hasAttribute('download')).toBe(true)
    expect(deb.href).toMatch(/\.deb$/)
    expect(image.textContent).toContain('执行权限')
    expect(deb.textContent).toContain('Ubuntu / Debian')
    for (const link of [image, deb]) {
      const checksum = link.parentElement!.querySelector<HTMLElement>('[data-checksum]')!
      expect(checksum.dataset.checksum).toBe(
        String(names.indexOf(link.dataset.installer!)).repeat(64),
      )
    }
    expect(document.querySelector<HTMLSelectElement>('select[data-platform]')!.value).toBe('linux')
    expect(document.querySelector('[data-primary-download]')?.getAttribute('href')).toBe(
      image.getAttribute('href'),
    )
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('#download .download-link'),
      (node) => node.href,
    )
    expect(links.map((url) => url.split('/').pop()).sort()).toEqual([...names].sort())
    deb.focus()
    const locale = document.querySelector<HTMLSelectElement>('select[data-site-locale]')!
    locale.value = 'en'
    locale.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('en'))
    expect((document.activeElement as HTMLAnchorElement).href).toBe(deb.href)
    expect(document.querySelector('#qa')?.textContent).toContain('AppImage or DEB')
  },
)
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

it('preserves open screenshots, focus and FAQ state while downloads arrive and the platform changes', async () => {
  let finish!: (response: Response) => void
  const snapshot = new Promise<Response>((resolve) => (finish = resolve))
  const fetch = vi.fn(async (url: string) =>
    url.endsWith('downloads.json') ? snapshot : new Response('{"stargazers_count":1}'),
  )
  vi.stubGlobal('fetch', fetch)
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() => expect(document.querySelector('.screenshot-wall')).not.toBeNull())
  const faq = document.querySelector('details')!
  faq.open = true
  document.querySelector<HTMLButtonElement>('[data-wall-original]')!.click()
  const next = document.querySelector<HTMLButtonElement>('[data-next-zoom]')!
  next.focus()
  const viewport = document.querySelector<HTMLElement>('.lightbox-viewport')!
  viewport.scrollTop = 57
  finish(
    Response.json({
      local: true,
      version: '1.0.0',
      assets: [{ name: 'GitGT.exe', size: 32, url: 'downloads/GitGT.exe' }],
    }),
  )
  await vi.waitFor(() => expect(document.querySelector('.download-link')).not.toBeNull())
  expect(document.activeElement).toBe(next)
  expect(document.querySelector('.lightbox-viewport')).toBe(viewport)
  expect(viewport.scrollTop).toBe(57)
  document.querySelector<HTMLButtonElement>('[data-close-zoom]')!.click()
  const select = document.querySelector<HTMLSelectElement>('select[data-platform]')!
  const requests = fetch.mock.calls.length
  for (const platform of ['windows', 'macos', 'linux']) {
    select.value = platform
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(document.querySelector('[data-primary-download]')?.hasAttribute('href')).toBe(
      platform === 'windows',
    )
    expect(document.querySelector('details')).toBe(faq)
    expect(faq.open).toBe(true)
  }
  expect(fetch).toHaveBeenCalledTimes(requests)
})

it.each([404, 503])('releases failed downloads and handles GitHub HTTP %s', async (status) => {
  const cancelled: number[] = []
  const failure = (code: number) =>
    new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          cancelled.push(code)
        },
      }),
      { status: code },
    )
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('downloads.json')) return Response.json({ version: null, assets: [] })
      if (url.endsWith('/api/github-release')) return failure(502)
      if (url.endsWith('/releases/latest')) return failure(status)
      return Response.json({ stargazers_count: 1 })
    }),
  )
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() =>
    expect(document.querySelector('.release-state')?.textContent).toContain(
      status === 404 ? '尚未发布安装包' : '下载列表暂时无法加载',
    ),
  )
  expect(cancelled).toEqual([502, status])
  expect(Boolean(document.querySelector('[data-retry]'))).toBe(status !== 404)
})

it('cancels release reads with the page and avoids starting a fallback', async () => {
  let release: AbortSignal | undefined
  const fetch = vi.fn(async (url: string, { signal }: RequestInit) => {
    if (url.endsWith('downloads.json')) return Response.json({ version: null, assets: [] })
    if (!url.endsWith('/api/github-release')) return Response.json({})
    release = signal!
    return new Promise<Response>((_, reject) =>
      signal!.addEventListener('abort', () => reject(new Error('disposed'))),
    )
  })
  vi.stubGlobal('fetch', fetch)
  dispose = (await import('./main')).disposeWebsite
  await vi.waitFor(() => expect(release).toBeDefined())
  const requests = fetch.mock.calls.length
  dispose()
  expect(release!.aborted).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(fetch).toHaveBeenCalledTimes(requests)
})
