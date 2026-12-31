import { isCompositionKey } from '../../shared/keyboard'
import {
  memo,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { listen } from '../../lib/window-events'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import { useSettings } from '../git/store/settings'
import { Picker } from '../git/components/Picker'
import { settingsPicker } from '../git/components/SettingsControls'
import { aiMask, agentImages, monochromeAgent } from './icons'
import { useUi } from '../git/store/ui'
import { Icon } from '../git/components/Icon'
import { copyText } from '../git/lib/clipboard'
import {
  aiApi,
  errorMessage,
  type AiContext,
  type AiHistory,
  type AiMessage,
  type AiReply,
  type AgentModel,
  type AgentInfo,
} from './api'
import { errorText, type GitStatus } from '../git/lib/ipc'
import {
  accessibleAiGradient,
  AI_AGENTS,
  aiRoute,
  normalizeAi,
  taskRoute,
  type AiRoute,
} from './preferences'
import {
  AI_EVENT,
  AI_ATTACH_EVENT,
  AI_BUSY_EVENT,
  aiAttachments,
  aiBackground,
  setAiForeground,
  consumeAiAttachments,
  restoreAiAttachments,
  clearAiAttachments,
  useAiActionDraft,
  clearAiActionDraft,
  flushAiBehaviors,
  recordAiBehavior,
  removeAiAttachment,
  aiLabel,
  locateAiFile,
  takeAiTask,
  taskKind,
  openAi,
  type AiAttachment,
  type AiTask,
} from './entry'
import { reviewOutput, reviewMetadata } from './review-prompts'
import { aiAttachmentTone } from './attachment-tone'
import { AiMascot, useMotionReduced } from './AiMascot'
import { motionReduced, playAiActivation, playMascotPoke } from './motion'
import {
  discoverAgents,
  catalogModel,
  discoverModels,
  nativeModel,
  modelOptions,
  modelSelection,
  modelValue,
  effortLabel,
  effortOptions,
} from './models'
import { modelRevision, subscribeModels } from './availability'
import { useGit } from '../git/store/git'
import { renderReleaseNotes } from '../../shared/release-markdown'
import './ai.css'

import type { AssistantNavigation } from './assistant'
const AssistantPanel = lazy(() => import('./AssistantPanel'))
const AI_PICKER_LAYER = 240
type QueuedTask = AiTask & { refreshDraft?: () => AiTask | null }
type ComposerDraft = { prompt: string; quote: string; attachments: AiAttachment[] }
const EMPTY_MODELS: AgentModel[] = []
const EMPTY: AiHistory = { messages: [], usage: [] }
const remembered = new Map<string, AiRoute>()
function rememberRoute(root: string, route: AiRoute) {
  remembered.delete(root)
  remembered.set(root, route)
  while (remembered.size > 64) remembered.delete(remembered.keys().next().value!)
}
const formatAiDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}
export default function AiHost({
  root,
  name,
  navigation,
}: {
  root: string
  name: string
  navigation?: AssistantNavigation
}) {
  const [assistant, setAssistant] = useState(false)
  const settings = useSettings((state) => state.ai)
  const locale = useSettings((state) => state.locale)
  const t = (key: Parameters<typeof aiLabel>[1]) => aiLabel(locale, key)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [foreground, setForeground] = useState(isWindowForeground)
  const visibleRef = useRef(false)
  const modalPending = useUi((state) => Boolean(state.confirmReq || state.promptReq))
  const actionDraft = useAiActionDraft(root)
  const openRef = useRef(open)
  openRef.current = open
  const [history, setHistory] = useState<AiHistory>(EMPTY)
  const [input, setInput] = useState('')
  const [replyTarget, setReplyTarget] = useState('')
  const [quoteExpanded, setQuoteExpanded] = useState(false)
  const [queued, setQueued] = useState<QueuedTask[]>([])
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [stream, setStream] = useState('')
  const [active, setActive] = useState('')
  const [activeSeconds, setActiveSeconds] = useState(0)
  const waiting = Boolean(active && !stream)
  const [taskLabel, setTaskLabel] = useState('')
  const [error, setError] = useState('')
  const [failedTask, setFailedTask] = useState<{
    task: AiTask
    manual: boolean
    draft?: ComposerDraft
  } | null>(null)
  const [notice, setNotice] = useState('')
  const [route, setRoute] = useState<AiRoute>(
    () => remembered.get(root) ?? taskRoute(settings, 'chat'),
  )
  const catalogRevision = useSyncExternalStore(subscribeModels, modelRevision)
  const selectedCatalogModel = catalogModel(route)
  const [loadedCatalog, setCatalog] = useState<{
    agent: string
    revision: number
    models: AgentModel[]
  }>()
  const catalog =
    loadedCatalog?.agent === route.agent && loadedCatalog.revision === catalogRevision
      ? loadedCatalog.models
      : EMPTY_MODELS
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [attachments, setAttachments] = useState(() => aiAttachments(root))
  const [background, setBackground] = useState(() => aiBackground(root))
  const [compacting, setCompacting] = useState(false)
  const compactingRef = useRef(false)
  const [applying, setApplying] = useState(false)
  const applyingRef = useRef(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const [decision, setDecision] = useState<{
    tokens: number
    resolve: (choice: 'full' | 'summary' | 'cancel') => void
  } | null>(null)
  const [lastReview, setLastReview] = useState<(AiTask & { resultText: string }) | null>(null)
  const [candidate, setCandidate] = useState<{
    task: AiTask
    reply: AiReply
    context: AiContext
  } | null>(null)
  const [palette, setPalette] = useState(0)
  const taskId = useRef('')
  const latestTurn = useRef('')
  const activeSince = useRef(0)
  const queueRef = useRef<QueuedTask[]>([])
  const queueTimer = useRef<number | undefined>(undefined)
  const pendingStream = useRef('')
  const streamFrame = useRef(0)
  const stopStreamFrame = (keepPending = false) => {
    if (streamFrame.current) cancelAnimationFrame(streamFrame.current)
    streamFrame.current = 0
    const chunk = pendingStream.current
    pendingStream.current = ''
    if (keepPending && chunk) setStream((current) => current + chunk)
  }
  const alive = useRef(true)
  const flushStream = () => {
    if (!visibleRef.current || streamFrame.current || !pendingStream.current) return
    const id = taskId.current
    streamFrame.current = requestAnimationFrame(() => {
      streamFrame.current = 0
      if (!alive.current || taskId.current !== id || !visibleRef.current) return
      const chunk = pendingStream.current
      pendingStream.current = ''
      setStream((current) => current + chunk)
    })
  }
  const scroll = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const quoteReply = useCallback((text: string) => {
    setReplyTarget(
      text
        .split(/\r?\n/)
        .map((line) => `> ${line}`)
        .join('\n'),
    )
    setQuoteExpanded(false)
    composer.current?.focus({ preventScroll: true })
  }, [])
  const composing = useRef(false)
  const compositionEnded = useRef(-Infinity)
  const following = useRef(true)
  const [followingUi, setFollowingUi] = useState(true)
  const currentSettings = useRef(settings)
  currentSettings.current = settings
  const decisionRef = useRef<typeof decision>(null)
  const lastRoute = useRef(route)
  lastRoute.current = route
  const lastCatalog = useRef(catalog)
  lastCatalog.current = catalog
  const historyRequest = useRef(0)
  const historyRead = useRef<Promise<boolean> | null>(null)
  const load = () => {
    // Reopening the bubble mid-clear/compact must not restore a pre-write snapshot.
    if (compactingRef.current) return Promise.resolve(false)
    const pending = loadHistory(++historyRequest.current).finally(() => {
      if (historyRead.current === pending) historyRead.current = null
    })
    historyRead.current = pending
    return pending
  }
  const closeTimer = useRef<number | undefined>(undefined)
  const closingRef = useRef(false)
  const flight = useRef<(() => void) | undefined>(undefined)
  const closeBubble = () => {
    setAssistant(false)
    flight.current?.()
    if (closingRef.current) return
    if (motionReduced()) {
      setOpen(false)
      setClosing(false)
      setUsageOpen(false)
      return
    }
    closingRef.current = true
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      if (alive.current) {
        closingRef.current = false
        setOpen(false)
        setClosing(false)
        setUsageOpen(false)
      }
    }, 320)
  }
  const loadHistory = (generation: number) =>
    aiApi
      .history(root)
      .then((value) => {
        if (alive.current && historyRequest.current === generation) {
          setHistory(value)
          if (
            value.selection?.agent &&
            AI_AGENTS.some((id) => id === value.selection?.agent) &&
            !remembered.has(root)
          ) {
            const restored = aiRoute(
              normalizeAi({ ...currentSettings.current, ...value.selection }),
            )
            rememberRoute(root, restored)
            lastRoute.current = restored
            setRoute(restored)
          }
          return true
        }
        return false
      })
      .catch((error) => {
        if (alive.current && historyRequest.current === generation)
          setError(errorMessage(error, errorText))
        return false
      })
  const applyTaskResult = async (task: AiTask, reply: AiReply, context: AiContext) => {
    try {
      await task.onResult?.(reply, context)
      if (task.scope.kind === 'conflict') {
        let summary = t('AI 处理完成')
        try {
          const parsed = JSON.parse(
            reply.text.trim().replace(/^\x60{3}[^\n]*\n|\n\x60{3}$/g, ''),
          ) as { resolutions?: { path?: string; certain?: boolean }[] }
          const resolutions = Array.isArray(parsed.resolutions) ? parsed.resolutions : []
          const complete = task.autoApply?.(reply) === true
          summary = `${t('AI 处理完成')} · ${resolutions.length} ${t('个文件已处理')}${
            complete ? '' : ` · ${t('仍需确认')}`
          }`
        } catch {}
        setNotice(summary)
        setStream(summary)
      }
      if (alive.current && task.scope.kind !== 'conflict') setNotice(t('AI 建议已采用'))
    } catch (error) {
      void recordAiBehavior(root, 'applyFailed', `${task.label}: ${errorMessage(error, errorText)}`)
      throw error
    }
  }
  const run = async (task: AiTask, manual = false, draft?: ComposerDraft) => {
    const config = currentSettings.current
    const kind = taskKind(task)
    if (taskId.current || applyingRef.current || compactingRef.current) {
      setError(t('等待 AI 回复'))
      return
    }
    const id = crypto.randomUUID()
    taskId.current = id
    latestTurn.current = id
    setAiForeground(root, id, task.scope.kind)
    setActive(id)
    activeSince.current = Date.now()
    setActiveSeconds(0)
    following.current = true
    setFollowingUi(true)
    const shouldTag = !(manual && task.scope.kind === 'chat')
    const displayTask = shouldTag
      ? `【${task.label}】\n${task.prompt.slice(0, 2400)}`
      : task.prompt.slice(0, 2400)
    const requestLabel = task.label === 'Commit suggestion' || !shouldTag ? task.label : displayTask
    setTaskLabel(displayTask)
    stopStreamFrame()
    setStream('')
    setError('')
    setFailedTask(null)
    setNotice('')
    setCandidate(null)
    if (task.scope.kind === 'action') setLastReview(null)
    const reviewing =
      !task.onResult &&
      ['staged', 'changes', 'commit', 'branch', 'selection'].includes(task.scope.kind)
    if (reviewing) setLastReview(null)
    let completed = false
    try {
      // First send can race the restoration of an explicit project route.
      while (manual && !remembered.has(root) && historyRead.current) {
        const loaded = await historyRead.current
        if (!alive.current || taskId.current !== id || (!loaded && !historyRead.current)) return
      }
      const inheritChat = manual && !remembered.has(root)
      const chosenRoute = manual ? lastRoute.current : taskRoute(config, kind)
      if (!chosenRoute.agent) {
        setError(t('选择 Agent'))
        return
      }
      await flushAiBehaviors(root)
      if (!alive.current || taskId.current !== id) return
      const carryHistory =
        task.carryHistory ?? ((manual && !reviewing) || task.scope.kind === 'action')
      const promptType =
        task.scope.kind === 'conflict' ? 'conflict' : manual && !reviewing ? 'chat' : 'review'
      const riskReview = reviewing && task.review === 'risk'
      const structuredOutput = reviewing ? reviewOutput(task.review) : ''
      const chatInstructions =
        manual && task.scope.kind === 'chat'
          ? 'Answer the current question using relevant attachments and verified project facts. Distinguish proposals from actions. If asked to change existing tracked files, provide a unified Git diff in a fenced diff block for approval.'
          : ''
      const prompt = [
        config.prompts[promptType],
        task.prompt,
        structuredOutput,
        chatInstructions,
        `Reply in locale ${useSettings.getState().locale}.`,
      ]
        .filter(Boolean)
        .join('\n')
      const context = await aiApi.context(root, task.scope, id, false, carryHistory)
      if (!alive.current || taskId.current !== id) return
      if (task.review === 'compare' && context.branchMatch) {
        const resultText = t(
          context.branchMatch === 'commit' ? '两分支指向同一提交' : '两分支提交不同但内容一致',
        )
        setStream(resultText)
        setLastReview({ ...task, resultText })
        void aiApi.cancel(id).catch(() => {})
        completed = true
        return true
      }
      let full = true
      const estimate =
        context.estimatedTokens +
        (context.carryTokens ?? 0) +
        Math.ceil((new TextEncoder().encode(prompt).length + 1024) / 3)
      const selectedModel =
        chosenRoute.agent === lastRoute.current.agent
          ? nativeModel(chosenRoute, lastCatalog.current)
          : undefined
      const threshold = Math.min(
        24000,
        selectedModel?.contextWindow ? Math.floor(selectedModel.contextWindow * 0.6) : 24000,
      )
      if (context.large || estimate > threshold) {
        const answer = await new Promise<'full' | 'summary' | 'cancel'>((resolve) => {
          const value = { tokens: estimate, resolve }
          decisionRef.current = value
          setDecision(value)
        })
        if (!alive.current || taskId.current !== id) return
        if (answer === 'cancel') {
          void aiApi.cancel(id).catch(() => {})
          return
        }
        full = answer === 'full'
      }
      const partial = !full || context.truncated || context.omitted
      const limitation = riskReview
        ? 'The supplied evidence is partial. Limit the conclusion to the visible scope. Ask for confirmation only if missing evidence affects a material decision.'
        : task.scope.kind === 'conflict'
          ? 'The supplied evidence is partial. Set certain=false and explain what is missing. Do not invent missing blocks.'
          : 'The supplied evidence is partial. Limit conclusions to visible data and identify relevant gaps.'
      let receiving = true
      const reply = await aiApi.run(
        {
          id,
          root,
          route: chosenRoute,
          task: manual ? 'chat' : kind,
          inheritChat,
          scope: task.scope,
          prompt:
            partial && (reviewing || task.scope.kind === 'conflict')
              ? `${prompt}\n${limitation}`
              : prompt,
          label: requestLabel,
          fingerprint: context.fingerprint,
          full,
          conversation: task.conversation !== false,
          carryHistory,
        },
        (text, reset) => {
          if (!receiving || !alive.current || taskId.current !== id) return
          if (reset) {
            stopStreamFrame()
            setStream('')
          }
          pendingStream.current += text
          flushStream()
        },
      )
      if (!alive.current || taskId.current !== id) return
      receiving = false
      stopStreamFrame()
      if (reply.history) {
        historyRequest.current++
        setHistory(reply.history)
        setTaskLabel('')
        setStream('')
      } else setStream(reply.text)
      if (reply.recovered) setNotice(t('AI 已恢复会话'))
      if (reviewing) {
        const resultText =
          reply.text.length > 6000
            ? reply.text.slice(0, 4000) + '\n[… abbreviated …]\n' + reply.text.slice(-2000)
            : reply.text
        setLastReview({ ...task, resultText })
      }
      let pendingApproval = false
      const applyImmediately =
        !(task.scope.kind === 'conflict' && partial) && task.autoApply?.(reply) === true
      if (task.onResult) {
        if (applyImmediately) await applyTaskResult(task, reply, context)
        else if (task.canApply?.(reply)) setCandidate({ task, reply, context })
      } else if (manual && task.scope.kind === 'chat') {
        const patch =
          reply.text.match(/\x60{3}diff\s*\n([\s\S]*?)\n\x60{3}/)?.[1] ??
          (reply.text.startsWith('diff --git') ? reply.text : null)
        if (patch) {
          pendingApproval = true
          setCandidate({
            task: {
              ...task,
              onResult: async () => {
                try {
                  await aiApi.applyPatch(
                    root,
                    task.scope,
                    context.fingerprint,
                    patch.trimEnd() + '\n',
                  )
                  void recordAiBehavior(root, 'patchApplied', task.label)
                } finally {
                  await useGit.getState().refresh(root, true, false)
                }
              },
            },
            reply,
            context,
          })
        }
      }
      if (reply.historySaved === false) {
        setError(t('AI 回复未保存'))
      } else if (task.conversation !== false && !reply.history) {
        // Older adapters can return a final reply without the saved conversation.
        const loaded = await load()
        if (loaded && alive.current && taskId.current === id) setStream('')
      }
      if (alive.current && taskId.current === id)
        window.dispatchEvent(
          new CustomEvent(
            reply.historySaved === false ? 'gitgt:operation-error' : 'gitgt:operation-success',
            { detail: root },
          ),
        )
      completed =
        reply.historySaved !== false && (!task.onResult || applyImmediately) && !pendingApproval
      return true
    } catch (error) {
      if (alive.current && taskId.current === id) {
        window.dispatchEvent(new CustomEvent('gitgt:operation-error', { detail: root }))
        setError(errorMessage(error, errorText))
        setFailedTask({ task, manual, draft })
        if (task.scope.kind === 'action') load()
      }
    } finally {
      if (taskId.current === id) stopStreamFrame(true)
      setAiForeground(root, id, null)
      if (alive.current && taskId.current === id) {
        taskId.current = ''
        setActive('')
        setActiveSeconds(0)
        setTaskLabel('')
        if (completed && queueRef.current.length)
          queueTimer.current = window.setTimeout(sendNext, 0)
      }
    }
  }
  const sendNext = () => {
    if (!alive.current || taskId.current || applyingRef.current || compactingRef.current) return
    const next = queueRef.current[0]
    if (!next) return
    const task = next.refreshDraft ? next.refreshDraft() : next
    if (!task) {
      setError(t('脚本草稿已变更'))
      return
    }
    queueRef.current.shift()
    setQueued([...queueRef.current])
    void run(task, true)
  }
  const showBubble = () => {
    window.clearTimeout(closeTimer.current)
    closingRef.current = false
    setClosing(false)
    setOpen(true)
    load()
  }
  const receive = () => {
    flight.current?.()
    const task = takeAiTask(root)
    if (task === undefined) return
    setAssistant(false)
    showBubble()
    if (task) {
      if (task.scope.kind !== 'action') clearAiActionDraft(root)
      void run(task)
    }
  }
  useEffect(() => {
    alive.current = true
    const handler = (event: Event) => {
      if ((event as CustomEvent<string>).detail === root) receive()
    }
    const toggle = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== root) return
      flight.current?.()
      if (closingRef.current) {
        showBubble()
        return
      }
      const reverse = openRef.current
      flight.current = playMascotPoke(reverse, () => {
        flight.current = undefined
        if (!alive.current || openRef.current !== reverse) return
        if (reverse) closeBubble()
        else openAi(root)
      })
    }
    window.addEventListener('gitgt:mascot-toggle', toggle)
    const theme = () => setPalette((value) => value + 1)
    const attached = () => setAttachments(aiAttachments(root))
    let previousBackground = aiBackground(root)
    const busy = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== root) return
      const running = aiBackground(root)
      setBackground(running)
      if (previousBackground && !running && openRef.current && !taskId.current) load()
      previousBackground = running
    }
    let disposed = false
    let unlistenHistory: (() => void) | undefined
    void listen<string>('gitgt:ai-history', (event) => {
      if (event.payload === root && openRef.current && !taskId.current && !compactingRef.current)
        load()
    })
      .then((unlisten) => {
        if (disposed) unlisten()
        else unlistenHistory = unlisten
      })
      .catch(() => {})
    window.addEventListener(AI_EVENT, handler)
    window.addEventListener(AI_ATTACH_EVENT, attached)
    window.addEventListener(AI_BUSY_EVENT, busy)
    window.addEventListener('gitgt:palette', theme)
    receive()
    return () => {
      flight.current?.()
      window.removeEventListener('gitgt:mascot-toggle', toggle)
      alive.current = false
      window.clearTimeout(closeTimer.current)
      window.clearTimeout(queueTimer.current)
      disposed = true
      historyRequest.current++
      stopStreamFrame()
      window.removeEventListener(AI_EVENT, handler)
      unlistenHistory?.()
      window.removeEventListener(AI_ATTACH_EVENT, attached)
      window.removeEventListener(AI_BUSY_EVENT, busy)
      window.removeEventListener('gitgt:palette', theme)
      decisionRef.current?.resolve('cancel')
      const id = taskId.current
      taskId.current = ''
      if (id) {
        void aiApi.cancel(id).catch(() => {})
        setAiForeground(root, id, null)
      }
    }
    // The event handler reads live settings and route through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root])
  useEffect(() => {
    if (!settings.assistantEnabled) setAssistant(false)
  }, [settings.assistantEnabled])
  useEffect(() => {
    if (!remembered.has(root)) {
      const next = taskRoute(settings, 'chat')
      if (JSON.stringify(next) !== JSON.stringify(route)) {
        setRoute(next)
        remembered.delete(root)
      }
    }
  }, [settings, route.agent, root])
  useEffect(() => {
    if (!open || modalPending) return
    const dismiss = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const picker = target.closest<HTMLElement>('[data-context-menu]')
      if (
        target.closest('.ai-bubble, .ai-footer-entry, [data-ai-mascot-slot]') ||
        (picker && Number(picker.style.zIndex) === AI_PICKER_LAYER)
      )
        return
      closeBubble()
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [open, modalPending])
  useEffect(() => {
    if (!usageOpen) return
    const dismiss = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('.ai-usage-panel, .ai-usage-button')) return
      setUsageOpen(false)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [usageOpen])
  useEffect(() => {
    if (!open) return
    load()
    // Reconcile visible history with current retention when the preference changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.contextDays])
  useEffect(() => {
    if (!open) return
    let active = true
    void discoverAgents()
      .then((items) => {
        if (!active) return
        const installed = items.filter((item) => item.installed && item.supported)
        setAgents(installed)
      })
      .catch(() => {})
    void discoverModels({ ...settings, ...route })
      .then((value) => {
        if (active) setCatalog({ agent: route.agent, revision: catalogRevision, models: value })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [route.agent, selectedCatalogModel, open, catalogRevision])
  useEffect(() => {
    if (scroll.current && following.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [stream, history.messages, open, taskLabel, error, notice, candidate, decision, applying])
  useEffect(() => {
    if (!open || modalPending || closing) return
    const stop = observeWindowForeground((active) => {
      visibleRef.current = active
      setForeground(active)
      if (active) flushStream()
    })
    return () => {
      visibleRef.current = false
      stop()
    }
  }, [open, modalPending, closing])
  useEffect(() => {
    if (!waiting || !open || !foreground || modalPending || closing) return
    const update = () =>
      setActiveSeconds(Math.max(0, Math.floor((Date.now() - activeSince.current) / 1000)))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [waiting, open, foreground, modalPending, closing])
  const choose = (patch: Partial<AiRoute>) => {
    const next = { ...route, ...patch }
    rememberRoute(root, next)
    setRoute(next)
  }
  const stop = () => {
    window.clearTimeout(queueTimer.current)
    stopStreamFrame(true)
    decisionRef.current?.resolve('cancel')
    decisionRef.current = null
    setDecision(null)
    const id = taskId.current
    taskId.current = ''
    if (id) {
      void aiApi.cancel(id).catch(() => {})
      setAiForeground(root, id, null)
    }
    setActive('')
    setTaskLabel('')
    setNotice(t('AI 回复已停止'))
  }
  const submitDraft = (task: AiTask, draft: ComposerDraft) => {
    const { prompt, quote, attachments: sent } = draft
    if (input.trim() === prompt && replyTarget === quote) {
      setInput('')
      setReplyTarget('')
    }
    consumeAiAttachments(root, sent)
    const result = run(task, true, draft)
    const id = latestTurn.current
    void result.then((success) => {
      if (success || !alive.current || latestTurn.current !== id || composer.current?.value) return
      if (aiAttachments(root).length) return
      restoreAiAttachments(root, sent)
      setInput((value) => value || prompt)
      setReplyTarget((value) => value || quote)
    })
  }
  const send = () => {
    const prompt = input.trim()
    if (!prompt && !attachments.length) return
    const effectivePrompt = replyTarget ? `${replyTarget}\n${prompt}` : prompt
    if (applyingRef.current || compactingRef.current) return
    if (active && queueRef.current.length >= 8) return
    const draft = { prompt, quote: replyTarget, attachments }
    if (actionDraft && prompt && !replyTarget && !attachments.length) {
      const task = actionDraft.task(prompt)
      if (!task) {
        setError(t('脚本草稿已变更'))
        return
      }
      if (active) {
        setInput('')
        queueRef.current.push({ ...task, refreshDraft: () => actionDraft.task(prompt) })
        setQueued([...queueRef.current])
        return
      }
      submitDraft(task, draft)
      return
    }
    const items = attachments.flatMap((item) =>
      item.scope.kind === 'selection' ? (item.scope.items ?? []) : [item.scope],
    )
    const label = [effectivePrompt, ...attachments.map((item) => item.label)]
      .filter(Boolean)
      .join('\n')
      .slice(0, 16000)
    const task: AiTask = {
      label,
      scope: { kind: 'chat', items },
      prompt: effectivePrompt || 'Analyze the attached context.',
    }
    composer.current?.focus({ preventScroll: true })
    if (active) {
      setInput('')
      setReplyTarget('')
      consumeAiAttachments(root, attachments)
      queueRef.current.push(task)
      setQueued([...queueRef.current])
      return
    }
    submitDraft(task, draft)
  }
  const clear = async () => {
    if (active || compacting || applyingRef.current) return
    setUsageOpen(false)
    const confirmed = await useUi
      .getState()
      .confirm({ title: t('清空对话'), message: t('清空对话') + '?', danger: true })
    if (!confirmed || !alive.current) return
    await changeHistory(true)
  }
  const changeHistory = async (clear: boolean) => {
    if (taskId.current || compactingRef.current || applyingRef.current) return
    const id = crypto.randomUUID()
    compactingRef.current = true
    setAiForeground(root, id, 'chat')
    setCompacting(true)
    try {
      await flushAiBehaviors(root)
      if (!alive.current) return
      historyRequest.current++
      if (!clear) {
        const updated = await aiApi.compact(root)
        if (alive.current) setHistory(updated)
        return
      }
      await aiApi.clear(root)
      if (!alive.current) return
      latestTurn.current = ''
      window.clearTimeout(queueTimer.current)
      queueRef.current = []
      setQueued([])
      setFailedTask(null)
      setHistory(EMPTY)
      setSearch('')
      setReplyTarget('')
      setStream('')
      setError('')
      setNotice('')
      setLastReview(null)
      setCandidate(null)
      clearAiActionDraft(root)
      clearAiAttachments(root)
    } catch (error) {
      if (alive.current) setError(errorMessage(error, errorText))
    } finally {
      compactingRef.current = false
      setAiForeground(root, id, null)
      if (alive.current) setCompacting(false)
    }
  }
  const style = useMemo(() => {
    const element = document.documentElement
    const dark = element.dataset.scheme === 'dark'
    const bg = getComputedStyle(element).getPropertyValue('--c-panel').trim()
    const gradient = accessibleAiGradient(settings, bg, dark, true)
    const textGradient = accessibleAiGradient(settings, bg, dark)
    return {
      '--ai-mask': aiMask(settings.icon),
      '--ai-gradient': gradient.startsWith('#')
        ? `linear-gradient(${gradient},${gradient})`
        : gradient,
      '--ai-color': textGradient.match(/#[\da-f]{6}/i)?.[0] ?? '#a32869',
      '--ai-title-gradient': textGradient.startsWith('#')
        ? `linear-gradient(${textGradient},${textGradient})`
        : textGradient,
    }
  }, [settings, palette])
  useLayoutEffect(() => {
    const element = document.documentElement
    element.style.setProperty('--ai-gradient', style['--ai-gradient'])
    element.style.setProperty('--ai-color', style['--ai-color'])
    element.style.setProperty('--ai-mask', style['--ai-mask'])
    return () => {
      element.style.removeProperty('--ai-gradient')
      element.style.removeProperty('--ai-color')
      element.style.removeProperty('--ai-mask')
    }
  }, [style])
  const { models, efforts } = useMemo(() => {
    const selection = { ...settings, ...route }
    const models = modelOptions(selection, catalog, locale).flatMap((group) =>
      group.options.map((model) => ({
        id: modelValue(model.provider, model.id),
        label: model.label || t('默认'),
        description: model.provider ? group.label : model.configured ? t('本机配置') : undefined,
      })),
    )
    const levels = new Set(effortOptions(selection, catalog))
    if (route.effort) levels.add(route.effort)
    const efforts = [
      { id: '', label: t('默认') },
      ...Array.from(levels, (id) => ({ id, label: effortLabel(locale, id) })),
    ]
    return { models, efforts }
  }, [settings, route, catalog, locale])
  const usage = history.usage.reduce(
    (sum, day) => ({
      input: sum.input + day.usage.input,
      output: sum.output + day.usage.output,
      cached: sum.cached + day.usage.cached,
      cacheWrite: sum.cacheWrite + (day.usage.cacheWrite ?? 0),
      reasoning: sum.reasoning + (day.usage.reasoning ?? 0),
      tasks: sum.tasks + day.tasks,
      unknownTasks: sum.unknownTasks + (day.unknownTasks ?? 0),
    }),
    { input: 0, output: 0, cached: 0, cacheWrite: 0, reasoning: 0, tasks: 0, unknownTasks: 0 },
  )
  const total = usage.input + usage.output
  const contextRoute = history.contextRoute ?? history.selection
  const nativeContext =
    (!contextRoute && history.context?.estimated) ||
    (contextRoute?.agent === route.agent &&
      contextRoute.provider === route.provider &&
      contextRoute.model === route.model)
      ? history.context
      : undefined
  const context =
    nativeContext ??
    (history.messages.length
      ? {
          used: Math.ceil(
            Math.min(
              12 * 1024,
              history.messages.slice(-6).reduce((sum, message) => sum + message.text.length, 0),
            ) / 3,
          ),
          window: null,
          estimated: true,
        }
      : undefined)
  const contextWindow = context?.window ?? nativeModel(route, catalog)?.contextWindow
  const percent =
    context && contextWindow
      ? Math.min(100, Math.round((context.used / contextWindow) * 100))
      : null
  const agentLogo = agentImages[route.agent]
  const agentIcon = agentLogo ? (
    monochromeAgent(route.agent) ? (
      <span
        className="ai-agent-logo ai-agent-logo-mask"
        style={{ '--agent-logo': `url("${agentLogo}")` } as CSSProperties}
      />
    ) : (
      <img className="ai-agent-logo" src={agentLogo} alt="" />
    )
  ) : undefined
  const pickerClass = `${settingsPicker} ai-picker cursor-pointer`
  const status = useGit((state) => state.statuses[root])
  useEffect(() => {
    playAiActivation()
  }, [])
  return (
    <>
      {createPortal(
        <button
          className={`ai-footer-entry ai-accent ${open ? 'ai-entry-open' : ''} ${active || background || compacting || applying ? 'ai-running' : ''}`}
          aria-busy={!!(active || background || compacting || applying)}
          style={{ ...style, visibility: modalPending ? 'hidden' : undefined }}
          aria-label="AI Agent"
          data-tip="AI Agent"
          onClick={() => {
            flight.current?.()
            if (open && !closing) closeBubble()
            else showBubble()
          }}
        >
          {(active || background || compacting || applying) && (
            <span className="ai-entry-beam" aria-hidden="true" />
          )}
          <span
            className={`ai-glyph ${active || background || compacting || applying ? 'ai-busy' : ''}`}
          />
        </button>,
        document.body,
      )}
      {open &&
        createPortal(
          <section
            className={`ai-bubble ${expanded ? 'ai-expanded' : ''} ${closing ? 'ai-closing' : ''} ${active || background || compacting || applying ? 'ai-running' : ''}`}
            style={{ ...style, visibility: modalPending ? 'hidden' : undefined }}
            aria-label={`AI Agent · ${name}`}
          >
            <header>
              {settings.aoraEnabled ? (
                <AiMascot
                  state={
                    error
                      ? 'error'
                      : active || background
                        ? 'thinking'
                        : notice
                          ? 'success'
                          : 'idle'
                  }
                  locale={locale}
                  compact
                  interactive={false}
                />
              ) : (
                <span className="ai-glyph" />
              )}
              <strong data-tip={`AI Agent · ${name}`}>AI Agent · {name}</strong>
              {navigation && settings.assistantEnabled && (
                <button
                  className="ai-small"
                  aria-pressed={assistant}
                  disabled={!!active || !!queued.length || !!candidate || applying || compacting}
                  onClick={() => setAssistant(!assistant)}
                >
                  {t('AI 操作助手')}
                </button>
              )}
              {!assistant && (
                <button
                  className="ai-small"
                  aria-label={t('搜索会话')}
                  data-tip={t('搜索会话')}
                  onClick={() => {
                    setSearch('')
                    setSearchOpen((value) => !value)
                  }}
                >
                  <Icon name="search" size={13} />
                </button>
              )}
              <button
                className="ai-small"
                aria-label={expanded ? t('还原会话大小') : t('展开会话')}
                data-tip={expanded ? t('还原会话大小') : t('展开会话')}
                onClick={() => setExpanded((value) => !value)}
              >
                <Icon name={expanded ? 'window-minimize' : 'window-maximize'} size={13} />
              </button>
              {!assistant && (
                <button
                  className="ai-small text-danger"
                  aria-label={t('清空对话')}
                  data-tip={t('清空对话')}
                  disabled={!!active || compacting || applying}
                  onClick={() => void clear()}
                >
                  <Icon name="trash" size={13} />
                </button>
              )}
              <button
                className="ai-small"
                aria-label={t('关闭')}
                data-tip={t('关闭')}
                onClick={() => {
                  closeBubble()
                }}
              >
                <Icon name="close" size={15} />
              </button>
            </header>
            {assistant && navigation && settings.assistantEnabled ? (
              <Suspense fallback={null}>
                <AssistantPanel root={root} navigation={navigation} />
              </Suspense>
            ) : (
              <>
                {searchOpen && (
                  <input
                    className="ai-chat-search text-input"
                    aria-label={t('搜索会话')}
                    placeholder={t('搜索会话')}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                )}
                <div
                  className="ai-conversation"
                  ref={scroll}
                  onScroll={(event) => {
                    const node = event.currentTarget
                    const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight)
                    if (node.scrollTop < 0 || node.scrollTop > maxScroll)
                      node.scrollTop = Math.min(maxScroll, Math.max(0, node.scrollTop))
                    const near = node.scrollHeight - node.clientHeight - node.scrollTop < 48
                    following.current = near
                    setFollowingUi(near)
                  }}
                >
                  <AiMessages
                    messages={history.messages}
                    root={root}
                    locale={locale}
                    status={status}
                    query={search}
                    onReply={quoteReply}
                  />
                  {taskLabel && (
                    <div className="ai-message ai-user">
                      <AiUserMessageContent text={taskLabel} />
                    </div>
                  )}
                  {stream && (
                    <div
                      className={`ai-message ai-assistant ai-live-message ${active ? 'ai-streaming' : ''}`}
                    >
                      <AiStreamingContent
                        text={stream}
                        locale={locale}
                        active={Boolean(active && foreground && !modalPending && !closing)}
                      />
                    </div>
                  )}
                  {queued.length > 0 && (
                    <div className="ai-queue" role="status">
                      {!active && !applying && !compacting && !candidate && (
                        <button className="button secondary" onClick={sendNext}>
                          {t('继续发送')}
                        </button>
                      )}
                      {queued.map((item, index) => (
                        <div key={`${item.label}-${index}`}>
                          <span data-tip={item.label}>{item.label}</span>
                          <button
                            className="ai-small"
                            aria-label={t('取消排队')}
                            data-tip={t('取消排队')}
                            onClick={() => {
                              queueRef.current = queueRef.current.filter((_, i) => i !== index)
                              setQueued([...queueRef.current])
                            }}
                          >
                            <Icon name="close" size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {waiting && (
                    <p role="status" className="ai-waiting">
                      <Icon name="refresh" size={13} />
                      <span>{t('等待 AI 回复')}</span>
                      <small>{formatAiDuration(activeSeconds)}</small>
                    </p>
                  )}
                  {notice && (
                    <p role="status" className="ai-accent">
                      {notice}
                    </p>
                  )}
                  {applying && (
                    <p role="status" className="ai-accent">
                      {t('正在应用 AI 建议')}
                    </p>
                  )}
                  {error && (
                    <div role="alert" className="ai-error-row">
                      <p className="text-danger select-text">{error}</p>
                      {failedTask && !active && (
                        <button
                          className="button secondary text-danger"
                          onClick={() =>
                            failedTask.draft
                              ? submitDraft(failedTask.task, failedTask.draft)
                              : void run(failedTask.task, failedTask.manual)
                          }
                        >
                          {t('重试')}
                        </button>
                      )}
                    </div>
                  )}
                  {decision && (
                    <div className="ai-decision">
                      <strong>
                        {t('请求范围较大')} · ~{decision.tokens.toLocaleString()} tokens
                      </strong>
                      <div className="ai-row">
                        {(
                          [
                            ['full', '继续完整分析'],
                            ['summary', '仅分析摘要'],
                            ['cancel', '取消'],
                          ] as const
                        ).map(([choice, label]) => (
                          <button
                            key={choice}
                            className="button secondary"
                            onClick={() => {
                              decision.resolve(choice)
                              decisionRef.current = null
                              setDecision(null)
                            }}
                          >
                            {t(label)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {candidate && (
                    <button
                      className="button secondary ai-accent"
                      disabled={!!active || applying || compacting}
                      onClick={() => {
                        const pending = candidate
                        const id = crypto.randomUUID()
                        setCandidate(null)
                        applyingRef.current = true
                        setAiForeground(root, id, pending.task.scope.kind)
                        setApplying(true)
                        void applyTaskResult(pending.task, pending.reply, pending.context)
                          .catch((error) => {
                            if (alive.current) setError(errorMessage(error, errorText))
                          })
                          .finally(() => {
                            applyingRef.current = false
                            setAiForeground(root, id, null)
                            if (alive.current) setApplying(false)
                          })
                      }}
                    >
                      {t('采用建议')}
                    </button>
                  )}
                  {lastReview && !active && (
                    <button
                      className="button secondary ai-accent"
                      onClick={() => void run(lastReview)}
                    >
                      {lastReview.review === 'risk' ? t('重新检查') : t('重新生成')}
                    </button>
                  )}
                  {lastReview?.review === 'risk' && !active && (
                    <button
                      className="button secondary ai-accent"
                      onClick={() =>
                        void run({
                          label: t('AI 修复错误'),
                          task: 'error',
                          scope: lastReview.scope,
                          prompt: `Use the fresh snapshot to confirm actionable findings. Propose the smallest unified Git patch for verified defects in existing files within scope. Preserve unrelated behavior. Return only the patch with diff --git headers, no Markdown. If no fix is justified, briefly explain why without a patch. Do not write files.\nReview evidence:\n${lastReview.resultText}`,
                          canApply: (reply) => /^\s*(?:diff --git |```diff\s)/.test(reply.text),
                          onResult: async (reply, context) => {
                            const patch =
                              reply.text.trim().replace(/^\x60{3}[^\n]*\n|\n\x60{3}$/g, '') + '\n'
                            try {
                              await aiApi.applyPatch(
                                root,
                                lastReview.scope,
                                context.fingerprint,
                                patch,
                              )
                              void recordAiBehavior(root, 'patchApplied', lastReview.label)
                            } finally {
                              await useGit.getState().refresh(root, true, false)
                            }
                          },
                        })
                      }
                    >
                      {t('AI 修复错误')}
                    </button>
                  )}
                </div>
                {!followingUi && (
                  <button
                    className="ai-small ai-jump-end"
                    aria-label={t('回到底部')}
                    data-tip={t('回到底部')}
                    onClick={() => {
                      following.current = true
                      setFollowingUi(true)
                      if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
                    }}
                  >
                    <Icon name="arrow-down" size={14} />
                  </button>
                )}
                <div className="ai-composer">
                  {actionDraft && (
                    <div className="ai-attachment ai-action-draft">
                      <span data-tip={actionDraft.label}>
                        {t('AI 创建 Actions')} · {actionDraft.label}
                      </span>
                      <button
                        className="ai-small"
                        aria-label={t('移除上下文')}
                        data-tip={t('移除上下文')}
                        onClick={() => clearAiActionDraft(root)}
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  )}
                  {attachments.length > 0 && (
                    <div className="ai-attachments">
                      {attachments.map((item, index) => (
                        <div
                          key={JSON.stringify(item.scope)}
                          className={`ai-attachment ai-attachment--${aiAttachmentTone(item.scope)}`}
                          data-attachment-tone={aiAttachmentTone(item.scope)}
                        >
                          <span data-tip={item.label}>{item.label}</span>
                          <button
                            className="ai-small"
                            aria-label={t('移除上下文')}
                            data-tip={t('移除上下文')}
                            onClick={() => removeAiAttachment(root, index)}
                          >
                            <Icon name="close" size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {replyTarget && (
                    <div className="ai-reply-target">
                      <div
                        className="ai-reply-text"
                        data-expanded={quoteExpanded}
                        data-tip={replyTarget}
                      >
                        {replyTarget}
                      </div>
                      <button
                        type="button"
                        className="ai-small"
                        aria-expanded={quoteExpanded}
                        aria-label={t(quoteExpanded ? '收起引用' : '展开引用')}
                        data-tip={t(quoteExpanded ? '收起引用' : '展开引用')}
                        onClick={() => setQuoteExpanded(!quoteExpanded)}
                      >
                        <Icon name="arrow-down" size={12} />
                      </button>
                      <button
                        type="button"
                        className="ai-small"
                        aria-label={t('移除引用')}
                        data-tip={t('移除引用')}
                        onClick={() => {
                          setReplyTarget('')
                          composer.current?.focus({ preventScroll: true })
                        }}
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  )}
                  <textarea
                    ref={composer}
                    aria-label={t('发送消息')}
                    placeholder={t('发送消息')}
                    value={input}
                    maxLength={16000}
                    onChange={(event) => setInput(event.target.value)}
                    onCompositionStart={() => {
                      composing.current = true
                    }}
                    onCompositionEnd={() => {
                      composing.current = false
                      compositionEnded.current = performance.now()
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !isCompositionKey(event.nativeEvent) &&
                        !event.repeat &&
                        !composing.current &&
                        performance.now() - compositionEnded.current > 50
                      ) {
                        event.preventDefault()
                        send()
                      }
                    }}
                  />
                  <div className="ai-row">
                    <Picker
                      label={t('选择 Agent')}
                      hideLabel
                      value={route.agent}
                      trigger={agentIcon ?? <span className="ai-glyph" aria-hidden="true" />}
                      buttonLabel={`${t('选择 Agent')}: ${agents.find((agent) => agent.id === route.agent)?.name ?? route.agent}`}
                      options={agents.map((agent) => ({ id: agent.id, label: agent.name }))}
                      disabled={!!active || compacting || !agents.length}
                      className={`${settingsPicker} ai-agent-picker cursor-pointer`}
                      menuLayer={AI_PICKER_LAYER}
                      onPick={(agent) => choose({ agent, provider: '', model: '', effort: '' })}
                    />
                    <Picker
                      label={t('模型')}
                      hideLabel
                      searchable
                      value={modelValue(route.provider, route.model)}
                      options={models}
                      disabled={!!active || compacting}
                      className={`${pickerClass} ai-model-picker`}
                      minMenuWidth={250}
                      maxMenuWidth={360}
                      menuLayer={AI_PICKER_LAYER}
                      onPick={(value) => choose({ ...modelSelection(value), effort: '' })}
                    />
                    <Picker
                      label={t('推理强度')}
                      hideLabel
                      value={route.effort}
                      options={efforts}
                      disabled={!!active || compacting}
                      className={`${pickerClass} ai-effort-picker`}
                      menuLayer={AI_PICKER_LAYER}
                      onPick={(effort) => choose({ effort })}
                    />
                    <button
                      className="ai-small ai-accent ai-send"
                      aria-label={active ? t('停止生成') : t('发送消息')}
                      data-tip={active ? t('停止生成') : t('发送消息')}
                      disabled={
                        applying ||
                        (!active && (compacting || (!input.trim() && !attachments.length)))
                      }
                      onClick={active ? stop : send}
                    >
                      <Icon name={active ? 'stop' : 'arrow-up'} size={16} />
                    </button>
                  </div>
                  <div className="ai-row ai-usage">
                    <button
                      type="button"
                      className="ai-usage-button"
                      aria-expanded={usageOpen}
                      data-tip={t('上下文用量')}
                      onClick={() => setUsageOpen(!usageOpen)}
                    >
                      <span
                        className="ai-context-meter"
                        style={{ '--context-progress': `${percent ?? 0}%` } as CSSProperties}
                      />
                      {t('上下文用量')}{' '}
                      {percent === null
                        ? context
                          ? `~${context.used.toLocaleString()}`
                          : '—'
                        : `${context?.estimated ? '~' : ''}${percent}%`}
                    </button>
                    <button
                      type="button"
                      className="ai-usage-button"
                      data-tip={aiLabel(locale, '近期项目累计 Token', {
                        days: String(settings.contextDays),
                      })}
                      aria-expanded={usageOpen}
                      onClick={() => setUsageOpen(!usageOpen)}
                    >
                      Token ·{' '}
                      {usage.unknownTasks
                        ? total
                          ? '≥' + total.toLocaleString()
                          : '—'
                        : total.toLocaleString()}
                    </button>
                  </div>
                  {usageOpen && (
                    <div className="ai-usage-panel">
                      <div className="ai-row ai-usage-heading">
                        <strong data-tip={t('AI 用量统计')}>{t('AI 用量统计')}</strong>
                        <button
                          className="ai-small ai-accent"
                          data-tip={t('压缩后继续')}
                          disabled={!!active || compacting || applying || !history.messages.length}
                          onClick={() => void changeHistory(false)}
                        >
                          {compacting ? t('等待 AI 回复') : t('压缩后继续')}
                        </button>
                        <button
                          className="ai-small"
                          aria-label={t('关闭')}
                          data-tip={t('关闭')}
                          onClick={() => setUsageOpen(false)}
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </div>
                      <dl>
                        <dt>{t('上下文用量')}</dt>
                        <dd>
                          {context
                            ? `${context.estimated ? '~' : ''}${context.used.toLocaleString()}`
                            : '—'}
                        </dd>
                        <dt>{t('上下文窗口')}</dt>
                        <dd>{contextWindow?.toLocaleString() ?? '—'}</dd>
                        <dt>{t('输入')}</dt>
                        <dd>{usage.input.toLocaleString()}</dd>
                        <dt>{t('缓存输入')}</dt>
                        <dd>{usage.cached.toLocaleString()}</dd>
                        <dt>{t('缓存写入')}</dt>
                        <dd>{usage.cacheWrite.toLocaleString()}</dd>
                        <dt>{t('输出')}</dt>
                        <dd>{usage.output.toLocaleString()}</dd>
                        <dt>{t('推理')}</dt>
                        <dd>{usage.reasoning.toLocaleString()}</dd>
                        <dt>Token</dt>
                        <dd>{total.toLocaleString()}</dd>
                        <dt>{t('任务次数')}</dt>
                        <dd>{usage.tasks}</dd>
                        {usage.unknownTasks > 0 && (
                          <>
                            <dt>{t('用量未报告的任务')}</dt>
                            <dd>{usage.unknownTasks}</dd>
                          </>
                        )}
                      </dl>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>,
          document.body,
        )}
    </>
  )
}

// Completed messages do not reparse Markdown or scan the project on each streaming frame.
const AiMessageContent = memo(function AiMessageContent({
  text,
  locale,
}: {
  text: string
  locale: string
}) {
  if (text.length > 16000 || text.startsWith('diff --git') || text.startsWith('{'))
    return <pre>{text}</pre>
  const { lines, summaryIndex, scoreIndex, riskIndices, riskLevel } = reviewMetadata(text)
  const summary =
    summaryIndex >= 0 ? lines[summaryIndex].replace(/^\s*(summary|总结|结论)\s*[:：]\s*/i, '') : ''
  const score = scoreIndex >= 0 ? Number(lines[scoreIndex].match(/\d{1,3}/)?.[0] ?? 0) : null
  const riskLabels = [
    '无风险可提交',
    '可优化可提交',
    '有风险可提交',
    '有风险不建议提交',
    '风险请勿提交',
  ] as const
  const rest = lines
    .filter((_, index) => index !== summaryIndex && !riskIndices.has(index) && index !== scoreIndex)
    .join('\n')
    .trim()
  const markdown = renderReleaseNotes(rest, true)
  return (
    <>
      {(score !== null || riskLevel > 0) && (
        <div className="ai-result-meta">
          {score !== null && (
            <span className="ai-score-badge">
              {aiLabel(locale as Parameters<typeof aiLabel>[0], 'AI 评分')} ·{' '}
              {Math.min(100, Math.max(0, score))}/100
            </span>
          )}
          {riskLevel > 0 && (
            <span className={`ai-risk-grade ai-risk-grade--${riskLevel}`}>
              {aiLabel(locale as Parameters<typeof aiLabel>[0], '风险等级')} ·{' '}
              {aiLabel(locale as Parameters<typeof aiLabel>[0], riskLabels[riskLevel - 1])}
            </span>
          )}
        </div>
      )}
      {summary && <div className="ai-summary-banner">{summary}</div>}
      <div className="ai-markdown" dangerouslySetInnerHTML={{ __html: markdown }} />
    </>
  )
})

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : undefined

function streamTailOffsets(old: string, text: string) {
  const added = text.length - old.length
  if (!graphemes || !old || added < 2 || added > 64 || !text.startsWith(old)) return []
  const tail = text.slice(old.length)
  if (/[\`<>\[\]#*]/.test(tail) || Array.from(tail).length > 32) return []
  return Array.from(graphemes.segment(tail), ({ index }) => old.length + index)
}

function AiStreamingContent({
  text,
  locale,
  active,
}: {
  text: string
  locale: string
  active: boolean
}) {
  const reduced = useMotionReduced()
  const [preview, setPreview] = useState<string | null>(null)
  const previous = useRef(text)
  useLayoutEffect(() => {
    const offsets = active && !reduced ? streamTailOffsets(previous.current, text) : []
    previous.current = text
    if (offsets.length < 2) {
      setPreview(null)
      return
    }
    // Reveal the first grapheme immediately. Skip missed frames and finish in at most four more paints.
    setPreview(text.slice(0, offsets[1]))
    const start = performance.now()
    const step = Math.ceil((offsets.length - 1) / 4)
    let visible = 1
    const paint = (now: number) => {
      const next = 1 + Math.floor((now - start) / 36) * step
      if (next >= offsets.length) return setPreview(null)
      if (next > visible) {
        visible = next
        setPreview(text.slice(0, offsets[next]))
      }
      frame = requestAnimationFrame(paint)
    }
    let frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [active, reduced, text])
  const visual = active && !reduced ? (preview ?? text) : text
  return (
    <>
      <AiMessageContent text={visual} locale={locale} />
      {active && !reduced && (
        <span className="ai-stream-tail" aria-hidden="true">
          {visual !== text && '✦'}
          <span className="ai-stream-caret" />
        </span>
      )}
    </>
  )
}

const AiMessages = memo(function AiMessages({
  messages,
  root,
  locale,
  status,
  query,
  onReply,
}: {
  messages: AiMessage[]
  root: string
  locale: string
  status?: GitStatus
  query?: string
  onReply?: (text: string) => void
}) {
  const t = (key: Parameters<typeof aiLabel>[1]) => aiLabel(locale, key)
  const filePaths = (message: AiMessage) => {
    const found = new Set<string>()
    const matches = []
    for (const files of [status?.staged, status?.changes, status?.untracked, status?.conflicts]) {
      for (const file of files ?? []) {
        if (!found.has(file.path) && message.text.includes(file.path)) {
          found.add(file.path)
          matches.push(file)
          if (matches.length === 8) return matches
        }
      }
    }
    return matches
  }
  return (
    <>
      {messages
        .filter(
          (message) =>
            !query || message.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        )
        .map((message, index) => (
          <div key={index} className={`ai-message ai-${message.role}`}>
            {message.role === 'user' ? (
              <AiUserMessageContent text={message.text} />
            ) : message.role === 'assistant' ? (
              <AiMessageContent text={message.text} locale={locale} />
            ) : (
              <pre>{message.text}</pre>
            )}
            {message.role === 'assistant' && (
              <div className="ai-row">
                <button
                  type="button"
                  className="ai-small"
                  data-tip={t('复制')}
                  aria-label={t('复制')}
                  onClick={() => void copyText(message.text)}
                >
                  <Icon name="copy" size={12} />
                </button>
                <button
                  type="button"
                  className="ai-small"
                  data-tip={t('引用回复')}
                  aria-label={t('引用回复')}
                  onClick={() =>
                    onReply?.(Array.from(message.text.slice(0, 800)).slice(0, 400).join(''))
                  }
                >
                  <Icon name="message-circle" size={12} />
                </button>
                {message.usage && (
                  <small>
                    {(message.usage.input + message.usage.output).toLocaleString()} Token
                  </small>
                )}
                {(() => {
                  const previousUser = [...messages]
                    .slice(0, index)
                    .reverse()
                    .find((item) => item.role === 'user')
                  const thinkingSeconds = previousUser
                    ? Math.max(0, Math.floor((message.at - previousUser.at) / 1000))
                    : 0
                  return thinkingSeconds > 0 ? (
                    <small className="ai-thinking-time">
                      {t('AI 思考')} · {formatAiDuration(thinkingSeconds)}
                    </small>
                  ) : null
                })()}
                {filePaths(message).map((file) => (
                  <button
                    key={file.path}
                    className="ai-small ai-accent"
                    data-tip={file.path}
                    onClick={() =>
                      locateAiFile(
                        root,
                        file.path,
                        Number(
                          message.text.match(
                            new RegExp(
                              file.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':(\\d+)',
                            ),
                          )?.[1] ?? 0,
                        ),
                      )
                    }
                  >
                    {file.path}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
    </>
  )
})

function AiUserMessageContent({ text }: { text: string }) {
  const match =
    text.match(/^【((?:AI|提交前风险检查)[^】]*)】\n?([\s\S]*)$/) ??
    text.match(
      /^((?:AI\s+(?:总结|检查|结果与建议|处理|修复错误|分支对比|创建 Actions)|提交前风险检查))\n?([\s\S]*)$/,
    )
  return (
    <>
      {match ? <div className="ai-task-label">【{match[1]}】</div> : null}
      <pre>{match ? match[2] : text}</pre>
    </>
  )
}
