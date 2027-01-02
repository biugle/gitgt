import { createRoot } from 'react-dom/client'
import type { Locale } from '../../shared/locale'
import { awaitCatalog, currentLocale } from './i18n'
import { loadGitSettings } from './store/settings'
import { applyGitButtonColors } from './lib/gitButtonColors'
import ManualDiffDialog from './components/ManualDiffDialog'
import './git.css'

// Menu and Dock actions also work on the welcome and settings pages.
export async function showManualDiff(locale: Locale, signal: AbortSignal) {
  const local = !!document.querySelector('#git-host .git-workspace')
  const language = local ? currentLocale() : await loadGitSettings(locale, () => !signal.aborted)
  await awaitCatalog(language)
  if (signal.aborted || document.querySelector('[data-manual-diff]')) return
  const host = document.createElement('div')
  host.className = 'git-workspace fixed inset-0 z-[110]'
  document.body.append(host)
  const root = createRoot(host)
  let close!: () => void
  const closed = new Promise<void>((resolve) => {
    close = resolve
  })
  try {
    applyGitButtonColors(host)
    signal.addEventListener('abort', close, { once: true })
    root.render(<ManualDiffDialog onClose={close} />)
    await closed
  } finally {
    signal.removeEventListener('abort', close)
    root.unmount()
    host.remove()
  }
}
