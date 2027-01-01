import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PatchRow } from '../lib/gitLineSelection'
import {
  syntaxLanguage,
  type SyntaxInput,
  type SyntaxResult,
  type Tokens,
  type Side,
} from '../lib/syntax'
import { useSettings } from '../store/settings'
import './syntax.css'

type Range = readonly [number, number]

type Edits = Range | readonly Range[]
function isRange(edit: Edits): edit is Range {
  return typeof edit[0] === 'number'
}

// Both streams are sorted and non-overlapping. Walk their boundaries once so
// the two layers never duplicate text, even when a token spans several edits.
function renderLine(text: string, side: Side, tokens?: Tokens, edit?: Edits) {
  if (!tokens?.length && !edit) return text
  const edits = edit ? (isRange(edit) ? [edit] : edit) : []
  const parts: ReactNode[] = []
  let at = 0,
    tokenIndex = 0,
    editIndex = 0
  while (at < text.length) {
    const token = tokens?.[tokenIndex]
    const mark = edits[editIndex]
    if (token && token[1] <= at) {
      tokenIndex++
      continue
    }
    if (mark && mark[1] <= at) {
      editIndex++
      continue
    }
    const colored = token && token[0] <= at
    const changed = mark && mark[0] <= at
    const end = Math.min(
      text.length,
      token ? token[colored ? 1 : 0] : Infinity,
      mark ? mark[changed ? 1 : 0] : Infinity,
    )
    const value = text.slice(at, end)
    const style = [colored ? 'syntax-' + token[2] : '', changed ? 'diff-edited-' + side : '']
      .filter(Boolean)
      .join(' ')
    parts.push(
      style ? (
        <span key={at} className={style}>
          {value}
        </span>
      ) : (
        value
      ),
    )
    at = end
  }
  return tokens?.length ? <span className="syntax-line">{parts}</span> : parts
}

function useHighlight(path: string | undefined, rows?: readonly PatchRow[], lines?: string[]) {
  const enabled = useSettings((s) => s.gitSyntaxHighlight)
  const light = useSettings((s) => s.lightweightMode)
  const input = useMemo<SyntaxInput | undefined>(() => {
    if (!enabled || !path || !(rows?.length || lines?.length)) return
    const language = syntaxLanguage(path)
    if (!language) return
    let remaining = (light ? 100 : 200) * 1024
    const within = (text?: string | null) =>
      !text || (text.length <= 4096 && (remaining -= text.length) >= 0)
    if (lines) return lines.every(within) ? { new: lines, language, light } : undefined
    if (!rows?.every((r) => within(r.newText) && within(r.oldText))) return
    return {
      language,
      light,
      new: rows.map((r) => (r.header ? undefined : r.newText)),
      old: rows.map((r) => (r.header ? undefined : r.oldText)),
    }
  }, [enabled, path, rows, lines, light])
  const [result, setResult] = useState<{ input: SyntaxInput; tokens: SyntaxResult }>()
  useEffect(() => {
    setResult(undefined)
    if (!input || typeof Worker === 'undefined') return
    let worker: Worker | undefined
    let timeout: number | undefined
    function stop() {
      window.clearTimeout(timeout)
      if (worker) {
        worker.onmessage = null
        worker.terminate()
        worker = undefined
      }
    }
    // Skip previews that are only passing through during keyboard navigation.
    const launch = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('../lib/syntax.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }: MessageEvent<SyntaxResult>) => {
          if (worker) setResult({ input, tokens: data })
          stop()
        }
        worker.onerror = stop
        worker.onmessageerror = stop
        timeout = window.setTimeout(stop, 2000)
        worker.postMessage(input)
      } catch {
        stop()
      }
    }, 65)
    return () => {
      window.clearTimeout(launch)
      stop()
    }
  }, [input])
  const tokens = result && result.input === input ? result.tokens : undefined
  return useCallback(
    (index: number, side: Side, text: string, edit?: Edits) =>
      renderLine(text, side, tokens?.[side]?.[index], edit),
    [tokens],
  )
}

export function usePatchHighlight(rows: readonly PatchRow[], path?: string) {
  return useHighlight(path, rows)
}
export function useBlameHighlight(lines: string[], path?: string) {
  return useHighlight(path, undefined, lines)
}
