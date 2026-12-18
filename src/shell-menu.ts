import './shell-menu.css'
import { escapeHtml as h } from './lib/settings'
import { icon, type Icon } from './lib/icons'
import { positionPopup, type PopupAnchor } from './shared/popup'
export type ShellMenuItem = {
  label: string
  action: () => void
  icon?: Icon
  disabled?: boolean
  danger?: boolean
  emphasis?: 'accent' | 'warning'
  hint?: string
  onContext?: () => void
  children?: ShellMenuItem[]
  separator?: boolean
  isEnabled?: () => boolean
}
type Host = {
  current: () => HTMLDialogElement | undefined
  mount: () => HTMLElement | undefined
  parent: (node: Node) => boolean
  register: (dialog: HTMLDialogElement, dismiss: () => void) => void
  close: () => void
  pop: () => void
  nested: (point: { x: number; y: number }, action: () => void) => void
  open?: (title: string, items: ShellMenuItem[]) => void
}
export function renderMenu(
  host: Host,
  title: string,
  items: ShellMenuItem[],
  point: { x: number; y: number; anchor?: PopupAnchor },
  anchor: PopupAnchor | undefined,
  focused: HTMLElement | null,
  dismissOnHorizontalArrow = false,
) {
  const dialog = document.createElement('dialog')
  dialog.className = 'repository-menu'
  dialog.setAttribute('aria-label', title)
  dialog.setAttribute('role', 'menu')
  const disabled = (item: ShellMenuItem) =>
    item.isEnabled ? !item.isEnabled() : Boolean(item.disabled)
  dialog.innerHTML = `<h2>${h(title)}</h2><div class="repository-menu-items">${items.map((item, i) => (item.separator ? '<hr role="separator">' : `<button type="button" role="menuitem" class="${item.danger ? 'danger' : ''} ${item.emphasis ? `emphasis-${item.emphasis}` : ''} ${item.icon ? 'menu-icon-row' : ''}" data-menu="${i}" ${item.children ? 'aria-haspopup="menu"' : ''} ${disabled(item) ? 'disabled' : ''} title="${h(item.hint ?? item.label)}">${item.icon ? `<span class="repository-menu-icon" aria-hidden="true">${icon(item.icon, 15)}</span>` : ''}<span class="repository-menu-label" title="${h(item.label)}">${h(item.label)}</span>${item.hint ? `<small>${h(item.hint)}</small>` : ''}</button>`)).join('')}</div>`
  ;(host.mount() ?? document.body).append(dialog)
  dialog.setAttribute('open', '')
  positionPopup(dialog, point, anchor ?? point.anchor)
  const controls = () =>
    Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-menu]:not(:disabled)'))
  const keydown = (event: KeyboardEvent) => {
    if (host.current() !== dialog) return
    const buttons = controls(),
      index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      host.pop()
    } else if (dismissOnHorizontalArrow && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault()
      host.pop()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      host.pop()
    } else if (event.key === 'ArrowRight' && buttons[index]?.hasAttribute('aria-haspopup')) {
      event.preventDefault()
      buttons[index].click()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      buttons[
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
      ]?.focus()
    }
  }
  const outside = (event: Event) => {
    if (
      host.current() !== dialog ||
      !(event.target instanceof Node) ||
      (event.target !== dialog && dialog.contains(event.target))
    )
      return
    if (host.parent(event.target)) host.pop()
    else host.close()
  }
  const blur = () => host.close()
  const scroll = (event: Event) => {
    if (
      host.current() === dialog &&
      event.target instanceof Node &&
      !dialog.contains(event.target) &&
      !host.parent(event.target)
    )
      host.close()
  }
  document.addEventListener('pointerdown', outside, true)
  dialog.addEventListener('keydown', keydown)
  window.addEventListener('blur', blur)
  window.addEventListener('resize', blur)
  document.addEventListener('scroll', scroll, true)
  const refresh = () => {
    dialog.querySelectorAll<HTMLButtonElement>('[data-menu]').forEach((button) => {
      const item = items[Number(button.dataset.menu)]
      if (item.isEnabled) button.disabled = disabled(item)
    })
  }
  if (items.some((item) => item.isEnabled)) window.addEventListener('gitgt:menu-state', refresh)
  host.register(dialog, () => {
    document.removeEventListener('pointerdown', outside, true)
    dialog.removeEventListener('keydown', keydown)
    window.removeEventListener('blur', blur)
    window.removeEventListener('resize', blur)
    document.removeEventListener('scroll', scroll, true)
    window.removeEventListener('gitgt:menu-state', refresh)
    if (focused?.isConnected) focused.focus({ preventScroll: true })
  })
  controls()[0]?.focus()
  dialog.addEventListener('cancel', () => host.close())
  dialog.querySelectorAll<HTMLElement>('[data-menu]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = items[Number(el.dataset.menu)]
      if (disabled(item)) return
      if (item.children) {
        const rect = el.getBoundingClientRect()
        host.nested({ x: rect.right, y: rect.top }, () => host.open?.(item.label, item.children!))
        return
      }
      host.close()
      item.action()
    })
    el.addEventListener('contextmenu', (event) => {
      const item = items[Number(el.dataset.menu)]
      if (item.onContext) {
        event.preventDefault()
        host.nested({ x: event.clientX, y: event.clientY }, item.onContext)
      }
    })
  })
}
