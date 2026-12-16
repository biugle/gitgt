import { writeClipboard } from '../../../lib/clipboard'
import { useUi } from '../store/ui'
import { recordCapturedError } from '../../../lib/error-log-api'
export async function copyText(text: string, label?: string) {
  try {
    await writeClipboard(text)
    if (label) useUi.getState().toast(label, 'success')
  } catch (error) {
    recordCapturedError(error, 'git-clipboard-operation')
    useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
  }
}
