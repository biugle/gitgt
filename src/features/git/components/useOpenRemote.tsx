import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n'
import { api } from '../lib/ipc'
import { reportGitError } from '../lib/gitErrors'
import { useGitRead } from '../lib/useGitRead'
import { useWorkspace } from '../store/workspace'
import { ContextMenu } from './ContextMenu'

/** Navigation only. Query names on demand and let Git resolve just the chosen fetch URL. */
export function useOpenRemote(root: string) {
  const t = useT()
  const active = useWorkspace((state) => state.activeRootId === root)
  const [target, setTarget] = useState<{ root: string; anchor: HTMLElement } | null>(null)
  const toggle = useCallback(
    (anchor: HTMLElement) => {
      setTarget((current) => (current ? null : { root, anchor }))
    },
    [root],
  )
  const request = useMemo(
    () => (active && target?.root === root ? (id: string) => api.gitRemotes(root, id, true) : null),
    [active, root, target],
  )
  const result = useGitRead(request)
  const open = useCallback(
    (name: string) => {
      void api.gitOpenRemote(root, name).catch((error) => reportGitError(error, root))
    },
    [root],
  )
  useEffect(() => {
    if (!target) return
    if (!request || !target.anchor.isConnected) {
      setTarget(null)
      return
    }
    if (!result) {
      const cancel = () => setTarget(null)
      const outside = (event: PointerEvent) => {
        if (!target.anchor.contains(event.target as Node)) cancel()
      }
      const escape = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.isComposing) cancel()
      }
      window.addEventListener('pointerdown', outside, true)
      window.addEventListener('keydown', escape)
      return () => {
        window.removeEventListener('pointerdown', outside, true)
        window.removeEventListener('keydown', escape)
      }
    }
    if (result.data && result.data.length > 1) return
    setTarget(null)
    const name = result.data?.[0]?.name
    if (name) open(name)
    else reportGitError(result.error || { code: 'git.noRemote' }, root)
  }, [target, request, result, root, open])
  const choices = result?.data
  const menu =
    target && choices && choices.length > 1 ? (
      <ContextMenu
        anchor={target.anchor}
        x={target.anchor.getBoundingClientRect().left}
        y={target.anchor.getBoundingClientRect().bottom + 4}
        maxHeight={300}
        minWidth={190}
        searchLabel={choices.length > 10 ? t('git.openRemote') : undefined}
        pageSize={50}
        focusFirstOnOpen={choices.length <= 10}
        items={choices.map(({ name }) => ({ label: name, onClick: () => open(name) }))}
        onClose={() => {
          setTarget(null)
          target.anchor.focus({ preventScroll: true })
        }}
      />
    ) : null
  return { toggle, menu, loading: Boolean(request && !result) }
}
