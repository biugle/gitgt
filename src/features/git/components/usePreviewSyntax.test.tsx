import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { usePreviewSyntax } from './usePreviewSyntax'
import { useGitWhitespace } from './useGitWhitespace'
import { useBlameHighlight } from './usePatchHighlight'
import { t } from '../i18n'
import { useSettings } from '../store/settings'
import { normalizePreferences } from '../../../lib/settings'

const code = ['const x = "<img src=x>"']
const jobs: TestWorker[] = []
class TestWorker {
  constructor() {
    jobs.push(this)
  }
  postMessage = vi.fn()
  terminate = vi.fn()
  onmessage?: (e: { data: unknown }) => void
}
function Preview({
  file,
  mode = 'split',
  lines = code,
}: {
  file: string
  mode?: string
  lines?: string[]
}) {
  const syntax = usePreviewSyntax(file, mode)
  const whitespace = useGitWhitespace(mode !== 'blame')
  const render = useBlameHighlight(lines, syntax.path)
  return (
    <>
      {syntax.control}
      {whitespace.control}
      <pre>{render(0, 'new', lines[0])}</pre>
    </>
  )
}
let host: HTMLElement, root: Root
const render = (file = 'a.ts', mode?: string, lines?: string[]) =>
  act(async () => root.render(<Preview file={file} mode={mode} lines={lines} />))
const toggle = () => host.querySelector<HTMLButtonElement>(`[aria-label="${t('语法高亮')}"]`)
const click = () => act(async () => toggle()!.click())
const settle = () =>
  act(async () => {
    vi.advanceTimersByTime(100)
  })
const configure = (gitSyntaxHighlight: boolean) =>
  act(async () => useSettings.setState({ gitSyntaxHighlight }))
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Worker', TestWorker)
  jobs.length = 0
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  useSettings.setState({ gitSyntaxHighlight: false })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('separates persisted availability from manual, per-preview activation', async () => {
  for (const setting of [null, undefined, 'true', 1, {}, false])
    expect(normalizePreferences({ gitSyntaxHighlight: setting }).gitSyntaxHighlight).toBe(false)
  await render()
  expect(toggle()).toBeNull()
  await configure(true)
  expect(toggle()?.nextElementSibling?.getAttribute('aria-label')).toBe(t('忽略空白差异'))
  await settle()
  expect(jobs).toHaveLength(0)
  await click()
  await settle()
  expect(jobs).toHaveLength(1)
  const first = jobs[0]
  await act(async () => first.onmessage!({ data: { new: [[[0, 5, 'keyword']]] } }))
  expect(first.terminate).toHaveBeenCalledOnce()
  expect(host.querySelector('.syntax-keyword')?.textContent).toBe('const')
  expect(host.querySelector('pre')?.textContent).toBe(code[0])
  expect(host.querySelector('img')).toBeNull()
  for (const [path, mode] of [
    ['b.py', 'split'],
    ['a.ts', 'split'],
    ['a.ts', 'flow'],
    ['a.ts', 'blame'],
  ]) {
    await render(path, mode)
    expect(toggle()?.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('.syntax-keyword')).toBeNull()
    await click()
    expect(toggle()?.getAttribute('aria-pressed')).toBe('true')
  }
  await configure(false)
  expect(toggle()).toBeNull()
  await configure(true)
  expect(toggle()?.getAttribute('aria-pressed')).toBe('false')
  await settle()
  expect(jobs).toHaveLength(1)
})
it('terminates abandoned work and skips oversized, unsupported and rapidly switched previews', async () => {
  await configure(true)
  await render('foo.txt')
  expect(toggle()?.disabled).toBe(true)
  await render('foo.js', 'blame', ['x'.repeat(4097)])
  await click()
  await settle()
  expect(jobs).toHaveLength(0)
  await render('foo.ts')
  await click()
  await settle()
  const late = jobs[0].onmessage!
  await render('foo.py')
  expect(jobs[0].terminate).toHaveBeenCalledOnce()
  await act(async () => late({ data: { new: [[[0, 5, 'keyword']]] } }))
  expect(host.querySelector('.syntax-keyword')).toBeNull()
  await click()
  await settle()
  await act(async () => {
    vi.advanceTimersByTime(2500)
  })
  expect(jobs[1].terminate).toHaveBeenCalledOnce()
})
