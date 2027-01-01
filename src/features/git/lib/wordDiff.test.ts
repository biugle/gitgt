import { expect, it } from 'vitest'
import { wordDiff } from './wordDiff'

it.each([
  ['const red = first + 1;', 'const blue = first - 2;', ['red', '+', '1'], ['blue', '-', '2']],
  ['build.currentCount()', 'build.lastCount()', ['currentCount'], ['lastCount']],
  ['say("你好，世界")', 'say("你好，中国")', ['世界'], ['中国']],
  ['👩‍💻 café 👋🏽', '👨‍💻 café 🫶🏽', ['👩‍💻', '👋🏽'], ['👨‍💻', '🫶🏽']],
  ['x(value)', 'x(value!)', [], ['!']],
  ['a\tb', 'a   b', ['\t'], ['   ']],
  ['', 'token', [], ['token']],
] as const)(
  'marks disjoint whole words and punctuation in %s → %s',
  (before, after, removed, added) => {
    for (const reverse of [false, true]) {
      const [a, b] = reverse ? [after, before] : [before, after]
      const result = wordDiff(a, b)!
      expect(result.old.map(([from, to]) => a.slice(from, to))).toEqual(reverse ? added : removed)
      expect(result.new.map(([from, to]) => b.slice(from, to))).toEqual(reverse ? removed : added)
    }
  },
)

it('falls back to ordinary lines on long, dense or high-cost pairs', () => {
  for (const [old, next] of [
    ['same', 'same'],
    ['a'.repeat(4096), 'short'],
    ['.'.repeat(194), 'different'],
    ['.'.repeat(140), '!'.repeat(140)],
  ])
    expect(wordDiff(old, next)).toBeUndefined()
})
