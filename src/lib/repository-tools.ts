import { nativeCall } from './api'

/** Explicit tools for an already-open, natively authorized repository. */
export const openRepositoryDirectory = (root: string): Promise<void> =>
  nativeCall('project_open_directory', { root })
export const openRepositoryTerminal = (root: string): Promise<void> =>
  nativeCall('git_open_terminal', { root })
