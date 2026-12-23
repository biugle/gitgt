import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import ConflictContent from './GitConflictPreview'
import { useGitConflictPreview } from '../lib/useGitConflictPreview'
const file = { path: 'file', status: 'UU' }
function GitConflictPreview({
  root,
  rel: _rel,
  epoch,
  ...props
}: Omit<Parameters<typeof ConflictContent>[0], 'data' | 'refreshing'> & {
  root: string
  rel: string
  epoch: number
}) {
  const preview = useGitConflictPreview(root, file, epoch)
  return <ConflictContent {...props} data={preview.data} refreshing={preview.refreshing} />
}
import { api } from '../lib/ipc'
it('targets only the chosen conflict block with its file fingerprint and cancels reads on close', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(api, 'gitConflictPreview').mockResolvedValue({
    fingerprint: 'snapshot',
    blocks: [
      {
        id: 'first',
        before: 'prefix\n' + Array.from({ length: 14 }, (_, i) => `context ${i}\n`).join(''),
        ours: 'current one\n',
        theirs: 'incoming one\n',
        startLine: 2,
        endLine: 6,
      },
      {
        id: 'second',
        before: 'middle\n',
        ours: 'current two\n',
        theirs: 'incoming two\n',
        startLine: 8,
        endLine: 12,
      },
    ],
    trailing: 'suffix\n',
    truncated: false,
  })
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined),
    resolve = vi.fn().mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitConflictPreview
          root="/repo"
          rel="file"
          epoch={0}
          patch={
            '@@ -1 +0,0 @@\n-old prefix\n@@ -2,0 +1,15 @@\n+prefix\n' +
            Array.from({ length: 14 }, (_, i) => `+context ${i}\n`).join('')
          }
          focused
          currentTitle="Current side (ours)"
          incomingTitle="Incoming side (theirs)"
          locked={false}
          currentLabel="Current"
          incomingLabel="Incoming"
          onResolve={resolve}
        />,
      ),
    )
    expect(host.textContent).toContain('current one')
    expect(host.textContent).toContain('incoming two')
    expect(host.querySelector('[data-conflict-context=removed]')?.textContent).toBe('old prefix\n')
    expect(host.querySelector('[data-conflict-context=added]')?.textContent).toBe(
      'prefix\ncontext 0\ncontext 1\n',
    )
    expect(host.querySelector('[data-conflict-side=current]')?.textContent).toContain(
      'Current side (ours)',
    )
    expect(host.querySelector('[data-conflict-side=incoming]')?.textContent).toContain(
      'Incoming side (theirs)',
    )
    expect(host.textContent).toContain('middle')
    expect(host.textContent).toContain('suffix')
    const folded = host.querySelector('details')!
    expect(folded.open).toBe(false)
    expect(folded.textContent).toContain('context 7')
    const range = document.createRange()
    range.selectNodeContents(host.querySelector('.diff-selectable')!)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    const copy = new Event('copy', { bubbles: true, cancelable: true })
    const setData = vi.fn()
    Object.defineProperty(copy, 'clipboardData', { value: { setData } })
    host.querySelector('.diff-selectable')!.dispatchEvent(copy)
    expect(setData).toHaveBeenCalledWith('text/plain', expect.stringContaining('prefix\n'))
    expect(setData.mock.calls[0][1]).not.toContain('Current side (ours)')
    expect(setData.mock.calls[0][1]).not.toContain('Incoming side (theirs)')
    expect(setData.mock.calls[0][1]).not.toContain('context 7')
    window.getSelection()!.removeAllRanges()

    const button = [...host.querySelectorAll('section')][1].querySelectorAll('button')[1]
    await act(async () => button.click())
    expect(resolve).toHaveBeenCalledExactlyOnceWith('theirs', {
      id: 'second',
      fingerprint: 'snapshot',
    })
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    expect(cancel).toHaveBeenCalledWith(expect.stringContaining('conflict-preview:'))
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps its scroll container while a resolved block reloads and preserves position', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const initial = {
    fingerprint: 'first',
    truncated: false,
    trailing: 'tail\n',
    blocks: [
      {
        id: 'first',
        before: 'prefix\n',
        ours: 'ours\n',
        theirs: 'theirs\n',
        startLine: 2,
        endLine: 6,
      },
      {
        id: 'second',
        before: 'context\n',
        ours: 'next ours\n',
        theirs: 'next theirs\n',
        startLine: 8,
        endLine: 12,
      },
    ],
  }
  let finish!: (value: typeof initial) => void
  vi.spyOn(api, 'gitConflictPreview')
    .mockResolvedValueOnce(initial)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const props = {
    root: '/repo',
    rel: 'file',
    patch: '',
    locked: false,
    currentTitle: 'Current',
    incomingTitle: 'Incoming',
    currentLabel: 'Current',
    incomingLabel: 'Incoming',
    onResolve: vi.fn(async () => {
      await act(async () => renderer.render(<GitConflictPreview {...props} epoch={1} />))
    }),
  }
  try {
    await act(async () => renderer.render(<GitConflictPreview {...props} epoch={0} />))
    const scroll = host.querySelector<HTMLDivElement>('.diff-selectable')!
    scroll.scrollTop = 250
    scroll.dispatchEvent(new Event('scroll'))
    await act(async () => host.querySelector<HTMLButtonElement>('section button')!.click())
    expect(host.querySelector('.diff-selectable')).toBe(scroll)
    expect(scroll.scrollTop).toBe(250)
    await act(async () =>
      finish({
        ...initial,
        fingerprint: 'second',
        blocks: [{ ...initial.blocks[1], id: 'moved', before: 'prefix\nours\ncontext\n' }],
      }),
    )
    expect(host.querySelector('.diff-selectable')).toBe(scroll)
    expect(scroll.scrollTop).toBe(250)
    expect(host.querySelectorAll('section')).toHaveLength(1)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
