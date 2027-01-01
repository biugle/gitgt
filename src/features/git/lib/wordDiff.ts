type Range = [number, number]
type Token = { text: string; start: number }
const maxTokens = 192
let segmenter: Intl.Segmenter | undefined

/** Keep code punctuation independent of identifiers. Let the host split prose in
 * languages without spaces, and preserve emoji sequences as a single unit. */
function tokenize(text: string) {
  const tokens: Token[] = []
  const parts = /[\p{L}\p{M}\p{N}_$]+|\s+|./gu
  if (/[^\x00-\x7F]/.test(text) && typeof Intl.Segmenter === 'function') {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' })
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) {
        for (const match of part.segment.matchAll(parts))
          tokens.push({ text: match[0], start: part.index + match.index })
      } else tokens.push({ text: part.segment, start: part.index })
      if (tokens.length > maxTokens) return
    }
  } else {
    for (const match of text.matchAll(parts)) {
      tokens.push({ text: match[0], start: match.index })
      if (tokens.length > maxTokens) return
    }
  }
  return tokens
}

function append(ranges: Range[], token: Token) {
  const previous = ranges.at(-1)
  const end = token.start + token.text.length
  if (previous?.[1] === token.start) previous[1] = end
  else ranges.push([token.start, end])
}

/** Compare only paired visible lines. A bounded longest-common-subsequence
 * table finds disjoint changes without modifying source coordinates. */
export function wordDiff(before: string, after: string) {
  if (before === after || before.length + after.length > 4096) return
  const left = tokenize(before),
    right = tokenize(after)
  if (!left || !right) return
  let start = 0,
    m = left.length,
    n = right.length
  while (start < m && start < n && left[start].text === right[start].text) start++
  while (m > start && n > start && left[m - 1].text === right[n - 1].text) {
    m--
    n--
  }
  const width = n - start + 1
  const cells = (m - start + 1) * width
  if (cells > 16384) return
  const table = new Uint16Array(cells)
  for (let i = m - 1; i >= start; i--) {
    // Prefer matching source tokens to incidental spaces between them.
    const weight = /^\s/.test(left[i].text) ? 1 : 4
    for (let j = n - 1; j >= start; j--) {
      const at = (i - start) * width + j - start
      table[at] =
        left[i].text === right[j].text
          ? table[at + width + 1] + weight
          : Math.max(table[at + 1], table[at + width])
    }
  }
  const old: Range[] = [],
    next: Range[] = []
  let i = start,
    j = start
  while (i < m || j < n) {
    const at = (i - start) * width + j - start
    if (i < m && j < n && left[i].text === right[j].text) {
      i++
      j++
    } else if (j === n || (i < m && table[at + width] >= table[at + 1])) append(old, left[i++])
    else append(next, right[j++])
  }
  return { old, new: next }
}
