import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import {
  clearWindowNotices,
  currentNotice,
  currentNoticeAction,
  notify,
} from '../../../shared/notice'
import { t } from '../i18n'
import { api } from '../lib/ipc'
import * as gitErrors from '../lib/gitErrors'
import { useCommitArchive } from './useCommitArchive'

afterEach(() => {
  clearWindowNotices()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const view = createRoot(host)
  let resolve!: (saved: boolean) => void, reject!: (error: unknown) => void
  const archive = vi.spyOn(api, 'gitExportArchive').mockReturnValue(
    new Promise<boolean>((ok, fail) => {
      resolve = ok
      reject = fail
    }),
  )
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const log = vi.spyOn(gitErrors, 'logGitError').mockImplementation(() => {})
  function Menu({ root, inactive }: { root: string; inactive: boolean }) {
    const [entry] = useCommitArchive(root, inactive).items('d'.repeat(40))
    if (entry.type === 'separator') throw new Error('Expected ZIP menu item')
    return (
      <button disabled={entry.disabled} onClick={entry.onClick}>
        {entry.label}
      </button>
    )
  }
  const render = async (root: string, inactive = false) =>
    act(async () => view.render(<Menu root={root} inactive={inactive} />))
  const start = async () => {
    await render('/first')
    await act(async () => host.querySelector('button')!.click())
    return archive.mock.calls[0][1]
  }
  return {
    cancel,
    log,
    start,
    render,
    resolve,
    reject,
    dispose: () => act(async () => view.unmount()),
  }
}

it('keeps the same export cancellable after a rejected stop, and reports the actual outcome', async () => {
  const job = setup()
  try {
    const id = await job.start()
    job.cancel.mockRejectedValueOnce(new Error('token=testSecret'))
    await act(async () => currentNoticeAction()!.run())
    expect(currentNotice()).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('[redacted]'),
    })
    expect(currentNotice()?.message).not.toContain('testSecret')
    expect(currentNoticeAction()?.disabled).toBe(false)
    await act(async () => currentNoticeAction()!.run())
    expect(job.cancel.mock.calls).toEqual([[id], [id]])
    await act(async () => job.resolve(true))
    expect(currentNotice()).toMatchObject({ kind: 'success', message: t('已导出源码 ZIP') })
    expect(currentNoticeAction()).toBeUndefined()
  } finally {
    await job.dispose()
  }
})

it.each([true, false])(
  'distinguishes cancellation from redacted export failures (cancelled=%s)',
  async (cancelled) => {
    const job = setup()
    try {
      await job.start()
      await act(async () =>
        job.reject(
          cancelled
            ? { code: 'git.readCancelled' }
            : new Error('https://user:secret@example.org/repo'),
        ),
      )
      expect(currentNoticeAction()).toBeUndefined()
      if (cancelled) {
        expect(currentNotice()).toMatchObject({ kind: 'warning', message: t('已取消导出源码 ZIP') })
        expect(job.log).not.toHaveBeenCalled()
      } else {
        expect(currentNotice()).toMatchObject({
          kind: 'error',
          message: expect.stringContaining('[redacted]'),
        })
        expect(currentNotice()?.message).not.toContain('secret')
        expect(job.log).toHaveBeenCalledTimes(1)
      }
    } finally {
      await job.dispose()
    }
  },
)

it.each(['switch', 'suspend', 'unmount'])(
  'releases only the owning export on %s and ignores stale results',
  async (mode) => {
    const job = setup()
    let mounted = true
    try {
      const id = await job.start()
      const action = currentNoticeAction()!
      notify('Newer message', 'info')
      if (mode === 'unmount') {
        await job.dispose()
        mounted = false
      } else await job.render(mode === 'switch' ? '/second' : '/first', mode === 'suspend')
      expect(currentNoticeAction()).toBeUndefined()
      await act(async () => action.run())
      expect(job.cancel.mock.calls).toEqual([[id]])
      await act(async () => job.reject(new Error('stale')))
      expect(job.log).not.toHaveBeenCalled()
      expect(currentNotice()?.message).toBe('Newer message')
    } finally {
      if (mounted) await job.dispose()
    }
  },
)
