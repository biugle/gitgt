import './tooltip.css'
import { positionPopup } from './popup'

/** One delegated layer; measure only the hovered/focused control, never scan or poll the page. */
export function installTooltips(signal: AbortSignal, initial?: Event) {
  let target: HTMLElement | null = null
  let bubble: HTMLDivElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let savedTitle: string | null = null
  let describedBy: string | null = null
  const hide = () => {
    clearTimeout(timer)
    bubble?.remove()
    bubble = null
    if (target) {
      if (savedTitle !== null) target.setAttribute('title', savedTitle)
      if (describedBy !== null) target.setAttribute('aria-describedby', describedBy)
      else target.removeAttribute('aria-describedby')
    }
    target = null
    savedTitle = null
    describedBy = null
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
      const text = el.textContent?.trim()
      if (text && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        const style = getComputedStyle(el)
        if (
          style.textOverflow === 'ellipsis' ||
          Number(style.getPropertyValue('-webkit-line-clamp')) > 0
        )
          return { el, text }
      }
      if (el.matches('button, [role="button"]') && el.querySelector('svg') && !text) {
        const name = el.getAttribute('aria-label')
        if (name) return { el, text: name }
      }
    }
    return null
  }
  const enter = (event: Event) => {
    const item = candidate(event.target)
    if (item?.el === target) return
    hide()
    if (!item) return
    target = item.el
    savedTitle = target.getAttribute('title')
    if (savedTitle !== null) target.removeAttribute('title')
    describedBy = target.getAttribute('aria-describedby')
    timer = setTimeout(() => {
      if (!target?.isConnected || signal.aborted) return hide()
      bubble = document.createElement('div')
      bubble.className = 'hover-tooltip'
      bubble.id = 'gitgt-hover-tooltip'
      bubble.setAttribute('role', 'tooltip')
      bubble.textContent = item.text
      ;(target.closest('dialog[open]') ?? document.body).append(bubble)
      target.setAttribute('aria-describedby', [describedBy, bubble.id].filter(Boolean).join(' '))
      positionPopup(bubble, { x: 0, y: 0 }, target.getBoundingClientRect())
    }, 400)
  }
  document.addEventListener('pointerover', enter, { signal })
  document.addEventListener('focusin', enter, { signal })
  document.addEventListener(
    'pointerout',
    (event) => {
      if (target && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget)))
        hide()
    },
    { signal },
  )
  for (const type of ['pointerdown', 'keydown', 'focusout', 'scroll'])
    document.addEventListener(type, hide, { capture: true, signal })
  window.addEventListener('resize', hide, { signal })
  window.addEventListener('blur', hide, { signal })
  signal.addEventListener('abort', hide, { once: true })
  if (initial) enter(initial)
}
