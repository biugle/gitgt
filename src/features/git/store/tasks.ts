import { create } from 'zustand'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { api, type TaskDefinition } from '../lib/ipc'
import { recordCapturedError } from '../../../lib/error-log-api'
export type TaskExecution = {
  id: string
  root: string
  taskId: string
  label: string
  command: string
  cwd: string
  output: string
  status: 'starting' | 'running' | 'success' | 'failed' | 'stopped'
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
      listen<{ id: string; code: number | null; success: boolean }>('task:exit', ({ payload }) =>
        useTaskStore.getState().finish(payload.id, payload.code, payload.success),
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
  useTaskStore.setState({ executions: {} })
}
export const useTaskStore = create<{
  executions: Record<string, TaskExecution>
  run: (root: string, task: TaskDefinition) => Promise<string>
  stop: (id: string) => Promise<void>
  append: (id: string, text: string) => void
  finish: (id: string, code: number | null, success: boolean) => void
}>((set, get) => ({
  executions: {},
  run: async (root, task) => {
    releaseWhenIdle = false
    const id = crypto.randomUUID()
    set((state) => ({
      executions: {
        ...Object.fromEntries(
          Object.entries(state.executions).filter(([, item]) => item.reaped === false),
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
        : {}
    }),
  finish: (id, code, success) => {
    set((state) => {
      const current = state.executions[id]
      return current
        ? {
            executions: {
              ...state.executions,
              [id]: {
                ...current,
                code,
                status: success ? 'success' : code === null ? 'stopped' : 'failed',
                reaped: true,
              },
            },
          }
        : {}
    })
    if (releaseWhenIdle) queueMicrotask(() => disposeTaskEvents())
  },
}))
