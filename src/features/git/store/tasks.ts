import { create } from 'zustand'
import { listen, type UnlistenFn } from '../../../lib/window-events'
import { api, type TaskDefinition } from '../lib/ipc'
import { recordCapturedError } from '../../../lib/error-log-api'
import actionDefaults from '../lib/gitActionDefaults.json'
const MAX_RETAINED_COMPLETED_EXECUTIONS = 16
export type TaskExecution = {
  id: string
  root: string
  taskId: string
  label: string
  command: string
  cwd: string
  output: string
  status: 'starting' | 'running' | 'success' | 'failed' | 'stopped' | 'timeout'
  code: number | null
  reaped?: boolean
}
let setup: Promise<void> | null = null,
  unlisten: UnlistenFn[] = [],
  releaseWhenIdle = false
async function ensureEvents() {
  if (setup) return setup
  setup = (async () => {
    const results = await Promise.allSettled([
      listen<{ id: string; data: string }>('task:data', ({ payload }) =>
        useTaskStore.getState().append(payload.id, payload.data),
      ),
      listen<{
        id: string
        code: number | null
        success: boolean
        timedOut?: boolean
      }>('task:exit', ({ payload }) =>
        useTaskStore.getState().finish(payload.id, payload.code, payload.success, payload.timedOut),
      ),
    ])
    const failed = results.find((result) => result.status === 'rejected')
    for (const result of results) if (result.status === 'fulfilled') unlisten.push(result.value)
    if (failed?.status === 'rejected') {
      for (const stop of unlisten) stop()
      unlisten = []
      setup = null
      throw failed.reason
    }
  })()
  try {
    await setup
  } catch (error) {
    setup = null
    throw error
  }
}
export function disposeTaskEvents() {
  if (Object.values(useTaskStore.getState().executions).some((item) => item.reaped === false)) {
    releaseWhenIdle = true
    return
  }
  releaseWhenIdle = false
  for (const stop of unlisten) stop()
  unlisten = []
  setup = null
  useTaskStore.setState({ executions: {}, retainedExecutionIds: new Set() })
}
export const useTaskStore = create<{
  executions: Record<string, TaskExecution>
  retainedExecutionIds: Set<string>
  run: (root: string, task: TaskDefinition) => Promise<string>
  stop: (id: string) => Promise<void>
  retainResult: (id: string) => void
  releaseResult: (id: string) => void
  append: (id: string, text: string) => void
  finish: (id: string, code: number | null, success: boolean, timedOut?: boolean) => void
}>((set, get) => ({
  executions: {},
  retainedExecutionIds: new Set(),
  retainResult: (id) =>
    set((state) => {
      if (
        !state.executions[id] ||
        state.retainedExecutionIds.has(id) ||
        state.retainedExecutionIds.size >= actionDefaults.limits.triggerQueue
      )
        return {}
      return { retainedExecutionIds: new Set(state.retainedExecutionIds).add(id) }
    }),
  releaseResult: (id) =>
    set((state) => {
      if (!state.retainedExecutionIds.has(id)) return {}
      const retainedExecutionIds = new Set(state.retainedExecutionIds)
      retainedExecutionIds.delete(id)
      return { retainedExecutionIds }
    }),
  run: async (root, task) => {
    releaseWhenIdle = false
    const id = crypto.randomUUID()
    set((state) => ({
      executions: {
        ...Object.fromEntries(
          (() => {
            const entries = Object.entries(state.executions)
            const recentCompleted = entries
              .filter(([, item]) => item.reaped !== false)
              .slice(-MAX_RETAINED_COMPLETED_EXECUTIONS)
            const retainedResults = entries.filter(
              ([id, item]) => state.retainedExecutionIds.has(id) && item.reaped !== false,
            )
            const active = entries.filter(([, item]) => item.reaped === false)
            return new Map([...recentCompleted, ...retainedResults, ...active])
          })(),
        ),
        [id]: {
          id,
          root,
          taskId: task.id,
          label: task.label,
          command: task.command,
          cwd: task.cwd ?? '',
          output: '',
          status: 'starting',
          code: null,
          reaped: false,
        },
      },
    }))
    try {
      await ensureEvents()
      await api.taskRun(root, id, task.command, task.cwd ?? '', true)
      set((state) => {
        const current = state.executions[id]
        return current?.status === 'starting'
          ? { executions: { ...state.executions, [id]: { ...current, status: 'running' } } }
          : {}
      })
    } catch (error) {
      // The configured command and captured output stay in command history; the software failure
      // log receives only the start failure itself.
      recordCapturedError(error, 'git-task-start', 'Could not start the configured Git task.')
      get().append(id, error instanceof Error ? error.message : String(error))
      get().finish(id, 1, false)
    }
    return id
  },
  stop: async (id) => {
    await api.taskStop(id)
  },
  append: (id, text) =>
    set((state) => {
      const current = state.executions[id]
      return current
        ? {
            executions: {
              ...state.executions,
              [id]: { ...current, output: (current.output + text).slice(-65536) },
            },
          }
        : state
    }),
  finish: (id, code, success, timedOut = false) => {
    set((state) => {
      const current = state.executions[id]
      return current
        ? {
            executions: {
              ...state.executions,
              [id]: {
                ...current,
                code,
                status: timedOut
                  ? 'timeout'
                  : success
                    ? 'success'
                    : code === null
                      ? 'stopped'
                      : 'failed',
                reaped: true,
              },
            },
          }
        : state
    })
    if (releaseWhenIdle)
      queueMicrotask(() => {
        if (releaseWhenIdle) disposeTaskEvents()
      })
  },
}))
