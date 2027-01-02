import { history, undo } from '@codemirror/commands'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { documentLimit } from './document'
import { runEditorSearch, selectEditorOccurrences, type SearchAction } from './search'
import type { EditorDocument } from '../git/lib/editorApi'

let view: EditorView
beforeEach(() => {
  // jsdom has no text range geometry. Keep search yields real but skip CodeMirror's layout pass.
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => {
  view?.destroy()
  vi.unstubAllGlobals()
})
function fileWith(text: string, maxBytes?: number) {
  const file: EditorDocument = { text, version: 'test', eol: 'lf', encoding: 'utf8', maxBytes }
  view = new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [
        EditorState.allowMultipleSelections.of(true),
        history(),
        documentLimit(file, vi.fn()),
      ],
    }),
  })
  return (
    action: SearchAction,
    search: string,
    replace = '',
    wholeWord = false,
    signal = new AbortController().signal,
  ) =>
    runEditorSearch(
      view,
      { search, replace, caseSensitive: false, wholeWord },
      action,
      signal,
      file,
    )
}

it('finds and replaces whole Unicode words across block boundaries, preserving adjacent non-matches', async () => {
  const prefix = 'x'.repeat(8190) + ' '
  const tail = 'x'.repeat(8192)
  const text = prefix + 'café caféine CAFÉ xxx' + tail + ' cafe\u0301.'
  const run = fileWith(text)
  expect(await run('previous', 'café', '', true)).toBe('found')
  expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(
    'cafe\u0301',
  )
  expect(await run('replaceAll', 'café', '$1', true)).toBe(3)
  expect(view.state.doc.toString()).toBe(prefix + '$1 caféine $1 xxx' + tail + ' $1.')
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe(text)
})

it('coalesces dense non-overlapping replacements and undoes them in one step', async () => {
  const text = 'aaab'.repeat(210000)
  const run = fileWith(text)
  expect(await run('replaceAll', 'aa', '')).toBe(210000)
  expect(view.state.doc.toString()).toBe('ab'.repeat(210000))
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe(text)
})

it('never applies a partially prepared replacement after cancellation or intervening user input', async () => {
  const text = 'sample '.repeat(320000)
  const run = fileWith(text)
  const ctrl = new AbortController()
  const cancelled = run('replaceAll', 'sample', 'new', false, ctrl.signal)
  ctrl.abort()
  expect(await cancelled).toBe('cancelled')
  const stale = run('replaceAll', 'sample', 'new')
  view.dispatch({ changes: { from: 0, insert: 'keep ' } })
  expect(await stale).toBe('cancelled')
  expect(view.state.doc.toString()).toBe('keep ' + text)
})

it('rejects oversized literal replacements atomically, including UTF-8 bytes', async () => {
  const run = fileWith('xx xx', 12)
  expect(await run('replaceAll', 'xx', '中文中')).toBe('tooLarge')
  expect(view.state.doc.toString()).toBe('xx xx')
  expect(await run('replaceAll', 'xx', 'literal-dollar-$&')).toBe('tooLarge')
  expect(view.state.doc.toString()).toBe('xx xx')
})

it('coalesces edits on an embedded long line and retains reversed selections across distant changes', async () => {
  const unit = 'aa--'
  const text = 'top\n' + unit.repeat(70000) + '\nend'
  const run = fileWith(text)
  const ranges = [EditorSelection.cursor(4), EditorSelection.range(4 + 60000 * 4, 4 + 50000 * 4)]
  view.dispatch({ selection: EditorSelection.create(ranges, 1) })
  expect(await run('replaceAll', 'aa', 'B')).toBe(70000)
  expect(view.state.doc.toString()).toBe('top\n' + 'B--'.repeat(70000) + '\nend')
  expect(view.state.selection.main.anchor).toBe(4 + 60000 * 3)
  expect(view.state.selection.main.head).toBe(4 + 50000 * 3)
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe(text)
})

it('adds a distant occurrence without matching a partial word or allocating unbounded selections', async () => {
  const text = 'key keys ' + '.'.repeat(240000) + ' key'
  fileWith(text)
  view.dispatch({ selection: EditorSelection.single(0, 3) })
  await selectEditorOccurrences(view, false, new AbortController().signal, true)
  expect(view.state.selection.ranges.map(({ from }) => from)).toEqual([0, text.length - 3])
  const point = text.indexOf('.')
  view.dispatch({ selection: EditorSelection.single(point, point + 1) })
  await selectEditorOccurrences(view, true, new AbortController().signal)
  expect(view.state.selection.ranges).toHaveLength(1)
})

it.each([
  ['é', 'e'],
  ['ﬁ', 'f'],
])('find and replace agree on complete Unicode characters for %s', async (expanded, query) => {
  const run = fileWith(expanded + ' ' + query)
  expect(await run('next', query)).toBe('found')
  expect(view.state.selection.main.from).toBe(expanded.length + 1)
  expect(await run('replace', query, '*')).toBe(1)
  expect(view.state.doc.toString()).toBe(expanded + ' *')
})

it.each([
  ['bananas', 1, 4],
  ['aaa', 0, 2],
] as const)('wrapping never expands an existing selection in %s', async (prefix, from, to) => {
  fileWith(prefix + '.'.repeat(260000))
  view.dispatch({ selection: EditorSelection.single(from, to) })
  await selectEditorOccurrences(view, false, new AbortController().signal)
  expect(view.state.selection.eq(EditorSelection.single(from, to))).toBe(true)
})
