import type { TFunction } from '../i18n'
import type { MessageKey } from '../i18n/types'
import type { GitCommandHistoryEntry } from './ipc'

export type OperationTone = 'routine' | 'change' | 'danger'
export type CommandResultKind = 'success' | 'failure' | 'cancelled' | 'aborted' | 'other'

function splitCommand(command: string): string[] {
  const tokens: string[] = []
  let token = ''
  let quote = ''
  let escaped = false
  for (const character of command) {
    if (escaped) {
      token += character
      escaped = false
    } else if (character === '\\' && quote !== "'") {
      escaped = true
    } else if (quote) {
      if (character === quote) quote = ''
      else token += character
    } else if (character === '"' || character === "'") {
      quote = character
    } else if (/\s/.test(character)) {
      if (token) tokens.push(token)
      token = ''
    } else {
      token += character
    }
  }
  if (escaped) token += '\\'
  if (token) tokens.push(token)
  return tokens
}

function gitCommandArguments(command: string): string[] | null {
  const tokens = splitCommand(command)
  const program = tokens.shift()?.split(/[\\/]/).at(-1)?.toLowerCase()
  if (program !== 'git' && program !== 'git.exe') return null
  const args: string[] = []
  while (tokens.length) {
    const arg = tokens.shift()!
    if (
      [
        '-c',
        '-C',
        '--git-dir',
        '--work-tree',
        '--namespace',
        '--super-prefix',
        '--exec-path',
        '--config-env',
      ].includes(arg)
    ) {
      tokens.shift()
      continue
    }
    if (
      /^-[cC].+/.test(arg) ||
      /^--(?:git-dir|work-tree|namespace|super-prefix|exec-path|config-env)=/.test(arg) ||
      [
        '--no-optional-locks',
        '--no-pager',
        '--paginate',
        '--no-replace-objects',
        '--bare',
        '--literal-pathspecs',
        '--glob-pathspecs',
        '--noglob-pathspecs',
        '--icase-pathspecs',
      ].includes(arg)
    )
      continue
    if (arg.startsWith('-')) continue
    args.unshift(arg)
    args.push(...tokens)
    break
  }
  return args
}

function operationForCommand(command: string): string | null {
  const args = gitCommandArguments(command)
  if (!args) return null
  const [subcommand, ...rest] = args
  if (!subcommand) return null
  const readOnly = (flags: string[]) => rest.some((arg) => flags.includes(arg))
  switch (subcommand) {
    case 'branch':
      return readOnly([
        '-a',
        '--all',
        '-r',
        '--remotes',
        '-l',
        '--list',
        '--show-current',
        '--contains',
        '--no-contains',
        '--merged',
        '--no-merged',
        '--points-at',
        '--format',
        '--sort',
      ]) || rest.length === 0
        ? null
        : 'branch'
    case 'tag':
      return readOnly([
        '-l',
        '--list',
        '--contains',
        '--no-contains',
        '--merged',
        '--no-merged',
        '--points-at',
        '--format',
        '--sort',
      ]) || rest.length === 0
        ? null
        : 'tag'
    case 'stash': {
      if (readOnly(['--help', '-h', 'list', 'show'])) return null
      const action = rest.find((arg) => !arg.startsWith('-'))
      return !action || ['push', 'save', 'apply', 'pop', 'drop', 'clear', 'store'].includes(action)
        ? 'stash'
        : null
    }
    case 'remote':
      return ['add', 'remove', 'rm', 'rename', 'set-url', 'set-head', 'prune', 'update'].includes(
        rest[0] ?? '',
      )
        ? 'remote'
        : null
    case 'config':
      if (
        rest.some((arg) =>
          [
            '--add',
            '--unset',
            '--unset-all',
            '--replace-all',
            '--remove-section',
            '--rename-section',
            '--edit',
          ].includes(arg),
        )
      )
        return 'config'
      if (
        readOnly([
          '--get',
          '--get-all',
          '--get-regexp',
          '--get-urlmatch',
          '--list',
          '-l',
          '--name-only',
          '--show-origin',
          '--show-scope',
        ])
      )
        return null
      return rest.filter((arg) => !arg.startsWith('-')).length >= 2 ? 'config' : null
    case 'worktree':
      return ['add', 'remove', 'move', 'prune', 'lock', 'unlock', 'repair'].includes(rest[0] ?? '')
        ? 'worktree'
        : null
    case 'submodule':
      return [
        'add',
        'deinit',
        'update',
        'sync',
        'move',
        'set-branch',
        'set-url',
        'absorbgitdirs',
      ].includes(rest[0] ?? '')
        ? 'submodule'
        : null
    case 'lfs':
      return [
        'install',
        'uninstall',
        'track',
        'untrack',
        'pull',
        'fetch',
        'push',
        'checkout',
        'prune',
        'migrate',
        'locks',
        'unlock',
      ].includes(rest[0] ?? '')
        ? 'lfs'
        : null
    case 'update-index':
      return 'stage'
    case 'fetch':
    case 'pull':
    case 'push':
    case 'clone':
    case 'init':
    case 'commit':
    case 'add':
    case 'rm':
    case 'mv':
    case 'clean':
    case 'checkout':
    case 'switch':
    case 'merge':
    case 'rebase':
    case 'cherry-pick':
    case 'revert':
    case 'reset':
    case 'restore':
    case 'am':
      return subcommand
    default:
      return null
  }
}

export function historyOperation(
  record: Pick<GitCommandHistoryEntry, 'command' | 'operationType'>,
) {
  return record.operationType || operationForCommand(record.command)
}

export function historyOperationLabel(operation: string, t: TFunction): string {
  return operation === 'reword' ? t('git.rebase.message') : operation.toUpperCase()
}

export function commandSummary(command: string): string {
  const args = gitCommandArguments(command)
  return args ? `git ${args.join(' ')}` : command
}

export function operationTone(
  record: Pick<GitCommandHistoryEntry, 'command' | 'operationType'>,
): OperationTone {
  const args = gitCommandArguments(record.command)
  const [subcommand, ...rest] = args ?? [record.operationType.toLowerCase()]
  const options = new Set(rest.map((argument) => argument.toLowerCase()))
  const action = rest.find((argument) => !argument.startsWith('-'))?.toLowerCase()
  const hasAny = (...values: string[]) => values.some((value) => options.has(value))

  if (
    ['reset', 'clean', 'restore', 'rebase'].includes(subcommand) ||
    (subcommand === 'branch' && hasAny('-d', '-D', '--delete', '-f', '--force')) ||
    (subcommand === 'tag' && hasAny('-d', '--delete', '-f', '--force')) ||
    (record.operationType === 'tag' && subcommand === 'update-ref' && hasAny('--stdin')) ||
    (subcommand === 'push' && hasAny('-f', '--force', '--force-with-lease', '--delete')) ||
    (subcommand === 'stash' && ['drop', 'clear', 'pop'].includes(action ?? '')) ||
    (subcommand === 'worktree' && ['remove', 'prune'].includes(action ?? '')) ||
    (subcommand === 'submodule' && action === 'deinit') ||
    (subcommand === 'checkout' && hasAny('-f', '--force')) ||
    (subcommand === 'switch' && hasAny('-f', '--force', '--discard-changes')) ||
    (subcommand === 'commit' && hasAny('--amend')) ||
    subcommand === 'rm'
  )
    return 'danger'

  if (['fetch', 'pull', 'push', 'clone', 'init'].includes(subcommand)) return 'routine'
  return 'change'
}

export function commandResultKind(
  record: Pick<GitCommandHistoryEntry, 'command' | 'status'>,
): CommandResultKind {
  if (record.status === 'cancelled') return 'cancelled'
  if (record.status === 'failure') return 'failure'
  if (record.status === 'success') {
    const args = gitCommandArguments(record.command)
    const [subcommand, ...rest] = args ?? []
    if (
      ['merge', 'rebase', 'cherry-pick', 'revert', 'am'].includes(subcommand ?? '') &&
      rest.includes('--abort')
    )
      return 'aborted'
    return 'success'
  }
  return 'other'
}

export function commandResultKey(kind: CommandResultKind): MessageKey {
  switch (kind) {
    case 'success':
      return 'git.commandHistory.success'
    case 'failure':
      return 'git.commandHistory.failure'
    case 'cancelled':
      return 'git.commandHistory.cancelled'
    case 'aborted':
      return 'git.commandHistory.aborted'
    case 'other':
      return 'git.commandHistory.other'
  }
}
