import { escapeHtml as h } from './html'

// A bounded presentation subset: external notes never supply executable HTML or images.
function inline(value: string, previewColors: boolean): string {
  const plain = (text: string) => {
    const escaped = h(text)
    return previewColors
      ? escaped.replace(
          /#([\da-f]{6})\b/gi,
          (_match, value: string) =>
            `<span class="ai-color-preview" style="--ai-preview-color:#${value}" aria-label="#${value}"></span><code>#${value}</code>`,
        )
      : escaped
  }
  const tokens =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g
  let html = ''
  let offset = 0
  for (const match of value.matchAll(tokens)) {
    html += plain(value.slice(offset, match.index))
    html += match[1]
      ? `<code>${h(match[1])}</code>`
      : match[2]
        ? `<strong>${h(match[2])}</strong>`
        : match[3]
          ? `<em>${h(match[3])}</em>`
          : `<a href="${h(match[5])}" target="_blank" rel="noopener noreferrer">${h(match[4])}</a>`
    offset = match.index + match[0].length
  }
  return html + plain(value.slice(offset))
}

export function renderReleaseNotes(value: string, previewColors = false): string {
  const lines = value
    .slice(0, 16000)
    .replace(/\r\n?/g, '\n')
    .replace(/^\uFEFF/, '')
    .split('\n')
  let html = ''
  let paragraph: string[] = []
  let items: string[] = []
  let kind = 'ul'
  let code: string[] | undefined
  const flush = () => {
    if (paragraph.length) html += `<p>${inline(paragraph.join(' '), previewColors)}</p>`
    if (items.length)
      html += `<${kind}>${items.map((item) => `<li>${inline(item, previewColors)}</li>`).join('')}</${kind}>`
    paragraph = []
    items = []
  }
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      flush()
      if (code) {
        html += `<pre><code>${h(code.join('\n'))}</code></pre>`
        code = undefined
      } else code = []
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    if (/^\s*<!--\s*\/?gitgt-notes:/.test(line)) continue
    const heading = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    const item = /^\s*(?:([-*+•])[ \t\u00a0]+|(\d+)[.)][ \t\u00a0]+)(.+)$/.exec(line)
    if (heading) {
      flush()
      html += `<h3>${inline(heading[1], previewColors)}</h3>`
    } else if (item) {
      const nextKind = item[2] ? 'ol' : 'ul'
      if (paragraph.length || (items.length && kind !== nextKind)) flush()
      kind = nextKind
      items.push(item[3])
    } else if (!line.trim()) flush()
    else if (items.length && /^\s+/.test(line)) items[items.length - 1] += ` ${line.trim()}`
    else {
      if (items.length) flush()
      paragraph.push(line.trim())
    }
  }
  flush()
  if (code) html += `<pre><code>${h(code.join('\n'))}</code></pre>`
  return html
}
