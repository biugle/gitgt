// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { safeSvg } from './gitImages'
it('removes SVG active/external content and refuses entity or oversized documents', () => {
  const svg = safeSvg(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>bad()</script><foreignObject/><path onclick="bad()" style="fill:url(https://example.test/a)" d="M0 0h1"/><use href="https://example.test/a"/></svg>',
  )
  expect(svg).not.toMatch(/script|foreignObject|onclick|https:/)
  expect(svg).toContain('viewBox="0 0 100 100"')
  expect(() => safeSvg('<!DOCTYPE svg><svg/>')).toThrow()
  expect(() => safeSvg('<svg width="9000" height="9000"/>')).toThrow()
})
