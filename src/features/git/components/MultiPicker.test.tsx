import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { MultiPicker } from './MultiPicker'

it('truncates the selected summary, caps additions and still allows removing values', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)

  function PickerHost() {
    const [value, setValue] = useState(['main', 'release'])
    return (
      <MultiPicker
        label="Projects"
        value={value}
        options={[
          { id: 'main', label: 'Main project' },
          { id: 'release', label: 'Release project' },
          { id: 'web', label: 'Web project' },
        ]}
        onPick={setValue}
        maxSelected={2}
        emptyLabel="Select projects"
        emptyMenuLabel="No projects"
      />
    )
  }

  try {
    await act(async () => renderer.render(<PickerHost />))
    const picker = host.querySelector<HTMLButtonElement>('button[aria-label="Projects"]')!
    expect(picker.title).toContain('2/2')
    expect(picker.querySelector('span')?.className).toContain('truncate')
    await act(async () => picker.click())

    const webOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.trim() === 'Web project')!
    const mainOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.trim() === 'Main project')!
    expect(webOption.disabled).toBe(true)
    expect(mainOption.disabled).toBe(false)

    await act(async () => mainOption.click())
    const availableWebOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.textContent?.trim() === 'Web project')!
    expect(availableWebOption.disabled).toBe(false)
    await act(async () => availableWebOption.click())
    expect(picker.textContent).toContain('Release project, Web project')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
