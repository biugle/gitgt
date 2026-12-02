import { expect, it, vi } from 'vitest'
import { popupPosition, positionPopup } from './popup'
it('flips an anchored menu above its trigger and keeps its right edge in the viewport', () => {
  const position = popupPosition(
    { width: 240, height: 300 },
    { x: 750, y: 734 },
    { width: 900, height: 800 },
    { left: 750, right: 850, top: 700, bottom: 730 },
  )
  expect(position).toMatchObject({ x: 652, y: 396, side: 'above' })
})
it('keeps a context menu by the pointer while clamping viewport edges', () => {
  expect(
    popupPosition({ width: 300, height: 250 }, { x: 999, y: 699 }, { width: 1000, height: 700 }),
  ).toMatchObject({ x: 692, y: 442 })
})
it('bounds a long menu by the available space without covering its trigger', () => {
  const p = popupPosition(
    { width: 200, height: 400 },
    { x: 40, y: 279 },
    { width: 600, height: 500 },
    { left: 40, right: 140, top: 250, bottom: 275 },
  )
  expect(p).toMatchObject({ side: 'above', y: 8, maxHeight: 238 })
})
it('converts viewport coordinates inside a translated fallback-dialog containing block', () => {
  const el = document.createElement('div')
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 250,
    y: 180,
    left: 250,
    top: 180,
    right: 530,
    bottom: 340,
    width: 280,
    height: 160,
    toJSON() {},
  })
  Object.defineProperties(el, { offsetWidth: { value: 280 }, offsetHeight: { value: 160 } })
  positionPopup(el, { x: 400, y: 300 })
  expect(el.style.position).toBe('fixed')
  expect(el.style.left).toBe('150px')
  expect(el.style.top).toBe('120px')
})
