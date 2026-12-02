import { writeClipboard } from '../../../lib/clipboard'
import { useUi } from '../store/ui'
export async function copyText(text: string, label?: string) {
  try {
    await writeClipboard(text)
    if (label) useUi.getState().toast(label, 'success')
  } catch (error) {
    useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
  }
}
