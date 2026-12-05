import { create } from 'zustand'
import { notify, type NoticeKind } from '../../../shared/notice'
type Confirm = { title: string; message: string; danger?: boolean; confirmText?: string }
type Prompt = Confirm & { value?: string; placeholder?: string }
type Failure = {
  message: string
  root: string
  operation: string
  command: string
  exitCode: string
  truncated: boolean
}
type UiState = {
  activityView: string
  confirmReq: Confirm | null
  promptReq: Prompt | null
  gitFailure: Failure | null
  notice: { message: string; kind: NoticeKind } | null
  confirm: (request: Confirm) => Promise<boolean>
  prompt: (request: Prompt) => Promise<string | null>
  answerConfirm: (answer: boolean) => void
  answerPrompt: (answer: string | null) => void
  setActivityView: (view: string) => void
  toast: (message: string, kind?: NoticeKind) => void
  showGitFailure: (failure: Failure) => void
  closeGitFailure: () => void
  clearTransient: () => void
}
let confirmAnswer: ((value: boolean) => void) | null = null,
  promptAnswer: ((value: string | null) => void) | null = null,
  noticeTimer: ReturnType<typeof setTimeout> | undefined,
  cancelNotice: (() => void) | undefined
export const useUi = create<UiState>((set, get) => ({
  activityView: 'history',
  confirmReq: null,
  promptReq: null,
  gitFailure: null,
  notice: null,
  setActivityView: (activityView) => set({ activityView }),
  confirm: (request) => {
    if (get().confirmReq) return Promise.resolve(false)
    return new Promise((resolve) => {
      confirmAnswer = resolve
      set({ confirmReq: request })
    })
  },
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
    set({ confirmReq: null })
    resolve?.(answer)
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
    if (kind !== 'loading') noticeTimer = setTimeout(() => set({ notice: null }), 4000)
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
