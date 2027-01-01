import { EditorState, type Text } from '@codemirror/state'
import { MAX_EDITOR_BYTES, MAX_EDITOR_LINES, type EditorDocument } from '../git/lib/editorApi'

// Account for the restored encoding as well as text. Large documents pay for
// UTF-8 conversion once, then only the inserted/deleted slices on each edit.
export function documentLimit(file: EditorDocument, onLimit: (reason?: 'lines') => void) {
  const max = (file.maxBytes ?? MAX_EDITOR_BYTES) - (file.encoding === 'utf8-bom' ? 3 : 0)
  const encoder = new TextEncoder()
  const bytes = new WeakMap<Text, number>()
  const size = (value: Text) =>
    encoder.encode(value.toString()).length + (file.eol === 'crlf' ? value.lines - 1 : 0)
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged) return tr
    if (tr.newDoc.lines > MAX_EDITOR_LINES) {
      onLimit('lines')
      return []
    }
    if (tr.changes.newLength * 3 <= max) return tr
    if (tr.changes.newLength <= max) {
      const old = tr.startState.doc
      let next = bytes.get(old) ?? size(old)
      tr.changes.iterChanges((from, to, _a, _b, inserted) => {
        next += size(inserted) - size(old.slice(from, to))
      })
      if (next <= max) {
        bytes.set(tr.newDoc, next)
        return tr
      }
    }
    onLimit()
    return []
  })
}
