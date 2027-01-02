import { ConfigFileEdit } from './ConfigFileEdit'
import { SettingsSave } from './GitSettingsSave'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { api, errorCode, errorText, type GitAuthentication, type GitSshInfo } from '../lib/ipc'
import {
  gitAccounts,
  platforms,
  newPlatformAccount,
  platformHost,
  hosts,
  helperSuffix,
  sameGitAccount,
  discoverSshAccounts,
  sameLogin,
  uniqueAccounts,
  type SshAccount,
} from '../../hosted/accounts'
import { tokenAccount, saveToken, removeToken } from '../lib/platformCredentials'
import type { Account, TokenEntry } from '../../hosted/model'
import { hosted, hostedError, readHosted, type Identity } from '../../hosted/api'
import { sanitizeGitText } from '../../../lib/redact'
import { repositoryText } from '../../../repository-copy'
import { currentLocale, useT } from '../i18n'
import { useUi } from '../store/ui'
import { useGit, waitForIndexQueue } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import {
  Card,
  Row,
  SettingsChoices,
  settingsButton,
  settingsInput as input,
  settingsPicker,
} from './SettingsControls'

import { Picker } from './Picker'
import { Icon } from './Icon'
import { GitSshSettings } from './GitSshSettings'
export type AuthenticationTarget = { account?: Account; onLinked: (id: string) => void }

// A saved token is for inspection only. Keep it out of editable drafts and
// never send a displayed value back through Test or Save.
function useCredentialPreview(
  active: boolean,
  saved: Identity | undefined,
  showNotice: (message: string, kind: 'error') => void,
) {
  const [visible, show] = useState(false)
  const [preview, setPreview] = useState('')
  useLayoutEffect(() => {
    const hide = () => show(false)
    if (!active || !visible) return hide()
    const controller = new AbortController()
    const { signal } = controller
    window.addEventListener('blur', hide, { signal })
    document.addEventListener('visibilitychange', hide, { signal })
    const timer = saved ? window.setTimeout(hide, 30000) : undefined
    if (saved)
      void hosted('revealToken', { account: tokenAccount(saved), accountId: saved.id }, signal)
        .then((value) => {
          if (!signal.aborted) setPreview(value)
        })
        .catch((error) => {
          if (signal.aborted) return
          hide()
          showNotice(hostedError(error, currentLocale()), 'error')
        })
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      setPreview('')
    }
  }, [visible, active, saved, showNotice])
  return { visible, show, preview }
}

type EnvironmentProps = {
  active: boolean
  authentication?: AuthenticationTarget
  root: string | null
  onClose?: () => void
  showNotice: (message: string, kind: 'success' | 'error' | 'info') => void
  dismissNotice: () => void
}

type Method = 'https' | 'token' | 'ssh'

export function GitEnvironmentSettings(props: EnvironmentProps) {
  const t = useT()
  const group = useId()
  const busy = useGit((s) => Boolean(s.busy))
  const [selection, select] = useState<Method | undefined>(
    props.authentication?.account ? 'token' : undefined,
  )
  const [visitedSsh, visitSsh] = useState(false)
  const method = selection ?? 'https'
  return (
    <>
      <SettingsChoices<Method>
        tabGroup={group}
        label={t('git.settings.authentication')}
        disabled={busy}
        value={method}
        options={[
          { value: 'https', label: 'HTTPS' },
          { value: 'token', label: repositoryText(currentLocale(), '访问令牌') },
          { value: 'ssh', label: t('git.config.navSsh'), tooltip: t('git.settings.ssh') },
        ]}
        onChange={(next) => {
          props.dismissNotice()
          if (next === 'ssh') visitSsh(true)
          select(next)
        }}
      />
      <div role="tabpanel" id={group + '-panel'} aria-labelledby={group + '-' + method}>
        <div hidden={method === 'ssh'}>
          <EnvironmentSection
            {...props}
            active={props.active && method !== 'ssh'}
            section="authentication"
            method={method}
            defaultToken={() => select((current) => current ?? 'token')}
          />
        </div>
        {visitedSsh && (
          <div hidden={method !== 'ssh'}>
            <EnvironmentSection
              {...props}
              active={props.active && method === 'ssh'}
              authentication={undefined}
              section="ssh"
            />
          </div>
        )}
      </div>
    </>
  )
}

function EnvironmentSection({
  active,
  authentication,
  root,
  section,
  method,
  defaultToken,
  onClose,
  showNotice,
  dismissNotice,
}: EnvironmentProps & {
  section: 'authentication' | 'ssh'
  method?: Method
  defaultToken?: () => void
}) {
  const t = useT(),
    busy = useGit((s) => Boolean(s.busy))
  const [auth, setAuth] = useState<GitAuthentication | null>(null),
    [ssh, setSsh] = useState<GitSshInfo | null>(null)
  const [loading, setLoading] = useState(true),
    [running, setRunning] = useState(false),
    [url, setUrl] = useState(''),
    [username, setUsername] = useState(''),
    [httpsDraft, setHttpsDraft] = useState(''),
    [tokenDraft, setTokenDraft] = useState(''),
    [refresh, setRefresh] = useState(0)
  const [helper, setHelper] = useState(''),
    [newAccount, setNewAccount] = useState(false)
  const text = (key: Parameters<typeof repositoryText>[1]) => repositoryText(currentLocale(), key)
  const [sshLogins, setSshLogins] = useState<SshAccount[]>([])
  const [linked, setLinked] = useState<Identity[]>([])
  const requested = authentication?.account
  const [currentPlatform, setPlatform] = useState(requested)
  const [server, setServer] = useState(requested?.provider === 'gitlab' ? hosts.gitlab : '')
  const [serviceChoice, setServiceChoice] = useState<'gitlab' | 'gitea'>('gitlab')
  const addingPlatform = !!currentPlatform && !currentPlatform.host
  const [probing, setProbing] = useState(false)
  const testing = useRef<AbortController | null>(null),
    newAccountRef = useRef(false)
  const [alternate, setAlternate] = useState<TokenEntry | null>(null)
  const [openingPage, setOpeningPage] = useState(false)
  const opening = useRef<AbortController | null>(null)
  const cancelPage = () => {
    opening.current?.abort()
    opening.current = null
    setOpeningPage(false)
  }
  const openTokenPage = (account: Account, tokenEntry?: TokenEntry) => {
    if (opening.current || !account.host) return
    if (!addingPlatform) setPlatform(account)
    const job = new AbortController()
    opening.current = job
    setOpeningPage(true)
    void hosted(
      'tokenPage',
      { account: tokenAccount(account), ...(tokenEntry ? { tokenEntry } : {}) },
      job.signal,
    )
      .then(
        (entry) => {
          if (!job.signal.aborted) setAlternate(entry)
        },
        (error) => {
          if (!job.signal.aborted) showNotice(hostedError(error, currentLocale()), 'error')
        },
      )
      .finally(() => {
        if (opening.current === job) {
          opening.current = null
          setOpeningPage(false)
        }
      })
  }
  useEffect(() => cancelPage, [method, root, active])
  // Only explicit Authorize actions supply an account. A normal settings visit
  // and later changes to the selected identity must never launch a browser.
  const authorize = useRef(requested)
  useEffect(() => {
    if (authorize.current?.host) openTokenPage(authorize.current)
    authorize.current = undefined
  }, [])
  useEffect(() => () => testing.current?.abort(), [root, section])
  useEffect(() => {
    if (section !== 'authentication') return
    const controller = new AbortController()
    setProbing(true)
    void discoverSshAccounts(controller.signal).then((items) => {
      if (!controller.signal.aborted) {
        setSshLogins(items)
        setProbing(false)
      }
    })
    return () => controller.abort()
  }, [section, root])
  useEffect(() => {
    if (section !== 'authentication') return
    let active = true
    void readHosted()
      .then((data) => {
        if (active) setLinked(data.accounts)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [section, refresh])
  useEffect(() => {
    let alive = true
    const id = `environment:${crypto.randomUUID()}`
    setLoading(true)
    const read =
      section === 'authentication'
        ? api.gitAuthentication(null, id).then((data) => {
            if (alive) {
              setAuth(data)
              const initial = data.accounts[0]
              if (!newAccountRef.current && initial) {
                setUrl((current) => current || initial.url)
                setUsername((current) => current || initial.username)
              }
            }
          })
        : api.gitSshInfo(null, id).then((data) => {
            if (alive) setSsh(data)
          })
    void read
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled')
          reportGitError(error, root ?? '', t('git.settings.title'))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, section, refresh])
  const run = async (operation: () => Promise<unknown>) => {
    if (running || useGit.getState().busy) return false
    setRunning(true)
    useGit.getState().setBusy('settings')
    try {
      if (root) await waitForIndexQueue(root)
      await operation()
      setRefresh((value) => value + 1)
      return true
    } catch (error) {
      reportGitError(error, root ?? '', t('git.settings.title'))
      return false
    } finally {
      setRunning(false)
      useGit.getState().setBusy(null)
    }
  }
  const accounts = auth?.accounts ?? []
  const globalHelpers = auth?.globalHelpers ?? []
  const selected = !newAccount
    ? accounts.find((account) => account.url === url && account.username === username)
    : undefined
  const isSsh = (a: Account) => sshLogins.some((s) => sameLogin(s, a))
  const profiles = uniqueAccounts<Account>([
    ...linked.filter((a) => a.source === 'keychain'),
    ...sshLogins,
  ])
  // An unresolved Git helper name can be an alias shared by several paths.
  // Keep those scopes distinct until the platform reports the actual login.
  const resolveProfile = (candidate: Account) => {
    const known = profiles.find((a) => sameGitAccount(a, candidate) || sameLogin(a, candidate))
    if (known) return known
    profiles.push(candidate)
    return candidate
  }
  const matches = accounts.map((entry) =>
    gitAccounts(entry.url, entry.username, linked).map((git) =>
      resolveProfile(linked.find((a) => sameGitAccount(a, git)) ?? git),
    ),
  )
  const candidates = gitAccounts(url, username, linked)
  const preferred = (list: Account[]) => list.find((a) => a.provider === serviceChoice) ?? list[0]
  const target = addingPlatform
    ? { ...currentPlatform, host: platformHost(currentPlatform.provider, server) }
    : currentPlatform
      ? resolveProfile(currentPlatform)
      : ((selected && preferred(matches[accounts.indexOf(selected)])) ?? profiles[0])
  const platform = method === 'token' ? target : undefined
  const token = target?.login
    ? linked.find((a) => a.source === 'keychain' && sameLogin(a, target))
    : undefined
  const password = platform ? tokenDraft : httpsDraft
  const setPassword = platform ? setTokenDraft : setHttpsDraft
  const tokenOnly = !loading && !accounts.length && !!target && !url && !username && !httpsDraft
  useEffect(() => {
    if (tokenOnly) defaultToken?.()
  }, [tokenOnly])
  const {
    visible: showPassword,
    show: setShowPassword,
    preview,
  } = useCredentialPreview(
    active && !loading,
    platform && !password ? token : undefined,
    showNotice,
  )
  useLayoutEffect(() => {
    setShowPassword(false)
  }, [method])
  if (loading) return <div className="p-4 text-xs text-muted">{text('加载中')}</div>
  if (section === 'ssh')
    return ssh ? <GitSshSettings root={root} info={ssh} locked={busy || running} run={run} /> : null
  const stored = platform ? !!token : !!selected?.stored
  const accountId = (account: { url: string; username: string }) =>
    JSON.stringify([account.url, account.username])
  const status = password
    ? 'draft'
    : platform
      ? token
        ? 'saved'
        : 'missing'
      : (selected?.status ?? (selected?.stored ? 'saved' : selected ? 'unavailable' : 'missing'))
  const locked = busy || running
  const canTest = platform
    ? !!platform.host && (!!password.trim() || stored)
    : !!url.trim() && !!username.trim() && !!(password || selected?.stored || auth?.helpers.length)
  const test = async () => {
    if (locked || !canTest || testing.current) return
    const request = new AbortController()
    const { signal } = request
    const id = 'credential-test:' + crypto.randomUUID()
    const cancel = () => void api.gitCancelRead(id).catch(() => {})
    testing.current = request
    setRunning(true)
    useGit.getState().setBusy('settings')
    showNotice(t('tasks.running'), 'info')
    const candidate = preferred(candidates)
    const service = platform
      ? tokenAccount(platform)
      : candidate && !helperSuffix(candidate).replace(/\/$/, '') && !candidate.gitHttp
        ? candidate
        : undefined
    try {
      if (root) await waitForIndexQueue(root)
      if (signal.aborted) return
      if (service) {
        // A host URL has no Git HEAD. Validate the same API access used by remote groups.
        const result = await hosted(
          'test',
          { account: service },
          signal,
          (platform ? password.trim() : password) || undefined,
        )
        if (!signal.aborted)
          showNotice(repositoryText(currentLocale(), '验证成功') + ' · @' + result.login, 'success')
      } else {
        signal.addEventListener('abort', cancel, { once: true })
        await api.gitTestCredential(root, id, {
          url,
          username,
          password: password || null,
          remove: false,
        })
        if (!signal.aborted) showNotice(t('git.auth.testSuccess'), 'success')
      }
    } catch (error) {
      if (signal.aborted || error === 'cancelled' || errorCode(error) === 'git.readCancelled')
        return
      const message =
        errorCode(error) === 'git.credentialRepositoryRequired'
          ? repositoryText(currentLocale(), '需要仓库地址')
          : errorCode(error) === 'git.credentialHelperMissing'
            ? repositoryText(currentLocale(), '已存凭据不可用')
            : service
              ? hostedError(error, currentLocale())
              : sanitizeGitText(errorText(error))
      showNotice(message, 'error')
    } finally {
      signal.removeEventListener('abort', cancel)
      testing.current = null
      if (signal.aborted) dismissNotice()
      setRunning(false)
      useGit.getState().setBusy(null)
    }
  }
  const savePlatform = async () => {
    if (addingPlatform && tokenDraft && !target?.host) return { error: text('远程参数无效') }
    if (!target || !tokenDraft.trim())
      return token || !authentication || (!platform && !requested)
        ? true
        : { error: text('请重新认证') }
    const controller = new AbortController()
    testing.current = controller
    setRunning(true)
    showNotice(t('tasks.running'), 'info')
    try {
      const saved = await saveToken(target, tokenDraft.trim(), controller.signal)
      setLinked((items) => [...items.filter((a) => a.id !== saved.id), saved])
      setPlatform(saved)
      setServer('')
      setTokenDraft('')
      setShowPassword(false)
      authentication?.onLinked(saved.id)
      return true
    } catch (error) {
      return { error: hostedError(error, currentLocale()) }
    } finally {
      testing.current = null
      setRunning(false)
    }
  }
  const saveHttps = async () => {
    if (
      httpsDraft &&
      auth?.helpers.some((helper) => helper.split(' ')[0] === 'store') &&
      !(await useUi.getState().confirm({
        title: t('git.config.confirm'),
        message: t('git.config.storeWarning'),
        danger: true,
        confirmText: t('common.save'),
      }))
    )
      return 'cancelled' as const
    return await run(async () => {
      await api.gitSaveCredential(null, {
        url,
        username,
        password: httpsDraft || null,
        remove: false,
      })
      setHttpsDraft('')
      setShowPassword(false)
      setNewAccount(false)
      newAccountRef.current = false
    })
  }
  const profileId = (a: Account) =>
    JSON.stringify([
      a.provider,
      a.host,
      a.login.toLowerCase(),
      ...(!a.login ? [a.gitUsername, a.path, a.gitHttp] : []),
    ])
  const choose = (value: string) => {
    dismissNotice()
    cancelPage()
    setShowPassword(false)
    setAlternate(null)
    if (method === 'token') {
      setPlatform(
        value === '__new__' ? newPlatformAccount : profiles.find((a) => profileId(a) === value),
      )
      setServer('')
      setTokenDraft('')
      return
    }
    const entry = accounts.find((a) => accountId(a) === value)
    setServiceChoice('gitlab')
    setNewAccount(!entry)
    newAccountRef.current = !entry
    setUrl(entry?.url ?? '')
    setUsername(entry?.username ?? '')
    setHttpsDraft('')
    if (!tokenDraft && !requested) setPlatform(undefined)
  }
  const httpsOptions = () => [
    ...accounts.map((account, i) => {
      const linked = matches[i][0]
      return {
        id: accountId(account),
        label:
          account.host +
          (account.username ? ' · ' + account.username : '') +
          (linked?.path ?? '') +
          (linked && isSsh(linked) ? ' · SSH' : ''),
        description: t(`git.auth.${account.status ?? (account.stored ? 'saved' : 'unavailable')}`),
      }
    }),
    { id: '__new__', label: t('git.auth.new') },
  ]
  const tokenOptions = () => [
    ...profiles.map((a) => ({
      id: profileId(a),
      label:
        (a.provider === 'gitea' || a.provider === 'gitlab' ? platforms[a.provider] + ' · ' : '') +
        a.host +
        ' · ' +
        (a.login ? '@' + a.login : a.gitUsername + helperSuffix(a)) +
        (isSsh(a) ? ' · SSH' : ''),
      description: a.source === 'keychain' ? t('git.auth.saved') : text('待授权'),
    })),
    { id: '__new__', label: text('添加平台账号') },
  ]
  return (
    <>
      <SettingsSave
        action={async () => {
          if (running || useGit.getState().busy) return false
          if (httpsDraft || newAccount || (!selected && (url || username))) {
            if (!url || !username) return { error: t('git.settings.saveIncomplete') }
            const result = await saveHttps()
            if (result !== true) return result
          }
          return savePlatform()
        }}
      />
      <Card title={t('git.auth.globalAccounts') + (probing ? ' · SSH · ' + text('加载中') : '')}>
        {method === 'token' && !platform ? (
          <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-muted">
            {text(probing ? '加载中' : '缺少认证')}
            <button className={settingsButton} disabled={locked} onClick={() => choose('__new__')}>
              {text('添加平台账号')}
            </button>
          </div>
        ) : (
          <div className="space-y-3 px-4 py-3">
            <Picker
              key={method}
              label={t('git.settings.authentication')}
              minMenuWidth={0}
              maxMenuWidth={Infinity}
              hideLabel
              className={`${settingsPicker} w-full`}
              value={
                platform
                  ? addingPlatform
                    ? '__new__'
                    : profileId(platform)
                  : selected
                    ? accountId(selected)
                    : '__new__'
              }
              disabled={locked}
              onPick={choose}
              options={platform ? tokenOptions() : httpsOptions()}
            />
            {platform && addingPlatform && (
              <SettingsChoices<Account['provider']>
                label={text('平台账号')}
                className="flex-wrap justify-start"
                value={platform.provider}
                disabled={locked}
                options={Object.entries(platforms).map(([value, label]) => ({
                  value: value as Account['provider'],
                  label,
                }))}
                onChange={(provider) => {
                  if (provider === currentPlatform.provider) return
                  dismissNotice()
                  cancelPage()
                  setAlternate(null)
                  setShowPassword(false)
                  setTokenDraft('')
                  setServer(provider === 'gitlab' ? hosts.gitlab : '')
                  setPlatform({ ...newPlatformAccount, provider })
                }}
              />
            )}
            {platform && addingPlatform && ['gitlab', 'gitea'].includes(platform.provider) && (
              <label className="block text-xs text-muted">
                {text('服务地址')}
                <input
                  aria-label={text('服务地址')}
                  disabled={locked}
                  maxLength={270}
                  className={`${input} mt-1`}
                  value={server}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    dismissNotice()
                    cancelPage()
                    setShowPassword(false)
                    if (platform.host !== platformHost(platform.provider, event.target.value))
                      setTokenDraft('')
                    setServer(event.target.value)
                  }}
                  placeholder={
                    platform.provider === 'gitlab'
                      ? 'https://gitlab.example.org'
                      : 'https://git.example.org:8443/gitea'
                  }
                />
              </label>
            )}
            {platform ? (
              <div className="flex items-center gap-2 text-xs text-muted">
                <span className="flex-1">{text('认证提示')}</span>
                {alternate && (
                  <button
                    type="button"
                    className="shrink-0 hover:text-accent"
                    disabled={locked || openingPage || !platform.host}
                    onClick={() => openTokenPage(platform, alternate)}
                  >
                    {text(
                      (
                        {
                          classic: '经典令牌',
                          manage: '管理令牌',
                          modern: '新版入口',
                          legacy: '旧版入口',
                        } as const
                      )[alternate],
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="flex shrink-0 items-center gap-1 text-accent"
                  disabled={locked || openingPage || !platform.host}
                  onClick={() => openTokenPage(platform)}
                >
                  <Icon
                    name={openingPage ? 'spinner' : 'external'}
                    size={14}
                    className={openingPage ? 'animate-spin' : ''}
                  />
                  {text('获取令牌')}
                </button>
              </div>
            ) : (
              <>
                <label className="block text-xs text-muted">
                  {t('git.settings.host')}
                  <input
                    aria-label={t('git.settings.host')}
                    disabled={locked}
                    maxLength={4096}
                    className={`${input} mt-1`}
                    value={url}
                    onChange={(event) => {
                      dismissNotice()
                      setServiceChoice('gitlab')
                      setUrl(event.target.value)
                    }}
                    placeholder="https://"
                  />
                </label>
                {candidates.length > 1 && (
                  <SettingsChoices<'gitlab' | 'gitea'>
                    label={text('平台账号')}
                    className="flex-wrap justify-start"
                    value={serviceChoice}
                    disabled={locked}
                    options={[
                      { value: 'gitlab', label: platforms.gitlab },
                      { value: 'gitea', label: platforms.gitea },
                    ]}
                    onChange={(choice) => {
                      dismissNotice()
                      setServiceChoice(choice)
                      if (!tokenDraft && !requested) setPlatform(undefined)
                    }}
                  />
                )}
                <label className="block text-xs text-muted">
                  {t('git.settings.username')}
                  <input
                    aria-label={t('git.settings.username')}
                    disabled={locked}
                    maxLength={1024}
                    autoComplete="username"
                    className={`${input} mt-1`}
                    value={username}
                    onChange={(event) => {
                      dismissNotice()
                      setUsername(event.target.value)
                    }}
                  />
                </label>
              </>
            )}
            <div className="text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="text-muted" htmlFor="git-credential-password">
                  {platform ? text('访问令牌') : t('git.settings.password')}
                </label>
                <span className={status === 'saved' ? 'text-success' : 'text-muted'}>
                  {platform && status === 'missing' ? text('待授权') : t(`git.auth.${status}`)}
                </span>
              </div>
              <div className="git-input-with-actions mt-1">
                <input
                  id="git-credential-password"
                  aria-label={platform ? text('访问令牌') : t('git.settings.password')}
                  disabled={locked}
                  maxLength={platform ? 4096 : 65536}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={preview ? 'off' : 'new-password'}
                  spellCheck={false}
                  readOnly={!!platform && !!token && showPassword && !password}
                  placeholder={
                    platform && token
                      ? '••••••••'
                      : stored
                        ? t('git.auth.replacePassword')
                        : undefined
                  }
                  className={input}
                  value={platform && preview ? preview : password}
                  onChange={(event) => {
                    dismissNotice()
                    if (!event.target.value) setShowPassword(false)
                    if (platform && !addingPlatform) setPlatform(platform)
                    setPassword(event.target.value)
                  }}
                />
                <button
                  type="button"
                  aria-label={t(showPassword ? 'git.auth.hidePassword' : 'git.auth.showPassword')}
                  data-tip={t(showPassword ? 'git.auth.hidePassword' : 'git.auth.showPassword')}
                  aria-pressed={showPassword}
                  disabled={locked || (!password && !(platform && token))}
                  className="git-input-actions flex h-7 w-7 items-center justify-center rounded-[var(--r-control)] text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
                  onClick={() => {
                    if (platform && !addingPlatform) setPlatform(platform)
                    setShowPassword((value) => !value)
                  }}
                >
                  <Icon name="eye" size={14} />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {platform ? (
                token && (
                  <button
                    className={`${settingsButton} text-danger`}
                    disabled={locked}
                    onClick={async () => {
                      if (
                        !(await useUi.getState().confirm({
                          title: t('git.settings.removeCredential'),
                          message: text('移除认证确认'),
                          danger: true,
                        }))
                      )
                        return
                      setRunning(true)
                      try {
                        await removeToken(token)
                        setLinked((items) => items.filter((a) => a.id !== token.id))
                        choose('')
                      } catch (e) {
                        showNotice(hostedError(e, currentLocale()), 'error')
                      } finally {
                        setRunning(false)
                      }
                    }}
                  >
                    {t('git.settings.removeCredential')}
                  </button>
                )
              ) : (
                <button
                  className={`${settingsButton} text-danger`}
                  disabled={locked || !selected?.stored || !selected.username}
                  onClick={() =>
                    void useUi
                      .getState()
                      .confirm({
                        title: t('git.settings.removeCredential'),
                        message: `${selected?.host ?? ''}\n${selected?.username ?? ''}`,
                        danger: true,
                      })
                      .then((ok) => {
                        if (ok && selected)
                          void run(async () => {
                            await api.gitSaveCredential(null, {
                              url: selected.url,
                              username: selected.username,
                              password: null,
                              remove: true,
                            })
                            // A later Save from another tab must not recreate the removed account.
                            setUrl('')
                            setUsername('')
                            setHttpsDraft('')
                            setShowPassword(false)
                          })
                      })
                  }
                >
                  {t('git.settings.removeCredential')}
                </button>
              )}
              {running && testing.current ? (
                <button className={settingsButton} onClick={() => testing.current?.abort()}>
                  {t('common.cancel')}
                </button>
              ) : null}
              <button
                className={settingsButton}
                disabled={locked || !canTest}
                onClick={() => void test()}
              >
                {t('git.auth.test')}
              </button>
            </div>
          </div>
        )}
      </Card>
      {method === 'https' && (
        <Card title={t('git.auth.globalHelpers')} help={t('全局凭据助手说明')}>
          {globalHelpers.map((value, index) => (
            <Row
              key={`${index}:${value}`}
              label={<span className="font-mono text-xs">{value}</span>}
            >
              <button
                className={`${settingsButton} text-danger`}
                disabled={locked}
                onClick={() =>
                  void run(() => api.gitEditGlobalEntry('credential.helper', value, true))
                }
              >
                {t('common.delete')}
              </button>
            </Row>
          ))}
          <div className="space-y-3 px-4 py-3">
            <div className="flex items-center gap-2">
              <Picker
                label={t('git.settings.helpers')}
                minMenuWidth={0}
                maxMenuWidth={Infinity}
                hideLabel
                value={helper}
                className={`${settingsPicker} flex-1`}
                disabled={locked}
                options={['', 'osxkeychain', 'manager', 'libsecret', 'cache', 'store'].map(
                  (id) => ({
                    id,
                    label: id || t('git.config.chooseHelper'),
                  }),
                )}
                onPick={setHelper}
              />
              <button
                className={settingsButton}
                disabled={locked || !helper || globalHelpers.includes(helper)}
                onClick={() =>
                  void (async () => {
                    if (
                      helper === 'store' &&
                      !(await useUi.getState().confirm({
                        title: t('git.config.confirm'),
                        message: t('git.config.storeWarning'),
                        danger: true,
                        confirmText: t('common.add'),
                      }))
                    )
                      return
                    await run(() => api.gitEditGlobalEntry('credential.helper', helper))
                  })()
                }
              >
                {t('common.add')}
              </button>
              <ConfigFileEdit
                scope="global"
                name={t('git.settings.editGlobal')}
                root={root}
                run={run}
                onClose={onClose}
                disabled={locked}
                onSaved={() => setRefresh((value) => value + 1)}
              />
            </div>
            {auth?.helpers.some((value) => value.split(' ')[0] === 'store') ||
            helper === 'store' ? (
              <p className="text-xs text-warning">{t('git.auth.storeHint')}</p>
            ) : null}
            {auth && auth.helpers.join('\n') !== globalHelpers.join('\n') ? (
              <div className="flex items-center justify-between gap-3 border-t border-line-soft pt-3">
                <div className="min-w-0 text-xs">
                  <p className="text-muted">{t('git.auth.effectiveHelpers')}</p>
                  <p className="mt-1 break-all font-mono">
                    {auth.helpers.join(' · ') || t('git.settings.unset')}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      )}
    </>
  )
}
