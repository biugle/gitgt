import { redo, undo } from '@codemirror/commands'
import { Text } from '@codemirror/state'
import { runScopeHandlers } from '@codemirror/view'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { editorHighlight, highlightSupport } from './highlight'
import { highlighting, mountEditor } from './surface'
import * as search from './search'

let editor: ReturnType<typeof mountEditor>
const post = vi.fn()
const terminate = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal(
    'Worker',
    class {
      postMessage = post
      terminate = terminate
    },
  )
})
afterEach(() => {
  editor?.destroy()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  post.mockClear()
  terminate.mockClear()
})

function mount(text: string) {
  const updated = vi.fn()
  editor = mountEditor(
    document.createElement('div'),
    {
      text,
      version: 'v1',
      eol: 'lf',
      encoding: 'utf8',
    },
    'large.ts',
    [],
    updated,
    vi.fn(),
    vi.fn(),
  )
  editor.dispatch({ effects: highlighting.reconfigure(editorHighlight('typescript', false)) })
  return updated
}

it('defers long-line detection for bounded multiline inputs and resumes only after the line shrinks', () => {
  const updated = mount('a\n' + 'x'.repeat(4096) + '\nz')
  vi.advanceTimersByTime(300)
  expect(post).not.toHaveBeenCalled()
  expect(updated).toHaveBeenCalledWith(editor.state, false)
  expect(highlightSupport(editor.state.doc, false)).toBe(false)
  editor.dispatch({ changes: { from: 0, insert: 'other\n' } })
  expect(highlightSupport(editor.state.doc, false)).toBe(false)
  const { from } = editor.state.doc.line(3)
  editor.dispatch({ changes: { from, to: from + 1 } })
  vi.advanceTimersByTime(300)
  expect(post).toHaveBeenCalledOnce()
  expect(highlightSupport(editor.state.doc, false)).toBe(true)
  editor.dispatch({ changes: { from, insert: 'x' } })
  vi.advanceTimersByTime(300)
  expect(terminate).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledOnce()
})

it('does not flatten oversized files for highlighting and preserves undo across size changes', () => {
  const flatten = vi.spyOn(Text.prototype, 'toJSON')
  mount('z'.repeat(1024 * 1024))
  vi.advanceTimersByTime(300)
  expect(flatten).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: 'small' } })
  vi.advanceTimersByTime(300)
  expect(post).toHaveBeenCalledOnce()
  expect(undo(editor)).toBe(true)
  expect(editor.state.doc.length).toBe(1024 * 1024)
  expect(redo(editor)).toBe(true)
  expect(editor.state.doc.toString()).toBe('small')
  expect(terminate).toHaveBeenCalledOnce()
})

it('uses separate lightweight and ordinary budgets and rejects excessive line counts', () => {
  const medium = Text.of(Array(120).fill('x'.repeat(1000)))
  expect(highlightSupport(medium, true)).toBe(false)
  expect(highlightSupport(medium, false)).toBe(true)
  expect(highlightSupport(Text.of(Array(12001).fill('')), false)).toBe(false)
})

function occurrence(all = false) {
  const mac = navigator.platform.includes('Mac')
  return runScopeHandlers(
    editor,
    new KeyboardEvent('keydown', {
      key: all ? 'l' : 'd',
      keyCode: all ? 76 : 68,
      metaKey: mac,
      ctrlKey: !mac,
      shiftKey: all,
    }),
    'editor',
  )
}

it('keeps whole-word add-next and literal select-all on long lines', async () => {
  mount('tag tagMore ' + 'x'.repeat(5200) + ' tag')
  expect(occurrence()).toBe(true)
  expect(editor.state.selection.main.to).toBe(3)
  expect(occurrence()).toBe(true)
  await vi.advanceTimersByTimeAsync(10)
  expect(editor.state.selection.ranges.map((r) => r.from)).toEqual([0, editor.state.doc.length - 3])
  editor.dispatch({ selection: { anchor: 0, head: 3 } })
  expect(occurrence(true)).toBe(true)
  await vi.advanceTimersByTimeAsync(10)
  expect(editor.state.selection.ranges.map((r) => r.from)).toEqual([
    0,
    4,
    editor.state.doc.length - 3,
  ])
  editor.dispatch({ selection: { anchor: 2000 } })
  expect(occurrence()).toBe(true)
  expect(editor.state.selection.main.empty).toBe(true)
})

it('cancels pending occurrence scans on selection changes and disposal', () => {
  const scans = vi.spyOn(search, 'selectEditorOccurrences').mockResolvedValue(undefined)
  mount('tag ' + 'x'.repeat(6500))
  editor.dispatch({ selection: { anchor: 0, head: 3 } })
  occurrence()
  const first = scans.mock.calls[0][2]
  expect(first.aborted).toBe(false)
  editor.dispatch({ selection: { anchor: 0, head: 2 } })
  expect(first.aborted).toBe(true)
  occurrence(true)
  const next = scans.mock.calls[1][2]
  expect(next.aborted).toBe(false)
  editor.destroy()
  expect(next.aborted).toBe(true)
})
