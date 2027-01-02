import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { translate } from '../../i18n'
import { formatTime } from '../../shared/date-format'
import { repositoryText } from '../../repository-copy'
import { notify } from '../../shared/notice'
import { useSettings, normalizeGraphDensity } from '../git/store/settings'
import { FileIconSprite } from '../git/components/FileIcon'
import { Icon, type IconName } from '../git/components/Icon'
import { useDialogCopy } from '../git/components/useDialogNotice'
import { applyLocale, awaitCatalog, t } from '../git/i18n'
import { applyGitLanePalette } from '../git/lib/gitGraphColors'
import { applyGitButtonColors } from '../git/lib/gitButtonColors'
import { hosted, hostedError } from './api'
import type { HostedOptions, Pull, ReadRepo } from './model'
import {
  Scope,
  Button,
  Empty,
  type View,
  type Form,
  type Branch,
  lostAuthorization,
  useRead,
  shaLabel,
} from './shared'
import { label } from './labels'
import { History } from './History'
import { References } from './References'
import { Review } from './Review'
import { ActionDialog } from './ActionDialog'
import '../git/git.css'
import './hosted.css'

export function mountHosted(host: HTMLElement, options: HostedOptions) {
  const root = createRoot(host)
  if (options.presentation) {
    const { fontSize, graphDensity, gitSyntaxHighlight, builtinTextEditor, showFileEncoding } =
      options.presentation
    useSettings.setState({
      fontSize,
      gitSyntaxHighlight: gitSyntaxHighlight === true,
      builtinTextEditor: builtinTextEditor === true,
      showFileEncoding: showFileEncoding !== false,
      graphDensity: normalizeGraphDensity(graphDensity),
    })
  }
  const palette = () => {
    applyGitLanePalette()
    applyGitButtonColors(host)
  }
  palette()
  const preferences = (event: Event) => {
    const state = (event as CustomEvent).detail
    for (const key of ['gitSyntaxHighlight', 'builtinTextEditor', 'showFileEncoding'] as const) {
      if (typeof state?.[key] === 'boolean') useSettings.setState({ [key]: state[key] })
    }
  }
  window.addEventListener('gitgt:preferences', preferences)
  window.addEventListener('gitgt:palette', palette)
  let disposed = false,
    ready = false,
    local = options.onLocal
  const render = () => {
    if (ready && !disposed) root.render(<Workspace {...options} onLocal={local} />)
  }
  applyLocale(options.locale)
  void awaitCatalog(options.locale).then(() => {
    ready = true
    render()
  })
  return {
    dispose() {
      disposed = true
      window.removeEventListener('gitgt:preferences', preferences)
      window.removeEventListener('gitgt:palette', palette)
      root.unmount()
    },
    updateLocal(open?: () => void) {
      local = open
      render()
    },
  }
}

type ExportJob = { controller: AbortController; clear?: () => void }
function useArchive(
  { account, locale }: HostedOptions,
  repo: ReadRepo | undefined,
  denied: (error: string) => void,
) {
  const running = useRef<ExportJob | null>(null)
  const [exporting, set] = useState(false)
  useLayoutEffect(() => {
    set(false)
    return () => {
      const job = running.current
      running.current = null
      job?.clear?.()
      job?.controller.abort()
    }
  }, [repo?.id, repo?.publicRead])
  async function archive(sha: string) {
    if (!repo || running.current) return
    const job: ExportJob = { controller: new AbortController() }
    running.current = job
    set(true)
    const { signal } = job.controller
    function progress() {
      job.clear = notify(
        t(signal.aborted ? '正在取消导出' : '正在导出源码 ZIP') + ' · ' + shaLabel(sha),
        'loading',
        {
          action: {
            label: t('取消导出'),
            disabled: signal.aborted,
            run: () => {
              if (running.current !== job || signal.aborted) return
              job.controller.abort()
              progress()
            },
          },
        },
      )
    }
    progress()
    try {
      const saved = await hosted('zip', { account, repo, sha }, signal)
      if (running.current === job)
        notify(t(saved ? '已导出源码 ZIP' : '已取消导出源码 ZIP'), saved ? 'success' : 'warning')
    } catch (e) {
      if (running.current === job) {
        if (lostAuthorization(e)) denied(hostedError(e, locale))
        else if (e === 'cancelled') notify(t('已取消导出源码 ZIP'), 'warning')
        else notify(hostedError(e, locale), 'error')
      }
    } finally {
      if (running.current === job) {
        running.current = null
        job.clear?.()
        set(false)
      }
    }
  }
  return { archive, exporting }
}

function Workspace(options: HostedOptions) {
  const { account, locale, repo, onLocal, onClone, onAuth } = options
  const [version, sync] = useState(0)
  const [blocked, deny] = useState('')
  const [view, select] = useState<View>('history')
  const [branch, setBranch] = useState<Branch>()
  const [focus, setFocus] = useState<{ number: string; version: number }>()
  const [form, edit] = useState<Form>()
  const denied = (error: string) => {
    edit(undefined)
    setFocus(undefined)
    setBranch(undefined)
    deny(error)
  }
  const scope = { account, repo: { id: repo.id, path: repo.path }, version, denied }
  const result = useRead(scope, 'repo', blocked ? null : {})
  const info = blocked ? undefined : result.data
  const copy = useDialogCopy(notify, info?.web)
  const publicRead = account.provider === 'github' && info?.publicRead === true
  const current: ReadRepo = info
    ? { id: info.id, path: info.path, ...(publicRead ? { publicRead } : {}) }
    : scope.repo
  const archive = useArchive(options, info && current, denied)
  const alive = useRef(true)
  useLayoutEffect(
    () => () => {
      alive.current = false
    },
    [],
  )
  useEffect(() => {
    if (info) options.onRepo(info)
  }, [info])
  useEffect(() => {
    if (publicRead) edit((previous) => (previous?.action === 'compare' ? previous : undefined))
  }, [publicRead])
  const refresh = () => {
    deny('')
    sync((n) => n + 1)
  }
  const go = (to: View) => {
    setFocus(undefined)
    select(to)
  }
  const history = (ref: Branch) => {
    setBranch(ref)
    go('history')
  }
  const done = (pull?: Pull) => {
    edit(undefined)
    if (pull) {
      setFocus({ number: pull.number, version })
      select('pulls')
    }
    refresh()
  }
  const open = (web: string) => {
    void hosted('open', { account, web }).catch((e) => {
      if (alive.current) notify(hostedError(e, locale), 'error')
    })
  }
  const items: [View, string, IconName][] = [
    ['history', label('提交历史'), 'git-graph'],
    ['pulls', label('合并请求'), 'git-pull'],
    ['branches', t('git.branches'), 'git'],
    ['tags', t('git.tags.title'), 'git-tag'],
    ['issues', 'Issues', 'alert-circle'],
  ]
  return (
    <div className="git-workspace host-work flex h-full min-h-0 flex-col" lang={locale}>
      <FileIconSprite />
      <header className="host-bar">
        <Icon name="repository" size={19} className="shrink-0 text-accent" />
        <strong className="truncate" title={current.path}>
          {current.path}
        </strong>
        {publicRead && (
          <span className="host-badge">
            {label('公开')} · {label('只读')}
          </span>
        )}
        {result.time && info && (
          <span className="shrink-0 text-muted text-xs">
            {label('上次同步')} {formatTime(result.time, locale)}
          </span>
        )}
        <div className="flex-1" />
        <Button icon="refresh" disabled={result.waiting} onClick={refresh}>
          {label('同步')}
        </Button>
        {info && (
          <>
            <Button icon="external" tone="link" onClick={() => open(info.web)}>
              {t('git.openRemote')}
            </Button>
            {onLocal && (
              <Button icon="folder-open" tone="link" onClick={onLocal}>
                {label('打开本地')}
              </Button>
            )}
            <Button icon="download" tone="link" onClick={() => onClone(info)}>
              {label('克隆到本地')}
            </Button>
          </>
        )}
      </header>
      {info ? (
        <Scope.Provider
          key={publicRead ? 'public' : 'account'}
          value={{
            ...scope,
            repo: current,
            version: result.version,
            paused: result.waiting,
            info: publicRead ? { ...info, writable: false } : info,
            edit,
            done,
            open,
            history,
            ...archive,
          }}
        >
          <div className="flex flex-1 min-h-0">
            <aside className="host-nav">
              <div className="px-2 py-2 text-muted">{t('git.settings.remotes')}</div>
              {items.map(([id, title, icon]) => (
                <button
                  key={id}
                  title={title}
                  aria-label={title}
                  aria-pressed={view === id}
                  onClick={() => {
                    if (view !== id) go(id)
                  }}
                >
                  <Icon name={icon} size={16} className="shrink-0" />
                  <span className="truncate">{title}</span>
                </button>
              ))}
            </aside>
            <section className="flex min-w-0 flex-col flex-1 text-xs">
              {view === 'history' ? (
                <History branch={branch ?? { name: info.defaultBranch, sha: '' }} />
              ) : view === 'branches' || view === 'tags' ? (
                <References key={view} tag={view === 'tags'} />
              ) : (
                <Review
                  key={view + (focus?.version ?? '')}
                  issues={view === 'issues'}
                  focus={focus?.number}
                />
              )}
            </section>
          </div>
          {form && (!publicRead || form.action === 'compare') && (
            <ActionDialog form={form} close={() => edit(undefined)} />
          )}
        </Scope.Provider>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          {blocked || result.error ? (
            <>
              <span className="text-muted">{blocked || result.error}</span>
              <div className="flex gap-2">
                <Button disabled={result.waiting} onClick={refresh}>
                  {t('common.retry')}
                </Button>
                {blocked && (
                  <Button onClick={onAuth} tone="link">
                    {repositoryText(locale, '前往授权')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <Empty state={result} />
          )}
        </div>
      )}
      <footer className="host-bar text-xs text-muted">
        <Icon name="repository" size={14} className="text-accent" />
        <span className="truncate" title={account.host + ' · @' + account.login}>
          {account.host} · @{account.login}
        </span>
        {info && (
          <div className="ml-auto flex min-w-0 max-w-[55%] items-center gap-1">
            <button
              type="button"
              className="min-w-0 truncate text-right"
              title={info.web}
              data-tip={info.web}
              onClick={() => open(info.web)}
            >
              {info.web}
            </button>
            <button
              type="button"
              aria-label={t('git.copyProjectPath')}
              data-tip={t('git.copyProjectPath')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
              onClick={() => copy(info.web, translate(locale, '复制成功'))}
            >
              <Icon name="copy" size={12} />
            </button>
          </div>
        )}
      </footer>
    </div>
  )
}
