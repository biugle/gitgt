import { isCompositionKey } from './keyboard'
import './select-control.css'
import { positionPopup } from './popup'
import { icon } from '../lib/icons'

let nextId = 0

function disabled(option: HTMLOptionElement) {
  return (
    option.disabled ||
    (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled)
  )
}

/** Keep native value/change/form behavior; share one small, keyboard-accessible visual control. */
export function enhanceSelects(root: HTMLElement): () => void {
  const lifecycle = new AbortController()
  const signal = lifecycle.signal
  let closeOpen: (() => void) | undefined
  let openWrapper: HTMLElement | undefined
  let openMenu: HTMLElement | undefined
  const menus: HTMLElement[] = []
  const observers: MutationObserver[] = []

  for (const select of root.querySelectorAll<HTMLSelectElement>('select')) {
    if (select.closest('.select-control')) continue
    const wrapper = document.createElement('div')
    wrapper.className = 'select-control'
    const variant = ['fontWeight', 'uiFontWeight'].includes(select.dataset.preference ?? '')
      ? 'compact'
      : 'field'
    wrapper.dataset.selectVariant = variant
    select.before(wrapper)
    wrapper.append(select)
    select.hidden = true
    select.tabIndex = -1

    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.className = 'select-trigger'
    trigger.dataset.selectVariant = variant
    trigger.setAttribute('role', 'combobox')
    trigger.setAttribute('aria-haspopup', 'listbox')
    trigger.setAttribute('aria-expanded', 'false')
    trigger.setAttribute('aria-label', select.getAttribute('aria-label') || '')
    for (const attribute of select.attributes)
      if (attribute.name.startsWith('data-')) trigger.setAttribute(attribute.name, attribute.value)
    trigger.disabled = select.matches(':disabled')
    trigger.title = select.title || select.selectedOptions[0]?.textContent || ''
    if (select.id) {
      trigger.id = select.id
      select.id = select.id + '-native'
    }
    const value = document.createElement('span')
    value.className = 'select-value'
    trigger.append(value)
    trigger.insertAdjacentHTML('beforeend', icon('chevron', 14))
    wrapper.append(trigger)

    const menu = document.createElement('div')
    menu.className = 'select-menu'
    menu.id = 'select-menu-' + ++nextId
    menu.hidden = true
    menu.setAttribute('role', 'listbox')
    menu.setAttribute('aria-label', select.getAttribute('aria-label') || '')
    trigger.setAttribute('aria-controls', menu.id)
    let options: HTMLElement[] = []
    const multiple = select.multiple
    function rebuild(records?: MutationRecord[]): void {
      // Asynchronous choices can arrive while the user is navigating the menu.
      const refresh = !menu.hidden && records?.some((r) => r.type === 'childList')
      close()
      options = Array.from(select.options, (option, index) => {
        const item = document.createElement('div')
        item.className = 'select-option'
        item.id = menu.id + '-' + index
        item.setAttribute('role', 'option')
        item.setAttribute('aria-disabled', String(disabled(option)))
        item.title = option.textContent || ''
        const label = document.createElement('span')
        label.textContent = option.textContent
        item.append(label)
        item.insertAdjacentHTML('beforeend', icon('check', 14))
        item.dataset.index = String(index)
        return item
      })
      const groups = Array.from(select.children).filter(
        (child) => child instanceof HTMLOptGroupElement,
      )
      if (groups.length > 1) {
        const contents: HTMLElement[] = []
        let lastGroup: Element | null = null
        for (const [index, option] of Array.from(select.options).entries()) {
          const group = option.parentElement
          if (group !== lastGroup && group instanceof HTMLOptGroupElement) {
            const heading = document.createElement('div')
            heading.className = 'select-group-label'
            heading.setAttribute('role', 'presentation')
            heading.textContent = group.label
            heading.dataset.tip = group.label
            contents.push(heading)
          }
          contents.push(options[index])
          lastGroup = group
        }
        menu.replaceChildren(...contents)
      } else menu.replaceChildren(...options)
      sync()
      if (refresh && options.length) {
        const index = Array.from(select.options).findIndex(
          (o) => o.value === activeValue && !disabled(o),
        )
        open(index < 0 ? select.selectedIndex : index)
      }
    }
    ;(select.closest('dialog') ?? document.body).append(menu)
    menus.push(menu)
    let active = select.selectedIndex
    let activeValue: string | undefined
    let typed = ''
    let typedAt = 0

    function sync(): void {
      value.textContent = Array.from(
        select.selectedOptions,
        (option) => option.textContent || '',
      ).join(', ')
      trigger.title = select.title || value.textContent
      trigger.disabled = select.matches(':disabled')
      if (trigger.disabled) close()
      options.forEach((option, index) =>
        option.setAttribute('aria-selected', String(select.options[index]?.selected ?? false)),
      )
    }
    function highlight(index: number): void {
      if (options[active]) options[active].dataset.active = 'false'
      active = index
      activeValue = select.options[index]?.value
      if (options[index]) {
        options[index].dataset.active = 'true'
        trigger.setAttribute('aria-activedescendant', options[index].id)
        options[index].scrollIntoView?.({ block: 'nearest' })
      }
    }
    function close(): void {
      menu.hidden = true
      trigger.setAttribute('aria-expanded', 'false')
      trigger.removeAttribute('aria-activedescendant')
      if (closeOpen === close) closeOpen = undefined
      if (openWrapper === wrapper) openWrapper = undefined
      if (openMenu === menu) openMenu = undefined
    }
    function open(index = select.selectedIndex): void {
      if (select.matches(':disabled')) return
      closeOpen?.()
      // Safari does not focus buttons on pointer/AX activation; keyboard choices need this owner.
      trigger.focus({ preventScroll: true })
      menu.hidden = false
      trigger.setAttribute('aria-expanded', 'true')
      closeOpen = close
      openWrapper = wrapper
      openMenu = menu
      const bounds = trigger.getBoundingClientRect()
      menu.style.minWidth = `${Math.min(Math.max(190, bounds.width), window.innerWidth - 16)}px`
      positionPopup(menu, { x: bounds.left, y: bounds.bottom + 4 }, bounds, 'end', 300)
      highlight(index)
    }
    function choose(index: number): void {
      if (select.matches(':disabled') || !select.options[index] || disabled(select.options[index]))
        return
      if (multiple) {
        select.options[index].selected = !select.options[index].selected
        sync()
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return
      }
      select.selectedIndex = index
      sync()
      close()
      trigger.focus({ preventScroll: true })
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    function move(direction: number, start = active): void {
      let index = start + direction
      while (index >= 0 && index < options.length) {
        if (!disabled(select.options[index])) {
          highlight(index)
          break
        }
        index += direction
      }
    }
    trigger.addEventListener('click', () => (menu.hidden ? open() : close()), { signal })
    menu.addEventListener('pointerdown', (event) => event.preventDefault(), { signal })
    menu.addEventListener(
      'click',
      (event) => {
        const item = (event.target as Element).closest<HTMLElement>('[data-index]')
        if (item) choose(Number(item.dataset.index))
      },
      { signal },
    )
    trigger.addEventListener(
      'keydown',
      (event) => {
        if (isCompositionKey(event)) return
        if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) {
          event.preventDefault()
          if (menu.hidden) open()
          else if (event.key === 'Enter' || event.key === ' ') choose(active)
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            move(event.key === 'ArrowDown' ? 1 : -1)
          else if (event.key === 'Home') move(1, -1)
          else move(-1, options.length)
        } else if (event.key === 'Escape' && !menu.hidden) {
          event.preventDefault()
          event.stopPropagation()
          close()
        } else if (event.key === 'Tab') close()
        else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const now = Date.now()
          typed = (now - typedAt < 750 ? typed : '') + event.key.toLocaleLowerCase()
          typed = typed.slice(-64)
          typedAt = now
          const index = Array.from(select.options).findIndex(
            (option) => !disabled(option) && option.text.toLocaleLowerCase().startsWith(typed),
          )
          if (index >= 0) {
            event.preventDefault()
            if (menu.hidden) choose(index)
            else highlight(index)
          }
        }
      },
      { signal },
    )
    wrapper.addEventListener(
      'focusout',
      (event) => {
        if (!(event.relatedTarget instanceof Node) || !wrapper.contains(event.relatedTarget))
          close()
      },
      { signal },
    )
    select.addEventListener('change', sync, { signal })
    rebuild()
    const observer = new MutationObserver(rebuild)
    observer.observe(select, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'selected', 'value', 'label', 'title'],
    })
    observers.push(observer)
    const fieldset = select.closest('fieldset')
    if (fieldset) {
      const disabledObserver = new MutationObserver(sync)
      disabledObserver.observe(fieldset, { attributes: true, attributeFilter: ['disabled'] })
      observers.push(disabledObserver)
    }
  }
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (
        openWrapper &&
        event.target instanceof Node &&
        !openWrapper.contains(event.target) &&
        !openMenu?.contains(event.target)
      )
        closeOpen?.()
    },
    { signal },
  )
  window.addEventListener('resize', () => closeOpen?.(), { signal })
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target !== openMenu) closeOpen?.()
    },
    { signal, capture: true },
  )
  return () => {
    closeOpen?.()
    lifecycle.abort()
    for (const observer of observers) observer.disconnect()
    for (const menu of menus) menu.remove()
  }
}
