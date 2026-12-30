import { expect, it, vi } from 'vitest'
import { readLimitedJson, withTimeout } from './http'
it.each([403, 404, 503])('cancels the body and preserves HTTP %s', async (status) => {
  const cancel = vi.fn().mockRejectedValue(new Error('stream closed'))
  const body = new ReadableStream<Uint8Array>({ cancel })
  await expect(readLimitedJson(new Response(body, { status }), 100)).rejects.toThrow(
    `Request failed: ${status}`,
  )
  expect(cancel).toHaveBeenCalledOnce()
  expect(body.locked).toBe(false)
})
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

it('preserves UTF-8 split across chunks at the exact byte limit', async () => {
  const value = '界'.repeat(4200)
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  for (const length of [13, 8192, bytes.length]) {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += length)
          controller.enqueue(bytes.subarray(i, i + length))
        controller.close()
      },
    })
    expect(await readLimitedJson(new Response(stream), bytes.length)).toBe(value)
    expect(stream.locked).toBe(false)
  }
})
it('reports an oversized body even when the transport never confirms cancellation', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(101))
    },
    cancel: () => new Promise(() => {}),
  })
  await expect(readLimitedJson(new Response(stream), 100)).rejects.toThrow('size limit')
  expect(stream.locked).toBe(false)
})
