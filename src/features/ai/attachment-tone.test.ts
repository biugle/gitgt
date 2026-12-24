import { describe, expect, it } from 'vitest'
import { aiAttachmentTone } from './attachment-tone'

describe('AI context attachment tones', () => {
  it('uses semantic tones for common context types', () => {
    expect(aiAttachmentTone({ kind: 'commit' })).toBe('commit')
    expect(aiAttachmentTone({ kind: 'staged' })).toBe('file')
    expect(aiAttachmentTone({ kind: 'changes' })).toBe('file')
    expect(aiAttachmentTone({ kind: 'branch' })).toBe('branch')
    expect(aiAttachmentTone({ kind: 'conflict' })).toBe('conflict')
    expect(aiAttachmentTone({ kind: 'action' })).toBe('action')
  })

  it('keeps homogeneous multi-selection colors and mixed selections distinct', () => {
    expect(
      aiAttachmentTone({
        kind: 'selection',
        items: [{ kind: 'commit' }, { kind: 'commit' }],
      }),
    ).toBe('commit')
    expect(
      aiAttachmentTone({
        kind: 'selection',
        items: [{ kind: 'changes' }, { kind: 'staged' }],
      }),
    ).toBe('file')
    expect(
      aiAttachmentTone({
        kind: 'selection',
        items: [{ kind: 'commit' }, { kind: 'changes' }],
      }),
    ).toBe('selection')
  })
})
