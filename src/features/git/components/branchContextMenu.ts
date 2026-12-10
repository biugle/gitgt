import type { MenuItem } from './ContextMenu'

export type BranchMenuTarget = {
  name: string
  kind: 'local' | 'remote'
  current?: boolean
}

export type BranchMenuLabels = {
  jump: string
  checkout: string
  checkoutAs: string
  copy: string
  rename: string
  merge: string
  rebase: string
  fetch: string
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
  onMerge,
  onRebase,
  onFetch,
  canDelete,
  onDelete,
}: {
  branch: T
  busy: boolean
  labels: BranchMenuLabels
  onJump: (branch: T) => void
  onCheckout: (branch: T) => void
  onCheckoutAs: (branch: T) => void
  onCopy: (branch: T) => void
  onRename: (branch: T) => void
  onMerge: (branch: T) => void
  onRebase: (branch: T) => void
  onFetch: (branch: T) => void
  canDelete?: (branch: T) => boolean
  onDelete: (branch: T) => void
}): MenuItem[] {
  const current = Boolean(branch.current)
  return [
    { label: labels.jump, onClick: () => onJump(branch) },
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
    { type: 'separator' },
    {
      label: labels.rename,
      disabled: busy,
      onClick: () => onRename(branch),
    },
    {
      label: labels.merge,
      disabled: busy || current,
      onClick: () => onMerge(branch),
    },
    {
      label: labels.rebase,
      disabled: busy || current,
      onClick: () => onRebase(branch),
    },
    {
      label: labels.fetch,
      disabled: busy || branch.kind !== 'remote',
      onClick: () => onFetch(branch),
    },
    { type: 'separator' },
    {
      label: labels.delete,
      danger: true,
      disabled: busy || current || Boolean(canDelete && !canDelete(branch)),
      onClick: () => onDelete(branch),
    },
  ]
}
