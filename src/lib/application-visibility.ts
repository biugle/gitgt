import { native } from './api'
import { listen } from '@tauri-apps/api/event'
/** Native Hide/minimize can leave document.visibilityState unchanged in a platform WebView. */
export function onApplicationVisibility(callback: (visible: boolean) => void): Promise<() => void> {
  if (!native) return Promise.resolve(() => {})
  return listen<boolean>('app:visibility', ({ payload }) => callback(payload))
}
