import { useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitLfsInfo, type GitLfsAction } from '../lib/ipc'
import { branchMutation, useGit } from '../store/git'
import { useUi } from '../store/ui'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { GitToolDialog } from './GitToolDialog'
import { VirtualList } from './VirtualList'
import { Picker } from './Picker'
import { settingsButton, settingsInput, settingsPicker } from './SettingsControls'

export default function GitLfsDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy)),
    request = useRef(''),
    alive = useRef(true)
  const [info, setInfo] = useState<GitLfsInfo | null>(null),
    [remotes, setRemotes] = useState<string[]>([]),
    [remote, setRemote] = useState(''),
    [pattern, setPattern] = useState(''),
    [selected, setSelected] = useState(''),
    [running, setRunning] = useState(false)
  const locked = busy || running || !info?.available
  const scan = async () => {
    const id = `lfs:${crypto.randomUUID()}`
    request.current = id
    try {
      const value = await api.gitLfsInfo(root, id)
      if (request.current === id) setInfo(value)
    } catch (error) {
      if (request.current === id && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (request.current === id) request.current = ''
    }
  }
  useEffect(() => {
    alive.current = true
    void scan()
    void api
      .gitRemotes(root)
      .then((values) => {
        if (alive.current) {
          setRemotes(values.map((value) => value.name))
          setRemote(values.find((value) => value.name === 'origin')?.name ?? values[0]?.name ?? '')
        }
      })
      .catch((error) => {
        if (alive.current) reportGitError(error, root)
      })
    return () => {
      alive.current = false
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [root])
  const execute = async (action: GitLfsAction) => {
    if (locked) return
    if (
      (action === 'initialize' || action === 'prune' || action === 'push') &&
      !(await useUi.getState().confirm({
        title: t(
          action === 'initialize'
            ? '初始化 Git LFS'
            : action === 'push'
              ? '推送 LFS 对象'
              : '清理 LFS 缓存',
        ),
        message:
          action === 'push'
            ? t('LFS 推送确认', { remote })
            : t(action === 'initialize' ? 'LFS 初始化确认' : 'LFS 清理确认'),
        danger: action === 'prune',
      }))
    )
      return
    setRunning(true)
    try {
      if (
        await branchMutation(
          root,
          'git-lfs',
          () =>
            api.gitLfsAction(
              root,
              action,
              remote || null,
              null,
              action === 'track' ? pattern.trim() : action === 'untrack' ? selected : null,
            ),
          true,
        )
      ) {
        if (alive.current) {
          setPattern('')
          setSelected('')
        }
      }
      if (alive.current) await scan()
    } finally {
      if (alive.current) setRunning(false)
    }
  }
  const button = (action: GitLfsAction, label: string, disabled = false) => (
    <button
      className={settingsButton}
      disabled={locked || disabled}
      onClick={() => void execute(action)}
    >
      <span className="min-w-0 truncate" title={label}>
        {label}
      </span>
    </button>
  )
  return (
    <GitToolDialog title="Git LFS" busy={running} onClose={onClose}>
      {!info ? (
        <p className="text-muted">{t('diff.loading')}</p>
      ) : !info.available ? (
        <p className="text-warning">{t('LFS 未安装')}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-muted" title={info.version}>
              {info.version}
            </span>
            {button('initialize', t('初始化 Git LFS'))}
          </div>
          <div className="flex items-center gap-2">
            <input
              aria-label={t('LFS 文件模式')}
              className={`${settingsInput} min-w-0 flex-1`}
              value={pattern}
              placeholder="*.psd"
              onChange={(event) => setPattern(event.target.value)}
              disabled={locked}
            />
            {button('track', t('跟踪 LFS 文件'), !pattern.trim())}
            {button('untrack', t('取消 LFS 跟踪'), !selected)}
          </div>
          <VirtualList
            count={info.patterns.length}
            rowHeight={32}
            maxHeight={192}
            label={t('LFS 文件模式')}
          >
            {(index) => {
              const value = info.patterns[index]
              return (
                <button
                  className={`h-8 w-full truncate rounded px-2 text-left ${value === selected ? 'bg-row-selected' : 'hover:bg-hover'}`}
                  title={value}
                  onClick={() => setSelected(value)}
                >
                  {value}
                </button>
              )
            }}
          </VirtualList>
          {info.truncated ? <p className="text-warning">{t('diff.truncated')}</p> : null}
          <Picker
            label={t('git.settings.remotes')}
            value={remote}
            options={remotes.map((id) => ({ id, label: id }))}
            onPick={setRemote}
            searchable
            hideLabel
            disabled={locked || remotes.length < 2}
            className={settingsPicker}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {button('fetch', t('获取 LFS 对象'), !remote)}
            {button('pull', t('拉取 LFS 对象'), !remote)}
            {button('push', t('推送 LFS 对象'), !remote)}
            {button('checkout', t('还原 LFS 文件'))}
            {button('prune', t('清理 LFS 缓存'), !remote)}
          </div>
        </>
      )}
    </GitToolDialog>
  )
}
