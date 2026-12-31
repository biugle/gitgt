import { hosted, readHosted, saveHosted, type Identity } from '../../hosted/api'
import { sameLogin, type SshAccount } from '../../hosted/accounts'
import type { Account } from '../../hosted/model'

export const tokenAccount = ({ provider, host, login }: SshAccount): Account => ({
  provider,
  host,
  login,
  source: 'keychain',
})

// Platform tokens are verified against the expected SSH login by the native
// service. Do not send them to a Git helper or replace SSH transport settings.
export async function saveToken(account: Account, token: string, signal: AbortSignal) {
  const state = await readHosted()
  const target = tokenAccount(account)
  if (state.accounts.length >= 32 && !state.accounts.some((a) => sameLogin(a, target)))
    throw 'accountLimit'
  const verified = await hosted('connect', { account: target }, signal, token)
  // Helper usernames can be aliases. Only the provider can bind a group to a login.
  const existing = state.accounts.find((a) => sameLogin(a, verified))
  if (existing?.source === 'keychain') return existing
  const entry = { ...verified, id: existing?.id ?? crypto.randomUUID() }
  await saveHosted({
    ...state,
    accounts: [...state.accounts.filter((a) => a.id !== entry.id), entry],
  })
  return entry
}
export async function removeToken(item: Identity) {
  if (item.source !== 'keychain') throw 'stale'
  // Check the binding and remove its reference together in the native write.
  await hosted('disconnect', { account: tokenAccount(item), accountId: item.id })
}
