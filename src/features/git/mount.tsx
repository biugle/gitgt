import { nativeWindowIsActive, onApplicationVisibility } from '../../lib/application-visibility'
import { AI_BUSY_EVENT, aiForegroundActive } from '../ai/entry'
import { forgetGitFiles } from './lib/gitFilesState'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { GitWorkspace, type GitWorkspaceOptions, forgetRepositoryNavigation } from './GitWorkspace'
import { useWorkspace } from './store/workspace'
import { useTabs } from './store/tabs'
import { useGit } from './store/git'
import { useUi } from './store/ui'
import { loadGitSettings, receiveGitSettings, useSettings } from './store/settings'
import { awaitCatalog } from './i18n'
import { gitGraphNavigation } from './lib/gitGraphState'
import { reclaimGitMemory } from './lib/memory'
import { disposeTaskEvents } from './store/tasks'
import './git.css'
import { applyGitButtonColors } from './lib/gitButtonColors'
import { recordCapturedError } from '../../lib/error-log-api'
export type { GitWorkspaceOptions }
/** A single lazy React island. Inactive repositories retain only bounded scalar navigation. */
export function mountGitWorkspace(host: HTMLElement, options: GitWorkspaceOptions): () => void {
  const palette = () => applyGitButtonColors(host)
  palette()
  window.addEventListener('gitgt:palette', palette)
  let nativeHidden = false,
    stopNative: (() => void) | undefined
  let disposed = false,
    suspended = true,
    generation = 0
  let confirmedActive = false
  let pendingCheck: symbol | undefined
  const visible = () => confirmedActive || (!nativeHidden && document.visibilityState !== 'hidden')
  let locale = options.locale ?? document.documentElement.lang
  const root = createRoot(host)
  const releaseView = () => {
    const navigation = gitGraphNavigation.get(options.root)
    useGit.getState().forget(options.root, true)
    if (navigation) gitGraphNavigation.set(options.root, navigation)
    if (gitGraphNavigation.size > 128)
      gitGraphNavigation.delete(gitGraphNavigation.keys().next().value!)
    useWorkspace.setState((state) => ({
      roots: [],
      activeRootId: null,
      viewGeneration: state.viewGeneration + 1,
    }))
    useTabs.setState({ tabs: [], diffEpoch: {} })
    useUi.getState().clearTransient()
    disposeTaskEvents()
  }
  const resume = async () => {
    if (disposed || !suspended || !visible()) return
    suspended = false
    delete host.dataset.gitSuspended
    const current = ++generation
    const active = () => !disposed && !suspended && current === generation
    useWorkspace.setState((state) => ({
      roots: [{ id: options.root, name: options.name, isGitRepo: true }],
      activeRootId: options.root,
      viewGeneration: state.viewGeneration + 1,
    }))
    useTabs.setState({
      tabs: [{ id: `graph:${options.root}`, root: options.root, kind: 'git-graph' }],
    })
    try {
      const effective = await loadGitSettings(locale, active)
      if (!active()) return
      await awaitCatalog(effective)
      if (useSettings.getState().ai.enabled) {
        const { loadShellCatalog } = await import('../../i18n')
        await loadShellCatalog(effective)
      }
      if (active()) root.render(<GitWorkspace {...options} />)
    } catch (error) {
      if (!active()) return
      recordCapturedError(error, 'git-view-initialization')
      options.onError?.(error)
      root.render(<GitWorkspace {...options} />)
      useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    }
  }
  const visibility = () => {
    if (visible()) {
      void resume()
      return
    }
    if (
      disposed ||
      suspended ||
      pendingCheck ||
      useGit.getState().busy ||
      useGit.getState().actionExecution ||
      useGit.getState().pendingActionTriggers ||
      useGit.getState().pendingActionPrompts ||
      useGit.getState().isIndexPending(options.root) ||
      aiForegroundActive(options.root) ||
      document.querySelector('[role="dialog"],dialog[open],[data-git-no-suspend="true"]')
    )
      return
    suspended = true
    generation++
    host.dataset.gitSuspended = 'true'
    // Tombstone only scalars/drafts; React cleanup cancels readers and revokes image blob URLs.
    flushSync(() => root.render(null))
    releaseView()
  }
  // A focused WebView can briefly report hidden while the native window stays active.
  // Avoid tearing down the editor (and its caret) until the native state is known.
  const checkWindow = () => {
    if (disposed || pendingCheck) return
    const check = Symbol()
    pendingCheck = check
    void nativeWindowIsActive().then((active) => {
      if (disposed || pendingCheck !== check) return
      pendingCheck = undefined
      confirmedActive = active
      visibility()
    })
  }
  // Only the view may recover here. Scheduled refresh and automatic AI still require
  // normal visibility. There is no native call on input in a visible workspace.
  const wake = () => {
    if (disposed) return
    if (!visible()) checkWindow()
    else if (suspended) {
      pendingCheck = undefined
      void resume()
    }
  }
  const resetVisibility = () => {
    pendingCheck = undefined
    confirmedActive = false
    visibility()
  }
  const documentVisibility = () => {
    if (
      !suspended &&
      !nativeHidden &&
      document.visibilityState === 'hidden' &&
      document.hasFocus()
    ) {
      checkWindow()
    } else resetVisibility()
  }
  const preferences = (event: Event) => {
    const raw = (event as CustomEvent<Record<string, unknown>>).detail
    if (typeof raw.locale === 'string') locale = raw.locale
    if (!suspended) receiveGitSettings(raw)
  }
  void onApplicationVisibility((shown) => {
    nativeHidden = !shown
    if (shown) wake()
    else resetVisibility()
  })
    .then((stop) => {
      if (disposed) stop()
      else stopNative = stop
    })
    .catch((error) =>
      recordCapturedError(
        error,
        'application-visibility-listener',
        'Could not subscribe to application visibility.',
        'warning',
      ),
    )
  window.addEventListener('gitgt:preferences', preferences)
  window.addEventListener('focus', wake)
  window.addEventListener('pointerdown', wake, true)
  window.addEventListener('keydown', wake, true)
  window.addEventListener('blur', resetVisibility)
  window.addEventListener('git:busy', visibility)
  window.addEventListener(AI_BUSY_EVENT, visibility)
  document.addEventListener('visibilitychange', documentVisibility)
  wake()
  return () => {
    if (disposed) return
    disposed = true
    generation++
    stopNative?.()
    window.removeEventListener('gitgt:preferences', preferences)
    window.removeEventListener('gitgt:palette', palette)
    window.removeEventListener('focus', wake)
    window.removeEventListener('pointerdown', wake, true)
    window.removeEventListener('keydown', wake, true)
    window.removeEventListener('blur', resetVisibility)
    window.removeEventListener('git:busy', visibility)
    window.removeEventListener(AI_BUSY_EVENT, visibility)
    document.removeEventListener('visibilitychange', documentVisibility)
    root.unmount()
    releaseView()
    delete host.dataset.gitSuspended
    host.replaceChildren()
  }
}
export function forgetGitRepository(root: string) {
  useGit.getState().clearTemporaryIdentity(root)
  useGit.getState().forget(root)
  forgetRepositoryNavigation(root)
  forgetGitFiles(root)
}
export { reclaimGitMemory }
