import { describe, expect, it } from 'vitest'
import { renderReleaseNotes } from './release-markdown'
import { selectReleaseNotes } from './release-notes.mjs'

describe('release note presentation', () => {
  it('selects a bilingual body before rendering headings and wrapped lists', () => {
    const notes =
      '## 中文\r\n\r\n<!-- gitgt-notes:zh -->\r\n### 改进\r\n- 支持 Windows 和\r\n  Linux。\r\n<!-- /gitgt-notes:zh -->\r\n\r\n## English\r\n<!-- gitgt-notes:en -->\r\n- Improved **updates**\r\n<!-- /gitgt-notes:en -->'
    const zh = renderReleaseNotes(selectReleaseNotes({ notes }, 'zh-TW'))
    expect(zh).toBe('<h3>改进</h3><ul><li>支持 Windows 和 Linux。</li></ul>')
    expect(renderReleaseNotes(selectReleaseNotes({ notes }, 'fr'))).toBe(
      '<ul><li>Improved <strong>updates</strong></li></ul>',
    )
  })
  it('previews colors in text without rewriting links or code', () => {
    const source = 'Use #abcDEF in [docs](https://example.org/#123456) and `#ddee00`'
    const html = renderReleaseNotes(source, true)
    expect(html).toContain('href="https://example.org/#123456"')
    expect(html).toContain('<code>#ddee00</code>')
    expect(html.match(/ai-color-preview/g)).toHaveLength(1)
    expect(renderReleaseNotes(source)).not.toContain('ai-color-preview')
  })
  it('renders ordered lists, paragraphs and code while keeping external HTML inert', () => {
    const html = renderReleaseNotes(
      '1. First\n2. Second\n\nUse `git status` and *review*.\n\n```sh\n<script>alert(1)</script>\n```\n\n[Docs](https://example.com)\n[Unsafe](javascript:alert(1))\n<img src=x onerror=alert(1)>',
    )
    expect(html).toContain('<ol><li>First</li><li>Second</li></ol>')
    expect(html).toContain('<code>git status</code>')
    expect(html).toContain('<em>review</em>')
    expect(html).toContain('href="https://example.com"')
    expect(html).not.toContain('href="javascript:')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
  })
  it('bounds input and suppresses metadata without losing plain notes', () => {
    expect(renderReleaseNotes('\uFEFF<!--gitgt-notes:zh-->\nPlain\n<!-- /gitgt-notes:zh -->')).toBe(
      '<p>Plain</p>',
    )
    expect(renderReleaseNotes('x'.repeat(30000)).length).toBe(16007)
    expect(renderReleaseNotes('```\nunfinished')).toBe('<pre><code>unfinished</code></pre>')
  })
  it('renders copied tab/NBSP bullets as list items without retaining their markers', () => {
    expect(
      renderReleaseNotes('-\t中文条目\n-\u00a0Wrapped English\n  continuation\n• 第三条'),
    ).toBe('<ul><li>中文条目</li><li>Wrapped English continuation</li><li>第三条</li></ul>')
  })
})
