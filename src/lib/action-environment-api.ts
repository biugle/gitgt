import { nativeCall } from './api'
import type {
  PortableAction,
  PortableActionEnvironmentRevisions,
  PortableActionEnvironments,
} from './config-transfer'

const pendingImports = new WeakMap<
  object,
  { transfer: PortableActionEnvironments; revisions: PortableActionEnvironmentRevisions }
>()

export const exportActions = (): Promise<{
  revision: string
  actions: PortableAction[]
  showOutput: boolean
}> => nativeCall('git_actions')

export const importActions = (
  actions: PortableAction[],
  showOutput: boolean,
  revision: string,
): Promise<{ revision: string }> =>
  nativeCall('git_save_actions', { actions, showOutput, revision })

export const exportActionEnvironments = (): Promise<PortableActionEnvironments> =>
  nativeCall('git_action_environments_export')

const actionEnvironmentRevisions = (
  projectKeys: string[],
): Promise<PortableActionEnvironmentRevisions> =>
  nativeCall('git_action_environment_revisions', { projectKeys })

const importActionEnvironments = (
  transfer: PortableActionEnvironments,
  revisions: PortableActionEnvironmentRevisions,
): Promise<PortableActionEnvironmentRevisions> =>
  nativeCall('git_import_action_environments', { transfer, revisions })

export async function stageActionEnvironmentImport(
  document: unknown,
  transfer: PortableActionEnvironments | undefined,
  native: boolean,
): Promise<void> {
  if (!document || typeof document !== 'object') return
  pendingImports.delete(document)
  if (!transfer || !native) return
  const revisions = await actionEnvironmentRevisions(
    transfer.projects.map((project) => project.projectKey),
  )
  pendingImports.set(document, { transfer, revisions })
}

export async function applyStagedActionEnvironmentImport(
  document: unknown,
  shouldApply: boolean,
): Promise<void> {
  if (!document || typeof document !== 'object') return
  const staged = pendingImports.get(document)
  if (!staged) return
  // A failed write must retry with the same revisions. Retire only the applied preview.
  if (shouldApply) await importActionEnvironments(staged.transfer, staged.revisions)
  if (pendingImports.get(document) === staged) pendingImports.delete(document)
}
