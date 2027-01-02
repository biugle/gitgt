import { afterEach, expect, it, vi } from 'vitest'
import { editorApi } from '../git/lib/editorApi'
import { registerEditor } from './guard'
import { openSelectedFile } from './pick'

const mounted = vi.hoisted(() => vi.fn())
vi.mock('./config-entry', () => ({ editSelectedFile: mounted }))
vi.mock('../git/store/settings', () => ({ loadGitSettings: () => 'en' }))

afterEach(() => {
  vi.restoreAllMocks()
  mounted.mockReset()
})

it('keeps the current draft when a picker is cancelled or a dropped file fails validation', async () => {
  const close = vi.fn().mockResolvedValue(true)
  const unregister = registerEditor(close)
  const selected = { id: 'new', path: '/new.bin', scope: null }
  const select = vi
    .spyOn(editorApi, 'select')
    .mockResolvedValueOnce(null)
    .mockResolvedValue(selected)
  const read = vi.spyOn(editorApi, 'openSelected').mockRejectedValue({ code: 'editor.binary' })
  const finish = vi.spyOn(editorApi, 'finishSelection').mockResolvedValue(undefined)
  const signal = new AbortController().signal
  try {
    await openSelectedFile(() => false, signal)
    expect(select).not.toHaveBeenCalled()
    await openSelectedFile(() => true, signal)
    expect(read).not.toHaveBeenCalled()
    await expect(openSelectedFile(() => true, signal, 'native-drop')).rejects.toThrow()
    expect(select).toHaveBeenLastCalledWith('native-drop')
    expect(finish).toHaveBeenCalledExactlyOnceWith('new', false)
    expect(close).not.toHaveBeenCalled()
    expect(mounted).not.toHaveBeenCalled()
  } finally {
    unregister()
  }
})

it('asks before replacing a draft and uses only the verified file and ticket', async () => {
  const close = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
  const unregister = registerEditor(close)
  const selected = { id: 'verified', path: '/example.txt', scope: null }
  const document = { text: 'content', version: 'v', eol: 'lf', encoding: 'utf8' } as const
  vi.spyOn(editorApi, 'select').mockResolvedValue(selected)
  const saved = { ...document, version: 'v2', text: 'saved while closing' }
  vi.spyOn(editorApi, 'openSelected')
    .mockResolvedValueOnce(document)
    .mockResolvedValueOnce(document)
    .mockResolvedValueOnce(saved)
  const finish = vi.spyOn(editorApi, 'finishSelection').mockResolvedValue(undefined)
  const signal = new AbortController().signal
  try {
    await openSelectedFile(() => true, signal)
    expect(finish).toHaveBeenCalledExactlyOnceWith('verified', false)
    expect(mounted).not.toHaveBeenCalled()
    await openSelectedFile(() => true, signal)
    expect(finish).toHaveBeenLastCalledWith('verified', true)
    expect(mounted).toHaveBeenCalledWith(selected, saved, expect.any(Function))
    mounted.mock.calls[0][2]()
  } finally {
    unregister()
  }
})
