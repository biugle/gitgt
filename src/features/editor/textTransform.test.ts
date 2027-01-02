import { afterEach, expect, it, vi } from 'vitest'
import { transformText, type TextTask } from './textTransform'
import { runTextTask } from './textTask'

const limits = { maxBytes: 160000, maxLines: 5000, crlf: false }
const json = (text: string, compact = false, extra = {}) =>
  transformText({ ...limits, ...extra, kind: 'json', text, compact })
type Regex = Extract<TextTask, { kind: 'regex' }>
const regex = (text: string, search: string, replace: string, extra: Partial<Regex> = {}) =>
  transformText({
    ...limits,
    kind: 'regex',
    text,
    action: 'replaceAll',
    endpoints: [0, text.length],
    selected: { from: 0, to: 0 },
    skipEmpty: false,
    options: { search, replace, wholeWord: false, caseSensitive: true },
    ...extra,
  })

it('formats and minifies original JSON tokens without changing numbers, keys, or string escapes', () => {
  const token = '"\\u0041\\\\\\"   ,  {  "'
  const source = '{"x":9007199254740993123456,"x":[-0,1e999,{},[],' + token + ']}'
  const formatted = json(source)
  expect(formatted).toEqual({
    text:
      '{\n  "x": 9007199254740993123456,\n  "x": [\n    -0,\n    1e999,\n    {},\n    [],\n    ' +
      token +
      '\n  ]\n}',
  })
  if ('text' in formatted) {
    expect(json(formatted.text, true)).toEqual({ text: source })
    expect(json(formatted.text)).toEqual(formatted)
  }
})

it.each(['{"a": 0,}', '/* jsonc */ {}', '{"a":01}', '["unterminated]'])(
  'rejects invalid strict JSON with no partial output: %s',
  (source) => {
    expect(json(source)).toEqual({ error: 'invalidJson' })
  },
)
it('bounds expansion, UTF-8 bytes, restored CRLF and line counts before returning any edit', () => {
  expect(json('['.repeat(500) + ']'.repeat(500))).toEqual({ error: 'tooLarge' })
  expect(json('["中"]', false, { maxBytes: 11, crlf: true })).toEqual({ error: 'tooLarge' })
  expect(json('[1,2]', false, { maxLines: 2 })).toEqual({ error: 'tooManyLines' })
  expect(regex('xx中', 'x', '中', { maxBytes: 7 })).toEqual({ error: 'tooLarge' })
  expect(regex('xx', 'x', '\n', { maxLines: 2 })).toEqual({ error: 'tooManyLines' })
})

it('supports JS capture replacements and Unicode zero-width matches even at EOF', () => {
  const source = 'z ax bx at'
  const pattern = '(?<head>[ab])(x)?'
  const replacement = "[$<head>:$1:$2:$&:$$:$01:$12:$9:$<other>:$`:$']"
  expect(regex(source, pattern, replacement)).toMatchObject({
    text: source.replace(new RegExp(pattern, 'gmu'), replacement),
    count: 3,
  })
  expect(regex('😀\n🐈', '(?=.)|$', '|')).toMatchObject({ text: '|😀|\n|🐈|', count: 4 })
  expect(regex('', '^$', '!')).toMatchObject({ text: '!', count: 1 })
  expect(regex('', '^$', '', { action: 'replace' })).toMatchObject({
    text: '',
    edit: { from: 0, to: 0 },
    count: 1,
  })
  expect(regex('a', '[', '')).toEqual({ error: 'invalidRegex' })
})
it('navigates wrapped zero-width matches in either direction, then replaces the selected match', () => {
  const opts = { selected: { from: 0, to: 0 }, skipEmpty: true }
  for (const action of ['next', 'previous'] as const) {
    expect(regex('aaa', '^|$', '#', { ...opts, action })).toEqual({ match: { from: 3, to: 3 } })
  }
  expect(regex('aaa', '^|$', '#', { ...opts, action: 'replace' })).toMatchObject({
    text: '#',
    edit: { from: 0, to: 0 },
    count: 1,
    selection: { from: 4, to: 4 },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('terminates blocked workers at the deadline, on cancellation, and after success', async () => {
  vi.useFakeTimers()
  const terminate = vi.fn()
  let worker!: Worker
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        worker = this as unknown as Worker
      }
      terminate = terminate
      postMessage() {}
    },
  )
  const task: TextTask = { ...limits, kind: 'json', text: '{}', compact: false }
  const ctrl = new AbortController()
  const timeout = runTextTask(task, ctrl.signal)
  await vi.runAllTimersAsync()
  expect(await timeout).toEqual({ error: 'timeout' })
  const abort = runTextTask(task, ctrl.signal)
  ctrl.abort()
  expect(await abort).toBeUndefined()
  const completed = runTextTask(task, new AbortController().signal)
  worker.onmessage!(new MessageEvent('message', { data: { text: '{}' } }))
  expect(await completed).toEqual({ text: '{}' })
  expect(terminate).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
})
