import { nativeCall } from '../../../lib/api'
import limits from './gitPreviewLimits.json'
import { api, errorCode } from './ipc'

export const MAX_EDITOR_BYTES = limits.editorBytes
export const MAX_EDITOR_LINES = limits.editorLines

/** LF-normalized text except mixed application logs, whose embedded CR bytes stay intact. */
export type EditorDocument = {
  text: string
  version: string
  path?: string
  maxBytes?: number
  encoding: 'utf8' | 'utf8-bom'
  eol: 'lf' | 'crlf' | 'raw'
}

export type EditorConfig =
  'global' | 'global-ignore' | 'local' | 'ignore' | 'ssh' | 'preferences' | 'error-log'

const reasons = [
  'editor.invalidPath',
  'editor.invalidConfig',
  'editor.missing',
  'editor.readOnly',
  'editor.tooLarge',
  'editor.tooManyLines',
  'editor.binary',
  'editor.encoding',
  'editor.mixedEol',
] as const
export type EditorReason = (typeof reasons)[number]

export function editorReason(error: unknown): EditorReason | null {
  const code = errorCode(error)
  return reasons.find((reason) => reason === code) ?? null
}

async function read<T extends EditorDocument | null>(
  command: 'git_editor_read' | 'git_editor_open_config',
  args:
    { root: string; rel: string; inspect: boolean } | { root: string | null; scope: EditorConfig },
  signal?: AbortSignal,
) {
  const cancelled = { code: 'git.readCancelled' }
  if (signal?.aborted) throw cancelled
  const requestId = 'editor-' + crypto.randomUUID()
  const cancel = () => void api.gitCancelRead(requestId).catch(() => {})
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const result = await nativeCall<T>(command, { ...args, requestId })
    if (signal?.aborted) throw cancelled
    return result
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

// Save only returns metadata. The verified editor text already lives in the WebView.
async function save(
  command: 'git_editor_save' | 'git_editor_save_config',
  args: Record<string, unknown> & { text: string },
): Promise<EditorDocument> {
  const metadata = await nativeCall<Omit<EditorDocument, 'text'>>(command, args)
  return { ...metadata, text: args.text }
}

export const editorApi = {
  async inspect(root: string, rel: string, signal?: AbortSignal): Promise<EditorReason | null> {
    try {
      return await read<null>('git_editor_read', { root, rel, inspect: true }, signal)
    } catch (error) {
      const reason = editorReason(error)
      if (reason) return reason
      throw error
    }
  },
  open: (root: string, rel: string, signal?: AbortSignal) =>
    read<EditorDocument>('git_editor_read', { root, rel, inspect: false }, signal),
  save: (root: string, rel: string, version: string, text: string) =>
    save('git_editor_save', { root, rel, version, text }),
  openConfig: (scope: EditorConfig, root: string | null = null, signal?: AbortSignal) =>
    read<EditorDocument>('git_editor_open_config', { root, scope }, signal),
  saveConfig: (
    scope: EditorConfig,
    root: string | null,
    version: string,
    text: string,
    rawLog?: boolean,
  ) => save('git_editor_save_config', { root, scope, version, text, rawLog }),
  choose: (root: string) => nativeCall<string | null>('git_editor_choose', { root }),
}
