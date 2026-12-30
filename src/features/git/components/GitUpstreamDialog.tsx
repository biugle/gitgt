import { useCallback, useState } from 'react'
import { useT } from '../i18n'
import { api, type GitBranch, type GitUpstream } from '../lib/ipc'
import { useGitRead } from '../lib/useGitRead'
import { branchMutation, useGit } from '../store/git'
import { useUi } from '../store/ui'
import { GitToolDialog } from './GitToolDialog'
import { Picker } from './Picker'
import { Row, settingsButton, settingsPicker } from './SettingsControls'

export default function GitUpstreamDialog({
  root,
  branch,
  onClose,
  onChanged,
}: {
  root: string
  branch: GitBranch
  onClose: () => void
  onChanged?: () => void
}) {
  const t = useT()
  const busy = useGit((state) => !!state.busy)
  const [revision, setRevision] = useState(0)
  const [selection, select] = useState<GitUpstream | null>(null)
  const read = useCallback(
    (id: string) => api.gitUpstreamPreview(root, branch.name, branch.sha, id),
    [root, branch.name, branch.sha, revision],
  )
  const result = useGitRead(read)
  const data = result?.data
  const current = data?.current
  const tracking = current
    ? [current.remote, current.branch].filter(Boolean).join('/')
    : t('未设置上游')
  const remotes = Object.keys(data?.choices ?? {})
  const remote =
    selection?.remote ??
    (current && remotes.includes(current.remote)
      ? current.remote
      : remotes.length === 1
        ? remotes[0]
        : '')
  const branches = remote && data ? data.choices[remote] : []
  const suggested = current?.remote === remote ? current.branch : branch.name
  const name = selection?.branch ?? (branches.includes(suggested) ? suggested : '')
  const changed = name && (remote !== current?.remote || name !== current?.branch)
  const apply = async (target: GitUpstream | null) => {
    if (!data || busy) return
    if (
      !target &&
      !(await useUi.getState().confirm({
        title: t('解除跟踪'),
        message: t('解除上游确认', { branch: branch.name, upstream: tracking }),
        confirmText: t('解除跟踪'),
      }))
    )
      return
    const ok = await branchMutation(
      root,
      'upstream',
      () => api.gitSetUpstream(root, branch.name, data.snapshot, target),
      true,
    )
    if (ok) {
      onChanged?.()
      onClose()
    } else {
      select(null)
      setRevision((value) => value + 1)
    }
  }
  return (
    <GitToolDialog
      title={t('git.repo.trackBranch', { branch: branch.name })}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          {current && (
            <button
              className={`${settingsButton} mr-auto text-danger`}
              disabled={busy}
              onClick={() => void apply(null)}
            >
              {t('解除跟踪')}
            </button>
          )}
          <button
            className={`${settingsButton} git-button-primary`}
            disabled={busy || !changed}
            onClick={() => void apply({ remote, branch: name })}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      {!data ? (
        <p role="status" className={result?.error ? 'text-danger' : 'text-muted'}>
          {result?.error ?? t('diff.loading')}
        </p>
      ) : (
        <div>
          <Row label={t('当前上游')}>
            <span
              className="max-w-[min(48vw,320px)] cursor-text truncate select-text font-mono"
              title={tracking}
            >
              {tracking}
            </span>
          </Row>
          {remotes.length > 1 && (
            <Row label={t('git.settings.remotes')}>
              <Picker
                label={t('git.settings.remotes')}
                hideLabel
                searchable
                selectedFirst
                className={`${settingsPicker} w-[min(48vw,320px)]`}
                maxMenuWidth={440}
                disabled={busy}
                value={remote}
                valueLabel={remote || t('选择远端')}
                options={() => remotes.map((id) => ({ id, label: id }))}
                onPick={(remote) =>
                  select({
                    remote,
                    branch: data.choices[remote].includes(branch.name) ? branch.name : '',
                  })
                }
              />
            </Row>
          )}
          {remotes.length ? (
            <Row
              label={
                remotes.length === 1
                  ? `${t('git.repo.remoteBranch')} · ${remote}`
                  : t('git.repo.remoteBranch')
              }
            >
              <Picker
                label={t('git.repo.remoteBranch')}
                hideLabel
                searchable
                selectedFirst
                className={`${settingsPicker} w-[min(48vw,320px)]`}
                maxMenuWidth={440}
                disabled={busy || !branches.length}
                value={name}
                valueLabel={name || t('选择上游分支')}
                options={() => branches.map((id) => ({ id, label: id }))}
                onPick={(branch) => select({ remote, branch })}
              />
            </Row>
          ) : (
            <p className="px-4 pt-3 text-muted">{t('没有可跟踪分支')}</p>
          )}
        </div>
      )}
    </GitToolDialog>
  )
}
