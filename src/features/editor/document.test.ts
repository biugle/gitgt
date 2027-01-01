import { EditorState } from '@codemirror/state'
import { expect, it, vi } from 'vitest'
import { MAX_EDITOR_BYTES, type EditorDocument } from '../git/lib/editorApi'
import { documentLimit } from './document'
import { dragCursors } from './selection'

it('charges UTF-8, original BOM and line endings before accepting any change', () => {
  for (const eol of ['lf', 'crlf'] as const)
    for (const encoding of ['utf8', 'utf8-bom'] as const) {
      const rejected = vi.fn()
      const text = '🙂前\n尾'
      const doc: EditorDocument = { text, version: 'v', eol, encoding }
      const bytes =
        new TextEncoder().encode(text.replace('\n', eol === 'crlf' ? '\r\n' : '\n')).length +
        (encoding === 'utf8-bom' ? 3 : 0)
      const state = EditorState.create({ doc: text, extensions: [documentLimit(doc, rejected)] })
      const atLimit = state.update({
        changes: { from: 0, insert: 'x'.repeat(MAX_EDITOR_BYTES - bytes) },
      }).state
      expect(rejected).not.toHaveBeenCalled()
      const extra = atLimit.update({ changes: { from: 0, insert: 'x' } })
      expect(rejected).toHaveBeenCalledOnce()
      expect(extra.docChanged).toBe(false)
      expect(atLimit.update({ changes: { from: 0, to: 4, insert: '🙂' } }).docChanged).toBe(true)
      expect(atLimit.update({ changes: { from: 0, to: 3, insert: '🙂' } }).docChanged).toBe(false)
    }
})

it('Alt drag follows the anchor visual column or each real line end, with the last line primary in either direction', () => {
  const state = EditorState.create({ doc: '\tabc\nx\n\n1234567\n🙂123456' })
  const line = (n: number) => state.doc.line(n)
  const positions = (start: number, end: number) => {
    const selection = dragCursors(state, start, end)
    return {
      offsets: selection.ranges.map(({ head }) => head - state.doc.lineAt(head).from),
      primary: selection.mainIndex,
    }
  }
  expect(positions(1, line(5).to)).toEqual({ offsets: [1, 1, 0, 4, 5], primary: 4 })
  expect(positions(line(5).to, 0)).toEqual({ offsets: [4, 1, 0, 7, 8], primary: 0 })
  expect(positions(line(3).from, line(1).to)).toEqual({ offsets: [0, 0, 0], primary: 0 })
})
