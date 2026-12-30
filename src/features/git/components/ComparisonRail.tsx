import { useLayoutEffect, useRef } from 'react'
import { createLayoutObserver } from '../../../shared/layout-observer'

type Shape = 'fork' | 'left' | 'right'

/** A relationship, not a commit-per-pixel timeline. Each node sits under its text column. */
export function ComparisonRail({ shape, review }: { shape: Shape; review: boolean }) {
  const node = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = node.current!
    let measured = ''
    const draw = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const key = w + 'x' + h + '@' + dpr
      if (key === measured) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      measured = key
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.scale(canvas.width / w, canvas.height / h)
      const style = getComputedStyle(canvas)
      const ink = style.color
      const muted = style.getPropertyValue('--c-muted').trim()
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      const center = w / 2
      const y = shape === 'fork' ? h - 5 : h / 2
      const dot = (x: number, top: number, color: string, solid: boolean) => {
        ctx.beginPath()
        ctx.arc(x, top, 3.5, 0, Math.PI * 2)
        ctx.fillStyle = solid ? color : style.getPropertyValue('--c-panel').trim()
        ctx.fill()
        ctx.strokeStyle = color
        ctx.stroke()
      }
      const arm = (side: 'left' | 'right') => {
        const sign = side === 'left' ? -1 : 1
        const x = center + (sign * w) / 3
        const top = shape === 'fork' ? 5 : y
        const active = (shape === 'fork' || shape === side) && (!review || side === 'right')
        const color = active ? ink : muted
        ctx.beginPath()
        ctx.moveTo(center, y)
        if (shape === 'fork') {
          const bend = center + (sign * w) / 9
          ctx.lineTo(center + (sign * w) / 16, y)
          ctx.bezierCurveTo(bend, y, bend, top, center + (sign * w) / 6, top)
        }
        ctx.lineTo(x, top)
        ctx.strokeStyle = color
        ctx.globalAlpha = active ? 1 : 0.35
        ctx.stroke()
        ctx.globalAlpha = 1
        dot(x, top, color, active)
      }
      arm('left')
      arm('right')
      dot(center, y, ink, false)
    }
    const repaint = () => {
      measured = ''
      draw()
    }
    draw()
    const observer = createLayoutObserver(draw)
    observer.observe(canvas)
    window.addEventListener('gitgt:palette', repaint)
    window.addEventListener('resize', draw)
    return () => {
      observer.disconnect()
      window.removeEventListener('gitgt:palette', repaint)
      window.removeEventListener('resize', draw)
    }
  }, [shape, review])
  return <canvas className="block h-5 w-full text-accent" aria-hidden="true" ref={node} />
}
