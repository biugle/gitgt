import { expect, it, vi } from 'vitest'
import { nativeCall } from './lib/api'
import { emptyWorkspace } from './lib/workspace'
import { scanRepositories } from './workspace-scan'
import { scanCatalog } from './workspace-scan-copy'
vi.mock('./lib/api', () => ({ nativeCall: vi.fn() }))
it('lets each selected project choose a group and writes only after the second confirmation', async () => {
  vi.mocked(nativeCall)
    .mockResolvedValueOnce('/demo')
    .mockResolvedValueOnce([
      { name: 'Demo <one>', root: '/demo/one', isWorktree: false },
      { name: 'Demo two', root: '/demo/two', isWorktree: false },
      { name: 'Known', root: '/demo/known', isWorktree: false },
    ])
  const state = {
    ...emptyWorkspace(),
    groups: [
      { id: 'default', name: '' },
      { id: 'team', name: 'Team' },
    ],
    recent: [
      {
        id: 'known',
        name: 'Known',
        root: '/demo/known',
        groupId: 'default',
        openedAt: 1,
        isWorktree: false,
      },
    ],
  }
  const save = vi.fn()
  const forms: HTMLFormElement[] = []
  const submit: Array<(form: HTMLFormElement) => Promise<unknown>> = []
  const show = (
    _title: string,
    body: string,
    callback: (form: HTMLFormElement) => Promise<unknown>,
  ) => {
    const form = document.createElement('form')
    form.innerHTML = body
    forms.push(form)
    submit.push(callback)
    return form
  }
  await scanRepositories({
    locale: 'en',
    t: (key) => key,
    state: () => state,
    save,
    show,
    alive: () => true,
  })
  expect(forms[0].querySelectorAll('table tbody tr')).toHaveLength(2)
  expect(forms[0].querySelector('one')).toBeNull()
  expect(forms[0].textContent).not.toContain('Known')
  const all = forms[0].querySelector<HTMLInputElement>('[name="select-all"]')!
  all.checked = false
  all.dispatchEvent(new Event('change', { bubbles: true }))
  expect(forms[0].querySelectorAll('[name="repository"]:checked')).toHaveLength(0)
  all.checked = true
  all.dispatchEvent(new Event('change', { bubbles: true }))
  expect(forms[0].querySelectorAll('[name="repository"]:checked')).toHaveLength(2)
  forms[0].querySelector<HTMLInputElement>('[name="repository"][value="1"]')!.checked = false
  forms[0]
    .querySelector<HTMLInputElement>('[name="repository"][value="1"]')!
    .dispatchEvent(new Event('change', { bubbles: true }))
  expect(all.indeterminate).toBe(true)
  forms[0].querySelector<HTMLSelectElement>('[name="group-0"]')!.value = 'team'
  await submit[0](forms[0])
  expect(save).not.toHaveBeenCalled()
  expect(forms[1].querySelectorAll('tbody tr')).toHaveLength(1)
  expect(forms[1].textContent).toContain('Team')
  await submit[1](forms[1])
  expect(save).toHaveBeenCalledOnce()
  expect(save.mock.calls[0][0].recent).toEqual([
    expect.objectContaining({ root: '/demo/one', groupId: 'team' }),
    expect.objectContaining({ root: '/demo/known' }),
  ])
  expect(save.mock.calls[0][0].tabs).toEqual([])
})
it('keeps scanner catalogs in separate language files with identical keys and placeholders', async () => {
  const reference = await scanCatalog('en')
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'fr', 'es', 'ru'] as const) {
    const catalog = await scanCatalog(locale)
    expect(Object.keys(catalog)).toEqual(Object.keys(reference))
    expect(catalog.导入数量上限).toContain('{count}')
  }
})
