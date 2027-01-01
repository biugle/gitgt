import { selectNextOccurrence, selectSelectionMatches } from '@codemirror/search'
import { countColumn, EditorSelection, findColumn, EditorState } from '@codemirror/state'
import { EditorView, keymap, ViewPlugin } from '@codemirror/view'
import { selectEditorOccurrences } from './search'
import { highlightSupport } from './highlight'

// wordAt walks the entire surrounding word. A minified file may be one
// enormous identifier, so use the same word rules on a bounded neighborhood.
function boundedWord(state: EditorState, head: number) {
  const line = state.doc.lineAt(head)
  if (line.length < 4096) return state.wordAt(head)
  const from = Math.max(line.from, head - 4097)
  const to = Math.min(line.to, head + 4097)
  const local = EditorState.create({ doc: state.doc.sliceString(from, to) })
  const word = local.wordAt(head - from)
  return word && word.to - word.from <= 4096
    ? EditorSelection.range(word.from + from, word.to + from)
    : null
}

/** Keep the usual shortcuts synchronous for ordinary files. A large document
 * must yield to input even if the selected text occurs just once. */
export function occurrenceKeys(onError: () => void) {
  let pending: AbortController | undefined
  function cancel() {
    pending?.abort()
    pending = undefined
  }
  function select(view: EditorView, all: boolean) {
    cancel()
    const { doc, selection } = view.state
    if (highlightSupport(doc, false) && doc.lineAt(selection.main.head).length < 4096)
      return (all ? selectSelectionMatches : selectNextOccurrence)(view)
    if (!all && selection.ranges.some((range) => range.empty)) {
      const ranges = selection.ranges.map(
        ({ head }) => boundedWord(view.state, head) ?? EditorSelection.cursor(head),
      )
      view.dispatch({ selection: EditorSelection.create(ranges, selection.mainIndex) })
      return true
    }
    const main = selection.main
    const word = !all && boundedWord(view.state, main.head)
    const whole = !!word && word.from === main.from && word.to === main.to
    const task = new AbortController()
    pending = task
    void selectEditorOccurrences(view, all, task.signal, whole)
      .catch(() => {
        if (!task.signal.aborted) onError()
      })
      .finally(() => {
        if (pending === task) pending = undefined
      })
    return true
  }
  return [
    ViewPlugin.define(
      () => ({
        update(update) {
          if (update.docChanged || update.selectionSet) cancel()
        },
        destroy: cancel,
      }),
      {
        eventHandlers: {
          blur: cancel,
          compositionstart: cancel,
          mousedown: cancel,
          keydown: cancel,
        },
      },
    ),
    keymap.of([
      { key: 'Mod-d', run: (view) => select(view, false), preventDefault: true },
      { key: 'Mod-Shift-l', run: (view) => select(view, true), preventDefault: true },
    ]),
  ]
}

// A drag in trailing whitespace follows each line's own end. Other columns
// count tabs and graphemes and stop at real text, never padding the file.
export function dragCursors(state: EditorState, anchor: number, head: number) {
  const { doc, tabSize } = state
  const start = doc.lineAt(anchor)
  const end = doc.lineAt(head)
  const trailing = start.length > 0 && anchor === start.to
  const column = countColumn(start.text, tabSize, anchor - start.from)
  const ranges = []
  const step = head < anchor ? -1 : 1
  for (let i = start.number; ; i += step) {
    const line = doc.line(i)
    ranges.push(
      EditorSelection.cursor(
        trailing ? line.to : line.from + findColumn(line.text, column, tabSize),
      ),
    )
    if (i === end.number || ranges.length === 1000) break
  }
  return EditorSelection.create(ranges, ranges.length - 1)
}

export const altCursors = EditorView.mouseSelectionStyle.of((view, down) => {
  if (!down.altKey || down.button !== 0 || !view.contentDOM.contains(down.target as Node))
    return null
  const hit = (event: MouseEvent) => view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
  let anchor = hit(down)
  let initial = view.state.selection
  return {
    get(event) {
      const position = hit(event)
      if (
        Math.max(Math.abs(event.clientX - down.clientX), Math.abs(event.clientY - down.clientY)) >=
        4
      )
        return dragCursors(view.state, anchor, position)
      const cursors = initial.ranges.map((range) => EditorSelection.cursor(range.head))
      cursors.push(EditorSelection.cursor(position))
      return EditorSelection.create(cursors, cursors.length - 1)
    },
    update(update) {
      if (!update.docChanged) return
      anchor = update.changes.mapPos(anchor)
      initial = initial.map(update.changes)
    },
  }
})
