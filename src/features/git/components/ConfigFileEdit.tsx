import type { MouseEvent } from 'react'
import { useT } from '../i18n'
import { api } from '../lib/ipc'
import { useSettings } from '../store/settings'
import { useTabs } from '../store/tabs'
import { reportGitError } from '../lib/gitErrors'
import { settingsButton } from './SettingsControls'
import { Icon } from './Icon'

type ConfigTarget =
  | { scope: 'ssh' }
  | {
      scope: Parameters<typeof api.gitPrepareConfig>[1]
      run: (operation: () => Promise<unknown>) => Promise<boolean>
      onClose?: () => void
    }

/** One action per file. SSH has only an effective path, never a system-edit button. */
export function ConfigFileEdit(
  props: ConfigTarget & {
    root: string | null
    name: string
    disabled: boolean
    onSaved: () => void
  },
) {
  const enabled = useSettings((s) => s.builtinTextEditor)
  const t = useT()
  const { root, disabled, name } = props
  if (!enabled) {
    if (props.scope === 'ssh') return name
    const edit = () =>
      void props.run(async () => {
        const path = await api.gitPrepareConfig(root, props.scope)
        await useTabs.getState().openExternalFile(path)
        props.onClose?.()
      })
    return (
      <button type="button" className={settingsButton} disabled={disabled} onClick={edit}>
        <span className="min-w-0 truncate" title={t('common.edit')}>
          {t('common.edit')}
        </span>
      </button>
    )
  }
  const title = t('查看文件')
  const open = ({ currentTarget }: MouseEvent<HTMLButtonElement>) =>
    void import('../../editor/config-entry')
      .then(({ editConfigFile }) => {
        if (
          currentTarget.isConnected &&
          !currentTarget.disabled &&
          useSettings.getState().builtinTextEditor
        )
          return editConfigFile(props.scope, root, props.onSaved)
      })
      .catch((error) => reportGitError(error, root ?? '', title))
  const path = props.scope === 'ssh' || props.scope === 'global-ignore'
  const label = title + ' ' + name
  return (
    <button
      type="button"
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded text-left align-middle text-accent hover:underline disabled:cursor-not-allowed disabled:opacity-50"
      disabled={disabled}
      aria-label={label}
      data-tip={label}
      onClick={open}
    >
      <Icon name="eye" size={15} className="shrink-0" />
      <span
        dir={path ? 'ltr' : undefined}
        className={props.scope === 'ssh' ? 'min-w-0 break-all' : 'min-w-0 truncate'}
      >
        {name}
      </span>
    </button>
  )
}
