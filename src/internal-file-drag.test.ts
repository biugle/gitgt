import { afterEach, expect, it, vi } from 'vitest'
import { bindInternalDrag } from './internal-file-drag'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it.each(['repository-group', 'repository-tab'])(
  'retains %s payload, prevents accidental click and cancels safely on Escape',
  (className) => {
    const controller = new AbortController()
    const source = document.createElement('div')
    const target = document.createElement('div')
    source.className = className
    source.draggable = true
    document.body.append(source, target)
    const transfer = new Map<string, string>()
    vi.stubGlobal(
      'DataTransfer',
      class {
        setData = (key: string, value: string) => transfer.set(key, value)
        getData = (key: string) => transfer.get(key)
      },
    )
    vi.stubGlobal(
      'DragEvent',
      class extends MouseEvent {
        dataTransfer: DataTransfer | null
        constructor(type: string, init: DragEventInit) {
          super(type, init)
          this.dataTransfer = init.dataTransfer ?? null
        }
      },
    )
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => target })
    const start = vi.fn((event: DragEvent) => event.dataTransfer?.setData('gitgt', 'selected'))
    const end = vi.fn()
    const dropped = vi.fn((event: DragEvent) =>
      expect(event.dataTransfer?.getData('gitgt')).toBe('selected'),
    )
    const clicked = vi.fn()
    source.addEventListener('dragstart', start)
    source.addEventListener('dragend', end)
    source.addEventListener('click', clicked)
    target.addEventListener('dragover', (e) => e.preventDefault())
    target.addEventListener('drop', dropped)
    bindInternalDrag(controller.signal)
    function pointer(type: string, x: number) {
      const event = new MouseEvent(type, {
        bubbles: true,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
      })
      Object.assign(event, { pointerId: 1, isPrimary: true })
      source.dispatchEvent(event)
    }
    try {
      pointer('pointerdown', 0)
      pointer('pointermove', 2)
      pointer('pointerup', 2)
      source.click()
      expect(clicked).toHaveBeenCalledOnce()
      expect(start).not.toHaveBeenCalled()
      target.tabIndex = 0
      source.tabIndex = 0
      target.focus()
      pointer('pointerdown', 0)
      source.focus()
      expect(document.activeElement).toBe(source)
      pointer('pointermove', 14)
      pointer('pointerup', 16)
      source.click()
      expect(clicked).toHaveBeenCalledOnce()
      expect(dropped).toHaveBeenCalledOnce()
      expect(end).toHaveBeenCalledOnce()
      expect(source.draggable).toBe(true)
      pointer('pointerdown', 0)
      pointer('pointermove', 12)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      pointer('pointerup', 12)
      expect(dropped).toHaveBeenCalledOnce()
      expect(end).toHaveBeenCalledTimes(2)
      expect(source.draggable).toBe(true)
    } finally {
      controller.abort()
      Reflect.deleteProperty(document, 'elementFromPoint')
    }
  },
)
