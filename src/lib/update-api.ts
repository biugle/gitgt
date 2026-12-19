import { nativeCall } from './api'
import type { UpdateActionDecision, UpdateCoordinatorSnapshot, UpdateStatus } from './api'

export const updateApi = {
  claimOwner: (): Promise<UpdateCoordinatorSnapshot> => nativeCall('shell_update_claim'),
  releaseOwner: (): Promise<void> => nativeCall('shell_update_release'),
  publish: (status: UpdateStatus): Promise<void> => nativeCall('shell_update_publish', { status }),
  routeAction: (
    action: 'automatic-check' | 'check' | 'download' | 'install',
  ): Promise<UpdateActionDecision> => nativeCall('shell_update_route_action', { action }),
  beginInstall: (requestId: string): Promise<string[]> =>
    nativeCall('shell_update_begin_install', { requestId }),
  acknowledgeInstall: (requestId: string, ready: boolean): Promise<void> =>
    nativeCall('shell_update_install_ready', { requestId, ready }),
  confirmInstall: (requestId: string): Promise<void> =>
    nativeCall('shell_update_confirm_install', { requestId }),
  cancelInstall: (requestId: string): Promise<void> =>
    nativeCall('shell_update_cancel_install', { requestId }),
  failInstall: (requestId: string): Promise<void> =>
    nativeCall('shell_update_fail_install', { requestId }),
}
