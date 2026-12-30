import { useState } from 'react'
import { useT } from '../i18n'
import { Icon } from './Icon'

/** One transient preference per preview surface. Non-text views use the original patch. */
export function useGitWhitespace(available = true, editable = false) {
  const t = useT()
  const [ignore, setIgnore] = useState(false)
  const enabled = available && ignore
  const label = t('忽略空白差异')
  const tip = enabled ? t(editable ? '显示全部差异并恢复按行操作' : '显示全部差异') : label
  const control = available ? (
    <button
      type="button"
      aria-label={label}
      aria-pressed={enabled}
      data-tip={tip}
      className={`flex h-6 w-7 shrink-0 items-center justify-center rounded transition-colors duration-fast ${enabled ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-hover hover:text-fg'}`}
      onClick={() => setIgnore((value) => !value)}
    >
      <Icon name="space" size={16} strokeWidth={2} />
    </button>
  ) : null
  return { enabled, control, showAll: enabled ? () => setIgnore(false) : undefined }
}
export type GitWhitespace = ReturnType<typeof useGitWhitespace>
