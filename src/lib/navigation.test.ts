import { expect, it } from 'vitest'
import { routeFromHash } from './navigation'
it('supports repository/settings deep links and defaults unknown routes safely', () => {
  expect(routeFromHash('#/settings/about')).toEqual({ page: 'settings', section: 'about' })
  expect(routeFromHash('#/repository')).toEqual({ page: 'repository', section: 'appearance' })
  expect(routeFromHash('#/hello')).toEqual({ page: 'welcome', section: 'appearance' })
  expect(routeFromHash('#/unknown/script')).toEqual({ page: 'welcome', section: 'appearance' })
})
