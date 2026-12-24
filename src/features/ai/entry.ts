import type { AiScope, AiReply, AiContext, AiBehaviorKind } from './api'
import { translate, type Key } from '../../i18n'
import type { Locale } from '../../shared/locale'
import { useSyncExternalStore } from 'react'
import { detectedAgents, isAiAvailable, subscribeAgents } from './availability'
import { useSettings } from '../git/store/settings'

export function useAiAvailable() {
  const settings = useSettings((state) => state.ai)
  const agents = useSyncExternalStore(subscribeAgents, detectedAgents)
  return isAiAvailable(settings, agents)
}

export type AiTask = {
  label: string
  scope: AiScope
  prompt: string
  onResult?: (reply: AiReply, context: AiContext) => void | Promise<void>
  autoApply?: (reply: AiReply) => boolean
  conversation?: boolean
  carryHistory?: boolean
  review?: 'risk' | 'compare'
}
const pendingBehaviors = new Map<string, Promise<void>>()
/** Only observed UI/write outcomes are recorded. Git operations never wait for AI persistence. */
export function recordAiBehavior(root: string, kind: AiBehaviorKind, detail: string) {
  const pending = (pendingBehaviors.get(root) ?? Promise.resolve())
    .then(async () => {
      if (!isAiAvailable(useSettings.getState().ai, detectedAgents())) return
      const { aiApi } = await import('./api')
      await aiApi.recordBehavior(root, kind, detail.slice(0, 4096))
    })
    .catch(() => {
      // The completed Git/editor operation stays successful if optional AI storage fails.
    })
  pendingBehaviors.set(root, pending)
  void pending.finally(() => {
    if (pendingBehaviors.get(root) === pending) pendingBehaviors.delete(root)
  })
  return pending
}
export const flushAiBehaviors = (root: string) => pendingBehaviors.get(root)
export type AiActionDraft = { label: string; task: (prompt: string) => AiTask | null }
const actionDrafts = new Map<string, AiActionDraft>()
const AI_ACTION_DRAFT_EVENT = 'gitgt:ai-action-draft'
export function bindAiActionDraft(root: string, draft: AiActionDraft) {
  actionDrafts.set(root, draft)
  window.dispatchEvent(new Event(AI_ACTION_DRAFT_EVENT))
  return () => {
    if (actionDrafts.get(root) === draft) clearAiActionDraft(root)
  }
}
export function clearAiActionDraft(root: string) {
  if (actionDrafts.delete(root)) window.dispatchEvent(new Event(AI_ACTION_DRAFT_EVENT))
}
export function useAiActionDraft(root: string) {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener(AI_ACTION_DRAFT_EVENT, listener)
      return () => window.removeEventListener(AI_ACTION_DRAFT_EVENT, listener)
    },
    () => actionDrafts.get(root),
  )
}
const awaiting = new Map<string, AiTask | null>()
const automatic = new Map<string, () => void>()
export type AiAttachment = { scope: AiScope; label: string }
const attachments = new Map<string, AiAttachment[]>()
const background = new Map<string, string>()
const foreground = new Map<string, { id: string; kind: AiScope['kind'] }>()
export const AI_ATTACH_EVENT = 'gitgt:ai-attach'
export const AI_BUSY_EVENT = 'gitgt:ai-busy'
export function attachAi(root: string, scope: AiScope, label: string) {
  const current = attachments.get(root) ?? []
  const key = JSON.stringify(scope)
  if (!current.some((item) => JSON.stringify(item.scope) === key)) {
    attachments.set(root, [...current, { scope, label: label.slice(0, 2048) }].slice(-32))
    while (attachments.size > 32) attachments.delete(attachments.keys().next().value!)
  }
  openAi(root)
  window.dispatchEvent(new CustomEvent(AI_ATTACH_EVENT, { detail: root }))
}
export function aiAttachments(root: string) {
  return attachments.get(root) ?? []
}
export function removeAiAttachment(root: string, index: number) {
  const current = aiAttachments(root).filter((_, i) => i !== index)
  if (current.length) attachments.set(root, current)
  else attachments.delete(root)
  window.dispatchEvent(new CustomEvent(AI_ATTACH_EVENT, { detail: root }))
}
export function consumeAiAttachments(root: string, sent: readonly AiAttachment[]) {
  const keys = new Set(sent.map((item) => JSON.stringify(item.scope)))
  const remaining = aiAttachments(root).filter((item) => !keys.has(JSON.stringify(item.scope)))
  if (remaining.length) attachments.set(root, remaining)
  else attachments.delete(root)
  window.dispatchEvent(new CustomEvent(AI_ATTACH_EVENT, { detail: root }))
}
export function clearAiAttachments(root: string) {
  attachments.delete(root)
  window.dispatchEvent(new CustomEvent(AI_ATTACH_EVENT, { detail: root }))
}
export function setAiBackground(root: string, id: string, running: boolean) {
  if (running) background.set(root, id)
  else if (background.get(root) === id) background.delete(root)
  window.dispatchEvent(new CustomEvent(AI_BUSY_EVENT, { detail: root }))
}
export const aiBackground = (root: string) => background.has(root)
export const aiForegroundActive = (root: string) => foreground.has(root)
export function setAiForeground(root: string, id: string, kind: AiScope['kind'] | null) {
  if (kind) foreground.set(root, { id, kind })
  else if (foreground.get(root)?.id === id) foreground.delete(root)
  window.dispatchEvent(new CustomEvent(AI_BUSY_EVENT, { detail: root }))
}
export function useAiRunning(root: string, kind: AiScope['kind']) {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener(AI_BUSY_EVENT, listener)
      return () => window.removeEventListener(AI_BUSY_EVENT, listener)
    },
    () => foreground.get(root)?.kind === kind,
  )
}
export function useAiBusy(root: string) {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener(AI_BUSY_EVENT, listener)
      return () => window.removeEventListener(AI_BUSY_EVENT, listener)
    },
    () => foreground.has(root) || background.has(root),
  )
}
const locations = new Map<string, { path: string; line: number }>()
export const AI_EVENT = 'gitgt:ai-task'
export const AI_LOCATE_EVENT = 'gitgt:ai-locate'
export const aiLabel = (locale: string, key: Key, params?: Record<string, string>) =>
  translate((useSettings.getState().locale || locale) as Locale, key, params)
export function openAi(root: string, task: AiTask | null = null) {
  automatic.get(root)?.()
  if (task || !awaiting.has(root)) awaiting.set(root, task)
  while (awaiting.size > 32) awaiting.delete(awaiting.keys().next().value!)
  window.dispatchEvent(new CustomEvent(AI_EVENT, { detail: root }))
}
export function takeAiTask(root: string) {
  const task = awaiting.get(root)
  awaiting.delete(root)
  return task
}
export function locateAiFile(root: string, path: string, line: number) {
  locations.set(root, { path, line })
  while (locations.size > 32) locations.delete(locations.keys().next().value!)
  window.dispatchEvent(new CustomEvent(AI_LOCATE_EVENT, { detail: root }))
}
export function takeAiLocation(root: string) {
  const location = locations.get(root)
  locations.delete(root)
  return location
}
export function bindAutomatic(root: string, cancel: () => void) {
  automatic.set(root, cancel)
  return () => {
    if (automatic.get(root) === cancel) automatic.delete(root)
  }
}
function reviewTarget(scope: AiScope): string {
  if (scope.kind === 'branch') return scope.revision || '当前分支'
  if (scope.kind === 'selection' && scope.items?.length)
    return scope.items.map(reviewTarget).join('、')
  if (scope.paths?.length)
    return (
      (scope.revision ? `提交 ${scope.revision.slice(0, 12)} 的` : '') +
      `文件 ${scope.paths.join(', ')}`
    )
  return scope.revision
    ? `提交 ${scope.revision.slice(0, 12)}`
    : scope.kind === 'staged'
      ? '暂存区全部文件'
      : scope.kind === 'changes'
        ? '工作区全部变更'
        : '当前选中范围'
}

export function reviewAi(root: string, scope: AiScope, label: string, review?: AiTask['review']) {
  const target = reviewTarget(scope)
  const prompt =
    review === 'risk'
      ? `检查${target}的提交风险。审查正确性、缺失的导入导出、依赖、类型错误、配置、兼容性、安全性和业务逻辑。说明哪些是已验证事实，哪些是推测。引用文件路径和行号，提出精确修复建议。`
      : review === 'compare'
        ? `对比当前分支与 ${target}，说明各自独有的提交、主要差异及合并时需要注意的事项。`
        : `总结${target}，说明改动目的、主要变化和影响范围。用具体文件或提交说明依据。`
  openAi(root, { label, scope, review, prompt: `${prompt}只读分析，不执行修改。` })
}

export function resultSummaryAi(root: string, scope: AiScope, label: string) {
  const target = reviewTarget(scope)
  openAi(root, {
    label,
    scope,
    prompt: `对${target}做一份 AI 工作结果总结。明确说明本次 AI 实际完成了什么，哪些修改已经被 GitGT 采用或写入，哪些仍只是建议，给出未解决风险、修复建议和后续待办。只能引用当前上下文和会话中可验证的事实，不要把建议说成已执行，也不要执行修改。`,
  })
}
