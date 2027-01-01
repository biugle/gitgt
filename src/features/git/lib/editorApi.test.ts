import { afterEach, expect, it, vi } from 'vitest'
import * as native from '../../../lib/api'
import { editorApi, editorReason, MAX_EDITOR_BYTES, MAX_EDITOR_LINES } from './editorApi'
import { editorReasonLabel } from './editorReasonLabel'

afterEach(() => {
  vi.restoreAllMocks()
})

it('reuses the saved text for project and configuration writes after receiving only metadata', async () => {
  const receipt = { version: 'v2', encoding: 'utf8-bom', eol: 'crlf', maxBytes: MAX_EDITOR_BYTES }
  const save = vi.spyOn(native, 'nativeCall').mockResolvedValue(receipt)
  const text = '🧪\n'.repeat(2048)
  const project = await editorApi.save('/repo', '.env', 'v1', text)
  const config = await editorApi.saveConfig('ssh', null, 'v1', text)
  expect(project).toEqual({ ...receipt, text })
  expect(config).toEqual(project)
  expect(save).toHaveBeenCalledTimes(2)
  save.mockRejectedValueOnce({ code: 'git.graphChanged' })
  await expect(editorApi.save('/repo', '.env', 'v2', text)).rejects.toMatchObject({
    code: 'git.graphChanged',
  })
})

it('shows the limit for each type of file, including menu checks with no metadata', () => {
  expect(editorReasonLabel('editor.tooLarge')).toContain('16 MiB')
  for (const [maxBytes, display] of [
    [128 * 1024, '128 KiB'],
    [2 * 1024 * 1024, '2 MiB'],
    [MAX_EDITOR_BYTES, '16 MiB'],
  ] as const) {
    const error = { code: 'editor.tooLarge', params: { maxBytes: String(maxBytes) } }
    expect(editorReasonLabel('editor.tooLarge', error)).toContain(display)
  }
  expect(editorReason({ code: 'editor.tooManyLines' })).toBe('editor.tooManyLines')
  expect(editorReasonLabel('editor.tooManyLines')).toContain(String(MAX_EDITOR_LINES))
})
