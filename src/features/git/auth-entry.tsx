import { createRoot } from 'react-dom/client'
import type { Account } from '../hosted/model'
import type { Locale } from '../../shared/locale'
import { GitSettings } from './components/GitSettings'
import { GitShellDialogs } from './components/GitShellDialogs'
import { awaitCatalog, currentLocale } from './i18n'
import { loadGitSettings } from './store/settings'
import { applyGitButtonColors } from './lib/gitButtonColors'
import './git.css'

// Use the real configuration dialog even when there is no mounted local project.
export function mountAuthentication(
  locale: Locale,
  account: Account | undefined,
  close: (id?: string) => void,
) {
  const host = document.createElement('div')
  const local = !!document.querySelector('#git-host .git-workspace')
  host.className = 'git-workspace'
  document.body.append(host)
  const root = createRoot(host)
  let saved: string | undefined
  const start = async () => {
    const language = local ? currentLocale() : await loadGitSettings(locale, () => host.isConnected)
    await awaitCatalog(language)
    if (!host.isConnected) return
    applyGitButtonColors(host)
    root.render(
      <>
        <GitSettings
          root={null}
          authentication={{
            account,
            onLinked: (id) => {
              saved = id
            },
          }}
          onClose={() => close(saved)}
        />
        {!local && <GitShellDialogs />}
      </>,
    )
  }
  void start().catch(() => close())
  return () => {
    root.unmount()
    host.remove()
  }
}
