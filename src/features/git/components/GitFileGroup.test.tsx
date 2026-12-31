import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { GitGraphFiles } from './GitGraphFiles'
import { GitStatusFiles } from './GitStatusFiles'
import * as ai from '../../ai/entry'

let host: HTMLDivElement, renderer: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120)
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const key = async (element: Element, key: string) =>
  act(async () => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })

function statusProps() {
  return {
    conflicts: new Set(['conflict']),
    disabled: false,
    staged: false,
    onSelect: vi.fn(),
    onToggle: vi.fn(),
    onSelectAll: vi.fn(),
    onDropFiles: vi.fn(),
    onMenu: vi.fn(),
  }
}

it.each(['history', 'status'])(
  'collapses groups, reveals a new target and navigates across virtual pages in %s',
  async (surface) => {
    const files = Array.from({ length: 1200 }, (_, index) => ({
      path: `src/file${1199 - index}.ts`,
      status: 'M',
    }))
    const props = statusProps()
    const render = (target: string) =>
      act(async () =>
        renderer.render(
          surface === 'history' ? (
            <GitGraphFiles
              files={files}
              mode="group"
              selected={target}
              onSelect={props.onSelect}
              readOnly
              revealSelected
            />
          ) : (
            <GitStatusFiles
              {...props}
              files={files}
              mode="group"
              selected={new Set([target])}
              reveal={target}
            />
          ),
        ),
      )
    await render('src/file2.ts')
    const rows = () => [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')]
    const group = () => host.querySelector<HTMLElement>('[aria-expanded]')!
    expect(rows().length).toBeLessThan(25)
    expect(group().textContent).toContain(t('文件分组修改'))
    expect(group().textContent).toContain('1200')
    await key(group(), 'ArrowLeft')
    expect(rows()).toHaveLength(1)
    expect(group().getAttribute('aria-expanded')).toBe('false')
    await render('src/file2.ts')
    expect(rows()).toHaveLength(1)
    await key(group(), 'ArrowRight')
    await key(group(), 'End')
    expect(document.activeElement).toBe(rows().at(-1))
    expect(rows().at(-1)?.title).toBe('src/file1199.ts')
    await key(document.activeElement!, 'Home')
    expect(document.activeElement).toBe(group())
    await act(async () => group().click())
    expect(rows()).toHaveLength(1)
    await render('src/file1100.ts')
    expect(host.querySelector<HTMLElement>('[aria-selected="true"]')?.title).toBe('src/file1100.ts')
    expect(props.onSelect).not.toHaveBeenCalled()
    expect(props.onToggle).not.toHaveBeenCalled()
  },
)

it('passes only visible files in grouped range order and keeps status actions off headers and conflicts', async () => {
  const files = [
    { path: 'src/file10', status: 'M' },
    { path: 'src/file2', status: 'M' },
    { path: 'z', status: '?' },
    { path: 'gone', status: 'D' },
    { path: 'conflict', status: 'UU' },
  ]
  const props = statusProps()
  await act(async () =>
    renderer.render(
      <GitStatusFiles
        {...props}
        mode="group"
        files={files}
        selected={new Set(['src/file2', 'conflict'])}
      />,
    ),
  )
  const header = host.querySelector<HTMLElement>('[aria-expanded]')!
  expect(header.draggable).toBe(false)
  expect(header.querySelector('input')).toBeNull()
  await act(async () => header.click())
  const conflict = host.querySelector<HTMLElement>('[title="conflict"]')!
  expect(conflict.draggable).toBe(false)
  await act(async () => {
    conflict.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
  })
  expect(props.onSelect.mock.calls[0][2]).toEqual(['src/file2', 'src/file10', 'gone', 'conflict'])
  const selected = host.querySelector<HTMLElement>('[title="src/file2"]')!
  expect(selected.draggable).toBe(true)
  const setData = vi.fn()
  const drag = new Event('dragstart', { bubbles: true })
  Object.defineProperty(drag, 'dataTransfer', { value: { setData } })
  await act(async () => {
    selected.dispatchEvent(drag)
  })
  expect(JSON.parse(setData.mock.calls[0][1])).toEqual({
    sourceStaged: false,
    paths: ['src/file2'],
  })
})

it('keeps the focused group in view when earlier groups change the selected file index', async () => {
  const files = [
    { path: 'new', status: 'A' },
    ...Array.from({ length: 1000 }, (_, index) => ({ path: String(index), status: 'M' })),
    { path: 'gone', status: 'D' },
  ]
  await act(async () =>
    renderer.render(
      <GitGraphFiles
        mode="group"
        selected="gone"
        files={files}
        revealSelected
        onSelect={vi.fn()}
      />,
    ),
  )
  const list = host.querySelector<HTMLElement>('[role="tree"]')!
  expect(list.scrollTop).toBeGreaterThan(0)
  await act(async () => {
    list.scrollTop = 0
    list.dispatchEvent(new Event('scroll'))
  })
  const group = host.querySelector<HTMLButtonElement>('[aria-expanded]')!
  group.focus()
  for (const direction of ['ArrowLeft', 'ArrowRight']) {
    await key(group, direction)
    expect(list.scrollTop).toBe(0)
    expect(document.activeElement).toBe(group)
  }
})

it.each(['ctrlKey', 'metaKey'])(
  'keeps folded history selections on %s but excludes filtered files',
  async (modifier) => {
    vi.spyOn(ai, 'useAiAvailable').mockReturnValue(true)
    const files = [
      { path: 'new', status: 'A' },
      { path: 'edit', status: 'M' },
      { path: 'gone', status: 'D' },
    ]
    const render = (items: typeof files) =>
      act(async () =>
        renderer.render(
          <GitGraphFiles mode="group" selected="new" files={items} onSelect={vi.fn()} />,
        ),
      )
    await render(files)
    const group = host.querySelector<HTMLButtonElement>('[aria-expanded]')!
    const add = (path: string) =>
      act(async () => {
        host
          .querySelector(`[title="${path}"]`)!
          .dispatchEvent(new MouseEvent('click', { bubbles: true, [modifier]: true }))
      })
    const selected = () =>
      [...host.querySelectorAll<HTMLElement>('[aria-selected="true"]')].map((row) => row.title)
    await act(async () => group.click())
    await add('edit')
    await act(async () => group.click())
    expect(selected()).toEqual(['new', 'edit'])
    await render(files.slice(1))
    await add('gone')
    await render(files)
    expect(selected()).toEqual(['edit', 'gone'])
  },
)
