import { recordCapturedError } from '../lib/error-log-api'

let controls: typeof import('./select-control') | undefined

/** Settings/dialog controls load only when a page contains a select; abandoned pages stay untouched. */
export function enhanceSelects(root: HTMLElement, ready?: () => void): () => void {
  if (!root.querySelector('select')) return () => {}
  if (controls) return controls.enhanceSelects(root)
  let cancelled = false,
    dispose: (() => void) | undefined
  void import('./select-control')
    .then((module) => {
      controls = module
      if (cancelled || !root.isConnected) return
      const focused = document.activeElement
      dispose = module.enhanceSelects(root)
      if (focused instanceof HTMLSelectElement && root.contains(focused))
        focused.parentElement
          ?.querySelector<HTMLButtonElement>('.select-trigger')
          ?.focus({ preventScroll: true })
      ready?.()
    })
    .catch((error) => {
      // Native select behavior remains available if the optional visual module cannot load.
      recordCapturedError(
        error,
        'select-control-load',
        'Could not load enhanced select controls.',
        'warning',
      )
    })
  return () => {
    cancelled = true
    dispose?.()
  }
}
