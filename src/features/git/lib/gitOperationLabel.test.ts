import { expect, it } from 'vitest'
import { gitOperationLabel } from './gitOperationLabel'
import { en } from '../i18n/messages/en'
it('localizes operation identifiers instead of displaying machine codes', () => {
  const t = (key: string) => en[key]
  for (const action of [
    'fetch',
    'checkout',
    'delete-branch',
    'resolve-conflict',
    'reset-primary',
    'settings',
    'index',
    'new-operation',
  ])
    expect(gitOperationLabel(action, t)).toBeTruthy()
  expect(gitOperationLabel('checkout', t)).toBe('Check out')
  expect(gitOperationLabel('new-operation', t)).toBe('Working')
})
