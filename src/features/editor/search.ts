import { isolateHistory } from '@codemirror/commands'
import { EditorSelection, type ChangeSpec, type EditorState } from '@codemirror/state'
import { runTextTask, textLimits } from './textTask'
import { SearchCursor, SearchQuery } from '@codemirror/search'
import { EditorView } from '@codemirror/view'
import { MAX_EDITOR_BYTES, MAX_EDITOR_LINES, type EditorDocument } from '../git/lib/editorApi'

export type SearchOptions = {
  search: string
  caseSensitive: boolean
  wholeWord: boolean
  regex?: boolean
  replace: string
}
export type SearchAction = 'next' | 'previous' | 'replace' | 'replaceAll'
export type SearchResult =
  'found' | 'none' | 'cancelled' | 'tooLarge' | 'tooManyLines' | 'timeout' | 'invalidRegex' | number
type Match = { from: number; to: number }
const BLOCK = 8192

// Each block owns match starts, including matches that finish in the following block.
// NFKD can expand both the needle and source characters. Include surrounding text so
// CodeMirror can evaluate whole-word boundaries at either edge of an artificial block.
function* matches(
  state: EditorState,
  query: SearchQuery,
  start: number,
  end: number,
  limit: number,
  overlap: number,
): Generator<Match> {
  const stop = Math.min(state.doc.length, end + overlap)
  const from = Math.max(0, start - 2)
  const slice = state.doc.sliceString(from, stop)
  if (!query.wholeWord && /^[\x00-\x7f]+$/.test(query.search) && !/[^\x00-\x7f]/.test(slice)) {
    const text = query.caseSensitive ? slice : slice.toLowerCase()
    const needle = query.caseSensitive ? query.search : query.search.toLowerCase()
    let at = start - from
    while ((at = text.indexOf(needle, at)) !== -1 && at + from < end) {
      if (at + from + needle.length > limit) break
      yield { from: at + from, to: at + from + needle.length }
      at++
    }
    return
  }
  // Use NextOverlapping to avoid losing a match to the two look-behind characters.
  const cursor = query.getCursor(state, from, stop) as SearchCursor
  while (!cursor.nextOverlapping().done) {
    if (cursor.value.from >= end) break
    // Find and Replace must agree on a whole source character. A partial NFKD
    // expansion (e.g. the f in ﬁ) cannot be replaced without changing extra text.
    if (cursor.value.precise && cursor.value.from >= start && cursor.value.to <= limit)
      yield cursor.value
  }
}

function scanDocument(
  view: EditorView,
  options: Omit<SearchOptions, 'replace'>,
  signal: AbortSignal,
  writing: boolean,
) {
  const state = view.state
  const { doc, selection } = state
  const current = () =>
    !signal.aborted &&
    view.state.doc === doc &&
    view.state.selection.eq(selection) &&
    !view.compositionStarted &&
    !(writing && view.state.readOnly)
  const query = new SearchQuery({ ...options, literal: true })
  const blockSize = Math.min(BLOCK, Math.max(512, Math.floor(524288 / options.search.length)))
  const overlap = 2 * options.search.normalize('NFKD').length + 4
  let deadline = performance.now() + 7
  async function yieldToInput() {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    deadline = performance.now() + 7
  }

  const block = (start: number, end: number, limit = doc.length) =>
    matches(state, query, start, end, limit, overlap)
  async function locate(
    start: number,
    end: number,
    previous: boolean,
    accept?: (match: Match) => boolean,
  ): Promise<Match | undefined> {
    let pos = previous ? end : start
    while (previous ? pos > start : pos < end) {
      const lo = previous ? Math.max(start, pos - blockSize) : pos
      const hi = previous ? pos : Math.min(end, pos + blockSize)
      let last: Match | undefined
      for (const hit of block(lo, hi, end)) {
        if (accept && !accept(hit)) continue
        if (!previous) return hit
        last = hit
      }
      if (last) return last
      pos = previous ? lo : hi
      if (performance.now() >= deadline) {
        await yieldToInput()
        if (!current()) return
      }
    }
  }
  async function wrapped(position: number, previous: boolean, accept?: (match: Match) => boolean) {
    const first = previous
      ? await locate(0, position, true, accept)
      : await locate(position, doc.length, false, accept)
    if (first || !current() || (previous ? position === doc.length : position === 0)) return first
    return locate(0, doc.length, previous, accept)
  }
  return {
    state,
    block,
    blockSize,
    wrapped,
    current,
    due: () => performance.now() >= deadline,
    yieldToInput,
  }
}

export async function selectEditorOccurrences(
  view: EditorView,
  all: boolean,
  signal: AbortSignal,
  wholeWord = false,
) {
  const { doc, selection } = view.state
  const { ranges } = selection
  if (
    (all && ranges.length !== 1) ||
    ranges.length >= 1000 ||
    ranges.some((range) => range.empty || range.to - range.from > 4096)
  )
    return
  const first = ranges[0]
  const search = doc.sliceString(first.from, first.to)
  if (ranges.some((range) => doc.sliceString(range.from, range.to) !== search)) return
  const scan = scanDocument(view, { search, caseSensitive: true, wholeWord }, signal, false)
  if (!scan.current()) return
  if (!all) {
    // CodeMirror merges overlapping selections. After wrapping, skip any
    // intersecting range so Add next cannot silently change the selected word.
    const available = (hit: Match) => {
      let low = 0,
        high = ranges.length
      while (low < high) {
        const middle = (low + high) >>> 1
        if (ranges[middle].to <= hit.from) low = middle + 1
        else high = middle
      }
      return low === ranges.length || ranges[low].from >= hit.to
    }
    const next = await scan.wrapped(ranges[ranges.length - 1].to, false, available)
    if (next && scan.current())
      view.dispatch({
        selection: selection.addRange(EditorSelection.range(next.from, next.to), false),
        effects: EditorView.scrollIntoView(next.to),
        userEvent: 'select.search',
      })
    return
  }
  const found = []
  let main = 0,
    lastEnd = 0
  for (let start = 0; start < doc.length;) {
    if (!scan.current()) return
    const end = Math.min(start + scan.blockSize, doc.length)
    for (const hit of scan.block(start, end)) {
      if (hit.from < lastEnd) continue
      if (found.length >= 1000) return
      if (hit.from === first.from) main = found.length
      found.push(EditorSelection.range(hit.from, hit.to))
      lastEnd = hit.to
    }
    start = Math.max(end, lastEnd)
    if (scan.due()) await scan.yieldToInput()
  }
  if (found.length && scan.current())
    view.dispatch({ selection: EditorSelection.create(found, main), userEvent: 'select.search' })
}

// Identify an empty match across successive Find/Replace clicks without mistaking
// an ordinary caret at the same offset for a previously selected match.
const emptyMatches = new WeakMap<EditorState, string>()

async function runRegex(
  view: EditorView,
  options: SearchOptions,
  action: SearchAction,
  signal: AbortSignal,
  file: EditorDocument,
): Promise<SearchResult> {
  const state = view.state
  const { doc, selection } = state
  const { from, to } = selection.main
  const key = JSON.stringify([options.search, options.caseSensitive, options.wholeWord])
  const writing = action === 'replace' || action === 'replaceAll'
  const result = await runTextTask(
    {
      kind: 'regex',
      options,
      action,
      text: doc.toString(),
      selected: { from, to },
      skipEmpty: emptyMatches.get(state) === key,
      endpoints: selection.ranges.flatMap(({ anchor, head }) => [anchor, head]),
      ...textLimits(file),
    },
    signal,
  )
  if (
    !result ||
    signal.aborted ||
    view.state.doc !== doc ||
    !view.state.selection.eq(selection) ||
    view.compositionStarted ||
    (writing && view.state.readOnly)
  )
    return 'cancelled'
  if ('error' in result) return result.error === 'invalidJson' ? 'invalidRegex' : result.error
  if ('text' in result) {
    const endpoints = result.endpoints
    const next = endpoints
      ? EditorSelection.create(
          selection.ranges.map((_, i) =>
            EditorSelection.range(endpoints[i * 2], endpoints[i * 2 + 1]),
          ),
          selection.mainIndex,
        )
      : result.selection && EditorSelection.single(result.selection.from, result.selection.to)
    const edit = result.edit ?? { from: 0, to: doc.length }
    const tr = view.state.update({
      changes: { ...edit, insert: result.text },
      selection: next,
      annotations: isolateHistory.of('full'),
      userEvent: 'input.replace',
      scrollIntoView: action === 'replace',
    })
    if (!tr.docChanged && (edit.from !== edit.to || result.text.length)) return 'tooLarge'
    view.dispatch(tr)
    if (action === 'replace' && next?.main.empty) emptyMatches.set(view.state, key)
    return result.count ?? 0
  }
  if (!result.match) return 'none'
  view.dispatch({
    selection: EditorSelection.single(result.match.from, result.match.to),
    scrollIntoView: true,
    userEvent: 'select.search',
  })
  if (result.match.from === result.match.to) emptyMatches.set(view.state, key)
  return 'found'
}

export async function runEditorSearch(
  view: EditorView,
  options: SearchOptions,
  action: SearchAction,
  signal: AbortSignal,
  file: EditorDocument,
): Promise<SearchResult> {
  if (!options.search) return 'none'
  if (options.regex) return runRegex(view, options, action, signal, file)
  emptyMatches.delete(view.state)
  const writing = action === 'replace' || action === 'replaceAll'
  const scan = scanDocument(view, options, signal, writing)
  const { state, current, wrapped, blockSize } = scan
  const { doc, selection } = state
  const { from, to } = selection.main
  if (!current()) return 'cancelled'
  const maxBytes = file.maxBytes ?? MAX_EDITOR_BYTES
  const replacement = writing ? state.toText(options.replace) : undefined
  const changes: ChangeSpec[] = []
  let count = 0
  let nextSelection: EditorSelection | undefined
  if (action === 'replaceAll' && replacement) {
    let lastEnd = 0,
      projectedLength = doc.length,
      projectedLines = doc.lines
    let group: { from: number; to: number; lineEnd: number; parts: string[] } | undefined
    function finishGroup() {
      if (group) changes.push({ from: group.from, to: group.to, insert: group.parts.join('') })
    }
    // Map original selection endpoints through individual replacements before merging
    // edits. The resulting positions retain disjoint cursors and reversed selections.
    const endpoints = selection.ranges.flatMap(({ anchor, head }) => [anchor, head])
    const positions = [...new Set(endpoints)].sort((a, b) => a - b)
    const mapped = new Map<number, number>()
    let position = 0,
      delta = 0
    function mapThrough(to: number, replacementEnd?: number) {
      while (position < positions.length && positions[position] <= to) {
        const original = positions[position++]
        mapped.set(original, replacementEnd ?? original + delta)
      }
    }
    const multiline = replacement.lines > 1 || options.search.includes('\n')
    for (let start = 0; start < doc.length;) {
      if (!current()) return 'cancelled'
      const end = Math.min(start + blockSize, doc.length)
      let first = -1
      const parts: string[] = []
      const source = doc.sliceString(start, end)
      for (const hit of scan.block(start, end)) {
        if (hit.from < lastEnd) continue
        const growth = replacement.length - (hit.to - hit.from)
        projectedLength += growth
        if (projectedLength - (doc.length - hit.to) > maxBytes) return 'tooLarge'
        if (multiline) {
          projectedLines +=
            replacement.lines - 1 - (doc.lineAt(hit.to).number - doc.lineAt(hit.from).number)
          if (projectedLines - (doc.lines - doc.lineAt(hit.to).number) > MAX_EDITOR_LINES)
            return 'tooManyLines'
        }
        if (first < 0) first = hit.from
        else if (lastEnd < hit.from) parts.push(source.slice(lastEnd - start, hit.from - start))
        parts.push(options.replace)
        mapThrough(hit.from)
        mapThrough(hit.to, hit.from + delta + replacement.length)
        delta += growth
        lastEnd = hit.to
        count++
      }
      // Applying separate edits to the same long line repeatedly rebuilds that
      // string, including on Undo. Join those blocks once before CodeMirror sees them.
      if (first >= 0) {
        if (!group || (first > group.lineEnd && first - group.to > 256)) {
          finishGroup()
          group = { from: first, to: first, lineEnd: first, parts: [] }
        }
        if (group.to < first) group.parts.push(doc.sliceString(group.to, first))
        group.parts.push(parts.join(''))
        group.to = lastEnd
        group.lineEnd = doc.lineAt(lastEnd).to
      }
      start = Math.max(end, lastEnd)
      if (scan.due()) await scan.yieldToInput()
    }
    if (!count) return current() ? 'none' : 'cancelled'
    if (projectedLength > maxBytes) return 'tooLarge'
    if (projectedLines > MAX_EDITOR_LINES) return 'tooManyLines'
    finishGroup()
    mapThrough(doc.length)
    nextSelection = EditorSelection.create(
      selection.ranges.map(({ anchor, head }) =>
        EditorSelection.range(mapped.get(anchor)!, mapped.get(head)!),
      ),
      selection.mainIndex,
    )
  } else {
    let hit: Match | undefined
    if (action === 'replace' && from !== to) {
      const candidate = scan.block(from, from + 1).next().value as Match | undefined
      if (candidate && candidate.from === from && candidate.to === to) hit = candidate
    }
    hit ??= await wrapped(action === 'previous' ? from : to, action === 'previous')
    if (!current()) return 'cancelled'
    if (!hit) return 'none'
    if (!replacement) {
      view.dispatch({
        selection: EditorSelection.single(hit.from, hit.to),
        scrollIntoView: true,
        userEvent: 'select.search',
      })
      return 'found'
    }
    if (
      doc.lines +
        replacement.lines -
        1 -
        (doc.lineAt(hit.to).number - doc.lineAt(hit.from).number) >
      MAX_EDITOR_LINES
    )
      return 'tooManyLines'
    const next = await wrapped(hit.to, false)
    changes.push({ from: hit.from, to: hit.to, insert: replacement })
    const shift = replacement.length - (hit.to - hit.from)
    if (next && (next.to <= hit.from || next.from >= hit.to)) {
      const offset = next.from >= hit.to ? shift : 0
      nextSelection = EditorSelection.single(next.from + offset, next.to + offset)
    } else nextSelection = EditorSelection.single(hit.from + replacement.length)
    count = 1
  }
  if (!current()) return 'cancelled'
  const tr = view.state.update({
    changes,
    selection: nextSelection,
    annotations: isolateHistory.of('full'),
    userEvent: 'input.replace',
    scrollIntoView: action === 'replace',
  })
  if (!tr.docChanged) return 'tooLarge'
  view.dispatch(tr)
  return count
}
