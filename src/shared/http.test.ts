import { expect, it } from 'vitest'
import { readLimitedJson, withTimeout } from './http'
it('bounds JSON while streaming and cancels an oversized body', async () => {
  expect(await readLimitedJson(new Response('{"valid":true}'), 100)).toEqual({ valid: true })
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(80))
      controller.enqueue(new Uint8Array(80))
    },
    cancel() {
      cancelled = true
    },
  })
  await expect(readLimitedJson(new Response(stream), 100)).rejects.toThrow('size limit')
  expect(cancelled).toBe(true)
})
it('aborts a stalled explicit request and clears its timeout after completion', async () => {
  await expect(
    withTimeout(
      (signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
      5,
    ),
  ).rejects.toThrow('aborted')
  expect(await withTimeout(async () => 'ready', 5)).toBe('ready')
})
