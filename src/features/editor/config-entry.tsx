import { createRoot } from 'react-dom/client'
import {
  editorApi,
  type EditorConfig,
  type EditorDocument,
  type SelectedFile,
} from '../git/lib/editorApi'
import type { Language } from '../git/lib/syntax'
import { applyGitButtonColors } from '../git/lib/gitButtonColors'
import { awaitCatalog } from '../git/i18n'
import { loadGitSettings } from '../git/store/settings'
import { preferences as preferenceLimits } from '../../../app.config.json'
import { ERROR_LOG_FILE_NAME } from '../../lib/error-log-api'
import { DEFAULT_PREFERENCES } from '../../lib/settings'
import EditorDialog from './EditorDialog'
import { reserveEditor } from './session'
import '../git/git.css'

const fileNames: Record<EditorConfig, string> = {
  global: '.gitconfig',
  local: '.git/config',
  ignore: '.gitignore',
  'global-ignore': 'gitignore',
  ssh: '~/.ssh/config',
  preferences: 'preferences.json',
  'error-log': ERROR_LOG_FILE_NAME,
}

const configSyntax: Partial<Record<EditorConfig, Language>> = {
  global: 'ini',
  local: 'ini',
  ignore: 'ignore',
  'global-ignore': 'ignore',
  ssh: 'sshconfig',
  preferences: 'json',
}

function validatePreferences(text: string) {
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw { code: 'editor.invalidConfig' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw { code: 'editor.invalidConfig' }
  for (const [key, expected] of Object.entries(DEFAULT_PREFERENCES)) {
    if (
      Object.hasOwn(value, key) &&
      (value[key] === null ||
        typeof value[key] !== typeof expected ||
        Array.isArray(value[key]) !== Array.isArray(expected))
    )
      throw { code: 'editor.invalidConfig' }
  }
}

export async function editConfigFile(
  scope: EditorConfig,
  repository: string | null,
  saved?: () => void,
) {
  const release = await reserveEditor()
  if (!release) return
  return mountFile({ scope, repository, path: fileNames[scope], saved, release })
}

export function editSelectedFile(
  selection: SelectedFile,
  initialDocument: EditorDocument,
  release: () => void,
) {
  return mountFile({
    scope: selection.scope,
    repository: null,
    path: selection.path,
    id: selection.id,
    historyFile: selection.historyFile,
    initialDocument,
    release,
  })
}

async function mountFile({
  scope,
  repository,
  path,
  id,
  historyFile,
  initialDocument,
  saved,
  release,
}: {
  scope: EditorConfig | null
  repository: string | null
  path: string
  id?: string
  historyFile?: SelectedFile['historyFile']
  initialDocument?: EditorDocument
  saved?: () => void
  release: () => void
}) {
  const host = document.createElement('div')
  host.className = 'git-workspace fixed inset-0 z-[100]'
  const root = createRoot(host)
  const close = () => {
    root.unmount()
    host.remove()
    release()
  }
  try {
    const locale = await loadGitSettings()
    await awaitCatalog(locale)
    applyGitButtonColors(host)
    document.body.append(host)
    const api = {
      open: (_root: string, _path: string, signal?: AbortSignal) =>
        id ? editorApi.openSelected(id, signal) : editorApi.openConfig(scope!, repository, signal),
      reveal: () =>
        id ? editorApi.revealSelected(id) : editorApi.revealConfig(scope!, repository),
      save: (_root: string, _path: string, version: string, text: string, rawLog?: boolean) => {
        if (scope === 'preferences') {
          if (new TextEncoder().encode(text).length > preferenceLimits.maxBytes)
            throw {
              code: 'editor.tooLarge',
              params: { maxBytes: String(preferenceLimits.maxBytes) },
            }
          validatePreferences(text)
        }
        if (id) return editorApi.saveSelected(id, version, text, rawLog)
        if (scope === 'error-log' && rawLog)
          return editorApi.saveConfig(scope, repository, version, text, true)
        return editorApi.saveConfig(scope!, repository, version, text)
      },
    }
    root.render(
      <EditorDialog
        suppressErrorLog={scope === 'error-log'}
        temporarySyntax={scope === 'preferences'}
        syntaxLanguage={scope ? configSyntax[scope] : undefined}
        root={repository ?? ''}
        historyFile={
          historyFile ??
          (scope === 'ignore' && repository ? { root: repository, path: '.gitignore' } : undefined)
        }
        path={path}
        initialDocument={initialDocument}
        api={api}
        onClose={close}
        onSaved={() => saved?.()}
      />,
    )
  } catch (error) {
    close()
    throw error
  }
}
