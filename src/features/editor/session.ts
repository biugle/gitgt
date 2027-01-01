import { native, nativeCall } from '../../lib/api'

let reserved = false
let releasing: Promise<unknown> = Promise.resolve()
export function waitForEditorRelease() {
  return releasing
}
export async function reserveEditor(): Promise<(() => void) | null> {
  if (reserved) return null
  reserved = true
  try {
    if (native && !(await nativeCall<boolean>('editor_claim'))) {
      reserved = false
      return null
    }
  } catch (error) {
    reserved = false
    throw error
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (native)
      releasing = nativeCall('editor_release')
        .catch(() => {})
        .finally(() => {
          reserved = false
        })
    else reserved = false
  }
}
