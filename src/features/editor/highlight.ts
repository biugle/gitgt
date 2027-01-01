import { RangeSetBuilder, StateEffect, type Text } from '@codemirror/state'
import { Decoration, type DecorationSet, ViewPlugin } from '@codemirror/view'
import type { Language, SyntaxInput, SyntaxResult, Tokens } from '../git/lib/syntax'
import '../git/components/syntax.css'

const highlighted = StateEffect.define<DecorationSet>()
export const highlightLimit = StateEffect.define<null>()
const lineLimit = 4096
// Remember a single overlong line, never the document's full text or its line lengths.
const longLine = new WeakMap<Text, number>()

export function highlightSupport(doc: Text, light: boolean) {
  return (
    doc.length <= (light ? 100 : 200) * 1024 &&
    doc.lines <= 12000 &&
    !(doc.lines === 1 && doc.length >= lineLimit) &&
    !longLine.has(doc)
  )
}

function marks(doc: Text, rows: Tokens[]) {
  const builder = new RangeSetBuilder<Decoration>()
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].length) continue
    const { from } = doc.line(i + 1)
    for (const [start, end, tone] of rows[i])
      builder.add(from + start, from + end, Decoration.mark({ class: 'syntax-' + tone }))
  }
  return builder.finish()
}

// Map existing colors through edits. Only a settled document outside IME
// composition can launch a worker or receive replacement decorations.
export function editorHighlight(language: Language, light: boolean) {
  if (typeof Worker === 'undefined') return []
  return ViewPlugin.define(
    (view) => {
      let timer: number | undefined, worker: Worker | undefined
      function stop() {
        window.clearTimeout(timer)
        if (worker) {
          worker.onmessage = worker.onmessageerror = worker.onerror = null
          worker.terminate()
          worker = undefined
        }
      }
      function launch() {
        const { doc } = view.state
        if (view.compositionStarted || !highlightSupport(doc, light)) return
        // Only a small settled candidate is ever flattened for Prism. Don't
        // walk through large files on mount to find their longest line.
        const lines = doc.toJSON()
        const index = lines.findIndex((line) => line.length >= lineLimit)
        if (index >= 0) {
          longLine.set(doc, doc.line(index + 1).from)
          view.dispatch({ effects: highlightLimit.of(null) })
          return
        }
        try {
          const running = new Worker(new URL('../git/lib/syntax.worker.ts', import.meta.url), {
            type: 'module',
          })
          worker = running
          running.onmessage = ({ data }: MessageEvent<SyntaxResult>) => {
            if (worker !== running) return
            stop()
            if (view.state.doc === doc && !view.compositionStarted)
              view.dispatch({
                effects: highlighted.of(data.new ? marks(doc, data.new) : Decoration.none),
              })
          }
          running.onerror = running.onmessageerror = stop
          timer = window.setTimeout(stop, 2000)
          running.postMessage({ language, new: lines, light } satisfies SyntaxInput)
        } catch {
          stop()
        }
      }
      function schedule(delay = 240) {
        stop()
        if (highlightSupport(view.state.doc, light)) timer = window.setTimeout(launch, delay)
      }
      const resume = () => schedule()
      schedule(65)
      view.contentDOM.addEventListener('compositionend', resume)
      return {
        colors: Decoration.none,
        update(update) {
          if (update.docChanged) {
            const { doc } = update.state
            const known = longLine.get(update.startState.doc)
            // An edit outside a known long line should not re-enable colors
            // briefly or schedule new work. Recheck that line, not the file.
            if (known !== undefined) {
              const line = doc.lineAt(update.changes.mapPos(known, 1))
              if (line.length >= lineLimit) longLine.set(doc, line.from)
            }
            this.colors = highlightSupport(doc, light)
              ? this.colors.map(update.changes)
              : Decoration.none
            schedule()
          }
          for (const tr of update.transactions)
            for (const effect of tr.effects) {
              if (effect.is(highlighted)) this.colors = effect.value
              if (effect.is(highlightLimit)) this.colors = Decoration.none
            }
        },
        destroy() {
          view.contentDOM.removeEventListener('compositionend', resume)
          stop()
        },
      }
    },
    { decorations: (plugin) => plugin.colors },
  )
}
