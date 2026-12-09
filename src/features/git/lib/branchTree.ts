import type { GitBranch } from './ipc'

export type BranchSidebarRow =
  | { kind: 'group'; label: string; path: string; depth: number }
  | { kind: 'branch'; branch: GitBranch; label: string; depth: number }

type BranchNode = {
  name: string
  path: string
  children: Map<string, BranchNode>
  branch?: GitBranch
}

/** Build a visible local-branch tree while keeping flat mode and source order unchanged. */
export function branchSidebarRows(
  branches: GitBranch[],
  grouped: boolean,
  collapsedPaths: ReadonlySet<string> = new Set(),
): BranchSidebarRow[] {
  if (!grouped)
    return branches.map((branch) => ({ kind: 'branch', branch, label: branch.name, depth: 0 }))

  const root: BranchNode = { name: '', path: '', children: new Map() }
  for (const branch of branches) {
    const parts = branch.name.split('/').filter(Boolean)
    if (parts.length < 2) {
      const name = parts[0] ?? branch.name
      root.children.set(name, { name, path: name, children: new Map(), branch })
      continue
    }
    let parent = root
    for (const [index, name] of parts.entries()) {
      const path = parent.path ? `${parent.path}/${name}` : name
      let child = parent.children.get(name)
      if (!child) {
        child = { name, path, children: new Map() }
        parent.children.set(name, child)
      }
      if (index === parts.length - 1) child.branch = branch
      parent = child
    }
  }

  const rows: BranchSidebarRow[] = []
  const visit = (node: BranchNode, depth: number) => {
    for (const child of node.children.values()) {
      if (child.children.size) {
        rows.push({ kind: 'group', label: child.name, path: child.path, depth })
        if (!collapsedPaths.has(child.path)) visit(child, depth + 1)
      }
      if (child.branch)
        rows.push({ kind: 'branch', branch: child.branch, label: child.name, depth })
    }
  }
  visit(root, 0)
  return rows
}
