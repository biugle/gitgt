import type { MenuItem } from './ContextMenu'

export type BranchMenuTarget = {
  name: string
  kind: 'local' | 'remote'
  current?: boolean
  upstream?: string
}

export type BranchMenuLabels = {
  jump: string
  checkout: string
  checkoutAs: string
  copy: string
  rename: string
  upstream: string
  merge: string
  rebase: string
  fetch: string
  pull?: string
  delete: string
}

/** Keep single-branch menus consistent; bulk cleanup stays with section-level controls. */
export function branchContextMenuItems<T extends BranchMenuTarget>({
  branch,
  busy,
  labels,
  onJump,
  onCheckout,
  onCheckoutAs,
  onCopy,
  onRename,
  onUpstream,
  onMerge,
  onRebase,
  onFetch,
  onPull,
  showFetch = true,
  showPull = false,
  canDelete,
  onDelete,
  comparison,
  aiCompare,
  aiAttach,
}: {
  branch: T
  busy: boolean
  labels: BranchMenuLabels
  onJump: (branch: T) => void
  onCheckout: (branch: T) => void
  onCheckoutAs: (branch: T) => void
  onCopy: (branch: T) => void
  onRename: (branch: T) => void
  onUpstream: (branch: T) => void
  onMerge: (branch: T) => void
  onRebase: (branch: T) => void
  onFetch: (branch: T) => void
  onPull?: (branch: T) => void
  showFetch?: boolean
  showPull?: boolean
  canDelete?: (branch: T) => boolean
  onDelete: (branch: T) => void
  comparison?: MenuItem
  aiCompare?: { label: string; onClick: (branch: T) => void }
  aiAttach?: { label: string; onClick: (branch: T) => void }
}): MenuItem[] {
  const current = Boolean(branch.current)
  return [
    ...(aiCompare && !current
      ? [
          {
            label: aiCompare.label,
            tone: 'ai' as const,
            icon: 'sparkle' as const,
            onClick: () => aiCompare.onClick(branch),
          },
        ]
      : []),
    ...(aiAttach && !current
      ? [
          {
            label: aiAttach.label,
            tone: 'ai' as const,
            icon: 'sparkle' as const,
            onClick: () => aiAttach.onClick(branch),
          },
        ]
      : []),
    { label: labels.jump, onClick: () => onJump(branch) },
    ...(showPull && branch.kind === 'local'
      ? [
          {
            label: labels.pull ?? labels.fetch,
            tone: 'accent' as const,
            disabled: busy || !branch.upstream,
            onClick: () => onPull?.(branch),
          },
        ]
      : []),
    {
      label: labels.checkout,
      disabled: busy || current,
      onClick: () => onCheckout(branch),
    },
    {
      label: labels.checkoutAs,
      disabled: busy,
      onClick: () => onCheckoutAs(branch),
    },
    { label: labels.copy, onClick: () => onCopy(branch) },
    ...(comparison ? [comparison] : []),
    { type: 'separator' },
    {
      label: labels.rename,
      disabled: busy,
      onClick: () => onRename(branch),
    },
    ...(branch.kind === 'local'
      ? [{ label: labels.upstream, disabled: busy, onClick: () => onUpstream(branch) }]
      : []),
    {
      label: labels.merge,
      tone: 'accent',
      disabled: busy || current,
      onClick: () => onMerge(branch),
    },
    {
      label: labels.rebase,
      tone: 'accent',
      disabled: busy || current,
      onClick: () => onRebase(branch),
    },
    ...(showFetch && branch.kind === 'remote'
      ? [
          {
            label: labels.fetch,
            disabled: busy,
            onClick: () => onFetch(branch),
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: labels.delete,
      danger: true,
      disabled: busy || current || Boolean(canDelete && !canDelete(branch)),
      onClick: () => onDelete(branch),
    },
  ]
}
