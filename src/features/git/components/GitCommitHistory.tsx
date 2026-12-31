import { isCompositionKey } from '../../../shared/keyboard'
import { createLayoutObserver } from '../../../shared/layout-observer'
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { api, errorText, type GitCommitHistory as History } from '../lib/ipc'
import { useSettings } from '../store/settings'
import { useT } from '../i18n'
import { createPortal } from 'react-dom'
import { positionPopup } from '../../../shared/popup'
import { SAVED_SEARCH_LIMITS, normalizeSavedSearches } from '../../../shared/saved-searches'
import { Icon } from './Icon'
import { logGitError } from '../lib/gitErrors'
import {
  COMMIT_MESSAGE_LIMITS,
  normalizeCommitTemplates,
  sortCommitTemplates,
  recentCommitMessages,
} from '../lib/commitMessages'

const EMPTY_MESSAGES: string[] = []

/** Only mounted while open; project history is released on dismissal. Common messages share Settings. */
export function GitCommitHistory({
  root,
  kind = 'commit',
  recentQueries,
  x,
  y,
  anchor,
  onPick,
  onClose,
}: {
  root: string
  kind?: 'commit' | 'search'
  recentQueries?: string[]
  x: number
  y: number
  anchor?: HTMLElement
  onPick: (message: string) => void
  onClose: (restoreFocus?: boolean) => void
}) {
  const translate = useT()
  const searchLabels: Record<string, string> = {
    'git.commitHistory': 'git.searchHistory',
    'git.searchCommitHistory': 'git.searchSavedSearches',
    'git.commonCommitMessages': 'git.commonSearches',
    'git.addCommitTemplate': 'git.addSavedSearch',
    'git.editCommitTemplate': 'git.editSavedSearch',
    'git.deleteCommitTemplate': 'git.deleteSavedSearch',
    'git.commitTemplateMessage': 'git.savedSearchText',
    'git.commitTemplateLimit': 'git.savedSearchLimit',
    'git.commitTemplateChanged': 'git.savedSearchChanged',
    'git.commitTemplatesEmpty': 'git.savedSearchesEmpty',
    'git.noCommitHistoryMatch': 'git.noSavedSearchMatch',
    'error.git.historyMessageTooLarge': 'git.savedSearchTooLarge',
  }
  const t: typeof translate = (key, params) =>
    translate(kind === 'search' ? (searchLabels[key] ?? key) : key, params)
  const limits = kind === 'search' ? SAVED_SEARCH_LIMITS : COMMIT_MESSAGE_LIMITS
  const normalize = kind === 'search' ? normalizeSavedSearches : normalizeCommitTemplates
  const stored = () =>
    kind === 'search'
      ? useSettings.getState().gitSearchTemplates
      : useSettings.getState().commitMessageTemplates
  const persist = (value: string[]) =>
    useSettings
      .getState()
      .patch(
        kind === 'search'
          ? { gitSearchTemplates: normalize(value) }
          : { commitMessageTemplates: normalize(value) },
      )
  const ref = useRef<HTMLDivElement>(null)
  const storedTemplates = useSettings((s) =>
    kind === 'search' ? s.gitSearchTemplates : s.commitMessageTemplates,
  )
  const templates = storedTemplates ?? EMPTY_MESSAGES
  const [history, setHistory] = useState<History | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [editing, setEditing] = useState<{ original: string | null; value: string } | null>(null)
  const [formError, setFormError] = useState('')
  const matches = (message: string) =>
    message.toLocaleLowerCase().includes(query.toLocaleLowerCase())
  const recentSearches = useSettings((state) => state.gitRecentSearches)
  const recent = (
    kind === 'search'
      ? (recentQueries ?? recentSearches)
      : recentCommitMessages(history?.messages ?? [], templates, history?.limit ?? limits.recent)
  ).filter(matches)
  const orderedCommon = useMemo(
    () => sortCommitTemplates(templates, history?.messages ?? [], history?.usedTemplates ?? []),
    [templates, history],
  )
  const common = orderedCommon.filter(matches)
  const messages = [...recent, ...common]
  const groups = [
    {
      title: t(kind === 'search' ? 'git.searchRecent' : 'git.recentCommitMessages'),
      messages: recent,
      offset: 0,
      common: false,
    },
    { title: t('git.commonCommitMessages'), messages: common, offset: recent.length, common: true },
  ]
  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, messages.length - 1)))
  }, [messages.length])
  useEffect(() => {
    let disposed = false
    if (kind === 'commit')
      void api
        .gitCommitHistory(root)
        .then((value) => {
          if (!disposed) setHistory(value)
        })
        .catch((error) => {
          if (!disposed) {
            logGitError(error, root, translate('git.commitHistory'))
            setError(errorText(error))
          }
        })
    const down = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('mousedown', down)
    return () => {
      disposed = true
      document.removeEventListener('mousedown', down)
    }
  }, [root, kind, onClose])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () => {
      positionPopup(el, { x, y }, anchor?.getBoundingClientRect(), 'end', 370)
      el.style.visibility = 'visible'
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : createLayoutObserver(place)
    observer?.observe(el)
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Node) || !el.contains(event.target)) onClose()
    }
    window.addEventListener('resize', dismiss)
    document.addEventListener('scroll', dismiss, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', dismiss)
      document.removeEventListener('scroll', dismiss, true)
    }
  }, [x, y, anchor, history, error, query, editing, templates, onClose])
  // Hidden first-paint placement prevents native autofocus; focus only after layout is visible.
  useLayoutEffect(() => {
    ref.current
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not(:disabled)')
      ?.focus({ preventScroll: true })
  }, [editing])
  const edit = (original: string | null) => {
    setFormError('')
    setEditing({ original, value: original ?? '' })
  }
  const save = () => {
    if (!editing) return
    const current = stored() ?? []
    const message = editing.value.trim()
    if (!message) return
    if (new TextEncoder().encode(message).length > limits.messageBytes) {
      setFormError(t('error.git.historyMessageTooLarge', { limit: limits.messageBytes / 1024 }))
      return
    }
    if (editing.original === null && current.length >= limits.templates) {
      setFormError(t('git.commitTemplateLimit', { count: limits.templates }))
      return
    }
    if (editing.original && !current.includes(editing.original)) {
      setFormError(t('git.commitTemplateChanged'))
      return
    }
    const next = editing.original
      ? current.map((value) => (value === editing.original ? message : value))
      : [...current, message]
    persist(next)
    setEditing(null)
  }
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      data-git-dialog
      data-shortcut-dialog
      aria-label={t('git.commitHistory')}
      className="fixed z-50 flex w-[280px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-popup border border-line-soft bg-panel shadow-popup"
      style={{ left: x, top: y, height: 370, visibility: 'hidden' }}
      onKeyDown={(event) => {
        if (isCompositionKey(event.nativeEvent)) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (editing) setEditing(null)
          else onClose(true)
        }
        if (editing) return
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setIndex((current) => Math.max(0, Math.min(current + 1, messages.length - 1)))
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          setIndex((current) => Math.max(0, current - 1))
        }
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault()
          if (messages[index]) onPick(messages[index])
        }
      }}
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        <input
          autoFocus
          aria-label={t('git.searchCommitHistory')}
          placeholder={t('git.searchCommitHistory')}
          value={query}
          disabled={Boolean(editing)}
          onChange={(event) => {
            setQuery(event.target.value)
            setIndex(0)
          }}
          className="h-7 min-w-0 flex-1 rounded border border-line bg-bg px-2 text-sm outline-none placeholder:text-muted placeholder:opacity-100 focus:border-accent"
        />
        <button
          type="button"
          aria-label={t('git.addCommitTemplate')}
          data-tip={
            templates.length >= limits.templates
              ? t('git.commitTemplateLimit', { count: limits.templates })
              : t('git.addCommitTemplate')
          }
          disabled={templates.length >= limits.templates}
          onClick={() => edit(null)}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="plus" size={12} />
        </button>
        <button
          type="button"
          aria-label={t('common.close')}
          title={t('common.close')}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
          onClick={() => onClose(true)}
        >
          <Icon name="close" size={12} />
        </button>
      </div>
      {editing ? (
        <form
          className="overflow-y-auto space-y-2 p-2"
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <label className="block text-xs text-muted">
            {t(editing.original ? 'git.editCommitTemplate' : 'git.addCommitTemplate')}
            {kind === 'search' ? (
              <input
                autoFocus
                aria-label={t('git.commitTemplateMessage')}
                value={editing.value}
                onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                maxLength={limits.messageBytes}
                className="mt-1 block h-8 w-full rounded border border-line bg-bg px-2 text-sm outline-none focus:border-accent"
              />
            ) : (
              <textarea
                data-verbatim
                autoFocus
                aria-label={t('git.commitTemplateMessage')}
                value={editing.value}
                onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                maxLength={limits.messageBytes}
                rows={3}
                className="mt-1 block w-full resize-none rounded border border-line bg-bg px-2 py-1.5 text-sm outline-none focus:border-accent"
              />
            )}
          </label>
          {formError ? <p className="text-xs text-danger">{formError}</p> : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded border border-line px-2 py-1 text-xs text-muted hover:bg-hover"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!editing.value.trim()}
              className="rounded git-button-primary px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('common.save')}
            </button>
          </div>
        </form>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="px-3 pb-1 pt-2 text-2xs font-medium text-muted">{group.title}</h3>
              {group.messages.map((message, itemIndex) => {
                const active = group.offset + itemIndex
                return (
                  <div
                    key={message}
                    className={`group mx-1 flex min-w-0 items-center rounded ${active === index ? 'bg-active' : 'hover:bg-hover'}`}
                    onMouseEnter={() => setIndex(active)}
                  >
                    <button
                      type="button"
                      onClick={() => onPick(message)}
                      title={message}
                      className="min-w-0 flex-1 cursor-pointer truncate px-2 py-1.5 text-left text-sm text-fg"
                    >
                      {message.split('\n')[0]}
                    </button>
                    {group.common ? (
                      <div className="invisible flex shrink-0 items-center pr-1 group-hover:visible group-focus-within:visible">
                        <button
                          aria-label={t('git.editCommitTemplate')}
                          data-tip={t('git.editCommitTemplate')}
                          className="flex h-[18px] w-[18px] items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
                          onClick={() => edit(message)}
                        >
                          <Icon name="pen" size={11} />
                        </button>
                        <button
                          aria-label={t('git.deleteCommitTemplate')}
                          data-tip={t('git.deleteCommitTemplate')}
                          className="flex h-[18px] w-[18px] items-center justify-center rounded text-danger hover:bg-danger/15"
                          onClick={() =>
                            persist((stored() ?? []).filter((value) => value !== message))
                          }
                        >
                          <Icon name="trash" size={11} />
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
              {!group.messages.length ? (
                <p className="px-3 pb-3 pt-1 text-xs text-muted">
                  {group.common
                    ? t(query ? 'git.noCommitHistoryMatch' : 'git.commitTemplatesEmpty')
                    : error ||
                      t(
                        history
                          ? query
                            ? 'git.noCommitHistoryMatch'
                            : 'git.commitHistoryEmpty'
                          : 'branch.loading',
                      )}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </div>,
    anchor?.closest('dialog[open]') ?? document.body,
  )
}
