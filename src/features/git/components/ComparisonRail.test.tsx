import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ComparisonRail } from './ComparisonRail'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([180, 420, 700])(
  'draws a continuous comparison path at %i px and releases its observers',
  async (width) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('devicePixelRatio', 2)
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect = disconnect
      },
    )
    const ctx = {
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    )
    const host = document.createElement('div')
    const renderer = createRoot(host)
    try {
      await act(async () => renderer.render(<ComparisonRail shape="right" review={false} />))
      const canvas = host.querySelector('canvas')!
      Object.defineProperties(canvas, {
        clientWidth: { value: width },
        clientHeight: { value: 36 },
      })
      window.dispatchEvent(new Event('resize'))
      expect(canvas.width).toBe(width * 2)
      expect(canvas.height).toBe(72)
      expect(ctx.arc).toHaveBeenCalledTimes(3)
      expect(ctx.bezierCurveTo).not.toHaveBeenCalled()
      expect(ctx.lineTo.mock.calls[0]).toEqual(ctx.arc.mock.calls[0].slice(0, 2))
      ctx.arc.mockClear()
      ctx.lineTo.mockClear()
      ctx.moveTo.mockClear()
      window.dispatchEvent(new Event('resize'))
      expect(ctx.arc).not.toHaveBeenCalled()
      await act(async () => renderer.render(<ComparisonRail shape="fork" review />))
      expect(ctx.arc).toHaveBeenCalledTimes(3)
      expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(2)
      const base = ctx.arc.mock.calls[2].slice(0, 2)
      expect(base[0]).toBe(width / 2)
      expect(ctx.moveTo.mock.calls).toEqual([base, base])
      window.dispatchEvent(new Event('gitgt:palette'))
      expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(4)
    } finally {
      await act(async () => renderer.unmount())
    }
    expect(disconnect).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('gitgt:palette'))
    expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(4)
  },
)
