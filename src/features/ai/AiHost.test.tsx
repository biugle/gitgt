import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useSettings } from '../git/store/settings'
import AiHost from './AiHost'
import { aiApi } from './api'
import { normalizeAi } from './preferences'
import { openAi, attachAi, aiAttachments, reviewAi } from './entry'

it('preserves the latest dialog intent across repeated dismissals and ignores callbacks from the old view', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(aiApi, 'history').mockResolvedValue({ messages: [], usage: [] })
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  const previous = useSettings.getState().ai
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex', aoraEnabled: false }) })
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  const root = '/ai-dialog'
  const toggle = () =>
    window.dispatchEvent(new CustomEvent('gitgt:mascot-toggle', { detail: root }))
  const bubble = () => document.querySelector('.ai-bubble')
  const dismiss = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  try {
    await act(async () => renderer.render(<AiHost root={root} name="demo" />))
    await act(async () => openAi(root))
    expect(bubble()).not.toBeNull()
    expect(bubble()?.querySelector<HTMLElement>('strong')?.dataset.tip).toBe('AI Agent · demo')
    await act(async () => {
      dismiss()
      vi.advanceTimersByTime(200)
      dismiss()
    })
    expect(bubble()?.classList.contains('ai-closing')).toBe(true)
    await act(async () => {
      toggle()
      vi.advanceTimersByTime(400)
    })
    expect(bubble()?.classList.contains('ai-closing')).toBe(false)
    await act(async () => dismiss())
    await act(async () => {
      vi.advanceTimersByTime(200)
      dismiss()
      vi.advanceTimersByTime(120)
    })
    expect(bubble()).toBeNull()
    await act(async () => toggle())
    expect(bubble()).not.toBeNull()
    await act(async () => dismiss())
  } finally {
    await act(async () => renderer.unmount())
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
  expect(bubble()).toBeNull()
})

it('coalesces hidden stream chunks, resumes the latest text and leaves no waiting timer after completion', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(aiApi, 'history').mockResolvedValue({
    messages: [{ role: 'assistant', text: 'Quote me', at: 1 }],
    usage: [],
  })
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  vi.spyOn(aiApi, 'context').mockResolvedValue({
    fingerprint: 'x',
    estimatedTokens: 10,
    large: false,
    truncated: false,
  })
  let push!: (text: string, reset?: boolean) => void
  let finish!: () => void
  vi.spyOn(aiApi, 'run').mockImplementation((_request, onText) => {
    push = onText!
    return new Promise((resolve) => {
      finish = () => resolve({ text: 'final', recovered: false })
    })
  })
  const previous = useSettings.getState().ai
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex', aoraEnabled: false }) })
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  const root = '/ai-stream'
  const content = () => document.querySelector('.ai-live-message')?.textContent
  try {
    await act(async () => renderer.render(<AiHost root={root} name="demo" />))
    await act(async () =>
      openAi(root, { label: 'test', scope: { kind: 'chat' }, prompt: 'test', conversation: false }),
    )
    expect(document.querySelector('.ai-waiting')).not.toBeNull()
    await act(async () => window.dispatchEvent(new Event('blur')))
    await act(async () => {
      push('discard')
      push('visible', true)
      for (let i = 0; i < 500; i++) push('!')
      vi.advanceTimersByTime(5000)
    })
    expect(content()).toBeUndefined()
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => vi.advanceTimersByTime(500))
    expect(content()).toBe('visible' + '!'.repeat(500))
    expect(document.querySelector('.ai-waiting')).toBeNull()
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('.ai-message.ai-assistant .ai-row button:nth-child(2)')!
        .click(),
    )
    const file = { kind: 'changes' as const, paths: ['src/card.ts'] }
    await act(async () => attachAi(root, file, 'src/card.ts'))
    const input = document.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        input,
        'next',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(document.querySelector('.ai-queue')?.textContent).toBe('> Quote me\nnext\nsrc/card.ts')
    expect(aiAttachments(root)).toEqual([])
    expect(document.querySelector('.ai-reply-target')).toBeNull()
    await act(async () => finish())
    expect(content()).toBe('final')
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(vi.mocked(aiApi.run).mock.calls[1][0].prompt).toContain('> Quote me\nnext')
    expect(vi.mocked(aiApi.run).mock.calls[1][0].scope.items).toEqual([file])
    await act(async () => finish())
    await act(async () => reviewAi(root, { kind: 'staged' }, 'Vérifier avant validation', 'risk'))
    expect(vi.mocked(aiApi.run).mock.calls[2][0].prompt).toContain('RiskLevel: 1-5')
    await act(async () => finish())
    await act(async () => reviewAi(root, { kind: 'changes' }, 'Résumé'))
    const summary = vi.mocked(aiApi.run).mock.calls[3][0].prompt
    expect(summary).toContain('Score: <integer 0-100>')
    expect(summary).not.toContain('审查正确性')
    expect(summary).not.toContain('RiskLevel:')
    await act(async () => finish())
    await act(async () =>
      reviewAi(root, { kind: 'branch', revision: 'refs/heads/main' }, 'Compare', 'compare'),
    )
    const compare = vi.mocked(aiApi.run).mock.calls[4][0].prompt
    expect(compare).toContain('refs/heads/main')
    expect(compare).not.toContain('Score:')
    expect(compare).not.toContain('RiskLevel:')
    await act(async () => finish())
  } finally {
    await act(async () => renderer.unmount())
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('keeps multiline quotes in the composer, supports expansion and removal and preserves Unicode', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const text = '第一行\n第二行\n' + '星'.repeat(391) + '🌟' + '尾'.repeat(100)
  vi.spyOn(aiApi, 'history').mockResolvedValue({
    messages: [
      { role: 'assistant', text, at: 1 },
      {
        role: 'assistant',
        at: 2,
        text: 'Summary: Check the migration\nRiskLevel: 2\nRisk: CRITICAL\n高风险：缺少回滚步骤\n```text\nRiskLevel: 1\nScore: 80\n```',
      },
    ],
    usage: [],
  })
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  const previous = useSettings.getState().ai
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex', aoraEnabled: false }) })
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  try {
    await act(async () => renderer.render(<AiHost root="/quote" name="demo" />))
    await act(async () => openAi('/quote'))
    expect(document.querySelector('.ai-risk-grade--5')).not.toBeNull()
    expect(document.querySelector('.ai-score-badge')).toBeNull()
    expect(document.querySelector('.ai-markdown pre')?.textContent).toContain('RiskLevel: 1')
    expect(document.querySelector('.ai-bubble')?.textContent).toContain('高风险：缺少回滚步骤')
    const click = async (selector: string) =>
      act(async () => document.querySelector<HTMLButtonElement>(selector)!.click())
    await click('.ai-message.ai-assistant .ai-row button:nth-child(2)')
    const quote = document.querySelector<HTMLElement>('.ai-composer .ai-reply-text')!
    expect(quote.textContent).toBe('> 第一行\n> 第二行\n> ' + '星'.repeat(391) + '🌟')
    expect(quote.dataset.expanded).toBe('false')
    expect(document.activeElement).toBe(document.querySelector('textarea'))
    await click('.ai-reply-target [aria-expanded]')
    expect(quote.dataset.expanded).toBe('true')
    await click('.ai-reply-target button:last-child')
    expect(document.querySelector('.ai-reply-target')).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
