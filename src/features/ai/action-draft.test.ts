import { expect, it } from 'vitest'
import { actionScript } from './action-draft'

it('accepts a complete bounded script in a fenced block and rejects prose and partial outputs', () => {
  for (const language of ['', 'sh', 'bash', 'cmd', 'powershell']) {
    const script = 'echo hello\necho done'
    expect(actionScript(`\`\`\`${language}\n${script}\n\`\`\``, 1024)).toBe(script)
  }
  for (const reply of [
    'Here is the script',
    '```sh\necho x',
    '```sh\necho x\n```\nDescription',
    '```sh\n\n```',
    '```sh\necho \0\n```',
  ])
    expect(actionScript(reply, 1024)).toBeNull()
  expect(actionScript('```sh\necho 測試\n```', 9)).toBeNull()
})
