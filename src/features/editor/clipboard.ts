import { selectAll } from '@codemirror/commands'
import type { TFunction } from '../git/i18n'
import type { MenuItem } from '../git/components/ContextMenu'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { api, native } from '../../lib/api'
import { writeClipboard } from '../../lib/clipboard'
import { MAX_EDITOR_BYTES, MAX_EDITOR_LINES } from '../git/lib/editorApi'

// Use the same range order and line-wise semantics for the menu and keyboard.
function copyRanges(state: EditorState) {
  const { doc, selection } = state
  const selected = selection.ranges.filter((range) => !range.empty)
  if (selected.length)
    return {
      text: selected.map((range) => state.sliceDoc(range.from, range.to)).join('\n'),
      ranges: selected,
      linewise: false,
    }
  const lines = new Set(selection.ranges.map((range) => doc.lineAt(range.head).number))
  const distinct = [...lines].map((number) => doc.line(number))
  return {
    text: distinct.map((line) => line.text).join('\n'),
    ranges: distinct.map(({ from, to }) => ({ from, to: Math.min(doc.length, to + 1) })),
    linewise: true,
  }
}

export function editorClipboard(
  view: () => EditorView | undefined,
  failed: () => void,
  tooLarge: (reason?: 'lines') => void,
  maxBytes = MAX_EDITOR_BYTES,
) {
  let linewise: string | undefined
  function paste(target: EditorView, raw: string) {
    if (!raw || target.state.readOnly) return
    const { state } = target
    if (raw.length > maxBytes * 2) return tooLarge()
    // Reject newline-only clipboard data before CodeMirror splits it into an array.
    if (raw.length >= MAX_EDITOR_LINES) {
      const breaks = state.facet(EditorState.lineSeparator) ? /\n/g : /\r\n?|\n/g
      let lines = 1
      while (breaks.exec(raw)) if (++lines > MAX_EDITOR_LINES) return tooLarge('lines')
    }
    const text = state.toText(raw)
    const ranges = state.selection.ranges
    const lines = text.lines === ranges.length
    // Reject a multiplied paste before creating a potentially enormous change set.
    if (text.length * (lines ? 1 : ranges.length) > maxBytes) return tooLarge()
    const wholeLine =
      linewise !== undefined && linewise === text.toString() && ranges.every((range) => range.empty)
    const addedLines =
      (lines ? 0 : (text.lines - 1) * ranges.length) +
      (wholeLine ? new Set(ranges.map((range) => state.doc.lineAt(range.from).number)).size : 0)
    if (state.doc.lines + addedLines > MAX_EDITOR_LINES) {
      const removedLines = ranges.reduce(
        (sum, { from, to }) => sum + state.doc.lineAt(to).number - state.doc.lineAt(from).number,
        0,
      )
      if (state.doc.lines + addedLines - removedLines > MAX_EDITOR_LINES) return tooLarge('lines')
    }
    let i = 1,
      last = -1
    const changes = state.changeByRange((range) => {
      const from = wholeLine ? state.doc.lineAt(range.from).from : range.from
      if (wholeLine && last === from) return { range }
      last = from
      let insert = lines ? state.toText(text.line(i++).text) : text
      if (wholeLine) insert = insert.append(state.toText('\n'))
      return {
        changes: { from, to: wholeLine ? from : range.to, insert },
        range: EditorSelection.cursor(range.from + insert.length),
      }
    })
    target.dispatch(changes, { scrollIntoView: true, userEvent: 'input.paste' })
  }

  function cut(target: EditorView, copy: ReturnType<typeof copyRanges>) {
    if (!target.state.readOnly)
      target.dispatch({ changes: copy.ranges, scrollIntoView: true, userEvent: 'delete.cut' })
  }

  function onCopy(event: ClipboardEvent, target: EditorView) {
    // Native shortcuts write synchronously while the OS clipboard event is active.
    if (!event.clipboardData) return false
    const copy = copyRanges(target.state)
    try {
      event.clipboardData.setData('text/plain', copy.text)
      linewise = copy.linewise ? copy.text : undefined
      if (event.type === 'cut') cut(target, copy)
    } catch {
      failed()
    }
    return true
  }

  return {
    events: EditorView.domEventHandlers({
      copy: onCopy,
      cut: onCopy,
      paste(event, target) {
        if (!event.clipboardData) return false
        paste(target, event.clipboardData.getData('text/plain'))
        return true
      },
    }),
    async copyPath(path: string) {
      const target = view()
      try {
        await writeClipboard(path)
        linewise = undefined
      } catch {
        if (target && target === view()) failed()
      }
    },
    async run(action: 'copy' | 'cut' | 'paste') {
      const target = view()
      if (!target || target.compositionStarted) return
      const { doc, selection } = target.state
      const current = () =>
        view() === target &&
        target.state.doc === doc &&
        target.state.selection.eq(selection) &&
        !target.compositionStarted
      try {
        if (action === 'paste') {
          if (target.state.readOnly) return
          // WKWebView's readText() opens a second "Paste" menu. The system action
          // delivers one ordinary paste event to the editor that owned this menu.
          if (native && navigator.platform.includes('Mac')) {
            target.focus()
            if (target.hasFocus && current()) await api.paste()
            return
          }
          const text = await navigator.clipboard.readText()
          if (current()) paste(target, text)
        } else {
          const copy = copyRanges(target.state)
          await writeClipboard(copy.text, current)
          if (!current()) return
          linewise = copy.linewise ? copy.text : undefined
          if (action === 'cut') cut(target, copy)
        }
      } catch {
        if (current()) failed()
      }
    },
  }
}

/** Keep native editing commands contiguous, including for read-only snapshots. */
export function textMenu(
  t: TFunction,
  target: EditorView,
  clipboard: ReturnType<typeof editorClipboard>,
  mod: string,
): MenuItem[] {
  const disabled = target.state.readOnly
  return [
    { label: t('全选'), shortcut: mod + 'A', onClick: () => selectAll(target) },
    { label: t('剪切'), shortcut: mod + 'X', disabled, onClick: () => void clipboard.run('cut') },
    { label: t('diff.copy'), shortcut: mod + 'C', onClick: () => void clipboard.run('copy') },
    { label: t('粘贴'), shortcut: mod + 'V', disabled, onClick: () => void clipboard.run('paste') },
  ]
}
