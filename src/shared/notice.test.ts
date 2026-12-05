import { expect, it } from 'vitest'
import { notify, currentNotice } from './notice'
it('does not let an obsolete loading owner clear a newer message', () => {
  const cancelOld = notify('Reading', 'loading')
  const cancelNew = notify('<unsafe> saved', 'success')
  cancelOld()
  expect(currentNotice()?.message).toBe('<unsafe> saved')
  cancelNew()
  expect(currentNotice()).toBeNull()
})
