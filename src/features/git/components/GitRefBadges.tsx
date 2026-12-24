import { createLayoutObserver } from '../../../shared/layout-observer'
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { gitLaneColor } from '../lib/gitGraphColors'
import type { GitGraphRef } from '../lib/ipc'
import { useT } from '../i18n'

function shortenGitRef(name: string, limit = 25) {
  const letters = [...name]
  return letters.length <= limit
    ? name
    : `${letters.slice(0, Math.ceil((limit - 1) / 2)).join('')}…${letters.slice(-Math.floor((limit - 1) / 2)).join('')}`
}
const isBranchRef = (ref: GitGraphRef) => ref.kind === 'local' || ref.kind === 'remote'
function branchLabelWidth(
  ref: GitGraphRef,
  name: string,
  compact: boolean,
  measure: (text: string) => number,
) {
  return (
    measure(name) +
    16 +
    (ref.ahead ? measure(` ↑ ${ref.ahead}${compact ? '' : ' ahead'}`) + 12 : 0) +
    (ref.behind ? measure(` ↓ ${ref.behind}${compact ? '' : ' behind'}`) + 12 : 0)
  )
}
export function fitGitBranchLabels(
  refs: GitGraphRef[],
  available: number,
  measure: (text: string) => number,
) {
  const labels = (limit: number) =>
    refs.map((ref) => {
      if (ref.kind === 'remote' && ref.name.endsWith('/HEAD')) {
        return [...ref.name].length <= 25
          ? ref.name
          : `${shortenGitRef(ref.name.slice(0, -5), Math.max(3, limit - 5))}/HEAD`
      }
      return shortenGitRef(
        ref.name,
        ref.kind === 'local' && [...ref.name].length <= 10 ? [...ref.name].length : limit,
      )
    })
  const width = (names: string[], compact: boolean) =>
    names.reduce(
      (sum, name, index) => sum + branchLabelWidth(refs[index], name, compact, measure),
      0,
    )
  let names = labels(25),
    compact = width(names, false) > available
  if (compact) {
    const smallest = labels(5)
    const smallestWidth = width(smallest, true)
    if (smallestWidth > available) return { names: smallest, compact: true, width: smallestWidth }
  }
  for (let limit = 24; limit >= 5 && width(names, compact) > available; limit--)
    names = labels(limit)
  return { names, compact, width: width(names, compact) }
}
const emptySources: string[] = []
/** Only visible rows measure their column; labels never compete by shrinking one another. */
export function GitRefBadges({
  refs,
  head,
  branch,
  onMore,
  sources = emptySources,
  lane = 0,
  laneForeground,
}: {
  refs: GitGraphRef[]
  head: boolean
  branch: string
  sources?: string[]
  lane?: number
  laneForeground?: string
  onMore: (anchor: HTMLElement, omitted: GitGraphRef[]) => void
}) {
  const origin = (name: string) =>
    [...sources]
      .sort((a, b) => b.length - a.length)
      .find((source) => name.startsWith(`${source}/`)) ?? name.split('/')[0]
  const label = (ref: GitGraphRef) => {
    if (isBranchRef(ref)) return layout.names[`${ref.kind}:${ref.name}`] ?? shortenGitRef(ref.name)
    if (ref.kind === 'remote-tag' || ref.kind === 'remote') {
      const source = origin(ref.name)
      const hasSource = ref.name.startsWith(`${source}/`)
      const tag = hasSource ? ref.name.slice(source.length + 1) : ref.name
      return `${hasSource ? `${source}/` : ''}${shortenGitRef(tag, ref.kind === 'remote-tag' ? 10 : 25)}`
    }
    return shortenGitRef(ref.name, ref.kind === 'tag' ? 10 : 25)
  }
  const sourceColor = (name: string) => {
    const index = Math.max(0, [...sources].sort().indexOf(name))
    return `color-mix(in srgb, currentColor 55%, hsl(${205 + ((index * 32) % 70)} 22% var(--git-source-lightness)) 45%)`
  }
  const visibleRefs = useMemo(() => {
    const values =
      head && !branch && !refs.some((ref) => ref.name === 'HEAD')
        ? [{ name: 'HEAD', sha: '', kind: 'local' as const, ahead: 0, behind: 0 }, ...refs]
        : [...refs]
    const rank = (ref: GitGraphRef) =>
      head && ref.kind === 'local' && (ref.name === branch || ref.name === 'HEAD')
        ? 0
        : ref.kind === 'local'
          ? 1
          : ref.kind === 'remote'
            ? ref.name.endsWith('/HEAD')
              ? 2
              : 3
            : ref.kind === 'tag'
              ? 4
              : 5
    return values.sort((a, b) => rank(a) - rank(b))
  }, [refs, head, branch])
  const t = useT(),
    node = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{
    names: Record<string, string>
    compact: boolean
    branches: number
    tags: number
  }>({ names: {}, compact: false, branches: visibleRefs.filter(isBranchRef).length, tags: 0 })
  useLayoutEffect(() => {
    const element = node.current,
      parent = element?.parentElement
    if (!element || !parent || !visibleRefs.length) return
    const context = document.createElement('canvas').getContext('2d')
    const measure = () => {
      if (context) {
        const style = getComputedStyle(element)
        context.font = `700 ${style.fontSize} ${style.fontFamily}`
      }
      const widths = new Map<string, number>()
      const size = (text: string) => {
        const known = widths.get(text)
        if (known !== undefined) return known
        const width = context?.measureText(text).width ?? [...text].length * 7
        widths.set(text, width)
        return width
      }
      const branches = visibleRefs.filter(isBranchRef),
        tags = visibleRefs.filter((ref) => !isBranchRef(ref))
      const available = Math.max(0, parent.clientWidth * 0.9 - 12)
      const counterWidth = (count: number) => (count ? size(`+${count}`) + 16 : 0)
      const branchBudget = available - counterWidth(tags.length)
      const fit = fitGitBranchLabels(branches, branchBudget, size)
      let used = fit.width,
        branchCount = branches.length,
        count = 0
      if (used > branchBudget && branches.length > 1) {
        used = 0
        branchCount = 0
        const reserve = counterWidth(branches.length) + counterWidth(tags.length)
        for (const [index, ref] of branches.entries()) {
          const width = branchLabelWidth(ref, fit.names[index], fit.compact, size)
          if (used + width + reserve > available && branchCount > 0) break
          used += width
          branchCount++
        }
        used += counterWidth(branches.length - branchCount)
      }
      for (const ref of tags) {
        const width = size(label(ref)) + 16
        if (used + width + counterWidth(tags.length - count - 1) > available) break
        used += width
        count++
      }
      const next = {
        names: Object.fromEntries(
          branches
            .slice(0, branchCount)
            .map((ref, index) => [`${ref.kind}:${ref.name}`, fit.names[index]]),
        ),
        compact: fit.compact,
        branches: branchCount,
        tags: count,
      }
      setLayout((current) =>
        current.compact === next.compact &&
        current.branches === next.branches &&
        current.tags === next.tags &&
        Object.keys(current.names).length === Object.keys(next.names).length &&
        Object.entries(next.names).every(([id, name]) => current.names[id] === name)
          ? current
          : next,
      )
    }
    measure()
    const observer = createLayoutObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [visibleRefs, sources])
  useLayoutEffect(() => {
    const element = node.current
    if (!element?.clientWidth || element.scrollWidth <= element.clientWidth + 1) return
    // Actual font/border widths can differ from canvas estimates; counters stay intact.
    setLayout((current) =>
      current.tags > 0
        ? { ...current, tags: current.tags - 1 }
        : current.branches > 1
          ? { ...current, branches: current.branches - 1 }
          : current,
    )
  }, [layout, visibleRefs])
  const branchRefs = visibleRefs.filter(isBranchRef)
  const tagRefs = visibleRefs.filter((ref) => !isBranchRef(ref))
  const omittedBranches = branchRefs.slice(layout.branches)
  const omittedTags = tagRefs.slice(layout.tags)
  const more = (omitted: GitGraphRef[], kind: 'branch' | 'tag') =>
    omitted.length ? (
      <button
        data-ref-overflow={kind}
        className={`min-w-max shrink-0 whitespace-nowrap rounded border px-1 font-semibold tabular-nums ${kind === 'branch' ? 'git-branch-badge git-branch-local' : 'border-dashed border-fg/45 bg-panel-alt text-fg hover:border-fg/65 hover:bg-hover'}`}
        style={
          kind === 'branch'
            ? ({ '--git-ref-color': gitLaneColor(lane) } as CSSProperties)
            : undefined
        }
        aria-label={t(kind === 'branch' ? 'git.graph.moreBranches' : 'git.graph.moreTags', {
          count: omitted.length,
        })}
        data-tip={omitted.map((ref) => ref.name).join('\n')}
        data-tip-interactive="true"
        onClick={(event) => {
          event.stopPropagation()
          onMore(event.currentTarget, omitted)
        }}
      >
        +{omitted.length}
      </button>
    ) : null
  const badge = (ref: GitGraphRef) => (
    <span
      key={`${ref.kind}:${ref.name}`}
      title={ref.name}
      data-ref-kind={ref.kind}
      style={
        isBranchRef(ref)
          ? ({
              '--git-ref-color': gitLaneColor(lane),
              '--git-ref-fg': laneForeground ?? 'var(--c-accent-fg)',
            } as CSSProperties)
          : undefined
      }
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1 py-px ${ref.kind === 'remote-tag' ? 'border-fg/20 bg-fg/3 text-fg/55' : ref.kind === 'tag' ? 'border-fg/30 bg-fg/5 text-fg/70' : `git-branch-badge ${head && ref.kind === 'local' && (ref.name === 'HEAD' || ref.name === branch) ? 'git-branch-current font-bold' : ref.kind === 'local' ? 'git-branch-local font-semibold' : ref.name.endsWith('/HEAD') ? 'git-branch-remote-head font-semibold' : 'git-branch-remote'}`}`}
    >
      {(ref.kind === 'remote' || ref.kind === 'remote-tag') &&
      sources.length > 1 &&
      label(ref).startsWith(`${origin(ref.name)}/`) ? (
        <>
          <span style={{ color: sourceColor(origin(ref.name)) }}>
            {label(ref).slice(0, origin(ref.name).length + 1)}
          </span>
          {label(ref).slice(origin(ref.name).length + 1)}
        </>
      ) : (
        label(ref)
      )}
      {ref.kind === 'local' && Boolean(ref.ahead || ref.behind) ? (
        <span className="inline-flex items-center gap-1 pl-1">
          {(['ahead', 'behind'] as const).map((direction) =>
            ref[direction] ? (
              <span
                key={direction}
                data-tracking={direction}
                title={`${ref[direction]} ${direction}`}
                aria-label={`${ref[direction]} ${direction}`}
                className={`git-tracking-badge git-tracking-${direction} inline-flex items-center gap-1 rounded px-1 tabular-nums`}
              >
                <span className="git-tracking-arrow" aria-hidden="true">
                  {direction === 'ahead' ? '↑' : '↓'}
                </span>
                {ref[direction]}
                {layout.compact ? '' : ` ${direction}`}
              </span>
            ) : null,
          )}
        </span>
      ) : null}
    </span>
  )
  return (
    <div
      ref={node}
      style={{ maxWidth: 'calc(90% - 4px)' }}
      className="git-ref-badges flex min-w-0 shrink items-center gap-1 overflow-hidden text-2xs"
    >
      {branchRefs.slice(0, layout.branches).map(badge)}
      {more(omittedBranches, 'branch')}
      {tagRefs.slice(0, layout.tags).map(badge)}
      {more(omittedTags, 'tag')}
    </div>
  )
}
