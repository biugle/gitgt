import { expect, it } from 'vitest'
import { waitForNativeOperationsIdle } from './native-operation-idle'
import { trackNativeOperation } from './native-operations'

it('waits for tracked native operations to finish before resolving idle', async () => {
  let complete!: () => void
  const operation = trackNativeOperation(new Promise<void>((resolve) => (complete = resolve)))
  const idle = waitForNativeOperationsIdle()
  let settled = false
  void idle.then(() => (settled = true))
  await Promise.resolve()
  expect(settled).toBe(false)

  complete()
  await expect(operation).resolves.toBeUndefined()
  await expect(idle).resolves.toBeUndefined()
})

it('removes cancelled install waiters while the native operation continues safely', async () => {
  let complete!: () => void
  const operation = trackNativeOperation(new Promise<void>((resolve) => (complete = resolve)))
  const controller = new AbortController()
  const idle = waitForNativeOperationsIdle(controller.signal)
  controller.abort()
  await expect(idle).rejects.toThrow('preparation was cancelled')

  complete()
  await expect(operation).resolves.toBeUndefined()
  await expect(waitForNativeOperationsIdle()).resolves.toBeUndefined()
})
