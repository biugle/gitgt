import type { AiScope } from './api'

/**
 * Keeps context chips visually distinct without coupling their colors to a
 * particular surface. The CSS maps these semantic tones to the active theme.
 */
export type AiAttachmentTone = 'commit' | 'file' | 'branch' | 'conflict' | 'action' | 'selection'

export function aiAttachmentTone(scope: Pick<AiScope, 'kind' | 'items'>): AiAttachmentTone {
  if (scope.kind === 'commit') return 'commit'
  if (scope.kind === 'staged' || scope.kind === 'changes') return 'file'
  if (scope.kind === 'branch') return 'branch'
  if (scope.kind === 'conflict' || scope.kind === 'error') return 'conflict'
  if (scope.kind === 'action') return 'action'
  if (scope.kind !== 'selection') return 'selection'

  const nested = scope.items?.map((item) => aiAttachmentTone(item)) ?? []
  if (nested.length > 0 && nested.every((tone) => tone === 'commit')) return 'commit'
  if (nested.length > 0 && nested.every((tone) => tone === 'file')) return 'file'
  return 'selection'
}
