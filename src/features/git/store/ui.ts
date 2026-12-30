import { create } from 'zustand'
import type { StandaloneHookOperation } from '../lib/gitErrors'
import { notify, noticeDurationMs, type NoticeKind } from '../../../shared/notice'
export type ConfirmDetail =
  string | { label: string; tone?: 'default' | 'remote' | 'added' | 'updated' | 'removed' }
type Confirm = {
  title: string
  message: string
  danger?: boolean
  confirmText?: string
  emphasis?: { value: string; className: string }[]
  details?: ConfirmDetail[]
  choice?: {
    label: string
    checked?: boolean
    required?: boolean
    disabled?: boolean
  }
}
type ConfirmResult = { confirmed: boolean; choiceChecked: boolean }
type Prompt = Confirm & { value?: string; placeholder?: string }
type Failure = {
  startedAt: number
  message: string
  root: string
  operation: string
  command: string
  exitCode: string
  truncated: boolean
  hookFailure?: boolean
  standaloneOperation?: StandaloneHookOperation
  retryHookFailure?: () => Promise<boolean>
}
type UiState = {
  activityView: string
  confirmReq: Confirm | null
  confirmChoiceChecked: boolean
  promptReq: Prompt | null
  gitFailure: Failure | null
  notice: { message: string; kind: NoticeKind } | null
  confirm: (request: Confirm) => Promise<boolean>
  confirmWithChoice: (request: Confirm) => Promise<ConfirmResult>
  setConfirmChoiceChecked: (checked: boolean) => void
  prompt: (request: Prompt) => Promise<string | null>
  answerConfirm: (answer: boolean) => void
  answerPrompt: (answer: string | null) => void
  setActivityView: (view: string) => void
  toast: (message: string, kind?: NoticeKind) => void
  showGitFailure: (failure: Failure) => void
  closeGitFailure: () => void
  clearTransient: () => void
}
let confirmAnswer: ((value: ConfirmResult) => void) | null = null,
  promptAnswer: ((value: string | null) => void) | null = null,
  noticeTimer: ReturnType<typeof setTimeout> | undefined,
  cancelNotice: (() => void) | undefined
export const useUi = create<UiState>((set, get) => ({
  activityView: 'history',
  confirmReq: null,
  confirmChoiceChecked: false,
  promptReq: null,
  gitFailure: null,
  notice: null,
  setActivityView: (activityView) => set({ activityView }),
  confirm: (request) =>
    get()
      .confirmWithChoice(request)
      .then((result) => result.confirmed),
  confirmWithChoice: (request) => {
    if (get().confirmReq)
      return Promise.resolve({ confirmed: false, choiceChecked: Boolean(request.choice?.checked) })
    return new Promise((resolve) => {
      confirmAnswer = resolve
      set({ confirmReq: request, confirmChoiceChecked: Boolean(request.choice?.checked) })
    })
  },
  setConfirmChoiceChecked: (confirmChoiceChecked) => set({ confirmChoiceChecked }),
  prompt: (request) => {
    if (get().promptReq) return Promise.resolve(null)
    return new Promise((resolve) => {
      promptAnswer = resolve
      set({ promptReq: request })
    })
  },
  answerConfirm: (answer) => {
    const resolve = confirmAnswer
    confirmAnswer = null
    const choiceChecked = get().confirmChoiceChecked
    set({ confirmReq: null, confirmChoiceChecked: false })
    resolve?.({ confirmed: answer, choiceChecked })
  },
  answerPrompt: (answer) => {
    const resolve = promptAnswer
    promptAnswer = null
    set({ promptReq: null })
    resolve?.(answer)
  },
  toast: (message, kind = 'info') => {
    clearTimeout(noticeTimer)
    set({ notice: { message, kind } })
    cancelNotice = notify(message, kind)
    if (kind !== 'loading') noticeTimer = setTimeout(() => set({ notice: null }), noticeDurationMs)
  },
  showGitFailure: (gitFailure) => set({ gitFailure }),
  closeGitFailure: () => set({ gitFailure: null }),
  clearTransient: () => {
    clearTimeout(noticeTimer)
    cancelNotice?.()
    cancelNotice = undefined
    get().answerConfirm(false)
    get().answerPrompt(null)
    set({ gitFailure: null, notice: null })
  },
}))
