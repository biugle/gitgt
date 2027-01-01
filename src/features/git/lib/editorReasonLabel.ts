import { t } from '../i18n'
import { MAX_EDITOR_BYTES, MAX_EDITOR_LINES, type EditorReason } from './editorApi'
import type { CodedError } from './ipc'

const labels = {
  'editor.invalidConfig': '编辑器配置无效',
  'editor.invalidPath': '不支持此路径或文件类型',
  'editor.missing': '文件不存在',
  'editor.readOnly': '文件为只读',
  'editor.tooLarge': '文件过大，无法编辑',
  'editor.tooManyLines': '编辑器行数超限',
  'editor.binary': '不支持编辑二进制文件',
  'editor.encoding': '仅支持 UTF-8 编码',
  'editor.mixedEol': '文件包含混合换行符',
} as const

export function editorReasonLabel(reason: EditorReason, error?: unknown) {
  const params = (error as CodedError | undefined)?.params
  if (reason === 'editor.tooLarge') {
    const bytes = Number(params?.maxBytes) || MAX_EDITOR_BYTES
    const kib = bytes / 1024
    const maxBytes = kib >= 1024 ? `${kib / 1024} MiB` : `${kib} KiB`
    return t(labels[reason], { maxBytes })
  }
  if (reason === 'editor.tooManyLines')
    return t(labels[reason], { maxLines: Number(params?.maxLines) || MAX_EDITOR_LINES })
  return t(labels[reason])
}
