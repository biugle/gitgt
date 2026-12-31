import { useEffect, useState } from 'react'
import { ContextMenu } from '../git/components/ContextMenu'
import { Icon } from '../git/components/Icon'
import { settingsPicker } from '../git/components/SettingsControls'
import { useDialogNotice } from '../git/components/useDialogNotice'
import { t } from '../git/i18n'
import { label } from './labels'
import {
  type Branch,
  Button,
  Empty,
  Pager,
  Search,
  fullSha,
  matches,
  shaLabel,
  useRead,
  useRemote,
} from './shared'
import type { Ref } from './model'

export function RefPicker({
  title,
  branch,
  pick,
  allowTags = false,
  allowAll = false,
  disabled = false,
  notice,
}: {
  title: string
  branch?: Branch
  pick: (value: Branch) => void
  allowTags?: boolean
  allowAll?: boolean
  disabled?: boolean
  notice?: ReturnType<typeof useDialogNotice>['showNotice']
}) {
  const [anchor, set] = useState<HTMLButtonElement | null>(null)
  const value = branch?.all ? t('git.graph.all') : branch?.name || title
  const close = () => {
    set(null)
    anchor?.focus({ preventScroll: true })
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-label={title}
        title={value}
        disabled={disabled}
        className={settingsPicker + ' gap-2'}
        onClick={(e) => set(anchor ? null : e.currentTarget)}
      >
        <Icon name={branch?.tag ? 'git-tag' : 'git'} size={15} className="shrink-0 text-accent" />
        <span dir="auto" className="flex-1 min-w-0 truncate text-left">
          {value}
        </span>
        <Icon name="chevron-down" size={11} className="shrink-0 text-muted" />
      </button>
      {anchor && !disabled && (
        <RefsMenu {...{ title, anchor, branch, pick, allowTags, allowAll, close, notice }} />
      )}
    </>
  )
}

function RefsMenu({
  title,
  anchor,
  branch,
  pick,
  allowTags,
  allowAll,
  close,
  notice,
}: Parameters<typeof RefPicker>[0] & { anchor: HTMLButtonElement; close: () => void }) {
  const [tag, choose] = useState(Boolean(branch?.tag))
  const [page, set] = useState(1)
  const response = useRead(useRemote(), tag ? 'tags' : 'branches', { page }, Boolean(notice))
  useEffect(() => {
    if (response.error) notice?.(response.error, 'error')
  }, [response.error, notice])
  const { data } = response
  const items = (data?.items ?? []).map((ref) => ({
    label: ref.name,
    checked: branch?.name === ref.name && tag === !!branch.tag,
    onClick: () => pick({ ...ref, tag }),
  }))
  if (allowAll && !tag)
    items.unshift({
      label: t('git.graph.all'),
      checked: !!branch?.all,
      onClick: () => pick({ name: '', sha: '', all: true }),
    })
  return (
    <ContextMenu
      x={0}
      y={0}
      anchor={anchor}
      onClose={close}
      searchLabel={label('本页搜索')}
      heading={title}
      width={Math.max(330, anchor.offsetWidth)}
      maxHeight={330}
      headerActions={
        <div className="flex items-center gap-1 px-2 py-1">
          {allowTags &&
            [false, true].map((value) => (
              <button
                aria-pressed={tag === value}
                key={String(value)}
                className={'host-link ' + (tag === value ? 'text-accent' : 'text-muted')}
                onClick={() => {
                  set(1)
                  choose(value)
                }}
              >
                {t(value ? 'git.tags.title' : 'git.branches')}
              </button>
            ))}
          {!items.length && <Empty state={response} />}
          <div className="ml-auto" />
          <Pager page={page} set={set} more={data?.more} waiting={response.waiting} />
        </div>
      }
      items={items}
    />
  )
}

export function References({ tag }: { tag: boolean }) {
  const context = useRemote()
  const { info, edit } = context
  const [page, set] = useState(1)
  const [query, search] = useState('')
  const response = useRead(context, tag ? 'tags' : 'branches', { page })
  const items = response.data?.items.filter((item) => matches(query, item.name, item.sha))
  return (
    <>
      <div className="host-bar">
        <Search value={query} set={search} />
        <div className="flex-1" />
        {info.writable && (
          <Button icon="plus" onClick={() => edit({ action: tag ? 'createTag' : 'createBranch' })}>
            {t(tag ? 'git.tags.add' : 'git.createBranch')}
          </Button>
        )}
      </div>
      {items?.length ? (
        <div className="min-h-0 flex-1 overflow-auto" key={page}>
          {items.map((item) => (
            <RefRow key={item.name} item={item} tag={tag} />
          ))}
        </div>
      ) : (
        <Empty state={response}>
          {query.trim() ? t(tag ? 'git.tags.empty' : 'branch.noMatch') : undefined}
        </Empty>
      )}
      <Pager footer page={page} more={response.data?.more} set={set} waiting={response.waiting} />
    </>
  )
}

function RefRow({ item, tag }: { item: Ref; tag: boolean }) {
  const { info, account, history, edit, open } = useRemote()
  const base = { ...item, tag }
  const main = !tag && item.name === info.defaultBranch
  const safe = fullSha(item.sha)
  const canEdit = info.writable && safe
  return (
    <div className="host-ref">
      <div className="flex min-w-0 items-center gap-2">
        <Icon name={tag ? 'git-tag' : 'git'} size={15} className="shrink-0 text-muted" />
        <button
          dir="auto"
          className="truncate text-left hover:text-accent"
          title={item.name}
          onClick={() => history(base)}
        >
          {item.name}
        </button>
        {main && <span className="shrink-0 text-2xs text-accent">{t('git.graph.default')}</span>}
        {item.protected && <Icon name="lock" size={14} className="shrink-0 text-muted" />}
      </div>
      <span className="host-target font-mono text-muted" title={item.sha}>
        {shaLabel(item.sha)}
      </span>
      <div className="host-ref-actions">
        <Button tone="link" onClick={() => history(base)}>
          {t('git.history')}
        </Button>
        {!tag && (
          <Button tone="plain" onClick={() => edit({ action: 'compare', source: base })}>
            {t('git.compare.reviewTitle')}
          </Button>
        )}
        {!tag && canEdit && (
          <Button tone="plain" onClick={() => edit({ action: 'createPull', source: base })}>
            {label('合并请求')}
          </Button>
        )}
        {!tag && canEdit && account.provider === 'github' && (
          <Button tone="plain" onClick={() => edit({ action: 'mergeBranch', source: base })}>
            {t('合并记录')}
          </Button>
        )}
        {canEdit &&
          !main &&
          !item.protected &&
          (account.provider === 'gitee' ? (
            <Button icon="external" tone="link" onClick={() => open(info.web)}>
              {t('git.openRemote')}
            </Button>
          ) : (
            <Button
              tone="warn"
              onClick={() => edit({ action: tag ? 'deleteTag' : 'deleteBranch', ref: item })}
            >
              {t('common.delete')}
            </Button>
          ))}
      </div>
    </div>
  )
}
