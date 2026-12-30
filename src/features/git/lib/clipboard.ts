import { writeClipboard } from '../../../lib/clipboard'
import { useUi } from '../store/ui'
import { recordCapturedError } from '../../../lib/error-log-api'
export async function copyText(
  text: string | Promise<string>,
  label?: string,
  current = () => true,
  feedback: (message: string, kind: 'success' | 'error') => void = useUi.getState().toast,
) {
  try {
    await writeClipboard(text, current)
    if (label && current()) feedback(label, 'success')
  } catch (error) {
    if (!current()) return
    // A failed read belongs to the originating Git operation, not the clipboard.
    if (typeof text !== 'string') await text
    recordCapturedError(error, 'git-clipboard-operation')
    feedback(error instanceof Error ? error.message : String(error), 'error')
  }
}
