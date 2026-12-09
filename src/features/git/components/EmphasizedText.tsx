import type { ReactNode } from 'react'

export type TextEmphasis = { value: string; className: string }

/** Render selected pieces of external or localized plain text without interpreting markup. */
export function EmphasizedText({ text, emphasis }: { text: string; emphasis: TextEmphasis[] }) {
  const marks = emphasis
    .filter((item) => item.value)
    .sort((a, b) => b.value.length - a.value.length)
  const nodes: ReactNode[] = []
  let cursor = 0
  while (cursor < text.length) {
    let match: { index: number; item: TextEmphasis } | undefined
    for (const item of marks) {
      const index = text.indexOf(item.value, cursor)
      if (index >= 0 && (!match || index < match.index)) match = { index, item }
    }
    if (!match) {
      nodes.push(text.slice(cursor))
      break
    }
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index))
    nodes.push(
      <strong className={match.item.className} key={`${match.index}:${nodes.length}`}>
        {match.item.value}
      </strong>,
    )
    cursor = match.index + match.item.value.length
  }
  return <>{nodes}</>
}
