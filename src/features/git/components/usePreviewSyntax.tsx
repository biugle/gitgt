import { useState } from 'react'
import { useT } from '../i18n'
import { useSettings } from '../store/settings'
import { syntaxLanguage } from '../lib/syntax'
import { Icon } from './Icon'

// Settings only expose the button. Activation belongs to this precise preview and is never saved.
export function usePreviewSyntax(path: string | undefined, ...identity: unknown[]) {
  const visible = useSettings((s) => s.gitSyntaxHighlight) && !!path
  const supported = visible && !!syntaxLanguage(path)
  const key = supported ? JSON.stringify([path, ...identity]) : undefined
  const [active, setActive] = useState<string>()
  if (active && active !== key) setActive(undefined)
  const enabled = !!key && active === key
  const control = visible && (
    <SyntaxButton
      enabled={enabled}
      supported={supported}
      toggle={() => setActive(enabled ? undefined : key)}
    />
  )
  return { control, path: enabled ? path : undefined, reset: () => setActive(undefined) }
}

export function SyntaxButton({
  enabled,
  supported,
  toggle,
  name,
}: {
  enabled: boolean
  supported: boolean
  toggle: () => void
  name?: string
}) {
  const t = useT()
  const label = t('语法高亮')
  return (
    <button
      type="button"
      aria-label={name ? label + ' · ' + name : label}
      aria-pressed={enabled}
      disabled={!supported}
      data-tip={supported ? label : t('此文件不支持语法高亮')}
      onClick={toggle}
      className={`flex h-6 w-7 shrink-0 items-center justify-center rounded transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-40 ${enabled ? 'bg-accent/20 text-accent' : 'text-muted enabled:hover:bg-hover enabled:hover:text-fg'}`}
    >
      <Icon name="code" size={16} strokeWidth={2} />
    </button>
  )
}
