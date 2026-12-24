import { nativeCall } from './api'
/** Reveal only the application's own preferences directory; accepts no filesystem path. */
export const revealPreferences = (): Promise<void> => nativeCall('reveal_preferences')

/** Open the configured public project repository, including its display placeholder. */
export type RepositoryDestination = 'project' | 'issues' | 'aora'
export const openRepository = (destination: RepositoryDestination): Promise<void> =>
  nativeCall('open_repository', { destination })
