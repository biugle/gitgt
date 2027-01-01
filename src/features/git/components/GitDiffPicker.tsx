import { useState } from 'react'
import { Icon } from './Icon'
import { useT } from '../i18n'
import { Picker } from './Picker'

export type DiffView = 'unified' | 'word' | 'split' | 'flow' | 'blame'
export function useDiffLayout(mode: DiffView | 'conflict') {
  const [stacked, setStacked] = useState(false)
  if (mode !== 'split' && stacked) setStacked(false)
  return {
    direction: { stacked, toggle: () => setStacked((value) => !value) },
    patch: {
      split: mode === 'split' || mode === 'flow',
      flow: mode === 'flow',
      word: mode === 'word',
      stacked: mode === 'split' && stacked,
    },
  }
}

type ModeProps =
  | { conflict?: false; value: DiffView; onPick: (id: DiffView) => void }
  | { conflict: boolean; value: DiffView | 'conflict'; onPick: (id: DiffView | 'conflict') => void }
export function GitDiffPicker(
  props: ModeProps & { blame?: boolean; direction: ReturnType<typeof useDiffLayout>['direction'] },
) {
  const t = useT()
  const options: { id: DiffView | 'conflict'; label: string }[] = []
  if (props.conflict) options.push({ id: 'conflict', label: t('git.conflictView') })
  options.push(
    { id: 'unified', label: t('diff.unified') },
    { id: 'word', label: t('词级差异') },
    { id: 'split', label: t('diff.split') },
    { id: 'flow', label: t('流式对比') },
  )
  if (props.blame !== false) options.push({ id: 'blame', label: t('diff.blame') })
  const { stacked, toggle } = props.direction
  const label = t(stacked ? '切换为左右排列' : '切换为上下排列')
  return (
    <>
      {props.value === 'split' && (
        <button
          type="button"
          aria-label={label}
          data-tip={label}
          onClick={toggle}
          className="flex h-6 w-7 shrink-0 items-center justify-center rounded text-muted transition-colors duration-fast hover:bg-hover hover:text-fg"
        >
          <Icon
            name="arrows-vertical"
            size={16}
            strokeWidth={2}
            className={stacked ? undefined : 'rotate-90'}
          />
        </button>
      )}
      <Picker
        label={t('diff.view')}
        hideLabel
        value={props.value}
        options={options}
        onPick={(value) => {
          const selected = options.find((o) => o.id === value)
          if (!selected) return
          if (selected.id !== 'conflict') props.onPick(selected.id)
          else if (props.conflict) props.onPick('conflict')
        }}
      />
    </>
  )
}
