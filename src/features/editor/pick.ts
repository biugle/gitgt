import { editorApi, editorReason } from '../git/lib/editorApi'
import { editorReasonLabel } from '../git/lib/editorReasonLabel'
import { awaitCatalog } from '../git/i18n'
import { loadGitSettings } from '../git/store/settings'
import { hasEditor, requestEditorClose } from './guard'
import { reserveEditor, waitForEditorRelease } from './session'

let selecting = false

/** A cancelled picker or unsupported drop never imports CodeMirror. */
export async function openSelectedFile(
  enabled: () => boolean,
  signal: AbortSignal,
  ticket?: string,
) {
  const available = () => !signal.aborted && enabled()
  if (selecting || !available()) return
  selecting = true
  let candidate: string | undefined
  let release: (() => void) | null = null
  try {
    const selection = await editorApi.select(ticket)
    if (!selection) return
    candidate = selection.id
    if (!available()) return
    // Keep the current draft alive until the new file has passed all disk and text checks.
    let file = await editorApi.openSelected(candidate, signal)
    const replacing = hasEditor()
    if (!available() || (replacing && !(await requestEditorClose()))) return
    await waitForEditorRelease()
    if (!available()) return
    release = await reserveEditor()
    if (!release || !available()) return
    await editorApi.finishSelection(candidate, true)
    candidate = undefined
    // Closing the old editor may have saved this same file after the preflight.
    if (replacing) file = await editorApi.openSelected(selection.id, signal)
    const { editSelectedFile } = await import('./config-entry')
    if (!available()) return
    await editSelectedFile(selection, file, release)
    release = null
  } catch (error) {
    if (!signal.aborted) {
      const reason = editorReason(error)
      if (!reason) throw error
      await awaitCatalog(await loadGitSettings())
      throw new Error(editorReasonLabel(reason, error))
    }
  } finally {
    release?.()
    if (candidate) await editorApi.finishSelection(candidate, false).catch(() => {})
    selecting = false
  }
}
