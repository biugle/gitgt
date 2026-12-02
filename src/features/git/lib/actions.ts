import { api } from './ipc'
import { branchMutation } from '../store/git'
export const createBranch = (root: string, name: string, checkout = true) =>
  branchMutation(root, 'branch', () => api.gitBranchCreate(root, name, checkout), checkout)
export const openRemoteRepository = (root: string, name?: string) => api.gitOpenRemote(root, name)
