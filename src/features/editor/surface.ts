import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { Compartment, EditorState, Text, type Extension } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import type { EditorDocument } from '../git/lib/editorApi'
import { altCursors, occurrenceKeys } from './selection'
import { documentLimit } from './document'
import { highlightLimit } from './highlight'

export const highlighting = new Compartment()
const undoHistory = new Compartment()
const large = (doc: Text) => doc.length >= 1024 * 1024 || doc.lines >= 50000
// CodeMirror trims in batches. Reduce its minimum retention for large files
// while keeping the history field and undoing a replace-all as one action.
const historyFor = (doc: Text) => history({ minDepth: large(doc) ? 8 : 30, newGroupDelay: 400 })

export function mountEditor(
  parent: HTMLElement,
  file: EditorDocument,
  label: string,
  clipboard: Extension,
  updated: (state: EditorState, docChanged: boolean) => void,
  onLimit: (reason?: 'lines') => void,
  onSearchError: () => void,
) {
  // The native snapshot is LF-normalized except for mixed logs. Split once
  // into CodeMirror's persistent tree; virtualize lines and long horizontal
  // runs through its normal non-wrapping viewport.
  const doc = Text.of(file.text.split('\n'))
  const view = new EditorView({
    parent,
    doc,
    extensions: [
      // Preserve CR bytes in a mixed-line-ending log. Ordinary text is normalized by native IO.
      file.eol === 'raw' ? EditorState.lineSeparator.of('\n') : [],
      EditorView.contentAttributes.of({
        'aria-label': label,
        spellcheck: 'false',
        autocapitalize: 'off',
        autocorrect: 'off',
        autocomplete: 'off',
      }),
      lineNumbers(),
      highlightActiveLineGutter(),
      drawSelection(),
      EditorState.allowMultipleSelections.of(true),
      EditorView.clickAddsSelectionRange.of((event) => event.altKey),
      altCursors,
      clipboard,
      documentLimit(file, onLimit),
      undoHistory.of(historyFor(doc)),
      EditorState.transactionExtender.of((tr) =>
        tr.docChanged && large(tr.startState.doc) !== large(tr.newDoc)
          ? { effects: undoHistory.reconfigure(historyFor(tr.newDoc)) }
          : null,
      ),
      occurrenceKeys(onSearchError),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      highlighting.of([]),
      EditorView.updateListener.of((update) => {
        if (
          update.docChanged ||
          update.startState.readOnly !== update.state.readOnly ||
          update.transactions.some((tr) => tr.effects.some((effect) => effect.is(highlightLimit)))
        )
          updated(update.state, update.docChanged)
      }),
    ],
  })
  return view
}
