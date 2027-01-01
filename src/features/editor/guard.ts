// The shell may ask before the editor's lazy chunk has ever been loaded.
type CloseEditor = () => Promise<boolean>
let close: CloseEditor | undefined

export function hasEditor() {
  return !!close
}

export function requestEditorClose(): Promise<boolean> {
  return close ? close() : Promise.resolve(true)
}

export function registerEditor(handler: CloseEditor) {
  if (close) return () => {}
  let pending = false
  const request = async () => {
    if (pending) return false
    pending = true
    try {
      return await handler()
    } finally {
      pending = false
    }
  }
  close = request
  return () => {
    if (close !== request) return
    close = undefined
    queueMicrotask(() => {
      if (!close) window.dispatchEvent(new Event('gitgt:editor-closed'))
    })
  }
}
