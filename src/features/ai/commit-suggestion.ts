import { useEffect, useRef, useState } from 'react'
import { errorText, type GitStatus } from '../git/lib/ipc'
import { useUi } from '../git/store/ui'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import type { AiPreferences } from './preferences'
import { errorMessage, type AiScope } from './api'
import { bindAutomatic, setAiBackground } from './entry'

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
  const { agent, provider, model, effort, autoCommit } = settings
  const commitPrompt = settings.prompts.commit
  const providerUrl = settings.providers.find((item) => item.id === provider)?.baseUrl ?? ''
  const configKey = JSON.stringify([agent, provider, model, effort, commitPrompt, providerUrl])
  const validated = useRef<{ status: GitStatus; epoch: number; configKey: string } | null>(null)
  const [regenerate, setRegenerate] = useState(0)
  useEffect(() => {
    setLoading(false)
    if (!foreground) {
      validated.current = null
      return
    }
    setSuggestion('')
    const userRequested = manual.current
    const canGenerate = autoCommit || userRequested
    if (
      !available ||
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
    manual.current = false
    let disposed = false
    const id = crypto.randomUUID()
    const cancel = () => {
      disposed = true
      setLoading(false)
      setAiBackground(root, id, false)
      if (active.current === id)
        void import('./api').then(({ aiApi }) => aiApi.cancel(id)).catch(() => {})
    }
    const unbind = bindAutomatic(root, cancel)
    const timer = setTimeout(async () => {
      let fingerprint = ''
      try {
        const { aiApi } = await import('./api')
        if (disposed || !foregroundRef.current) return
        const scope: AiScope = { kind: 'commitDraft' }
        active.current = id
        const context = await aiApi.context(root, scope, id, true)
        if (disposed || !foregroundRef.current) return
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
        setLoading(true)
        setAiBackground(root, id, true)
        const reply = await aiApi.run({
          id,
          root,
          route: { agent, provider, model, effort },
          scope,
          prompt: `Write one new commit subject for the supplied diff only. Return exactly one line of plain text, with no Markdown, quotes, explanation, file list, or trailing period unless the project examples use one. First infer the language, type (feat/fix/style/chore/refactor), scope, prefix, issue-ID placement, separator, and casing from the recent commit subjects and current branch. Extract a real issue, task, ticket, or requirement ID from the current branch name when it is clearly present, and prefer that ID when it matches the changed scope. Cross-check branch-derived IDs against recent commit conventions before using them. Match the project convention closely. Describe only facts supported by the supplied diff. Never copy an unrelated subject. If the project requires an ID but none matches, use a concrete example in the learned format, such as [fed-1], [bed-1], [style-0] or #YYYYMMDD with the actual date. Never output template text, angle brackets or placeholders. Keep the subject concise and imperative. ${commitPrompt}`,
          label: 'Commit suggestion',
          fingerprint: context.fingerprint,
          full: !context.large,
          conversation: false,
        })
        if (disposed) return
        const subject = reply.text
          .trim()
          .replace(/^\x60{3}[^\n]*\n|\n\x60{3}$/g, '')
          .slice(0, 4096)
        const files = status.staged.length
          ? status.staged
          : [...status.changes, ...status.untracked]
        const text = completeCommitSubject(
          subject,
          status.branch,
          files.map((file) => file.path),
        )
        if (cacheable) cache.set(root, { fingerprint, text })
        else cache.set(root, { fingerprint, text: '', retryAt: Date.now() + 60_000 })
        while (cache.size > 32) cache.delete(cache.keys().next().value!)
        validated.current = { status, epoch, configKey }
        setSuggestion(text)
      } catch (error) {
        if (!disposed) {
          if (fingerprint) {
            cache.set(root, { fingerprint, text: '', retryAt: Date.now() + 60_000 })
            while (cache.size > 32) cache.delete(cache.keys().next().value!)
          }
          if (userRequested) useUi.getState().toast(errorMessage(error, errorText), 'error')
        }
      } finally {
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
  ])
  return {
    loading,
    suggestion:
      foreground &&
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
