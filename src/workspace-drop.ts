import type { Repository, Workspace } from './lib/workspace'

type Bounds = Pick<DOMRect, 'left' | 'width'>
function afterTarget(
  items: { id: string }[],
  id: string,
  target: string,
  clientX: number,
  bounds: Bounds,
) {
  return bounds.width > 0
    ? clientX >= bounds.left + bounds.width / 2
    : items.findIndex((item) => item.id === id) < items.findIndex((item) => item.id === target)
}

export function droppedGroups(
  groups: Workspace['groups'],
  id: string,
  target: string,
  clientX: number,
  bounds: Bounds,
) {
  const item = groups.find((group) => group.id === id)
  if (!item || id === target || !groups.some((group) => group.id === target)) return null
  const next = groups.filter((group) => group.id !== id)
  next.splice(
    next.findIndex((group) => group.id === target) +
      (afterTarget(groups, id, target, clientX, bounds) ? 1 : 0),
    0,
    item,
  )
  return next
}

export function droppedTab(
  tabs: Repository[],
  id: string,
  targetId: string,
  clientX: number,
  bounds: Bounds,
) {
  const target = tabs.find((tab) => tab.id === targetId)
  const source = tabs.find((tab) => tab.id === id)
  if (
    !target ||
    !source ||
    id === targetId ||
    source.groupId !== target.groupId ||
    Boolean(source.pinned) !== Boolean(target.pinned)
  )
    return null
  const siblings = tabs.filter(
    (tab) =>
      tab.id !== id &&
      tab.groupId === target.groupId &&
      Boolean(tab.pinned) === Boolean(target.pinned),
  )
  const beforeId = afterTarget(tabs, id, targetId, clientX, bounds)
    ? siblings[siblings.indexOf(target) + 1]?.id
    : targetId
  return { beforeId }
}
