import { useMemo } from 'react'
import { useT } from '../i18n'
import { alignThree } from '../lib/threeTextDiff'
import { VirtualList } from './VirtualList'
import { useSettings } from '../store/settings'

import type { Language } from '../lib/syntax'
import { useColumnHighlight } from './usePatchHighlight'

type Row = NonNullable<ReturnType<typeof alignThree>>[number]
const columns = [0, 1, 2].map(
  (index) => (row: Row) => (row.gap ? undefined : (row.cells[index]?.text ?? null)),
)

export function ThreeTextDiff({
  patches,
  languages,
}: {
  patches: string[]
  languages: (Language | undefined)[]
}) {
  const t = useT()
  const rows = useMemo(() => alignThree(patches), [patches])
  const size = useSettings((s) => s.fontSize)
  const highlights = [
    useColumnHighlight(rows, languages[0], columns[0]),
    useColumnHighlight(rows, languages[1], columns[1]),
    useColumnHighlight(rows, languages[2], columns[2]),
  ]
  if (!rows) return <p className="m-auto text-muted">{t('diff.previewTooLarge')}</p>
  return (
    <div
      data-three-diff
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-line font-mono select-text"
    >
      <VirtualList
        fill
        count={rows.length}
        rowHeight={Math.ceil(size * 1.65) + 4}
        label={t('三方对比')}
      >
        {(index) => {
          const row = rows[index]
          return (
            <div
              className={
                'grid h-full grid-cols-3 divide-x divide-line ' +
                (row.gap ? 'border-t border-dashed border-muted' : '')
              }
            >
              {row.cells.map((cell, i) => (
                <div
                  key={i}
                  className={
                    'flex min-w-0 items-center gap-2 pr-2 ' +
                    (!cell
                      ? 'bg-row-selected/40'
                      : !cell.changed
                        ? ''
                        : i === 0
                          ? 'bg-danger/10 text-danger'
                          : 'bg-success/10 text-success')
                  }
                >
                  <span className="w-11 shrink-0 select-none text-right text-muted">
                    {cell?.line}
                  </span>
                  <span
                    className="min-w-0 overflow-x-auto whitespace-pre"
                    style={{ fontSize: size }}
                  >
                    {cell && highlights[i](index, i === 0 ? 'old' : 'new', cell.text)}
                  </span>
                </div>
              ))}
            </div>
          )
        }}
      </VirtualList>
    </div>
  )
}
