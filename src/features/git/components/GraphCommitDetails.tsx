import type { ReactNode } from 'react'
import { useT } from '../i18n'
import type { GitGraphCommit, GitGraphDetail } from '../lib/ipc'
import { GitAvatar } from './GitAvatar'
import { GitCommitAttribution } from './GitCommitAttribution'
import { Icon } from './Icon'

type Detail = GitGraphCommit &
  Pick<GitGraphDetail, 'body'> &
  Partial<Pick<GitGraphDetail, 'authorTime' | 'committer' | 'committerEmail'>>

// A commit and its message are immutable, but labels may belong to an older
// snapshot. Callers only supply references from the displayed graph.
export function GraphCommitDetails({
  root,
  detail,
  references,
  message,
  tools,
  copyText,
  parentAction,
}: {
  root?: string
  detail: Detail
  references?: Pick<GitGraphDetail, 'labels' | 'labelsTruncated'> | null
  message?: string
  tools?: ReactNode
  copyText: (text: string, label?: string) => void
  parentAction: (sha: string) => { run: () => void; external?: string } | null
}) {
  const t = useT()
  const copyMessage = () =>
    copyText(message ?? [detail.subject, detail.body].filter(Boolean).join('\n\n'))
  return (
    <>
      <div className="mb-3 flex items-start gap-3">
        <GitAvatar email={detail.email} name={detail.author} />
        <p
          className="min-w-0 flex-1 cursor-text break-words font-semibold"
          onDoubleClick={copyMessage}
        >
          {detail.subject}
        </p>
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <p
          className="min-w-0 flex-1 cursor-text break-all font-mono text-muted"
          onDoubleClick={() => void copyText(detail.sha)}
        >
          <span className="text-fg">{detail.sha.slice(0, 8)}</span>
          {detail.sha.slice(8)}
        </p>
        {tools}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <span className="text-muted">{t('git.graph.parent')}:</span>
        {detail.parents.map((sha) => {
          const action = parentAction(sha)
          return (
            <button
              key={sha}
              type="button"
              className="inline-flex items-center gap-1 font-mono text-accent hover:underline disabled:text-muted"
              disabled={!action}
              title={action?.external ? action.external + ' · ' + sha : sha}
              onClick={action?.run}
            >
              {sha.slice(0, 8)}
              {action?.external && <Icon name="external" size={11} />}
            </button>
          )
        })}
      </div>
      <div className="mt-2">
        <GitCommitAttribution root={root} commit={detail} />
      </div>
      {references && (references.labels.length > 0 || references.labelsTruncated) ? (
        <div
          className="mt-2 flex min-w-0 max-w-full flex-wrap items-center gap-1"
          data-graph-labels
        >
          <span className="shrink-0 text-muted">{t('git.graph.references')}:</span>
          {references.labels.map((label) => (
            <span
              key={`${label.kind}:${label.name}`}
              data-graph-label-kind={label.kind}
              title={label.name}
              className="inline-flex min-w-0 max-w-full break-all rounded border border-fg/25 bg-fg/5 px-1 py-px text-fg/70"
            >
              {label.name}
            </span>
          ))}
          {references.labelsTruncated ? (
            <span className="text-warning">{t('git.graph.referencesTruncated')}</span>
          ) : null}
          <button
            type="button"
            data-copy-graph-labels
            className="ml-0.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:cursor-default disabled:opacity-40"
            aria-label={t('git.graph.copyReferences')}
            title={t('git.graph.copyReferences')}
            data-tip={t('git.graph.copyReferences')}
            disabled={!references.labels.length}
            onClick={() =>
              void copyText(
                references.labels.map((label) => label.name).join(' '),
                t('git.graph.copyReferences'),
              )
            }
          >
            <Icon name="copy" size={13} />
          </button>
        </div>
      ) : null}
      <pre
        className="mt-3 cursor-text whitespace-pre-wrap break-words font-sans"
        onDoubleClick={copyMessage}
      >
        {detail.body}
      </pre>
    </>
  )
}
