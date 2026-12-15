import { useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitFlowConfig, type GitFlowInfo, type GitFlowKind } from '../lib/ipc'
import { branchMutation, useGit } from '../store/git'
import { useUi } from '../store/ui'
import { reportGitError } from '../lib/gitErrors'
import { useT } from '../i18n'
import { GitToolDialog } from './GitToolDialog'
import { Picker } from './Picker'
import { Checkbox } from './Checkbox'
import { SettingsChoices, settingsButton, settingsInput, settingsPicker } from './SettingsControls'

export default function GitFlowDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy)),
    request = useRef(''),
    alive = useRef(true)
  const [info, setInfo] = useState<GitFlowInfo | null>(null),
    [config, setConfig] = useState<GitFlowConfig | null>(null),
    [kind, setKind] = useState<GitFlowKind>('feature'),
    [tab, setTab] = useState<'start' | 'finish'>('start'),
    [name, setName] = useState(''),
    [branch, setBranch] = useState(''),
    [tag, setTag] = useState(''),
    [tagEnabled, setTagEnabled] = useState(true),
    [remove, setRemove] = useState(true),
    [running, setRunning] = useState(false)
  const locked = busy || running || !info
  const scan = async () => {
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const id = `flow:${crypto.randomUUID()}`
    request.current = id
    try {
      const value = await api.gitFlowInfo(root, id)
      if (request.current !== id) return
      setInfo(value)
      setConfig(value.config)
      setBranch(value.current)
      if (value.pending) {
        setKind(value.pending.kind)
        setTab('finish')
        setBranch(value.pending.branch)
        setTag(value.pending.tag ?? '')
        setTagEnabled(Boolean(value.pending.tag))
        setRemove(value.pending.deleteBranch)
      }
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
    return () => {
      alive.current = false
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [root])
  const execute = async (action: 'initialize' | 'start' | 'finish' | 'clear') => {
    if (locked || !config) return
    const target = action === 'start' ? `${config[kind]}${name}` : branch
    if (
      !(await useUi.getState().confirm({
        title: t(
          action === 'initialize'
            ? '初始化 Git-flow'
            : action === 'clear'
              ? '清除待完成流程'
              : action === 'start'
                ? '开始 Git-flow'
                : '完成 Git-flow',
        ),
        message:
          action === 'initialize'
            ? t('Git-flow 初始化确认', {
                production: config.production,
                development: config.development,
              })
            : action === 'clear'
              ? t('Git-flow 清除确认')
              : action === 'finish'
                ? t('Git-flow 完成确认', { branch: target })
                : target,
        danger: action === 'clear',
      }))
    )
      return
    setRunning(true)
    try {
      await branchMutation(
        root,
        'git-flow',
        () =>
          action === 'initialize'
            ? api.gitFlowInitialize(root, config)
            : action === 'start'
              ? api.gitFlowStart(root, kind, name)
              : action === 'clear'
                ? api.gitFlowClearPlan(root)
                : api.gitFlowFinish(
                    root,
                    branch,
                    kind,
                    kind !== 'feature' && tagEnabled && tag.trim() ? tag.trim() : null,
                    remove,
                  ),
        true,
      )
      if (alive.current) await scan()
    } finally {
      if (alive.current) setRunning(false)
    }
  }
  const row = (label: string, control: React.ReactNode) => (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-4">
      <span className="git-label-two min-w-0" title={label}>
        {label}
      </span>
      {control}
    </div>
  )
  return (
    <GitToolDialog
      title={t('Git-flow 向导')}
      busy={running}
      onClose={onClose}
      footer={
        <>
          {info?.pending ? (
            <button
              disabled={locked}
              className={settingsButton}
              onClick={() => void execute('clear')}
            >
              <span className="min-w-0 truncate" title={t('清除待完成流程')}>
                {t('清除待完成流程')}
              </span>
            </button>
          ) : null}
          <button
            disabled={
              locked ||
              (info?.configured &&
                !info.pending &&
                (tab === 'start'
                  ? !name.trim()
                  : !branch || (kind !== 'feature' && tagEnabled && !tag.trim())))
            }
            className={settingsButton}
            onClick={() => void execute(!info?.configured ? 'initialize' : tab)}
          >
            <span
              className="min-w-0 truncate"
              title={t(
                !info?.configured
                  ? '初始化 Git-flow'
                  : tab === 'start'
                    ? '开始 Git-flow'
                    : info.pending
                      ? '继续 Git-flow'
                      : '完成 Git-flow',
              )}
            >
              {t(
                !info?.configured
                  ? '初始化 Git-flow'
                  : tab === 'start'
                    ? '开始 Git-flow'
                    : info.pending
                      ? '继续 Git-flow'
                      : '完成 Git-flow',
              )}
            </span>
          </button>
        </>
      }
    >
      {!info || !config ? (
        <p className="text-muted">{t('diff.loading')}</p>
      ) : !info.configured ? (
        <>
          {row(
            t('生产分支'),
            <Picker
              label={t('生产分支')}
              value={config.production}
              selectedFirst
              options={info.branches.map((id) => ({ id, label: id }))}
              onPick={(production) => setConfig({ ...config, production })}
              searchable
              hideLabel
              className={settingsPicker}
              disabled={locked}
            />,
          )}
          {row(
            t('开发分支'),
            <input
              aria-label={t('开发分支')}
              className={settingsInput}
              value={config.development}
              onChange={(event) => setConfig({ ...config, development: event.target.value })}
              disabled={locked}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />,
          )}
          {(['feature', 'release', 'hotfix'] as const).map((value) =>
            row(
              t(`Git-flow ${value} 前缀`),
              <input
                key={value}
                aria-label={t(`Git-flow ${value} 前缀`)}
                className={settingsInput}
                value={config[value]}
                onChange={(event) => setConfig({ ...config, [value]: event.target.value })}
                disabled={locked}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />,
            ),
          )}
        </>
      ) : (
        <>
          {!info.pending ? (
            <SettingsChoices
              label={t('Git-flow 向导')}
              value={tab}
              options={[
                { value: 'start', label: t('开始 Git-flow') },
                { value: 'finish', label: t('完成 Git-flow') },
              ]}
              onChange={setTab}
            />
          ) : (
            <p className="text-warning" title={info.pending.branch}>
              {t('Git-flow 待完成', { branch: info.pending.branch })}
            </p>
          )}
          {row(
            t('流程类型'),
            <Picker
              label={t('流程类型')}
              value={kind}
              options={(['feature', 'release', 'hotfix'] as const).map((id) => ({
                id,
                label: t(`Git-flow ${id}`),
              }))}
              onPick={(value) => {
                setKind(value as GitFlowKind)
                setBranch('')
              }}
              disabled={locked || Boolean(info.pending)}
              hideLabel
              className={settingsPicker}
            />,
          )}
          {tab === 'start'
            ? row(
                t('分支名称'),
                <input
                  aria-label={t('分支名称')}
                  className={settingsInput}
                  placeholder={config[kind]}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={locked}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />,
              )
            : row(
                t('分支名称'),
                <Picker
                  label={t('分支名称')}
                  value={branch}
                  selectedFirst
                  options={info.branches
                    .filter((value) => value.startsWith(config[kind]))
                    .map((id) => ({ id, label: id }))}
                  onPick={setBranch}
                  disabled={locked || Boolean(info.pending)}
                  searchable
                  hideLabel
                  className={settingsPicker}
                />,
              )}
          {tab === 'finish' ? (
            <>
              <Checkbox
                label={t('完成后删除分支')}
                checked={remove}
                onChange={setRemove}
                disabled={locked || Boolean(info.pending)}
              />
              {kind !== 'feature' ? (
                <>
                  <Checkbox
                    label={t('创建发布标签')}
                    checked={tagEnabled}
                    onChange={setTagEnabled}
                    disabled={locked || Boolean(info.pending)}
                  />
                  {tagEnabled
                    ? row(
                        t('git.graph.tagName'),
                        <input
                          className={settingsInput}
                          aria-label={t('git.graph.tagName')}
                          value={tag}
                          onChange={(event) => setTag(event.target.value)}
                          disabled={locked || Boolean(info.pending)}
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                        />,
                      )
                    : null}
                </>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </GitToolDialog>
  )
}
