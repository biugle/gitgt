import { publishedDownloads } from './release'
import { renderReleaseNotes } from '../../src/shared/release-markdown'
import { selectReleaseNotes } from '../../src/shared/release-notes.mjs'
import './styles.css'
import site from '../site.config.json'
import { icon } from './icons'
import type { Theme } from '../../src/lib/settings'
import { normalizeLocale } from '../../src/shared/locale'
import { presentDialog } from '../../src/shared/dialog'
import { enhanceSelects } from '../../src/shared/select-control'
import { captureControlFocus, restoreControlFocus } from '../../src/shared/focus'
import { withTimeout, readLimitedJson } from '../../src/shared/http'
import {
  aoraLink,
  applyTheme,
  footer,
  h,
  header,
  name,
  nextTheme,
  pageTranslator,
  readLocale,
  readTheme,
  repository,
  saveLocale,
  saveTheme,
  setLanguage,
  storageKey,
  themeKey,
} from './shared'
import {
  EMPTY_DOWNLOADS,
  platformFromUserAgent,
  preferredAsset,
  readManifest,
  type DownloadManifest,
  type Platform,
} from './downloads.mjs'
import { watchRepositoryStars } from './github'
import { createScreenshotMarquee } from './marquee'
import { loadCatalog, type Key } from './i18n'

type Screenshot = {
  id: string
  label: string
  src: string
  darkSrc?: string
  width: number
  height: number
}
const screenshots: readonly Screenshot[] = site.screenshots
const demoBvid = encodeURIComponent(site.presentation.demoBvid)
const showcaseTab = '#showcase [role="tab"]'
const root = document.querySelector<HTMLDivElement>('#site')!
const colorScheme = matchMedia('(prefers-color-scheme: dark)')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const lifecycle = new AbortController()
let locale = readLocale()
let theme: Theme = readTheme()
let platform = platformFromUserAgent(navigator.userAgent)
let manifest: DownloadManifest = { ...EMPTY_DOWNLOADS }
let downloadState: 'loading' | 'ready' | 'empty' | 'error' = 'loading'
let zoomed = false
let detailZoom = false
let zoomTarget: Screenshot | undefined
let zoomOrigin = '[data-wall-row="0"]'
let keyboardNavigation = false
let requestId = 0
let languageRequest = 0
let disposeSelects: (() => void) | undefined
let dismissDialog: (() => void) | undefined
let stars: number | undefined
let wallMotion: ReturnType<typeof createScreenshotMarquee> | undefined
let wallPaused = false
let zoomWasKeyboard = false
const image = (value: string) => new URL(value, document.baseURI).href
const platformLabels: Record<Platform, string> = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
}
const t = (key: Key, values?: Record<string, string>) => pageTranslator(locale)(key, values)
const downloadFocus = ['data-primary-download', 'data-installer', 'data-checksum']
const focusAttributes = [
  'data-platform',
  ...downloadFocus,
  'data-site-locale',
  'data-site-theme',
  'aria-controls',
  'data-wall-zoom',
  'data-wall-autoplay',
  'data-detail-zoom',
  'data-previous-zoom',
  'data-next-zoom',
  'data-close-zoom',
]

let tooltipsRequested = false
function requestTooltips(event: Event): void {
  if (tooltipsRequested) return
  tooltipsRequested = true
  void import('../../src/shared/tooltip').then(({ installTooltips }) => {
    if (!lifecycle.signal.aborted) installTooltips(lifecycle.signal, event)
  })
}
for (const type of ['pointerover', 'focusin'])
  document.addEventListener(type, requestTooltips, { once: true, signal: lifecycle.signal })

function releaseStatus() {
  if (downloadState === 'loading') return t('下载加载中')
  if (downloadState === 'error') return t('下载失败')
  if (!manifest.version) return t(repository ? '未发布' : '未配置仓库')
  return t(manifest.local ? '本地验收包' : '最新版本', { version: manifest.version })
}
function primaryDownload() {
  const asset = platform ? preferredAsset(manifest, platform) : undefined
  const hint = !platform
    ? t('选择下载平台')
    : !asset && manifest.version
      ? t('未提供平台包')
      : releaseStatus()
  const label =
    h(platform ? t('下载平台', { platform: platformLabels[platform] }) : t('下载')) +
    icon('arrow', 18)
  const button = asset
    ? `<a class="button primary" data-primary-download href="${h(asset.url)}" ${manifest.local ? 'download' : ''}>${label}</a>`
    : `<button type="button" class="button primary" data-primary-download disabled data-tip="${h(hint)}">${label}</button>`
  return { button, hint }
}
function downloadAction(): string {
  const { button, hint } = primaryDownload()
  return `<div class="hero-download">
    <label for="hero-platform">${h(t('下载'))}</label>
    <select id="hero-platform" data-platform aria-label="${h(t('选择平台'))}">${!platform ? `<option value="" selected disabled>${h(t('选择下载平台'))}</option>` : ''}${Object.entries(
      platformLabels,
    )
      .map(
        ([value, label]) =>
          `<option value="${value}" ${platform === value ? 'selected' : ''}>${label}</option>`,
      )
      .join('')}</select>
    ${button}
    <p>${h(hint)}</p>
  </div>`
}
function screen(screenshot: Screenshot): string {
  return `<div class="screen"><img src="${image(screenshot.src)}" width="${screenshot.width}" height="${screenshot.height}" alt="${h(t(screenshot.label as Key))}" decoding="async"></div>`
}
function wallItems(): Screenshot[] {
  return screenshots.flatMap((screenshot) => [
    screenshot,
    ...(screenshot.darkSrc
      ? [
          {
            ...screenshot,
            id: screenshot.id + '-dark',
            src: screenshot.darkSrc,
            darkSrc: undefined,
          },
        ]
      : []),
  ])
}
function featureOverview(): string {
  const features: readonly [Key, Key][] = [
    ['远程仓库', '仓库分组说明'],
    ['远程协作', '远程协作说明'],
    ['并行工作区', '并行工作区说明'],
    ['提交历史', '提交历史说明'],
    ['分支审查', '分支审查说明'],
    ['暂存与提交', '暂存历史说明'],
    ['多远端同步', '多远端同步说明'],
    ['冲突处理', '冲突处理说明'],
    ['本地 AI Agent', '本地AI说明'],
    ['文件编辑与对比', '文件编辑与对比说明'],
    ['个性外观', '个性外观说明'],
  ]
  const credit = ` (${aoraLink('Powered by AoraBot')})`
  return `<section id="features" class="feature-overview">${features.map(([title, description]) => `<div class="feature-row"><h2>${h(t(title))}</h2><p>${h(t(description))}${description === '本地AI说明' ? credit : ''}</p></div>`).join('')}</section>`
}
function architecture(): string {
  const figures = site.brand.map(
    ({ src, width, height, alt }) =>
      `<a href="${image(src)}" target="_blank" rel="noopener noreferrer"><img src="${image(src)}" width="${width}" height="${height}" loading="lazy" decoding="async" alt="${h(alt)}"></a>`,
  )
  return `<section id="architecture" aria-labelledby="architecture-title"><div class="feature-row"><h2 id="architecture-title">${h(t('轻量设计'))}</h2><p>${h(t('轻量设计说明'))}</p></div><div class="brand-art">${figures.join('')}</div></section>`
}
function screenshotWall(): string {
  const items = wallItems()
  if (!items.length) return ''
  const rows = Math.min(site.presentation.wallRows, items.length)
  const pause = t(wallPaused ? '继续截图滚动' : '暂停截图滚动')
  return `<div class="wall-heading">
    <div role="tablist" aria-label="${h(t('浏览界面'))}">
      <button role="tab" id="screenshots-tab" aria-controls="screenshots">${h(t('查看截图'))}</button>
      <button role="tab" id="video-tab" aria-controls="video">${icon('play', 17)}${h(t('演示视频'))}</button>
    </div>
    <button class="icon-link" data-wall-autoplay aria-pressed="${!wallPaused}" aria-label="${h(pause)}" data-tip="${h(pause)}">${icon(wallPaused ? 'play' : 'pause', 16)}</button>
    <a class="text-link" href="https://www.bilibili.com/video/${demoBvid}/" target="_blank" rel="noopener noreferrer">${h(t('在哔哩哔哩观看'))}${icon('external', 16)}</a>
  </div>
  <div id="screenshots" class="screenshot-wall" role="tabpanel" aria-labelledby="screenshots-tab">${Array.from(
    { length: rows },
    (_, row) => {
      const cards = items.filter((_, index) => index % rows === row)
      if (row % 2) cards.unshift(cards.pop()!)
      return `<div class="wall-row" data-wall-row="${row}" tabindex="0" role="group" aria-label="${h(t('截图行', { row: String(row + 1) }))}"><div class="wall-track"><div class="wall-group" data-wall-originals>${cards
        .map(
          (screenshot, index) =>
            `<button class="wall-card" data-wall-original data-wall-angle="${index % 4}" data-wall-zoom="${h(screenshot.id)}" aria-label="${h(t(screenshot.label as Key))}${screenshot.id.endsWith('-dark') ? ` · ${h(t('深色'))}` : ''}"><img src="${image(screenshot.src)}" width="${screenshot.width}" height="${screenshot.height}" loading="lazy" decoding="async" draggable="false" alt="${h(t(screenshot.label as Key))}"></button>`,
        )
        .join(
          '',
        )}</div><div class="wall-group" data-wall-copy aria-hidden="true"></div></div></div>`
    },
  ).join('')}</div>`
}
function selectShowcase(video: boolean): void {
  const panel = root.querySelector<HTMLElement>('#video')!
  const wall = root.querySelector<HTMLElement>('#screenshots')
  if (!wall) return
  for (const tab of root.querySelectorAll<HTMLButtonElement>(showcaseTab)) {
    const selected = tab.getAttribute('aria-controls') === (video ? panel.id : wall.id)
    tab.setAttribute('aria-selected', String(selected))
    tab.tabIndex = selected ? 0 : -1
  }
  root.querySelector<HTMLElement>('[data-wall-autoplay]')!.hidden = video
  root.querySelector<HTMLElement>('.wall-heading a')!.hidden = !video
  wallMotion?.pause('video', video)
  wall.hidden = video
  panel.hidden = !video
  if (!video) {
    panel.replaceChildren()
    return
  }
  let player = panel.querySelector('iframe')
  if (!player) {
    player = document.createElement('iframe')
    player.src = `https://player.bilibili.com/player.html?bvid=${demoBvid}&autoplay=0&danmaku=0&poster=1`
    player.allowFullscreen = true
    player.referrerPolicy = 'no-referrer'
    panel.append(player)
    panel.closest('section')?.scrollIntoView?.({ block: 'nearest' })
  }
  player.title = name + ' · ' + t('演示视频')
}
function downloads(): string {
  const platforms = Object.keys(platformLabels) as Platform[]
  return `<section id="download" class="downloads" aria-labelledby="download-title"><div class="section-heading"><h2 id="download-title">${h(t('选择平台'))}</h2><p>${h(t('下载介绍'))}</p></div><div class="release-state" role="status">${h(releaseStatus())}${downloadState === 'error' ? `<button class="text-link" data-retry>${h(t('重试'))}</button>` : ''}</div><div class="platforms">${platforms
    .map((value) => {
      const assets = manifest.assets.filter((asset) => asset.platform === value)
      return `<div class="platform" data-os="${value}" ${platform === value ? 'data-current-platform' : ''}><h3>${platformLabels[value]}</h3>${
        assets.length
          ? assets
              .map(
                (asset) =>
                  `<div class="download-file"><a class="download-link" data-installer="${h(asset.name)}" href="${h(asset.url)}" ${manifest.local ? 'download' : ''}><span><strong>${h(asset.format)}</strong><small>${h(asset.architecture || t('未标注架构'))} · ${(asset.size / 1024 / 1024).toFixed(1)} MiB</small>${asset.format === 'AppImage' || asset.format === 'DEB' ? `<small>${h(t(asset.format === 'AppImage' ? 'AppImage用途' : 'DEB用途'))}</small>` : ''}</span>${icon('arrow', 18)}</a>${asset.sha256 ? `<button class="checksum" data-checksum="${asset.sha256}" title="${asset.sha256}">${h(t('复制校验值'))}<code>${asset.sha256.slice(0, 10)}…</code></button>` : ''}</div>`,
              )
              .join('')
          : `<p class="unavailable">${h(t('未提供平台包'))}</p>`
      }</div>`
    })
    .join('')}</div><p class="requirements">${h(t('系统要求'))}</p></section>`
}
function changelog(): string {
  const date = new Date(manifest.date)
  return `<section id="changelog" class="changelog" aria-labelledby="changelog-title"><div class="section-heading"><h2 id="changelog-title">${h(t('更新日志'))}</h2>${repository ? `<a class="text-link" href="https://github.com/${h(repository)}/releases" target="_blank" rel="noopener noreferrer">${h(t('所有版本'))}${icon('external', 16)}</a>` : ''}</div>${manifest.version && manifest.notes ? `<article class="release-entry"><header><strong>v${h(manifest.version)}</strong>${Number.isFinite(date.getTime()) ? `<time datetime="${h(manifest.date)}">${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)}</time>` : ''}${manifest.local ? `<span>${h(t('本地验收包'))}</span>` : ''}</header><div class="release-content">${renderReleaseNotes(selectReleaseNotes(manifest, locale))}</div></article>` : `<p>${h(t(downloadState === 'loading' ? '下载加载中' : '暂无更新日志'))}</p>`}</section>`
}
// Keep focus, gallery scroll, open menus and FAQ state intact during network updates.
function refreshDownloads(platformOnly = false) {
  if (lifecycle.signal.aborted) return
  const { button, hint } = primaryDownload()
  const focus = captureControlFocus(root, downloadFocus)
  root.querySelector('[data-primary-download]')!.outerHTML = button
  root.querySelector('.hero-download p')!.textContent = hint
  if (platformOnly) {
    for (const card of root.querySelectorAll<HTMLElement>('.platform[data-os]'))
      card.toggleAttribute('data-current-platform', card.dataset.os === platform)
  } else {
    root.querySelector('#download')!.outerHTML = downloads()
    root.querySelector('#changelog')!.outerHTML = changelog()
  }
  restoreControlFocus(root, focus)
}
function questions(): string {
  return `<section id="qa" class="qa" aria-labelledby="qa-title"><div class="section-heading"><h2 id="qa-title">${h(t('常见问题'))}</h2></div>${site.faq.map((item) => `<details class="qa-item"><summary>${h(t(item.question as Key))}${icon('chevron', 16)}</summary><p>${h(t(item.answer as Key))}</p></details>`).join('')}</section>`
}
// Keep the player mounted across language and theme changes so playback is not restarted.
root.innerHTML = `<a class="skip-link" href="#content"></a><header></header>
  <main id="content"><section id="home" class="hero">
    <div class="hero-top"></div>
    <section id="showcase" class="showcase" ${screenshots.length ? '' : 'hidden'}>
      <div class="screenshot-flow"></div>
      <div id="video" role="tabpanel" aria-labelledby="video-tab" hidden></div>
    </section>
  </section><div id="details"></div></main>
  <footer></footer><div id="copy-status" class="sr-only" role="status"></div><dialog></dialog>`
function render(): void {
  if (lifecycle.signal.aborted) return
  const focus = captureControlFocus(root, focusAttributes)
  dismissDialog?.()
  dismissDialog = undefined
  disposeSelects?.()
  wallMotion?.dispose()
  applyTheme(theme, colorScheme.matches)
  setLanguage(locale)
  document.title = t('官网标题', { name })
  root.querySelector('.skip-link')!.textContent = t('浏览界面')
  root.querySelector('header')!.outerHTML = header(locale, theme, stars)
  root.querySelector('.hero-top')!.innerHTML = `<div class="hero-copy"><h1>${t('首页标题')
    .split('\n')
    .map((line) => `<span>${h(line)}</span>`)
    .join('')}</h1><p>${h(name)} · ${h(t('首页介绍'))}</p></div>${downloadAction()}`
  const flow = root.querySelector<HTMLElement>('.screenshot-flow')!
  flow.innerHTML = screenshotWall()
  root.querySelector('#details')!.innerHTML =
    featureOverview() + downloads() + changelog() + questions() + architecture()
  root.querySelector('footer')!.outerHTML = footer(locale)
  root.querySelector('dialog')!.outerHTML =
    `<dialog class="lightbox" aria-label="${h(t('放大截图'))}"><div class="lightbox-bar"><span class="lightbox-title"></span><div class="lightbox-actions"><div class="lightbox-navigation"><button class="icon-link" data-previous-zoom aria-label="${h(t('上一张截图'))}" data-tip="${h(t('上一张截图'))}">${icon('chevron', 18)}</button><span class="lightbox-position" aria-live="polite"></span><button class="icon-link" data-next-zoom aria-label="${h(t('下一张截图'))}" data-tip="${h(t('下一张截图'))}">${icon('chevron', 18)}</button></div><button class="text-link" data-detail-zoom></button><button class="icon-link" data-close-zoom aria-label="${h(t('关闭'))}" data-tip="${h(t('关闭'))}">${icon('close', 20)}</button></div></div><div class="lightbox-viewport" tabindex="0" role="region" aria-label="${h(t('查看截图细节'))}"></div></dialog>`
  disposeSelects = enhanceSelects(root)
  wallMotion = screenshots.length
    ? createScreenshotMarquee(flow, {
        speed: site.presentation.wallSpeedPxPerSecond,
        reducedMotion,
        isKeyboard: () => keyboardNavigation,
      })
    : undefined
  wallMotion?.pause('user', wallPaused)
  wallMotion?.pause('zoom', zoomed)
  selectShowcase(Boolean(root.querySelector('#video iframe')))
  restoreControlFocus(root, focus)
  root.querySelector<HTMLDialogElement>('.lightbox')!.addEventListener('cancel', closeZoom)
  if (zoomed) {
    updateLightbox()
    dismissDialog = presentDialog(root.querySelector<HTMLDialogElement>('.lightbox')!)
  }
}
function updateLightbox(): void {
  const screenshot = zoomTarget
  if (!screenshot) return
  const dialog = root.querySelector<HTMLDialogElement>('.lightbox')!
  dialog.dataset.detail = String(detailZoom)
  dialog.style.setProperty(
    '--detail-width',
    Math.min(screenshot.width, site.presentation.detailWidth) + 'px',
  )
  const title = dialog.querySelector<HTMLElement>('.lightbox-title')!
  title.textContent =
    t(screenshot.label as Key) + (screenshot.id.endsWith('-dark') ? ` · ${t('深色')}` : '')
  title.dataset.tip = title.textContent
  const items = wallItems()
  const current = String(items.findIndex((item) => item.id === screenshot.id) + 1)
  const total = String(items.length)
  const position = dialog.querySelector<HTMLElement>('.lightbox-position')!
  position.textContent = `${current} / ${total}`
  position.setAttribute('aria-label', t('截图位置', { current, total }))
  dialog.querySelector<HTMLElement>('.lightbox-navigation')!.hidden = items.length < 2
  for (const button of dialog.querySelectorAll<HTMLButtonElement>(
    '[data-previous-zoom], [data-next-zoom]',
  ))
    button.disabled = items.length < 2
  const zoom = dialog.querySelector<HTMLButtonElement>('[data-detail-zoom]')!
  const zoomLabel = t(detailZoom ? '适应窗口' : '原始大小')
  zoom.innerHTML = `<span>${h(zoomLabel)}</span>` + icon(detailZoom ? 'zoomOut' : 'zoomIn', 16)
  zoom.dataset.tip = zoomLabel
  zoom.setAttribute('aria-pressed', String(detailZoom))
  dialog.querySelector<HTMLElement>('.lightbox-viewport')!.innerHTML = screen(screenshot)
}
function openZoom(target: Screenshot, origin: string): void {
  zoomOrigin = origin
  zoomWasKeyboard = keyboardNavigation
  zoomTarget = { ...target, darkSrc: undefined }
  zoomed = true
  detailZoom = matchMedia('(max-width: 640px)').matches
  wallMotion?.pause('zoom', true)
  updateLightbox()
  dismissDialog = presentDialog(root.querySelector<HTMLDialogElement>('.lightbox')!)
}
function navigateZoom(direction: -1 | 1): void {
  const target = zoomTarget
  if (!zoomed || !target) return
  const items = wallItems()
  const current = items.findIndex((item) => item.id === target.id)
  if (current < 0 || items.length < 2) return
  zoomTarget = { ...items[(current + direction + items.length) % items.length], darkSrc: undefined }
  updateLightbox()
  const viewport = root.querySelector<HTMLElement>('.lightbox-viewport')!
  viewport.scrollTop = 0
  viewport.scrollLeft = 0
}
function closeZoom(): void {
  const fromWall = Boolean(zoomTarget)
  dismissDialog?.()
  dismissDialog = undefined
  zoomed = false
  zoomTarget = undefined
  root.querySelector('.lightbox-viewport')?.replaceChildren()
  if (fromWall) keyboardNavigation = zoomWasKeyboard
  root.querySelector<HTMLElement>(zoomOrigin)?.focus({ preventScroll: true })
  wallMotion?.pause('zoom', false)
}
async function copyChecksum(button: HTMLElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(button.dataset.checksum!)
    root.querySelector('#copy-status')!.textContent = t('已复制')
    button.title = t('已复制')
  } catch {
    root.querySelector('#copy-status')!.textContent = t('复制失败')
  }
}
root.addEventListener(
  'change',
  (event) => {
    const select = event.target
    if (!(select instanceof HTMLSelectElement)) return
    if (select.hasAttribute('data-site-locale')) {
      void changeLanguage(normalizeLocale(select.value), true)
    } else if (select.hasAttribute('data-platform')) {
      platform = select.value as Platform
      select.querySelector('option[value=""]')?.remove()
      refreshDownloads(true)
    }
  },
  { signal: lifecycle.signal },
)
root.addEventListener(
  'click',
  (event) => {
    const button =
      event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null
    if (!button || button.matches(':disabled')) return
    if (button.hasAttribute('data-site-theme')) {
      theme = nextTheme(theme)
      saveTheme(theme)
      render()
    } else if (button.matches(showcaseTab)) {
      selectShowcase(button.getAttribute('aria-controls') === 'video')
    } else if (button.hasAttribute('data-wall-zoom')) {
      const target = wallItems().find((item) => item.id === button.dataset.wallZoom)
      if (target)
        openZoom(
          target,
          keyboardNavigation
            ? `[data-wall-original][data-wall-zoom="${CSS.escape(target.id)}"]`
            : `[data-wall-row="${button.closest<HTMLElement>('.wall-row')!.dataset.wallRow}"]`,
        )
    } else if (button.hasAttribute('data-previous-zoom')) navigateZoom(-1)
    else if (button.hasAttribute('data-next-zoom')) navigateZoom(1)
    else if (button.hasAttribute('data-close-zoom')) closeZoom()
    else if (button.hasAttribute('data-detail-zoom')) {
      detailZoom = !detailZoom
      updateLightbox()
    } else if (button.hasAttribute('data-wall-autoplay')) {
      wallPaused = !wallPaused
      wallMotion?.pause('user', wallPaused)
      button.setAttribute('aria-pressed', String(!wallPaused))
      button.dataset.tip = t(wallPaused ? '继续截图滚动' : '暂停截图滚动')
      button.setAttribute('aria-label', button.dataset.tip)
      button.innerHTML = icon(wallPaused ? 'play' : 'pause', 16)
    } else if (button.hasAttribute('data-retry')) void loadDownloads()
    else if (button.hasAttribute('data-checksum')) void copyChecksum(button)
  },
  { signal: lifecycle.signal },
)
async function jsonRequest(url: string, signal: AbortSignal): Promise<unknown> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    headers: { Accept: 'application/json' },
  })
  return readLimitedJson(response, 512 * 1024)
}
async function loadDownloads(): Promise<void> {
  const request = ++requestId
  if (downloadState !== 'loading') {
    downloadState = 'loading'
    refreshDownloads()
  }
  try {
    const result = await withTimeout(
      async (signal) => {
        const snapshot = readManifest(
          await jsonRequest(image('downloads.json'), signal),
          repository,
        )
        // Keep verified downloads usable while the live release request is pending.
        if (request === requestId && snapshot.version && snapshot.assets.length) {
          manifest = snapshot
          downloadState = 'ready'
          refreshDownloads()
        }
        return publishedDownloads(
          snapshot,
          repository,
          () => jsonRequest(`https://api.github.com/repos/${repository}/releases/latest`, signal),
          () => jsonRequest(image('/api/github-release'), signal),
        )
      },
      undefined,
      lifecycle.signal,
    )
    if (request !== requestId || result === manifest) return
    manifest = result
    downloadState = result.assets.length ? 'ready' : 'empty'
  } catch {
    if (request === requestId) downloadState = 'error'
  }
  if (request === requestId) refreshDownloads()
}
document.addEventListener(
  'keydown',
  (event) => {
    keyboardNavigation = true
    const target = event.target
    if (target instanceof HTMLButtonElement && target.matches(showcaseTab)) {
      const [first, last] = root.querySelectorAll<HTMLButtonElement>(showcaseTab)
      // Focus alone must not contact the video host. Enter/Space activate the focused tab.
      if (event.key === 'Home') first.focus()
      else if (event.key === 'End') last.focus()
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
        (target === first ? last : first).focus()
      else return
      event.preventDefault()
    }
    wallMotion?.keyboard()
  },
  { signal: lifecycle.signal },
)
document.addEventListener(
  'pointerdown',
  (event) => {
    keyboardNavigation = false
    wallMotion?.pointer(event.target)
  },
  { signal: lifecycle.signal },
)
colorScheme.addEventListener(
  'change',
  () => {
    if (theme === 'system') {
      applyTheme(theme, colorScheme.matches)
    }
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'languagechange',
  () => {
    void changeLanguage(readLocale(), false)
  },
  { signal: lifecycle.signal },
)
window.addEventListener(
  'storage',
  (event) => {
    if (event.key !== null && event.key !== storageKey && event.key !== themeKey) return
    const nextLocale = readLocale()
    const nextAppearance = readTheme()
    if (locale !== nextLocale || theme !== nextAppearance) {
      theme = nextAppearance
      void changeLanguage(nextLocale, false)
    }
  },
  { signal: lifecycle.signal },
)
async function changeLanguage(next: typeof locale, persist: boolean) {
  const current = ++languageRequest
  try {
    await loadCatalog(next)
  } catch {
    /* Keep the English fallback available offline. */
  }
  if (lifecycle.signal.aborted || current !== languageRequest) return
  locale = next
  if (persist) saveLocale(locale)
  render()
}
export function disposeWebsite(): void {
  lifecycle.abort()
  root.querySelector('#video')?.replaceChildren()
  wallMotion?.dispose()
  disposeSelects?.()
  dismissDialog?.()
  requestId++
  languageRequest++
}
if (import.meta.hot) import.meta.hot.dispose(disposeWebsite)
void loadCatalog(locale)
  .catch(() => {})
  .then(() => {
    if (lifecycle.signal.aborted) return
    render()
    void loadDownloads()
  })

watchRepositoryStars(repository, site.github.refreshMinIntervalMs, lifecycle.signal, (count) => {
  if (lifecycle.signal.aborted) return
  stars = count
  const value = root.querySelector<HTMLElement>('[data-star-count]')
  if (value) {
    value.textContent =
      count === undefined
        ? '—'
        : new Intl.NumberFormat(locale, { notation: 'compact' }).format(count)
    value.parentElement!.hidden = false
    value.parentElement!.title = t('仓库收藏数', { count: String(count ?? '—') })
  }
})
