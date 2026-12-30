import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GitComparison, GitCompareTarget } from '../lib/gitComparison'
import { useT } from '../i18n'
import type { MenuItem } from './ContextMenu'
import type { BranchMenuTarget } from './branchContextMenu'

const Dialog = lazy(() => import('./GitComparisonDialog'))

export function useGitComparison(root: string) {
  const t = useT()
  const sequence = useRef(0)
  const [current, setCurrent] = useState<{ root: string; pair: GitComparison; id: number } | null>(
    null,
  )
  useEffect(() => {
    setCurrent((active) => (active?.root === root ? active : null))
  }, [root])
  // An entry point can replace an open dialog. Its picker, page and pending
  // reads belong to the previous comparison, even within the same worktree.
  const open = (from: GitCompareTarget, to: GitCompareTarget) =>
    setCurrent({ root, pair: { from, to }, id: ++sequence.current })
  const item = (from: GitCompareTarget, to: GitCompareTarget = { kind: 'worktree' }): MenuItem => ({
    label: t('打开版本对比'),
    onClick: () => open(from, to),
  })
  const branchItem = (branch: BranchMenuTarget, base?: string, head?: string): MenuItem => {
    const from: GitCompareTarget = { kind: branch.kind, name: branch.name }
    if (!head || branch.current || (branch.kind === 'local' && branch.name === base))
      return item(from)
    return item(from, base ? { kind: 'local', name: base } : { kind: 'commit', name: head })
  }
  const dialog =
    current?.root === root
      ? createPortal(
          <Suspense fallback={null}>
            <Dialog
              key={current.id}
              root={root}
              initial={current.pair}
              onClose={() => setCurrent((active) => (active === current ? null : active))}
            />
          </Suspense>,
          document.body,
        )
      : null
  return { open, item, branchItem, dialog }
}
