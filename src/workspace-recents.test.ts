import { afterEach, describe, expect, it, vi } from 'vitest'
import { showRepositories } from './workspace-recents'
import type { Repository } from './lib/workspace'

describe('known repository picker', () => {
  afterEach(() => document.body.replaceChildren())

  it('shows a compact result list and an accessible close control in the title row', () => {
    const dialog = document.createElement('dialog')
    dialog.innerHTML =
      '<form><h2>Open existing repository</h2><div class="repository-dialog-body"></div><button type="submit">Open</button></form>'
    document.body.append(dialog)
    const form = dialog.querySelector('form')!
    const close = vi.fn()
    const repository: Repository = {
      id: '/repo',
      root: '/repo',
      name: 'repo',
      groupId: 'default',
      isWorktree: false,
    }

    showRepositories({
      list: [repository],
      t: (key) => key,
      groupName: () => 'Default',
      show: (_title, body) => {
        form.querySelector('.repository-dialog-body')!.innerHTML = body
        return form
      },
      close,
      closeLabel: 'Close',
      open: vi.fn(async () => {}),
    })

    const closeButton = form.querySelector<HTMLButtonElement>('[data-close-repositories]')!
    expect(closeButton.getAttribute('aria-label')).toBe('Close')
    expect(closeButton.title).toBe('Close')
    expect(closeButton.closest('.all-repositories-heading')?.querySelector('h2')?.textContent).toBe(
      'Open existing repository',
    )
    expect(form.querySelector('.all-repositories button')).not.toBeNull()
    expect(form.querySelector('.repository-group-name')?.textContent).toBe('Default')
    closeButton.click()
    expect(close).toHaveBeenCalledOnce()
  })
})
