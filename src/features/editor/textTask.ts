import { MAX_EDITOR_BYTES, MAX_EDITOR_LINES, type EditorDocument } from '../git/lib/editorApi'
import type { TaskResult, TextTask } from './textTransform'

export function textLimits(file: EditorDocument) {
  return {
    maxBytes: (file.maxBytes ?? MAX_EDITOR_BYTES) - (file.encoding === 'utf8-bom' ? 3 : 0),
    maxLines: MAX_EDITOR_LINES,
    crlf: file.eol === 'crlf',
  }
}

export function runTextTask(task: TextTask, signal: AbortSignal): Promise<TaskResult | undefined> {
  if (signal.aborted) return Promise.resolve(undefined)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./text.worker.ts', import.meta.url), { type: 'module' })
    function dispose() {
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    function finish(result?: TaskResult) {
      dispose()
      resolve(result)
    }
    const cancel = () => finish()
    const timer = setTimeout(() => finish({ error: 'timeout' }), 3000)
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (event: MessageEvent<TaskResult>) => finish(event.data)
    worker.onerror = () => {
      dispose()
      reject(new Error('Editor worker failed'))
    }
    try {
      worker.postMessage(task)
    } catch (error) {
      dispose()
      reject(error)
    }
  })
}
