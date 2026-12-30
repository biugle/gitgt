import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useSettings } from '../git/store/settings'
import { useUi } from '../git/store/ui'
import AiHost from './AiHost'
import { aiApi } from './api'
import { normalizeAi } from './preferences'
import {
  openAi,
  attachAi,
  aiAttachments,
  clearAiAttachments,
  aiForegroundActive,
  aiLabel,
  reviewAi,
  explainAiExcerpt,
  checkAi,
} from './entry'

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
    const panel = bubble()
    expect(panel?.querySelector<HTMLElement>('strong')?.dataset.tip).toBe('AI Agent · demo')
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
    expect(bubble()).toBe(panel)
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

it('does not restore the previous history when reopening during a confirmed clear', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = '/clearing-history'
  const previous = useSettings.getState().ai
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex', aoraEnabled: false }) })
  vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  const history = vi.spyOn(aiApi, 'history').mockResolvedValue({
    messages: [{ role: 'assistant', text: 'Discarded reply', at: 1 }],
    usage: [],
  })
  let finish!: () => void
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  const clear = vi.spyOn(aiApi, 'clear').mockReturnValue(pending)
  const container = document.body.appendChild(document.createElement('div'))
  const renderer = createRoot(container)
  try {
    await act(async () => renderer.render(<AiHost root={root} name="demo" />))
    await act(async () => openAi(root))
    const bubble = () => document.querySelector('.ai-bubble')!
    expect(bubble().textContent).toContain('Discarded reply')
    await act(async () => bubble().querySelector<HTMLButtonElement>('button.text-danger')!.click())
    expect(clear).toHaveBeenCalledWith(root)
    const reads = history.mock.calls.length
    await act(async () => openAi(root))
    expect(history).toHaveBeenCalledTimes(reads)
    await act(async () => finish())
    expect(bubble().textContent).not.toContain('Discarded reply')
    history.mockResolvedValue({ messages: [], usage: [] })
    await act(async () => openAi(root))
    expect(history).toHaveBeenCalledTimes(reads + 1)
  } finally {
    finish()
    await act(async () => renderer.unmount())
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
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
  let finish!: (history?: Awaited<ReturnType<typeof aiApi.history>>) => void
  vi.spyOn(aiApi, 'run').mockImplementation((_request, onText) => {
    push = onText!
    return new Promise((resolve) => {
      finish = (history) => resolve({ text: 'final', recovered: false, history })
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
    await act(async () => {
      push('首段回复')
      vi.advanceTimersByTime(16)
    })
    expect(content()).toContain('首段回复')
    await act(async () => {
      push('🌟')
      vi.advanceTimersByTime(16)
    })
    expect(content()).toContain('首段回复🌟')
    await act(async () => {
      push('👩🏽‍💻已完成代码检查')
      vi.advanceTimersByTime(16)
    })
    expect(content()).toBe('首段回复🌟👩🏽‍💻✦')
    await act(async () => vi.advanceTimersByTime(180))
    expect(content()).toBe('首段回复🌟👩🏽‍💻已完成代码检查')
    await act(async () => {
      push('还有更多内容')
      vi.advanceTimersByTime(16)
    })
    const { dataset } = document.documentElement
    const initial = dataset.reduceMotion
    try {
      for (const reduce of ['true', 'false']) {
        await act(async () => {
          dataset.reduceMotion = reduce
        })
        expect(content()).toMatch(/还有更多内容$/)
      }
    } finally {
      if (initial === undefined) delete dataset.reduceMotion
      else dataset.reduceMotion = initial
    }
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
    await act(async () => {
      push('z'.repeat(16000) + '最后一行')
      vi.advanceTimersByTime(32)
    })
    expect(content()).toContain('最后一行')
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
    const historyReads = vi.mocked(aiApi.history).mock.calls.length
    await act(async () =>
      finish({ messages: [{ role: 'assistant', text: 'final', at: 2 }], usage: [] }),
    )
    expect(vi.mocked(aiApi.history)).toHaveBeenCalledTimes(historyReads)
    expect(content()).toBeUndefined()
    expect(document.querySelector('.ai-message.ai-assistant')?.textContent).toContain('final')
    await act(async () => {
      push('late')
      vi.advanceTimersByTime(32)
    })
    expect(content()).toBeUndefined()
    vi.mocked(aiApi.context).mockResolvedValueOnce({
      fingerprint: 'partial',
      estimatedTokens: 10,
      large: false,
      truncated: true,
    })
    await act(async () => reviewAi(root, { kind: 'staged' }, 'Vérifier avant validation', 'risk'))
    const risk = vi.mocked(aiApi.run).mock.calls[2][0].prompt
    expect(risk).toContain('RiskLevel: 1-5')
    expect(risk).toContain('代码逻辑、语法、类型、导入导出和功能回归')
    expect(risk).toContain('风险或关键证据缺失')
    expect(risk).toContain('请用户确认')
    expect(risk).toContain('The supplied evidence is partial')
    expect(risk).toContain('Triage by impact')
    expect(risk).toContain('Skip deep review of cosmetic or behavior-neutral changes')
    expect(risk).toContain('regardless of size')
    expect(risk).toContain('stop after the conclusion and grade')
    expect(risk).toContain('5 only for a demonstrated blocker')
    expect(risk).toContain('only if missing evidence affects a material decision')
    expect(risk).toContain('只关注暂存差异')
    expect(risk).not.toMatch(/every changed hunk|one-line edits|逐个文件|微小改动/)
    await act(async () => finish())
    await act(async () => reviewAi(root, { kind: 'changes' }, 'Résumé'))
    const summary = vi.mocked(aiApi.run).mock.calls[3][0].prompt
    expect(summary).toContain('Score: <integer 0-100>')
    expect(summary).not.toContain('功能回归')
    expect(summary).not.toContain('The supplied evidence is partial')
    expect(summary).not.toContain('RiskLevel:')
    await act(async () => finish())
    await act(async () =>
      reviewAi(root, { kind: 'branch', revision: 'refs/heads/main' }, 'Compare', 'compare'),
    )
    const compare = vi.mocked(aiApi.run).mock.calls[4][0].prompt
    expect(compare).toContain('refs/heads/main')
    expect(compare).toContain('跳过共同内容和无关历史')
    expect(compare).not.toContain('Score:')
    expect(compare).not.toContain('RiskLevel:')
    await act(async () => finish())
    await act(async () =>
      checkAi(root, { kind: 'changes' }, aiLabel(useSettings.getState().locale, 'AI 检查')),
    )
    const result = vi.mocked(aiApi.run).mock.calls[5][0]
    expect(result.carryHistory).toBe(true)
    expect(result.prompt).toContain('实际行为记录')
    expect(result.prompt).toContain('检查工作区全部变更是否存在实际问题或遗漏')
    expect(result.prompt).not.toContain('工作结果总结')
    expect(result.prompt).not.toContain('RiskLevel:')
    await act(async () => finish())
    await act(async () =>
      explainAiExcerpt(root, { kind: 'staged' }, 'Selection', '-before\n+after'),
    )
    const excerpt = vi.mocked(aiApi.run).mock.calls[6][0].prompt
    expect(excerpt).toContain('只分析此片段')
    expect(excerpt).not.toContain('Score:')
    expect(excerpt).not.toContain('Triage by impact')
    await act(async () => finish())
    const apply = vi.fn()
    for (const context of [{ omitted: true }, { truncated: true }, { large: true }]) {
      vi.mocked(aiApi.context).mockResolvedValueOnce({
        fingerprint: 'conflict',
        estimatedTokens: 10,
        truncated: false,
        large: false,
        ...context,
      })
      await act(async () =>
        openAi(root, {
          label: 'Resolve',
          scope: { kind: 'conflict' },
          prompt: 'Resolve selected lines',
          autoApply: () => true,
          canApply: () => true,
          onResult: apply,
        }),
      )
      if (context.large) {
        await act(async () =>
          document.querySelectorAll<HTMLButtonElement>('.ai-decision button')[1].click(),
        )
      }
      expect(vi.mocked(aiApi.run).mock.calls.at(-1)![0].prompt).toContain('Set certain=false')
      await act(async () => finish())
      expect(apply).not.toHaveBeenCalled()
      expect(
        Array.from(document.querySelectorAll('button')).some(
          (button) => button.textContent === aiLabel(useSettings.getState().locale, '采用建议'),
        ),
      ).toBe(true)
    }
    const calls = vi.mocked(aiApi.run).mock.calls.length
    const cancel = vi.spyOn(aiApi, 'cancel').mockResolvedValue(undefined)
    for (const match of ['commit', 'tree'] as const) {
      vi.mocked(aiApi.context).mockResolvedValueOnce({
        fingerprint: match,
        estimatedTokens: 10,
        large: false,
        truncated: false,
        branchMatch: match,
      })
      await act(async () =>
        reviewAi(root, { kind: 'branch', revision: 'refs/heads/same' }, 'Compare', 'compare'),
      )
      expect(vi.mocked(aiApi.run)).toHaveBeenCalledTimes(calls)
      expect(cancel).toHaveBeenLastCalledWith(vi.mocked(aiApi.context).mock.calls.at(-1)![2])
      expect(content()).toBe(
        aiLabel(
          useSettings.getState().locale,
          match === 'commit' ? '两分支指向同一提交' : '两分支提交不同但内容一致',
        ),
      )
    }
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
    const searchToggle = `[aria-label="${aiLabel(useSettings.getState().locale, '搜索会话')}"]`
    await click(searchToggle)
    const search = document.querySelector<HTMLInputElement>('.ai-chat-search')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        search,
        'No matches',
      )
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(document.querySelectorAll('.ai-message')).toHaveLength(0)
    await click(searchToggle)
    expect(document.querySelectorAll('.ai-message')).toHaveLength(2)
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

it('isolates worktrees across turns, discards late replies and cancels only the disposed view', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(aiApi, 'history').mockResolvedValue({ messages: [], usage: [] })
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  vi.spyOn(aiApi, 'context').mockResolvedValue({
    fingerprint: 'test',
    estimatedTokens: 10,
    large: false,
    truncated: false,
  })
  const cancel = vi.spyOn(aiApi, 'cancel').mockResolvedValue(undefined)
  const turns = new Map<string, { push: (text: string) => void; finish: () => void }>()
  const run = vi.spyOn(aiApi, 'run').mockImplementation(
    (request, push) =>
      new Promise((resolve) => {
        turns.set(request.prompt.split('\n')[0], {
          push: push!,
          finish: () => resolve({ text: request.prompt, recovered: false }),
        })
      }),
  )
  const previous = useSettings.getState().ai
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex', aoraEnabled: false }) })
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  const a = '/repo'
  const b = '/repo/worktree'
  const submit = (root: string, label: string) =>
    openAi(root, { label, prompt: label, scope: { kind: 'chat' }, conversation: false })
  try {
    await act(async () =>
      renderer.render(
        <>
          <AiHost key={a} root={a} name="A" />
          <AiHost key={b} root={b} name="B" />
        </>,
      ),
    )
    await act(async () => {
      submit(a, 'first')
      submit(b, 'other')
    })
    expect(run.mock.calls.map(([request]) => request.root)).toEqual([a, b])
    const [first, other] = run.mock.calls.map(([request]) => request.id)
    const stop = document.querySelector<HTMLButtonElement>('.ai-send')!
    await act(async () => {
      turns.get('first')!.push('before stop')
      stop.click()
    })
    expect(document.querySelector('.ai-live-message')?.textContent).toBe('before stop')
    expect(cancel.mock.calls).toEqual([[first]])
    expect(aiForegroundActive(b)).toBe(true)
    await act(async () => submit(a, 'next'))
    await act(async () => {
      turns.get('first')!.push('stale')
      turns.get('first')!.finish()
      turns.get('other')!.push('independent')
      turns.get('next')!.push('fresh')
      vi.advanceTimersByTime(32)
    })
    expect(aiForegroundActive(a)).toBe(true)
    expect(document.body.textContent).not.toContain('stale')
    expect(document.body.textContent).toContain('independent')
    expect(document.body.textContent).toContain('fresh')
    await act(async () => renderer.render(<AiHost key={b} root={b} name="B" />))
    expect(cancel.mock.calls).toEqual([[first], [run.mock.calls[2][0].id]])
    expect(aiForegroundActive(a)).toBe(false)
    expect(aiForegroundActive(b)).toBe(true)
    await act(async () => {
      turns.get('next')!.finish()
      turns.get('other')!.finish()
    })
    expect(cancel).not.toHaveBeenCalledWith(other)
    expect(aiForegroundActive(b)).toBe(false)
  } finally {
    await act(async () => renderer.unmount())
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('retries feature requests with their original scope and configured route even with a project model', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const previous = useSettings.getState().ai
  const settings = normalizeAi({
    enabled: true,
    agent: 'codex',
    model: 'global',
    taskRoutes: {
      chat: { agent: 'codex', model: 'default-chat' },
      error: { agent: 'claude', model: 'deep' },
    },
    prompts: { chat: 'chat only' },
  })
  useSettings.setState({ ai: settings })
  const root = '/ai-retry'
  vi.spyOn(aiApi, 'history').mockResolvedValue({
    messages: [],
    usage: [],
    selection: { agent: 'codex', provider: '', model: 'project', effort: '' },
  })
  vi.spyOn(aiApi, 'detect').mockResolvedValue([])
  vi.spyOn(aiApi, 'models').mockResolvedValue([])
  vi.spyOn(aiApi, 'context').mockResolvedValue({
    fingerprint: 'test',
    estimatedTokens: 1,
    large: false,
    truncated: false,
  })
  const run = vi.spyOn(aiApi, 'run').mockRejectedValue(new Error('offline'))
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  try {
    await act(async () => renderer.render(<AiHost root={root} name="retry" />))
    await act(async () => openAi(root))
    for (const kind of ['error', 'staged', 'action', 'conflict'] as const) {
      await act(async () => openAi(root, { label: kind, prompt: 'test', scope: { kind } }))
      const request = run.mock.calls.at(-1)![0]
      expect(request.route.model).toBe(kind === 'error' ? 'deep' : 'global')
      await act(async () =>
        document.querySelector<HTMLButtonElement>('.ai-error-row button')!.click(),
      )
      const retry = run.mock.calls.at(-1)![0]
      expect(retry.id).not.toBe(request.id)
      expect(retry).toEqual({ ...request, id: retry.id })
    }
    const file = { kind: 'changes' as const, paths: ['first.ts'] }
    const second = { kind: 'staged' as const, paths: ['next.ts'] }
    const submit = () => document.querySelector<HTMLButtonElement>('.ai-send')!.click()
    await act(async () => attachAi(root, file, 'first.ts'))
    await act(async () => submit())
    expect(run.mock.calls.at(-1)![0].route.model).toBe('project')
    expect(aiAttachments(root).map((item) => item.scope)).toEqual([file])
    let finish!: () => void
    run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ text: 'done', recovered: false, history: { messages: [], usage: [] } })
        }),
    )
    await act(async () =>
      document.querySelector<HTMLButtonElement>('.ai-error-row button')!.click(),
    )
    expect(run.mock.calls.at(-1)![0].scope.items).toEqual([file])
    expect(aiAttachments(root)).toEqual([])
    await act(async () => attachAi(root, second, 'next.ts'))
    await act(async () =>
      document
        .querySelector('textarea')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(document.querySelector('.ai-queue')?.textContent).toBe('next.ts')
    await act(async () => finish())
    await vi.waitFor(() => expect(run.mock.calls.at(-1)![0].scope.items).toEqual([second]))
  } finally {
    await act(async () => renderer.unmount())
    clearAiAttachments(root)
    container.remove()
    useSettings.setState({ ai: previous })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it.each(['codex', 'antigravity', ''])(
  'waits for history before the first manual turn (project choice %s)',
  async (agent) => {
    const explicit = Boolean(agent)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const previous = useSettings.getState().ai
    const root = '/restore-' + agent
    const route = { agent, model: 'project', effort: 'medium', provider: '' }
    const global = { ...route, agent: 'codex', model: 'global' }
    useSettings.setState({ ai: normalizeAi({ enabled: true, aoraEnabled: false, ...global }) })
    let restore!: () => void
    vi.spyOn(aiApi, 'history').mockImplementation(
      () =>
        new Promise((resolve) => {
          restore = () => resolve({ usage: [], messages: [], selection: explicit ? route : null })
        }),
    )
    vi.spyOn(aiApi, 'detect').mockResolvedValue([])
    vi.spyOn(aiApi, 'models').mockResolvedValue([])
    vi.spyOn(aiApi, 'context').mockResolvedValue({
      fingerprint: 'ctx',
      estimatedTokens: 1,
      large: false,
      truncated: false,
    })
    const run = vi
      .spyOn(aiApi, 'run')
      .mockResolvedValue({ text: 'ok', recovered: false, history: { usage: [], messages: [] } })
    const container = document.body.appendChild(document.createElement('div'))
    const renderer = createRoot(container)
    try {
      await act(async () => renderer.render(<AiHost root={root} name="demo" />))
      await act(async () => openAi(root))
      await act(async () => {
        const input = document.querySelector('textarea')!
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
          input,
          'test',
        )
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => document.querySelector<HTMLButtonElement>('.ai-send')!.click())
      expect(run).not.toHaveBeenCalled()
      await act(async () => restore())
      expect(run).toHaveBeenCalledTimes(1)
      expect(run.mock.calls[0][0]).toMatchObject({
        route: explicit ? route : global,
        inheritChat: !explicit,
      })
    } finally {
      await act(async () => renderer.unmount())
      container.remove()
      useSettings.setState({ ai: previous })
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)
