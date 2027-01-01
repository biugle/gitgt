// @vitest-environment node
import { expect, it } from 'vitest'
import { syntaxLanguage } from './syntax'
import { syntaxTokens } from './syntaxTokens'

it('uses a bounded set of local grammars including compound names and non-ASCII paths', () => {
  for (const [path, language] of Object.entries({
    'a/Vue组件.vue': 'markup',
    'a/JOBS.CPP': 'cpp',
    '.bashrc': 'bash',
    'Dockerfile.test': 'docker',
    'a/Makefile': 'makefile',
    'foo.tsx': 'tsx',
    'z.d.ts': 'typescript',
    '../name.toString': undefined,
    'abc.txt': undefined,
  }))
    expect(syntaxLanguage(path)).toBe(language)
})
it('keeps code points and coordinates intact across missing rows and resets at hunk boundaries', async () => {
  const lines = ['/* 中文🚀', null, 'continued */ const x = 1', undefined, 'return "a"']
  const tokens = await syntaxTokens({
    language: 'typescript',
    new: lines,
    old: [undefined, 'const x = 3'],
    light: false,
  })
  expect(tokens.new?.[0]).toEqual([[0, lines[0]!.length, 'comment']])
  expect(tokens.new?.[1]).toEqual([])
  expect(tokens.new?.[2]).toContainEqual([0, 12, 'comment'])
  expect(tokens.new?.[4]).toContainEqual([0, 6, 'keyword'])
  expect(tokens.old?.[1]).toContainEqual([0, 5, 'keyword'])
})
it('loads representative language dependencies and never sends markup for rendering', async () => {
  for (const [path, code] of Object.entries({
    '.ssh/config': 'Host example',
    '.git/config': '[core]',
    '.gitignore': '!*.json',
    'a.tsx': 'export const el = <div id="a" />',
    'a.py': 'def hello():',
    'a.java': 'public class Example {}',
    'a.php': '<?php echo 12; ?>',
    'a.rs': 'fn main() {}',
    'a.vue': '<template><p a="red">hey</p></template>',
    'a.json': '{"x": true}',
    'a.cpp': 'int main() { return 0; }',
    'a.go': 'package main',
  })) {
    const result = await syntaxTokens({
      language: syntaxLanguage(path)!,
      new: [code],
      light: false,
    })
    expect(result.new?.[0].length, path).toBeGreaterThan(0)
    let last = 0
    for (const [start, end] of result.new![0]) {
      expect(start).toBeGreaterThanOrEqual(last)
      expect(end).toBeLessThanOrEqual(code.length)
      last = end
    }
  }
})
