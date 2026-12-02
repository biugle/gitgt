import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRepairDialog } from './GitRepairDialog'
import { api } from '../lib/ipc'
import { useUi } from '../store/ui'
import { t } from '../i18n'

vi.mock('../store/git', () => ({
  branchMutation: vi.fn(async (_root: string, _action: string, run: () => Promise<void>) => {
    await run()
    return true
  }),
}))

it('confirms once and preserves changes by default when repairing', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const head = 'a'.repeat(40)
  const preview = vi.spyOn(api, 'gitRepairPreview').mockResolvedValue({
    locks: [],
    head,
    target: 'main',
    targetHead: head,
    operation: null,
    remotes: [],
    issues: [],
    resetPreview: null,
  })
  const apply = vi.spyOn(api, 'gitRepairApply').mockResolvedValue({
    removedLocks: [],
    reports: [],
    target: 'main',
  })
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<GitRepairDialog root="/test/repair" onClose={() => {}} />))
    const reset = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.graph.resetPrimary')}"]`,
    )
    expect(reset?.checked).toBe(false)
    const button = [...host.querySelectorAll('button')].find(
      (item) => item.textContent === t('git.repair.apply'),
    )!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith(
      '/test/repair',
      expect.objectContaining({
        resetChanges: false,
        syncRemotes: true,
        confirmed: true,
        target: 'main',
      }),
    )
    expect(preview).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
