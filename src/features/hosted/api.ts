import { nativeCall } from '../../lib/api'
import { repositoryText, type RepositoryKey } from '../../repository-copy'
import type { Locale } from '../../shared/locale'
import type { Account, Query, Results, Repo } from './model'

export type Identity = Account & { id: string }
export type Project = Repo & { pinned?: boolean; hidden?: boolean }
export type Group = {
  id: string
  name: string
  account: string
  projects: Project[]
  pinned?: boolean
}
export type HostedState = { revision: number; accounts: Identity[]; groups: Group[] }

export function hosted<K extends keyof Results>(
  operation: K,
  query: Query,
  signal?: AbortSignal,
  secret?: string,
): Promise<Results[K]> {
  if (signal?.aborted) return Promise.reject('cancelled')
  const requestId = crypto.randomUUID()
  const cancel = () => void nativeCall('hosted_cancel', { requestId }).catch(() => {})
  signal?.addEventListener('abort', cancel, { once: true })
  const { provider, host, login, gitUsername, gitHttp, source, path } = query.account
  const repo = query.repo && {
    id: query.repo.id,
    path: query.repo.path,
    ...(operation !== 'repo' && provider === 'github' && query.repo.publicRead
      ? { publicRead: true }
      : {}),
  }
  const request = {
    ...query,
    repo,
    account: { provider, host, login, gitUsername, gitHttp, source, path },
    requestId,
    operation,
  }
  return nativeCall<Results[K]>('hosted_request', { request, secret }).finally(() =>
    signal?.removeEventListener('abort', cancel),
  )
}
export const readHosted = () => nativeCall<HostedState>('load_hosted')
export const saveHosted = (state: HostedState) => nativeCall<HostedState>('save_hosted', { state })
export const localLinks = ({ host, provider }: Account, repos: Repo[]) =>
  nativeCall<Record<string, string[]>>('hosted_local_links', {
    host,
    ...(provider === 'gitea' ? { provider } : {}),
    repos: repos.map(({ id, path }) => ({ id, path })),
  })
const messages = new Map<string, RepositoryKey>([
  ['accountLimit', '远程数量限制'],
  ['inUse', '账号使用中'],
  ['invalid', '远程参数无效'],
  ['unsupported', '平台不支持'],
  ['auth', '请重新认证'],
  ['credential', '已存凭据不可用'],
  ['denied', '远程权限不足'],
  ['missing', '远程资源不存在'],
  ['stale', '远程已变更'],
  ['busy', '操作进行中'],
  ['limited', '远程请求受限'],
  ['large', '远程内容过大'],
  ['cancelled', '已取消远程'],
  ['network', '远程网络错误'],
  ['unknown', '远程结果未知'],
  ['archive', '远程导出失败'],
])
export function hostedError(error: unknown, locale: Locale): string {
  return repositoryText(locale, messages.get(String(error)) ?? '操作失败')
}
