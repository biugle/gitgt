import { listen } from '../../lib/window-events'
import { useEffect, useRef, useState } from 'react'
import { errorText, type GitStatus } from '../git/lib/ipc'
import { useUi } from '../git/store/ui'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import { taskRoute, type AiPreferences } from './preferences'
import { errorMessage, type AiScope, type AiContext } from './api'
import { aiForegroundActive, bindAutomatic, setAiBackground, useAiForeground } from './entry'

// Only repair model-generated prefixes. Never rewrite a user's draft or a concrete ID.
export function completeCommitSubject(
  text: string,
  branch: string,
  paths: string[],
  now = new Date(),
) {
  const prefix = text.match(/^\[([^\]\n]+)\]|^#(?:<[^>]+>|\{[^}]+\}|YYYYMMDD|编号|ID|\?+)/i)
  if (
    !prefix ||
    !/(?:[<>{}?]|项目|编号|工单|需求|ticket|project|\bID\b|YYYYMMDD|\bX{2,}\b)/i.test(prefix[0])
  )
    return text
  const rest = text.slice(prefix[0].length)
  if (prefix[0].startsWith('#')) {
    const number = branch.match(/(?:^|[/#_-])(\d+)(?=$|[/_-])/)?.[1]
    const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    return `#${number ?? date}${rest}`
  }
  const ticket = branch.match(/(?:^|[/_-])([a-z][a-z0-9]*-\d+)(?=$|[/_-])/i)?.[1]
  if (ticket) return `[${ticket}]${rest}`
  const project = prefix[1]?.match(/^([a-z][a-z0-9]*)-/i)?.[1]
  if (project && !/^(?:project|ticket|id|x+)$/i.test(project)) return `[${project}-1]${rest}`
  const style =
    /^style\b/i.test(rest.trim()) ||
    (paths.length > 0 && paths.every((path) => /\.(?:css|scss|less|sass|styl)$/i.test(path)))
  if (style) return `[style-0]${rest}`
  const frontend = paths.some((path) => /\.(?:[jt]sx?|vue|svelte|html|css|scss|less)$/i.test(path))
  return `[${frontend ? 'fed' : 'bed'}-1]${rest}`
}

const cache = new Map<string, { fingerprint: string; text: string; retryAt?: number }>()
export function useCommitSuggestion(
  root: string,
  status: GitStatus | undefined,
  epoch: number,
  settings: AiPreferences,
  hasMessage: boolean,
  available: boolean,
) {
  const [foreground, setForeground] = useState(isWindowForeground)
  const chatting = useAiForeground(root)
  const foregroundRef = useRef(foreground)
  useEffect(
    () =>
      observeWindowForeground((active) => {
        foregroundRef.current = active
        setForeground(active)
      }),
    [],
  )
  const [suggestion, setSuggestion] = useState('')
  const [loading, setLoading] = useState(false)
  const active = useRef('')
  const manual = useRef(false)
  const { autoCommit } = settings
  const { agent, provider, model, effort } = taskRoute(settings, 'commitDraft')
  const commitPrompt = settings.prompts.commit
  const configKey = draftKey(settings)
  const validated = useRef<{ status: GitStatus; epoch: number; configKey: string } | null>(null)
  const [regenerate, setRegenerate] = useState(0)
  useEffect(() => {
    setLoading(false)
    if (!foreground) {
      validated.current = null
      return
    }
    const userRequested = manual.current
    if (
      !userRequested &&
      validated.current &&
      validated.current.status === status &&
      validated.current.epoch === epoch &&
      validated.current.configKey === configKey &&
      available &&
      !hasMessage
    )
      return
    setSuggestion('')
    validated.current = null
    const canGenerate = autoCommit || userRequested
    if (
      !available ||
      chatting ||
      (!canGenerate && !cache.get(root)?.text) ||
      !agent ||
      hasMessage ||
      !status?.isRepo ||
      status.error ||
      status.operation ||
      status.conflicts.length ||
      (!status.staged.length && !status.changes.length && !status.untracked.length)
    )
      return
    let disposed = false
    let blocked: 'ai.busy' | 'ai.capacity' | undefined
    let released = false
    let releasedHere = false
    let unlisten: (() => void) | undefined
    let listening = true
    const stopListening = () => {
      listening = false
      unlisten?.()
      unlisten = undefined
    }
    const id = crypto.randomUUID()
    const cancel = () => {
      disposed = true
      stopListening()
      setLoading(false)
      setAiBackground(root, id, false)
      if (active.current === id) {
        active.current = ''
        void import('./api').then(({ aiApi }) => aiApi.cancel(id)).catch(() => {})
      }
    }
    const unbind = bindAutomatic(root, cancel)
    // An overlapping window can own this worktree. Retry only on release, never by polling.
    void listen<string>('gitgt:ai-idle', ({ payload }) => {
      if (!listening) return
      released = true
      if (payload === root) releasedHere = true
      if (blocked === 'ai.capacity' || (blocked === 'ai.busy' && payload === root)) {
        blocked = undefined
        setRegenerate((value) => value + 1)
      }
    })
      .then((stop) => {
        if (!listening) stop()
        else unlisten = stop
      })
      .catch(() => {})
    const timer = setTimeout(async () => {
      let fingerprint = ''
      let discardSnapshot: (() => void) | undefined
      try {
        const { aiApi } = await import('./api')
        if (disposed || !foregroundRef.current || aiForegroundActive(root)) return
        const scope: AiScope = { kind: 'commitDraft' }
        released = releasedHere = false
        active.current = id
        const context = await aiApi.context(root, scope, id, true)
        discardSnapshot = () => void aiApi.cancel(id).catch(() => {})
        if (disposed || !foregroundRef.current || aiForegroundActive(root)) return
        fingerprint = JSON.stringify([context.draftFingerprint ?? context.fingerprint, configKey])
        const previous = cache.get(root)
        const cacheable =
          Boolean(context.draftFingerprint) || (context.cacheable ?? !context.truncated)
        if (
          !userRequested &&
          previous?.fingerprint === fingerprint &&
          (previous.retryAt ?? 0) > Date.now()
        )
          return
        if (!userRequested && cacheable && previous?.fingerprint === fingerprint && previous.text) {
          validated.current = { status, epoch, configKey }
          setSuggestion(previous.text)
          return
        }
        if (!canGenerate) return
        released = releasedHere = false
        setLoading(true)
        setAiBackground(root, id, true)
        discardSnapshot = undefined
        const reply = await aiApi.run({
          task: 'commitDraft',
          id,
          root,
          route: { agent, provider, model, effort },
          scope,
          prompt: commitSubjectPrompt(commitPrompt),
          label: 'Commit suggestion',
          fingerprint: context.fingerprint,
          full: !context.large,
          conversation: false,
        })
        if (disposed) return
        manual.current = false
        const text = saveCommitSuggestion(root, settings, status, context, reply.text)
        validated.current = { status, epoch, configKey }
        setSuggestion(text)
      } catch (error) {
        if (!disposed) {
          const code =
            error && typeof error === 'object' && 'code' in error ? error.code : undefined
          if (code === 'ai.busy' || code === 'ai.capacity') {
            if (code === 'ai.busy' ? releasedHere : released) setRegenerate((value) => value + 1)
            else blocked = code
            return
          }
          manual.current = false
          if (fingerprint) {
            cache.set(root, { fingerprint, text: '', retryAt: Date.now() + 60_000 })
            while (cache.size > 32) cache.delete(cache.keys().next().value!)
          }
          if (userRequested) useUi.getState().toast(errorMessage(error, errorText), 'error')
        }
      } finally {
        if (!blocked) stopListening()
        if (!disposed) discardSnapshot?.()
        if (active.current === id) active.current = ''
        if (!disposed) setLoading(false)
        setAiBackground(root, id, false)
      }
    }, 450)
    return () => {
      clearTimeout(timer)
      cancel()
      unbind()
    }
  }, [
    root,
    status,
    epoch,
    agent,
    provider,
    model,
    effort,
    autoCommit,
    commitPrompt,
    configKey,
    hasMessage,
    regenerate,
    available,
    foreground,
    chatting,
  ])
  return {
    loading,
    suggestion:
      foreground &&
      available &&
      !hasMessage &&
      validated.current?.status === status &&
      validated.current?.epoch === epoch &&
      validated.current?.configKey === configKey
        ? suggestion
        : '',
    regenerate: () => {
      manual.current = true
      setRegenerate((value) => value + 1)
    },
  }
}

export const commitSubjectPrompt = (commitPrompt: string) =>
  `Write one concise commit subject for the supplied changes only. Use the staged diff when present, otherwise the working changes. If only a summary is available, avoid unsupported details. Use recent subjects as format examples, never as evidence of this change. Match language, type, scope, punctuation and ID placement. Prefer a relevant branch ID consistent with recent subjects. Only if the format requires an ID and none matches, use an editable concrete example such as [fed-1], [bed-1], [style-0] or today's numeric date. No template placeholders, Markdown, quotes or explanation. Return exactly one line of plain text.\n${commitPrompt}`
function formatCommitSubject(reply: string, status: GitStatus) {
  const subject = reply
    .trim()
    .replace(/^\x60{3}[^\n]*\n|\n\x60{3}$/g, '')
    .slice(0, 4096)
  const files = status.staged.length ? status.staged : [...status.changes, ...status.untracked]
  return completeCommitSubject(
    subject,
    status.branch,
    files.map((file) => file.path),
  )
}

function draftKey(settings: AiPreferences) {
  const { agent, provider, model, effort } = taskRoute(settings, 'commitDraft')
  const commitPrompt = settings.prompts.commit
  const providerUrl = settings.providers.find((item) => item.id === provider)?.baseUrl ?? ''
  return JSON.stringify([agent, provider, model, effort, commitPrompt, providerUrl])
}

export function saveCommitSuggestion(
  root: string,
  settings: AiPreferences,
  status: GitStatus,
  context: AiContext,
  reply: string,
) {
  const fingerprint = JSON.stringify([
    context.draftFingerprint ?? context.fingerprint,
    draftKey(settings),
  ])
  const cacheable = Boolean(context.draftFingerprint) || (context.cacheable ?? !context.truncated)
  const text = formatCommitSubject(reply, status)
  if (cacheable) cache.set(root, { fingerprint, text })
  else cache.set(root, { fingerprint, text: '', retryAt: Date.now() + 60_000 })
  while (cache.size > 32) cache.delete(cache.keys().next().value!)
  return text
}
