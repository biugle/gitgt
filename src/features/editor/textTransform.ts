import type { SearchAction, SearchOptions } from './search'

type Range = { from: number; to: number }
type Limits = { maxBytes: number; maxLines: number; crlf: boolean }
type Common = Limits & { text: string }
export type TextTask =
  | (Common & { kind: 'json'; compact: boolean })
  | (Common & {
      kind: 'regex'
      action: SearchAction
      options: SearchOptions
      selected: Range
      skipEmpty: boolean
      endpoints: number[]
    })

export type TaskFailure = 'invalidRegex' | 'invalidJson' | 'timeout' | 'tooLarge' | 'tooManyLines'
export type TaskResult =
  | { error: TaskFailure }
  | { text: string; edit?: Range; count?: number; endpoints?: number[]; selection?: Range }
  | { match?: Range }

class Limit extends Error {
  constructor(readonly reason: 'tooLarge' | 'tooManyLines') {
    super(reason)
  }
}

// Flatten at bounded intervals, including for millions of one-character matches.
function output(limit: Limits) {
  const blocks: string[] = []
  let parts: string[] = []
  let units = 0
  return {
    add(value: string) {
      if (!value) return
      units += value.length
      if (units > limit.maxBytes) throw new Limit('tooLarge')
      parts.push(value)
      if (parts.length >= 1024) {
        blocks.push(parts.join(''))
        parts = []
      }
    },
    finish() {
      blocks.push(parts.join(''))
      const text = blocks.join('')
      let breaks = 0
      for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) {
        if (++breaks >= limit.maxLines) throw new Limit('tooManyLines')
      }
      if (new TextEncoder().encode(text).length + (limit.crlf ? breaks : 0) > limit.maxBytes)
        throw new Limit('tooLarge')
      return text
    },
  }
}

function formatJson(task: Extract<TextTask, { kind: 'json' }>): TaskResult {
  const { text, compact } = task
  // Parsing only validates. Copy lexical tokens verbatim (including duplicate keys,
  // exponent notation, strings and numbers beyond Number.MAX_SAFE_INTEGER).
  try {
    JSON.parse(text)
  } catch {
    return { error: 'invalidJson' }
  }
  const result = output(task)
  let depth = 0
  let previous = ''
  for (let at = 0; at < text.length;) {
    const start = at
    const ch = text[at++]
    if (/\s/.test(ch)) continue
    const open = ch === '{' || ch === '['
    const close = ch === '}' || ch === ']'
    const afterOpen = previous === '{' || previous === '['
    if (close) depth--
    if (!compact) {
      if ((close && !afterOpen) || (!close && afterOpen) || previous === ',')
        result.add('\n' + '  '.repeat(depth))
      else if (previous === ':') result.add(' ')
    }
    if (ch === '"') {
      while (at < text.length) {
        const next = text[at++]
        if (next === '"') break
        if (next === '\\') at++
      }
    } else if (!open && !close && ch !== ':' && ch !== ',') {
      while (at < text.length && !/[\s,\]}]/.test(text[at])) at++
    }
    result.add(text.slice(start, at))
    if (open) depth++
    previous = ch
  }
  return { text: result.finish() }
}

function regexSearch(task: Extract<TextTask, { kind: 'regex' }>): TaskResult {
  const { options, action, text, selected, skipEmpty } = task
  let expression: RegExp
  try {
    expression = new RegExp(options.search, options.caseSensitive ? 'gmu' : 'gimu')
  } catch {
    return { error: 'invalidRegex' }
  }
  const result = output(task)
  const positions = [...new Set(task.endpoints)].sort((a, b) => a - b)
  const mapped = new Map<number, number>()
  let position = 0,
    delta = 0,
    end = 0,
    count = 0
  function mapTo(to: number, replacedEnd?: number) {
    while (position < positions.length && positions[position] <= to) {
      const old = positions[position++]
      mapped.set(old, replacedEnd ?? old + delta)
    }
  }
  function replace(match: RegExpExecArray) {
    const from = match.index,
      to = from + match[0].length
    result.add(text.slice(end, from))
    let length = 0
    // Expand substitutions directly into the bounded output, including prefix/suffix.
    const pattern = match.groups ? /\$(\$|&|`|'|<[^>]*>|\d{1,2})/g : /\$(\$|&|`|'|\d{1,2})/g
    const template = options.replace
    let start = 0
    function add(value: string) {
      result.add(value)
      length += value.length
    }
    for (let token; (token = pattern.exec(template));) {
      add(template.slice(start, token.index))
      const key = token[1]
      let value = token[0]
      if (key === '$') value = '$'
      else if (key === '&') value = match[0]
      else if (key === "'") value = text.slice(to)
      else if (key === '`') value = text.slice(0, from)
      else if (key[0] === '<' && match.groups) value = match.groups[key.slice(1, -1)] ?? ''
      else if (+key > 0 && +key < match.length) value = match[+key] ?? ''
      else if (key.length === 2 && +key[0] > 0 && +key[0] < match.length)
        value = (match[+key[0]] ?? '') + key[1]
      add(value)
      start = pattern.lastIndex
    }
    add(template.slice(start))
    mapTo(from)
    mapTo(to, from + delta + length)
    delta += length - (to - from)
    end = to
    count++
    return from + delta + (to - from)
  }

  let first: RegExpExecArray | undefined,
    second: RegExpExecArray | undefined,
    last: RegExpExecArray | undefined
  let candidate: RegExpExecArray | undefined, exact: RegExpExecArray | undefined
  let following: RegExpExecArray | undefined
  for (let match; (match = expression.exec(text));) {
    const from = match.index,
      to = from + match[0].length
    // exec does not advance after empty matches. Advance one Unicode code point.
    if (to === from) expression.lastIndex += (text.codePointAt(from) ?? 0) > 0xffff ? 2 : 1
    if (
      options.wholeWord &&
      (/[\p{L}\p{M}\p{N}_]$/u.test(text.slice(Math.max(0, from - 2), from)) ||
        /^[\p{L}\p{M}\p{N}_]/u.test(text.slice(to, to + 2)))
    )
      continue
    if (action === 'replaceAll') {
      replace(match)
      continue
    }
    if (!first) first = match
    else second ??= match
    last = match
    const same = from === selected.from && to === selected.to
    if (action === 'replace' && same && (from !== to || skipEmpty)) exact = match
    if (action === 'previous') {
      if (to <= selected.from && !(same && skipEmpty)) candidate = match
    } else if (from >= selected.to && !(same && skipEmpty)) {
      candidate ??= match
      if (action === 'next') break
    }
    const target = exact ?? candidate
    if (target && match.index > target.index) {
      following = match
      break
    }
  }
  if (action === 'replaceAll') {
    if (!count) return {}
    result.add(text.slice(end))
    mapTo(text.length)
    return { text: result.finish(), count, endpoints: task.endpoints.map((p) => mapped.get(p)!) }
  }
  const hit = exact ?? candidate ?? (action === 'previous' ? last : first)
  if (!hit) return {}
  if (action !== 'replace') return { match: { from: hit.index, to: hit.index + hit[0].length } }
  const cursor = replace(hit)
  result.add(text.slice(end))
  const next = following ?? (first === hit ? second : first)
  const shift = next && next.index > hit.index ? delta : 0
  const selection = next
    ? { from: next.index + shift, to: next.index + next[0].length + shift }
    : { from: cursor, to: cursor }
  // Validate the complete encoded result, but send only the changed slice for a single edit.
  return {
    text: result.finish().slice(hit.index, cursor),
    edit: { from: hit.index, to: end },
    count,
    selection,
  }
}

export function transformText(task: TextTask): TaskResult {
  try {
    return task.kind === 'json' ? formatJson(task) : regexSearch(task)
  } catch (error) {
    if (error instanceof Limit) return { error: error.reason }
    throw error
  }
}
