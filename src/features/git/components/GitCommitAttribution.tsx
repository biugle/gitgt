import { useT } from '../i18n'
import { absoluteTime } from '../lib/format'
import type { GitGraphDetail } from '../lib/ipc'
import { useGit } from '../store/git'

type Attribution = Pick<GitGraphDetail, 'author' | 'email' | 'time'> &
  Partial<Pick<GitGraphDetail, 'authorTime' | 'committer' | 'committerEmail'>>

export function gitAuthorClass(email: string, repositoryEmail?: string): string {
  const identity = repositoryEmail?.trim().toLowerCase()
  return identity && email.trim().toLowerCase() === identity ? 'text-accent font-medium' : ''
}

export function GitCommitAttribution({ root, commit }: { root?: string; commit: Attribution }) {
  const t = useT()
  const repositoryEmail = useGit((state) =>
    root ? state.identities[root]?.effective.email : undefined,
  )
  const { author, email, authorTime, committer, committerEmail, time } = commit
  const showCommitter =
    committer !== undefined && (committer !== author || (committerEmail ?? '') !== email)
  const authorDate = absoluteTime(authorTime ?? 0)
  const commitDate = authorTime !== undefined && time !== authorTime ? absoluteTime(time) : ''

  return (
    <div className="space-y-1 break-words select-text" data-commit-attribution>
      <p className={gitAuthorClass(email, repositoryEmail)}>
        {email ? `${author} <${email}>` : author}
      </p>
      {authorDate ? <p className="text-fg-emphasis">{authorDate}</p> : null}
      {showCommitter ? (
        <p>
          <span className="text-muted">{t('git.graph.committer')}: </span>
          {committerEmail ? `${committer} <${committerEmail}>` : committer}
        </p>
      ) : null}
      {commitDate ? (
        <p className="text-fg-emphasis">
          <span className="text-muted">{t('git.graph.commitDate')}: </span>
          {commitDate}
        </p>
      ) : null}
    </div>
  )
}
