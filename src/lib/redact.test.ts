import { expect, it } from 'vitest'
import { sanitizeGitText } from './redact'
it('redacts credentials from clone URLs, headers and quoted parameters before display or copy', () => {
  const text = sanitizeGitText(
    'git clone https://user:abc%40secret@host/repo Authorization: Bearer header-secret token="secret with space" password=word&x=1',
  )
  for (const secret of ['abc%40secret', 'header-secret', 'secret with space', 'password=word'])
    expect(text).not.toContain(secret)
  expect(text).toContain('https://[redacted]@host/repo')
  expect(text).toContain('&x=1')
})
