import './tooltip.css'
import { positionPopup } from './popup'

/** One delegated layer; measure only the hovered/focused control, never scan or poll the page. */
export function installTooltips(signal: AbortSignal, initial?: Event) {
  let target: HTMLElement | null = null
  let bubble: HTMLDivElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  let savedTitle: string | null = null
  let describedBy: string | null = null
  let renderedContent: {
    text: string
    leading: string | undefined
    projects: string | undefined
  } | null = null
  const popupTrigger = '[aria-haspopup]:not([aria-haspopup="false"]), [role="combobox"]'
  const titleChanged = (record: MutationRecord) => record.attributeName === 'title'
  const observer = new MutationObserver((records) => {
    if (!target) return
    if (records.some(titleChanged)) watchTarget(target)
    const parent = target.parentElement
    if (!target.isConnected || records.some((r) => r.type === 'childList' && r.target !== parent))
      return hide()
    if (bubble && records.some((record) => record.type === 'attributes')) show()
  })
  const watchTarget = (element: HTMLElement) => {
    observer.disconnect()
    savedTitle = element.getAttribute('title')
    // Suppress native hints, but keep title removal by the owner observable.
    if (savedTitle !== null) element.title = ''
    observer.observe(element, {
      attributeFilter: [
        'title',
        'data-tip',
        'data-tip-leading',
        'data-tip-projects',
        'data-tip-interactive',
        'data-tip-omitted',
        'aria-label',
        'aria-expanded',
      ],
    })
    const trigger = element.parentElement?.closest(popupTrigger)
    if (trigger) observer.observe(trigger, { attributeFilter: ['aria-expanded'] })
  }
  const hide = () => {
    if (!target) return
    // Dismissal can precede delivery of a new title in the same event.
    const pendingTitle = observer.takeRecords().some(titleChanged)
    observer.disconnect()
    clearTimeout(timer)
    clearTimeout(closeTimer)
    if (savedTitle !== null && !pendingTitle) target.title = savedTitle
    if (bubble) {
      bubble.remove()
      bubble = null
      if (describedBy !== null) target.setAttribute('aria-describedby', describedBy)
      else target.removeAttribute('aria-describedby')
    }
    target = null
    savedTitle = null
    describedBy = null
    renderedContent = null
  }
  const insideBubble = (node: EventTarget | null) =>
    bubble?.dataset.interactive === 'true' && node instanceof Node && bubble.contains(node)
  const selectedBubble = () => {
    const selection = window.getSelection()
    return Boolean(
      selection &&
      !selection.isCollapsed &&
      (insideBubble(selection.anchorNode) || insideBubble(selection.focusNode)),
    )
  }
  const leave = () => {
    clearTimeout(closeTimer)
    if (selectedBubble()) return
    if (bubble?.dataset.interactive === 'true') closeTimer = setTimeout(hide, 200)
    else hide()
  }
  const candidate = (node: EventTarget | null) => {
    for (
      let el = node instanceof Element ? node : null;
      el && el !== document.body;
      el = el.parentElement
    ) {
      if (!(el instanceof HTMLElement)) continue
      const explicit =
        el.getAttribute('data-tip') ||
        el.getAttribute('title') ||
        (el === target ? savedTitle : null)
      if (explicit) return { el, text: explicit }
      // Reading textContent on a normal ancestor would copy its entire view on every hover.
      if (!el.hasChildNodes()) continue
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
        const style = getComputedStyle(el)
        if (
          style.textOverflow === 'ellipsis' ||
          Number(style.getPropertyValue('-webkit-line-clamp')) > 0
        ) {
          const text = el.textContent?.trim()
          if (text) return { el, text }
        }
      }
      if (el.matches('button, [role="button"]')) {
        const name = el.getAttribute('aria-label')
        if (name && el.querySelector('svg') && !el.textContent?.trim()) return { el, text: name }
      }
    }
    return null
  }
  const show = () => {
    if (!target?.isConnected || signal.aborted) return hide()
    if (target.closest(popupTrigger)?.getAttribute('aria-expanded') === 'true') return hide()
    const item = candidate(target)
    if (item?.el !== target) return hide()
    if (!bubble) {
      bubble = document.createElement('div')
      bubble.className = 'hover-tooltip'
      bubble.id = 'gitgt-hover-tooltip'
      bubble.setAttribute('role', 'tooltip')
      describedBy = target.getAttribute('aria-describedby')
      ;(target.closest('dialog[open]') ?? document.body).append(bubble)
      target.setAttribute('aria-describedby', [describedBy, bubble.id].filter(Boolean).join(' '))
    }
    // A control can be replaced without pointerout. Never observe an entire subtree.
    if (target.parentElement) observer.observe(target.parentElement, { childList: true })
    if (target.dataset.tipInteractive === 'true') {
      bubble.dataset.interactive = 'true'
      bubble.tabIndex = 0
    } else {
      delete bubble.dataset.interactive
      bubble.removeAttribute('tabindex')
    }
    if (target.dataset.tipOmitted === 'true') bubble.dataset.omitted = 'true'
    else delete bubble.dataset.omitted

    const leading = target.dataset.tipLeading
    const projectPayload = target.dataset.tipProjects
    if (
      !renderedContent ||
      renderedContent.text !== item.text ||
      renderedContent.leading !== leading ||
      renderedContent.projects !== projectPayload
    ) {
      let projectList: HTMLDivElement | null = null
      if (projectPayload) {
        try {
          const payload: unknown = JSON.parse(projectPayload)
          if (
            payload &&
            typeof payload === 'object' &&
            'projects' in payload &&
            Array.isArray(payload.projects)
          ) {
            const list = document.createElement('div')
            list.className = 'hover-tooltip-project-list'
            for (const value of payload.projects.slice(0, 100)) {
              if (!value || typeof value !== 'object') continue
              const project = value as { name?: unknown; path?: unknown }
              const row = document.createElement('div')
              row.className = 'hover-tooltip-project'
              const name = document.createElement('strong')
              name.textContent = typeof project.name === 'string' ? project.name.slice(0, 160) : ''
              const path = document.createElement('span')
              path.textContent = typeof project.path === 'string' ? project.path.slice(0, 512) : ''
              row.append(name, path)
              list.append(row)
            }
            const more = 'more' in payload ? Number(payload.more) : 0
            if (Number.isFinite(more) && more > 0) {
              const omitted = document.createElement('span')
              omitted.className = 'hover-tooltip-more'
              omitted.textContent = `… ${more} more`
              list.append(omitted)
            }
            projectList = list
          }
        } catch {
          // Malformed structured tooltip data falls back to its escaped text label.
        }
      }
      if (projectList) {
        bubble.dataset.projectList = 'true'
        bubble.replaceChildren(projectList)
      } else {
        delete bubble.dataset.projectList
        if (leading && item.text.startsWith(leading)) {
          const emphasized = document.createElement('span')
          emphasized.className = 'hover-tooltip-leading'
          emphasized.textContent = leading
          bubble.replaceChildren(
            emphasized,
            document.createTextNode(item.text.slice(leading.length)),
          )
        } else bubble.textContent = item.text
      }
      renderedContent = { text: item.text, leading, projects: projectPayload }
    }
    positionPopup(bubble, { x: 0, y: 0 }, target.getBoundingClientRect())
  }
  const enter = (event: Event) => {
    clearTimeout(closeTimer)
    if (insideBubble(event.target) || selectedBubble()) return
    const item = candidate(event.target)
    if (item?.el === target) return
    if (!item && bubble?.dataset.interactive === 'true') return leave()
    hide()
    if (!item) return
    target = item.el
    watchTarget(target)
    timer = setTimeout(show, 400)
  }
  document.addEventListener('pointerover', enter, { signal })
  document.addEventListener('focusin', enter, { signal })
  document.addEventListener(
    'pointerout',
    (event) => {
      if (
        target &&
        !insideBubble(event.relatedTarget) &&
        !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))
      )
        leave()
    },
    { signal },
  )
  for (const type of ['pointerdown', 'keydown', 'focusout', 'scroll'])
    document.addEventListener(
      type,
      (event) => {
        if (event instanceof FocusEvent && event.type === 'focusout') {
          if (
            insideBubble(event.relatedTarget) ||
            (event.relatedTarget instanceof Node && target?.contains(event.relatedTarget))
          )
            return
          hide()
          return
        }
        if (
          insideBubble(event.target) &&
          !(event instanceof KeyboardEvent && event.key === 'Escape')
        )
          return
        hide()
      },
      { capture: true, signal },
    )
  window.addEventListener('resize', hide, { signal })
  window.addEventListener('blur', hide, { signal })
  signal.addEventListener('abort', hide, { once: true })
  if (initial) enter(initial)
}
