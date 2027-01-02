import { usePreviewSyntax } from '../git/components/usePreviewSyntax'
import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { translate } from '../../i18n'
import { notify } from '../../shared/notice'
import { ContextMenu, type MenuItem } from '../git/components/ContextMenu'
import { Icon } from '../git/components/Icon'
import { Checkbox } from '../git/components/Checkbox'
import { GraphCommitDetails } from '../git/components/GraphCommitDetails'
import { GitPreviewHeading, usePreviewFormatEnabled } from '../git/components/GitFilePreviewTitle'
import { GitGraphFiles } from '../git/components/GitGraphFiles'
import { HostedBlame } from './Blame'
import { useGitWhitespace } from '../git/components/useGitWhitespace'
import { GitPatchPreview } from '../git/components/GitPatchPreview'
import { GraphLayer } from '../git/components/GraphLayer'
import {
  GraphDensityPicker,
  graphRange,
  useGraphRowHeight,
  GraphDate,
  GraphDateColumn,
  copyGraphRows,
  graphCopyItems,
} from '../git/components/GraphControls'
import { selectListedRows, type SelectionGesture } from '../git/lib/gitLineSelection'
import { GitToolDialog } from '../git/components/GitToolDialog'
import type { FileViewMode } from '../../shared/repository-views'
import { GitFileViewPicker } from '../git/components/GitFileViewPicker'
import { GitDiffPicker, useDiffLayout, type DiffView } from '../git/components/GitDiffPicker'
import { gitGraphPaneSize } from '../git/lib/gitGraphState'
import { Splitter } from '../git/components/Splitter'
import { useDialogCopy, useDialogNotice } from '../git/components/useDialogNotice'
import { repositoryText } from '../../repository-copy'
import { currentLocale, t } from '../git/i18n'
import { graphColumnWidthForLanes, layoutGitGraphWithState } from '../git/lib/gitGraphLayout'
import { budget } from '../git/lib/memoryBudget'
import { useGitFileViewport } from '../git/lib/useGitFileViewport'
import { gitLaneColor } from '../git/lib/gitGraphColors'
import {
  headCursor,
  historyRows,
  readHistory,
  readTags,
  type HistoryWindow,
  type TagWindow,
} from './historyWindow'
import { label } from './labels'
import type { Changes, Commit } from './model'
import { RefPicker } from './References'
import {
  Empty,
  Scope,
  useSnapshot,
  Search,
  Tool,
  fullSha,
  matches,
  shaLabel,
  useRead,
  useRemote,
  type Branch,
} from './shared'

function useHistoryTags() {
  const remote = useRemote()
  const [enabled, set] = useState(false)
  const response = useSnapshot<TagWindow>(
    remote,
    'tags',
    enabled ? {} : null,
    false,
    (signal, previous) => readTags(remote, signal, previous),
  )
  return { ...response, enabled, set }
}

export function History({ branch }: { branch: Branch }) {
  const [ascending, setAscending] = useState(false)
  const tags = useHistoryTags()
  return (
    <CommitPage
      key={JSON.stringify(branch)}
      branch={branch}
      tags={tags}
      ascending={ascending}
      setAscending={setAscending}
    />
  )
}

function RepositoryDetails({ close }: { close: () => void }) {
  const { info, account } = useRemote()
  const { notice, showNotice } = useDialogNotice(null)
  const copy = useDialogCopy(showNotice, info.path)
  const locale = currentLocale()
  const access = label(info.writable ? '读写' : '只读')
  return (
    <GitToolDialog title={label('仓库信息')} headerNotice={notice} onClose={close}>
      <div className="flex flex-wrap items-center gap-2">
        <strong className="host-target text-sm">{info.path}</strong>
        {info.visibility && (
          <span className="host-badge">
            {label(
              ({ public: '公开', private: '私有', internal: '内部' } as const)[info.visibility],
            )}
          </span>
        )}
        {info.archived && <span className="host-badge">{label('已归档')}</span>}
        <span className="ml-auto host-target text-muted">ID {info.id}</span>
      </div>
      {info.description && (
        <p dir="auto" className="host-target text-muted">
          {info.description}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-muted">
        <span className="host-target">
          @{account.login} · {access}
        </span>
        {info.defaultBranch && (
          <span className="host-target">
            {repositoryText(locale, '默认分支')} · {info.defaultBranch}
          </span>
        )}
      </div>
      <div className="rounded-control border border-line">
        {(
          [
            ['Web', info.web],
            ['HTTPS', info.https],
            ['SSH', info.ssh],
          ] as const
        ).map(([name, address]) => (
          <div
            className="flex items-center gap-2 p-2 border-b border-line-soft last:border-0"
            key={name}
          >
            <span className="text-muted w-14 shrink-0">{name}</span>
            <span className="host-target flex-1 font-mono">{address}</span>
            <Tool
              name="copy"
              title={t('git.graph.copyRef', { name })}
              run={() => copy(address, translate(locale, '复制成功'))}
            />
          </div>
        ))}
      </div>
    </GitToolDialog>
  )
}

const graphCommit = (item: Commit) => ({
  sha: item.sha,
  parents: item.parents,
  subject: item.title,
  author: item.author,
  email: item.email ?? '',
  time: Date.parse(item.date) / 1000,
})

function CommitPage({
  branch,
  tags,
  ascending,
  setAscending,
}: {
  branch: Branch
  tags: ReturnType<typeof useHistoryTags>
  ascending: boolean
  setAscending: (value: boolean) => void
}) {
  const remote = useRemote()
  const { version, archive, exporting, edit, info } = remote
  const [query, search] = useState('')
  const [sha, setSha] = useState('')
  const [multiple, setMultiple] = useState<string[]>([])
  const selectionAnchor = useRef('')
  const [details, showDetails] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; item: Commit } | null>(null)

  const [locked, lock] = useState(false)
  const lockLabel = t(locked ? 'git.graph.unlockFilters' : 'git.graph.lockFilters')
  const direction = useRef<'back' | 'next' | 'start' | 'locate'>('next')
  const cancelLocate = () => {
    if (direction.current === 'locate') direction.current = 'next'
  }
  const response = useSnapshot<HistoryWindow>(
    remote,
    'history',
    branch.all || branch.name ? branch : null,
    false,
    async (signal, previous) => {
      const locate = direction.current === 'locate' && previous
      const page = await readHistory(
        remote,
        branch,
        info.defaultBranch,
        signal,
        locate ? headCursor(locate) : direction.current === 'start' ? undefined : previous,
        !!previous && direction.current === 'back',
      )
      if (!locate || signal.aborted) return page
      if (direction.current !== 'locate') return locate
      cancelLocate()
      const tip = page.pages[0]?.find((item) => item.sha === locate.head)
      if (!tip) {
        notify(repositoryText(currentLocale(), '远程已变更'), 'error')
        return locate
      }
      return jump(tip.sha, tip) ? page : locate
    },
  )
  const { data, waiting, error } = response
  const commits = useMemo(() => (data ? historyRows(data) : []), [data])
  const walk = data?.walk
  const covered = useMemo(() => walk?.refs.filter((tip) => walk.seen.has(tip.sha)).length, [walk])
  const refs = useMemo(() => {
    const badges = new Map<string, { branches: string[]; tags: string[] }>()
    const add = (sha: string, name: string, tag: boolean) => {
      const group = badges.get(sha) ?? { branches: [], tags: [] }
      const names = tag ? group.tags : group.branches
      if (tag || !names.includes(name)) names.push(name)
      badges.set(sha, group)
    }
    for (const tip of data?.walk?.refs ?? []) add(tip.sha, tip.name, false)
    if (data?.head && !branch.all && !branch.tag) add(data.head, branch.name, false)
    for (const [name, sha] of tags.data?.names ?? []) add(sha, name, true)
    if (tags.enabled && branch.tag && data?.head && !tags.data?.names.has(branch.name))
      add(data.head, branch.name, true)
    return badges
  }, [data, branch.name, branch.all, branch.tag, tags.data, tags.enabled])
  const labels = (sha: string) => {
    const group = refs.get(sha)
    return group ? [...group.branches, ...group.tags] : []
  }
  const matchesQuery = (item: Commit) =>
    matches(query, item.sha, item.title, item.author, item.email ?? '', ...labels(item.sha))
  const list = useMemo(() => {
    if (!query.trim()) return ascending ? [...commits].reverse() : commits
    const filtered = commits.filter(matchesQuery)
    return ascending ? filtered.reverse() : filtered
  }, [commits, query, refs, ascending])
  const current = list.find((item) => item.sha === sha) ?? list[0]
  const references = useMemo(() => {
    const group = current && refs.get(current.sha)
    if (!group) return null
    const limit = budget.gitGraphPage()
    return {
      labels: [
        ...group.branches.slice(0, limit).map((name) => ({ name, kind: 'remote' as const })),
        ...group.tags
          .slice(0, Math.max(0, limit - group.branches.length))
          .map((name) => ({ name, kind: 'remote-tag' as const })),
      ],
      labelsTruncated: group.branches.length + group.tags.length > limit,
    }
  }, [current, refs])
  const ids = useMemo(() => list.map((item) => item.sha), [list])
  const selected = new Set(
    current && multiple.includes(current.sha) ? multiple : current ? [current.sha] : [],
  )
  const select = (value: string, gesture?: SelectionGesture) => {
    cancelLocate()
    if (gesture && (gesture.metaKey || gesture.ctrlKey || gesture.shiftKey)) {
      const next = selectListedRows(
        ids,
        [...selected],
        selectionAnchor.current || current.sha,
        value,
        gesture,
      )
      selectionAnchor.current = next.anchor
      setMultiple(next.paths)
      setSha(next.paths.includes(value) ? value : (next.paths.at(-1) ?? value))
      return
    }
    selectionAnchor.current = value
    setMultiple([])
    setSha(value)
  }
  const lockedHint = () => notify(t('git.graph.unlockHint'), 'info', { mascot: true })
  function jump(target: string, reloaded?: Commit): boolean {
    const filtered = reloaded ? !matchesQuery(reloaded) : !ids.includes(target)
    if (filtered && locked) {
      lockedHint()
      return false
    }
    if (filtered || reloaded) {
      jumpingTo.current = target
      if (filtered) search('')
    } else if (container.current) {
      const node = container.current
      node.scrollTop = Math.max(0, (ids.indexOf(target) + 1) * rowHeight - node.clientHeight / 2)
      lastTop.current = node.scrollTop
      onScroll(node.scrollTop)
    }
    select(target)
    return true
  }
  const locateHead = () => {
    if (!data?.head || waiting) return
    if (commits.some((item) => item.sha === data.head)) jump(data.head)
    else {
      direction.current = 'locate'
      response.retry()
    }
  }
  const parentAction = (parent: string) => {
    if (commits.some((item) => item.sha === parent)) {
      return { run: () => jump(parent) }
    }
    if (!fullSha(parent)) return null
    const path = remote.account.provider === 'gitlab' ? '-/commit' : 'commit'
    return {
      external: t('git.openRemote'),
      run: () => remote.open(`${info.web}/${path}/${parent}`),
    }
  }
  const changeOrder = (value: boolean) => {
    if (current) setSha(current.sha)
    setAscending(value)
  }
  const rowHeight = useGraphRowHeight()
  const { container, onScroll, start, end } = useGitFileViewport(
    list.length,
    rowHeight,
    10,
    0,
    JSON.stringify([query, version]),
  )
  const lastTop = useRef(0)
  const previousRows = useRef({ list, ascending, query, version, rowHeight })
  const jumpingTo = useRef('')
  useLayoutEffect(() => {
    const node = container.current
    const previous = previousRows.current
    const before = previous.list
    previousRows.current = { list, ascending, query, version, rowHeight }
    if (!node) return
    // Keep the first visible SHA stationary when older rows are dropped
    // or when another branch inserts commits above the current viewport.
    if (jumpingTo.current) {
      const target = ids.indexOf(jumpingTo.current)
      if (target >= 0) {
        jumpingTo.current = ''
        node.scrollTop = Math.max(0, (target + 1) * rowHeight - node.clientHeight / 2)
      }
    } else if (
      previous.query === query &&
      previous.version === version &&
      (before !== list || previous.rowHeight !== rowHeight)
    ) {
      const reverse = previous.ascending !== ascending
      const index = reverse
        ? before.findIndex((item) => item.sha === current?.sha)
        : Math.floor(lastTop.current / previous.rowHeight)
      const target = before[index] ? ids.indexOf(before[index].sha) : -1
      if (target >= 0) {
        const relative = index * previous.rowHeight - lastTop.current
        const center = reverse && (relative < 0 || relative + 2 * rowHeight > node.clientHeight)
        node.scrollTop =
          target * rowHeight -
          (center ? node.clientHeight / 2 - rowHeight : Math.max(1 - rowHeight, relative))
      }
    }
    lastTop.current = node.scrollTop
    onScroll(node.scrollTop)
  }, [list, ascending, query, version, current?.sha, rowHeight])
  const load = (back = false) => {
    if (waiting || !(back ? data?.first : data?.more)) return
    direction.current = back ? 'back' : 'next'
    if (current) setSha(current.sha)
    response.retry()
  }
  const top = () => {
    cancelLocate()
    if (data?.first && !ascending && !waiting) {
      direction.current = 'start'
      response.retry()
    }
    lastTop.current = 0
    if (container.current) container.current.scrollTop = 0
    onScroll(0)
  }
  const footer = (
    <div className="flex h-7 shrink-0 items-center gap-2 border-t border-line-soft px-3 text-2xs text-muted">
      <span className="tabular-nums">
        {query ? list.length + ' / ' + commits.length : graphRange(data?.offset ?? 0, list.length)}
      </span>
      {!!data?.first && (
        <button className="hover:text-fg" disabled={waiting} onClick={() => load(true)}>
          {t('git.graph.previous')}
        </button>
      )}
      {walk && (
        <span className="tabular-nums">
          {t('git.branches')} · {covered}/{walk.refs.length}
          {walk.nextRefs ? '+' : ''}
        </span>
      )}
      {data?.limited && <span className="text-warning">{t('git.error.truncated')}</span>}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!!list.length && (
          <Tool
            name="chevron-down"
            title={t('git.graph.bottom')}
            run={() => {
              const node = container.current
              if (node) node.scrollTop = node.scrollHeight
            }}
          />
        )}
        {waiting ? (
          <span role="status">{t('git.graph.loading')}</span>
        ) : error ? (
          <button className="text-accent" title={error} onClick={response.retry}>
            {t('common.retry')}
          </button>
        ) : (
          data?.more && (
            <button className="hover:text-fg" onClick={() => load()}>
              {t('git.graph.more')}
            </button>
          )
        )}
      </div>
    </div>
  )
  const { rows, truncated } = useMemo(
    () => layoutGitGraphWithState(list.map(graphCommit), ascending, Boolean(query), !!data?.first),
    [list, ascending, query, data?.first],
  )
  const graph = graphColumnWidthForLanes(Math.max(1, ...rows.map((row) => row.width)))
  const style = { '--host-graph': graph + 'px', '--host-row': rowHeight + 'px' } as CSSProperties
  const copy = useDialogCopy((msg, kind) => notify(msg, kind))
  const copySelection = (event: React.ClipboardEvent | React.KeyboardEvent) =>
    copyGraphRows(event, rows, selected, copy)
  const copyDetail = (value: string, action = translate(currentLocale(), '复制成功')) =>
    copy(value, action)
  const [fraction, set] = useState(gitGraphPaneSize('history'))
  const panel = useRef<HTMLDivElement>(null)
  const commands = (item: Commit): MenuItem[] => {
    const base = { name: shaLabel(item.sha), sha: item.sha }
    const items = graphCopyItems(
      graphCommit(item),
      labels(item.sha),
      copy,
      item.messageTruncated
        ? undefined
        : () => copy(item.message ?? item.title, t('git.graph.copyMessage')),
    )
    if (!fullSha(item.sha)) return items
    items.push({ type: 'separator' })
    if (info.writable)
      items.push(
        {
          label: t('git.graph.branch'),
          icon: 'git',
          onClick: () => edit({ action: 'createBranch', base }),
        },
        {
          label: t('git.tags.add'),
          icon: 'git-tag',
          onClick: () => edit({ action: 'createTag', base }),
        },
      )
    items.push({
      label: t('导出源码 ZIP'),
      disabled: exporting,
      icon: 'download',
      onClick: () => archive(item.sha),
    })
    return items
  }
  return (
    <>
      <div
        className="host-bar"
        onPointerDownCapture={(event) => {
          if (
            locked &&
            event.target instanceof Element &&
            event.target.closest('input:disabled,button[aria-haspopup]:disabled')
          )
            lockedHint()
        }}
      >
        <Search
          disabled={locked}
          value={query}
          set={(text) => {
            cancelLocate()
            setMultiple([])
            selectionAnchor.current = ''
            search(text)
          }}
          title={label('搜索已加载提交')}
        />
        <div className="flex shrink-0 items-center">
          <Tool
            name="locate"
            title={t(branch.tag || branch.all ? 'git.graph.locateHead' : 'git.graph.locateCurrent')}
            disabled={!data?.head || waiting}
            run={locateHead}
          />
          <button
            type="button"
            className="host-link"
            title={t('git.graph.top')}
            aria-label={t('git.graph.top')}
            onClick={top}
          >
            <Icon name="chevron-down" className="rotate-180" size={15} />
          </button>
          <button
            type="button"
            className="host-link"
            title={lockLabel}
            aria-label={lockLabel}
            aria-pressed={locked}
            onClick={() => {
              cancelLocate()
              lock(!locked)
            }}
          >
            <Icon
              name={locked ? 'lock' : 'unlock'}
              className={locked ? 'text-accent' : undefined}
              size={15}
            />
          </button>
        </div>
        <div className="flex-1" />
        <div className="flex max-w-[35%] min-w-0">
          <RefPicker
            title={t('git.graph.references')}
            branch={branch}
            pick={remote.history}
            disabled={locked}
            allowAll
            allowTags
          />
        </div>
        <label
          className="flex h-7 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap text-xs text-muted has-[:disabled]:cursor-not-allowed"
          title={t('git.graph.tags')}
        >
          <Checkbox
            label={t('git.graph.tags')}
            checked={tags.enabled}
            onChange={tags.set}
            disabled={locked}
          />
          {t('git.graph.tags')}
        </label>
        {tags.waiting ? (
          <span
            className="git-graph-filter-spinner"
            role="status"
            aria-label={t('git.graph.tags')}
          />
        ) : tags.error || tags.data?.next ? (
          <Tool
            name={tags.error ? 'refresh' : 'more'}
            title={t('git.tags.title') + ' · ' + t(tags.error ? 'common.retry' : 'common.loadMore')}
            run={tags.retry}
          />
        ) : tags.data?.limited ? (
          <span
            className="text-warning"
            title={t('git.graph.referencesTruncated')}
            role="status"
            aria-label={t('git.graph.referencesTruncated')}
          >
            !
          </span>
        ) : null}
        <GraphDensityPicker />
        <Tool name="info" title={label('仓库信息')} run={() => showDetails(true)} />
      </div>
      {details && <RepositoryDetails close={() => showDetails(false)} />}
      {current ? (
        <div className="host-history" ref={panel}>
          <div
            className="flex min-h-[126px] shrink-0 flex-col"
            style={{ height: fraction * 100 + '%' }}
          >
            <div
              ref={container}
              className="min-h-0 flex-1 overflow-auto"
              style={{ overflowAnchor: 'none' }}
              onScroll={({ currentTarget: node }) => {
                const top = node.scrollTop
                const delta = top - lastTop.current
                lastTop.current = top
                onScroll(top)
                if (error) return
                if (delta > 0 && top + node.clientHeight >= node.scrollHeight - 1) load(ascending)
                if (delta < 0 && top <= 1) load(!ascending)
              }}
              onWheel={({ currentTarget: node, deltaY }) => {
                if (error) return
                if (deltaY > 0 && node.scrollTop + node.clientHeight >= node.scrollHeight - 1)
                  load(ascending)
                if (deltaY < 0 && node.scrollTop <= 1) load(!ascending)
              }}
            >
              <div style={style} className="host-table">
                <div className="host-column" role="row">
                  <span className="px-2 truncate" title={t('git.graph.graph')}>
                    {t('git.graph.graph')}
                  </span>
                  <span>{t('git.graph.message')}</span>
                  <span>{t('git.graph.commitId')}</span>
                  <span>{t('git.graph.author')}</span>
                  <GraphDateColumn ascending={ascending} change={changeOrder} />
                </div>
                <div className="relative" style={{ height: list.length * rowHeight }}>
                  <div className="absolute inset-x-0" style={{ top: start * rowHeight }}>
                    {list.slice(start, end).map((item, i) => {
                      const ref = refs.get(item.sha)
                      const names = ref?.branches
                      const tagNames = ref?.tags
                      return (
                        <button
                          type="button"
                          className="host-column"
                          key={item.sha}
                          aria-pressed={selected.has(item.sha)}
                          data-context={menu?.item === item || undefined}
                          onMouseDown={(event) => {
                            if (event.button === 0)
                              event.currentTarget.focus({ preventScroll: true })
                          }}
                          onClick={(event) => select(item.sha, event)}
                          onCopy={copySelection}
                          onKeyDown={copySelection}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            setMenu({ x: e.clientX, y: e.clientY, item })
                          }}
                        >
                          <span />
                          <span className="flex min-w-0 items-center gap-1">
                            {names?.length ? (
                              <span
                                className="git-branch-badge git-branch-remote max-w-[50%] shrink-0 truncate rounded border px-1 font-semibold"
                                style={
                                  {
                                    '--git-ref-color': gitLaneColor(rows[start + i].colorLane),
                                  } as CSSProperties
                                }
                                title={names.join('\n')}
                              >
                                {names[0]}
                                {names.length > 1 && ' +' + (names.length - 1)}
                              </span>
                            ) : null}
                            {tagNames?.length ? (
                              <span
                                data-ref-kind="remote-tag"
                                className="max-w-[36%] shrink-0 truncate rounded border border-fg/20 bg-fg/3 px-1 text-fg/55"
                                title={tagNames.join('\n')}
                              >
                                {tagNames[0]}
                                {tagNames.length > 1 && ' +' + (tagNames.length - 1)}
                              </span>
                            ) : null}
                            <span className="truncate" title={item.title} dir="auto">
                              {item.title}
                            </span>
                          </span>
                          <span className="font-mono text-muted" title={item.sha}>
                            {item.sha.slice(0, 8)}
                          </span>
                          <span
                            className="truncate"
                            title={item.email ? `${item.author} <${item.email}>` : item.author}
                            dir="auto"
                          >
                            {item.author}
                            {item.email && (
                              <span className="text-muted"> &lt;{item.email}&gt;</span>
                            )}
                          </span>
                          <GraphDate time={rows[start + i].commit.time} />
                        </button>
                      )
                    })}
                  </div>
                  <GraphLayer
                    rows={rows}
                    width={graph}
                    ascending={ascending}
                    head={data?.head ?? ''}
                    visibleStart={start}
                    visibleEnd={end}
                    rowHeight={rowHeight}
                    showWorkingNode={false}
                  />
                </div>
                {truncated && (
                  <div className="text-warning px-2">{t('git.graph.pathsTruncated')}</div>
                )}
              </div>
            </div>
            {footer}
          </div>
          <Splitter
            direction="h"
            tone="editor"
            onDrag={(delta) =>
              set((n) =>
                gitGraphPaneSize('history', n + delta / (panel.current?.clientHeight || 1)),
              )
            }
          />
          <CommitChanges
            sha={current.sha}
            parent={current.parents[0]}
            onJump={(id) => parentAction(id)?.run()}
            paused={!!remote.paused || response.version !== version}
          >
            <GraphCommitDetails
              detail={{
                ...graphCommit(current),
                authorTime: Date.parse(current.authorDate ?? current.date) / 1000,
                committer: current.committer,
                committerEmail: current.committerEmail,
                body:
                  current.message?.slice(current.title.length).replace(/^(?:\r?\n){1,2}/, '') ?? '',
              }}
              message={current.message}
              references={references}
              copyText={copyDetail}
              parentAction={parentAction}
              tools={
                <>
                  <Tool
                    title={t('git.graph.copySha')}
                    run={() => copyDetail(current.sha)}
                    name="copy"
                  />
                  <Tool
                    title={t('git.graph.tools')}
                    name="more"
                    run={(anchor) => {
                      const box = anchor.getBoundingClientRect()
                      setMenu({ x: box.right - 200, y: box.bottom, item: current })
                    }}
                  />
                </>
              }
            />
          </CommitChanges>
          {menu && list.includes(menu.item) && (
            <ContextMenu
              heading={shaLabel(menu.item.sha)}
              x={menu.x}
              y={menu.y}
              items={commands(menu.item)}
              onClose={() => setMenu(null)}
            />
          )}
        </div>
      ) : (
        <div className="host-history">
          <Empty state={response}>{t('git.graph.empty')}</Empty>
          {data && !waiting && !error && footer}
        </div>
      )}
    </>
  )
}

function CommitChanges({
  sha,
  parent,
  onJump,
  paused,
  children,
}: {
  sha: string
  parent?: string
  onJump: (sha: string) => void
  paused: boolean
  children: ReactNode
}) {
  const result = useRead({ ...useRemote(), paused }, 'commit', { sha })
  return (
    <Diff
      changes={result.data}
      revision={sha}
      head={sha}
      parent={parent}
      onJump={onJump}
      fallback={<Empty state={result} />}
    >
      {children}
    </Diff>
  )
}

export function Diff({
  changes,
  revision,
  head,
  parent,
  onJump,
  dialog,
  fallback,
  children,
}: {
  changes?: Changes
  revision: string
  head?: string
  parent?: string
  dialog?: boolean
  onJump?: (sha: string) => void
  fallback?: ReactNode
  children?: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(gitGraphPaneSize('detailsWidth'))
  const [height, setHeight] = useState(gitGraphPaneSize('filesHeight'))
  const [fileMode, setFileMode] = useState<FileViewMode>('list')
  const [selected, select] = useState('')
  const [mode, setMode] = useState<DiffView>('unified')
  const files = useMemo(
    () =>
      changes?.files.map(({ path, status, oldPath }) => ({
        path,
        status,
        originalPath: oldPath,
      })) ?? [],
    [changes],
  )
  const showEncoding = usePreviewFormatEnabled()
  const file = changes?.files.find((item) => item.path === selected) ?? changes?.files[0]
  const sha = file?.status === 'D' ? parent : head
  const scope = useContext(Scope)
  const canBlame =
    scope?.account.provider !== 'gitea' && !scope?.repo.publicRead && file && sha && fullSha(sha)
  const view = mode === 'blame' && !canBlame ? 'unified' : mode
  const whitespace = useGitWhitespace(!!file?.patch && view !== 'blame')
  const diffLayout = useDiffLayout(view)
  const syntax = usePreviewSyntax(
    file?.patch || view === 'blame' ? file?.path : undefined,
    revision,
    head,
    parent,
    view,
  )
  const bar = 'flex h-7 shrink-0 items-center gap-2 border-b border-line-soft bg-panel px-2'
  return (
    <>
      {!!changes?.commits?.length && (
        <details className="host-commits">
          <summary>
            {t('git.commit')} · {changes.commits.length}
          </summary>
          <div>
            {changes.commits.map((item) => (
              <div key={item.sha} title={item.sha}>
                <span className="text-accent font-mono">{shaLabel(item.sha)}</span>　{item.title}
              </div>
            ))}
          </div>
        </details>
      )}
      <div ref={panel} className="flex min-h-0 flex-1 text-xs">
        <div
          className="flex min-w-[180px] flex-col border-r border-line-soft"
          style={{ width: width * 100 + '%' }}
        >
          <div
            className="flex min-h-[60px] flex-col"
            style={{ height: children ? height * 100 + '%' : '100%' }}
          >
            <div className={bar}>
              <GitFileViewPicker value={fileMode} onPick={setFileMode} />
              {changes && (
                <span
                  className="shrink-0 text-muted"
                  title={t('git.compare.files', { count: files.length })}
                >
                  {files.length}
                </span>
              )}
              {changes?.truncated && (
                <span className="truncate text-warning" title={t('diff.truncated')}>
                  {t('diff.truncated')}
                </span>
              )}
            </div>
            <GitGraphFiles
              files={files}
              selected={file?.path ?? ''}
              onSelect={select}
              revision={revision}
              mode={fileMode}
              readOnly
              revealSelected
            />
          </div>
          {children && (
            <>
              <Splitter
                direction="h"
                tone="editor"
                onDrag={(delta) =>
                  setHeight((n) =>
                    gitGraphPaneSize('filesHeight', n + delta / (panel.current?.clientHeight || 1)),
                  )
                }
              />
              <div key={revision} className="host-target min-h-[40px] flex-1 overflow-auto p-3">
                {children}
              </div>
            </>
          )}
        </div>
        <Splitter
          direction="v"
          onDrag={(delta) =>
            setWidth((n) =>
              gitGraphPaneSize('detailsWidth', n + delta / (panel.current?.clientWidth || 1)),
            )
          }
        />
        <div className="flex flex-col min-w-0 flex-1">
          <div className={bar}>
            <GitPreviewHeading
              file={file}
              previousPath={file?.oldPath}
              // Hosted patches are normalized text. Their bytes cannot identify the source encoding or EOL.
              format={showEncoding && file?.patch ? {} : undefined}
              syntax={syntax.control}
            />
            {file?.additions != null && <span className="text-success">+{file.additions}</span>}
            {file?.deletions != null && <span className="text-danger">−{file.deletions}</span>}
            {whitespace.control}
            <GitDiffPicker
              direction={diffLayout.direction}
              blame={!!canBlame}
              value={view}
              onPick={setMode}
            />
          </div>
          {canBlame && view === 'blame' ? (
            <HostedBlame
              highlight={!!syntax.path}
              key={JSON.stringify([sha, file.path])}
              file={file}
              sha={sha}
              onJump={onJump}
              dialog={dialog}
              truncated={changes?.truncated}
            />
          ) : file?.patch ? (
            <GitPatchPreview
              key={JSON.stringify([revision, file.path, whitespace.enabled])}
              ignoreWhitespace={whitespace.enabled}
              onShowWhitespace={whitespace.showAll}
              patch={file.patch}
              highlightPath={syntax.path}
              {...diffLayout.patch}
            />
          ) : !changes ? (
            fallback
          ) : (
            <div className="m-auto text-muted">{label('无法预览')}</div>
          )}
        </div>
      </div>
    </>
  )
}
