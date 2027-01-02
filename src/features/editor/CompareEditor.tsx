import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isCompositionKey } from '../../shared/keyboard'
import { ContextMenu } from '../git/components/ContextMenu'
import { Icon } from '../git/components/Icon'
import { Picker } from '../git/components/Picker'
import { useDialogNotice } from '../git/components/useDialogNotice'
import { useT } from '../git/i18n'
import type { EditorDocument } from '../git/lib/editorApi'
import { languageOptions, syntaxLanguage, type Language } from '../git/lib/syntax'
import { useSettings } from '../git/store/settings'
import { editorClipboard, textMenu } from './clipboard'
import { FilePathTitle } from '../git/components/GitFilePreviewTitle'
import { EditorFindButton, EditorToolbar, iconButton } from './EditorToolbar'
import { editorHighlight, highlightSupport } from './highlight'
import { highlighting, mountEditor } from './surface'
import { useEditorSearch } from './useEditorSearch'
import { useJsonFormat } from './useJsonFormat'
import './editor.css'

export type Scratch = { read: () => string; load: (text: string, path: string) => void }
export default function CompareEditor({
  label,
  limit,
  bind,
  onEdit,
  paused,
  syntax,
  onToggle,
  onLanguage,
}: {
  label: string
  limit: number
  bind: (editor?: Scratch) => void
  onEdit: () => void
  paused: boolean
  syntax: boolean
  onToggle: () => void
  onLanguage: (language?: Language) => void
}) {
  const t = useT()
  const [file] = useState<EditorDocument>({
    text: '',
    version: '',
    eol: 'lf',
    encoding: 'utf8',
    maxBytes: limit,
  })
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | undefined>(undefined)
  const [menu, setMenu] = useState<{ x: number; y: number }>()
  const [path, setPath] = useState('')
  const [selected, setSelected] = useState<Language>()
  const [inferred, setInferred] = useState<Language>()
  const language = selected ?? inferred
  useEffect(() => onLanguage(language), [language, onLanguage])
  const light = useSettings((s) => s.lightweightMode)
  const [limited, setLimited] = useState(false)
  const { showNotice, dismissNotice, notice } = useDialogNotice(null)
  const { formatting, applyJson } = useJsonFormat(file, view, showNotice)
  const mac = navigator.platform.includes('Mac')
  useEffect(() => {
    if (label === t('对比文本编号', { n: 1 })) view.current?.focus()
  }, [])
  const search = useEditorSearch({
    file,
    view,
    mac,
    showNotice,
    dismissNotice,
    blocked: paused || formatting,
    readOnly: false,
  })
  const [history, setHistory] = useState({ undo: false, redo: false })
  const fail = () => showNotice(t('查找失败'), 'error')
  const limitError = () => showNotice(t('对比文本大小限制', { size: limit / 1024 }), 'error')
  const clipboard = useMemo(
    () =>
      editorClipboard(
        () => view.current,
        () => showNotice(t('剪贴板不可用'), 'error'),
        limitError,
        limit,
      ),
    [file],
  )
  useLayoutEffect(() => {
    if (!host.current) return
    const editor = mountEditor(
      host.current,
      file,
      label,
      clipboard.events,
      (state, changed) => {
        if (changed) {
          dismissNotice()
          onEdit()
          const begin = state.doc.sliceString(0, 512).trimStart()
          setInferred(/^[{[]/.test(begin) ? 'json' : undefined)
        }
        setLimited(!highlightSupport(state.doc, useSettings.getState().lightweightMode))
        const canUndo = undoDepth(state) > 0,
          canRedo = redoDepth(state) > 0
        setHistory((old) =>
          old.undo === canUndo && old.redo === canRedo ? old : { undo: canUndo, redo: canRedo },
        )
      },
      limitError,
      fail,
    )
    view.current = editor
    bind({
      read: () => editor.state.doc.toString(),
      load: (text, name) => {
        editor.dispatch({
          changes: { from: 0, to: editor.state.doc.length, insert: text },
          userEvent: 'input.paste',
        })
        setPath(name.split(/[\\/]/).pop()!)
        setSelected(syntaxLanguage(name))
        editor.focus()
      },
    })
    return () => {
      bind()
      editor.destroy()
      view.current = undefined
    }
  }, [file])
  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch({
      effects: highlighting.reconfigure(
        !paused && syntax && language ? editorHighlight(language, light) : [],
      ),
    })
    if (!paused) editor.requestMeasure()
  }, [language, syntax, light, paused])
  const mod = mac ? '⌘' : 'Ctrl+'
  const action = (forward: boolean) => ({
    label: t(forward ? '重做' : '撤销'),
    shortcut: forward ? (mac ? '⌘⇧Z' : 'Ctrl+Y') : mod + 'Z',
    disabled: forward ? !history.redo : !history.undo,
    onClick: () => {
      const v = view.current
      if (!v || v.compositionStarted) return
      search.cancel()
      ;(forward ? redo : undo)(v)
      v.focus()
    },
  })
  const undoAction = action(false),
    redoAction = action(true)
  const target = view.current
  return (
    <section
      data-scratch-editor
      className="relative flex min-w-0 min-h-0 flex-1 flex-col gap-1"
      onKeyDownCapture={(event) => {
        if (isCompositionKey(event.nativeEvent) || menu) return
        if (search.shortcut(event, (mac ? event.metaKey : event.ctrlKey) && !event.altKey)) {
          event.stopPropagation()
          event.preventDefault()
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-1">
        <EditorFindButton
          find={
            search.visible ? { ...search.findAction, onClick: search.close } : search.findAction
          }
          searching={search.visible}
        />
        <EditorToolbar undo={undoAction} redo={redoAction} />
        <button
          className={iconButton + ' aria-pressed:text-accent aria-pressed:bg-row-selected'}
          aria-pressed={syntax && !limited}
          disabled={limited}
          aria-label={t('语法高亮')}
          data-tip={limited ? t('大文件或超长行已暂停语法高亮') : t('语法高亮')}
          onClick={onToggle}
        >
          <Icon name="code" size={15} />
        </button>
        <Picker
          label={t('语法高亮')}
          hideLabel
          value={language || ''}
          className="flex h-7 min-w-0 max-w-24 items-center gap-1 rounded text-xs text-muted hover:bg-hover"
          onPick={(id) => setSelected(id as Language)}
          options={languageOptions}
        />
        {language === 'json' &&
          (['格式化 JSON', '压缩 JSON'] as const).map((key) => (
            <button
              key={key}
              className={iconButton}
              disabled={formatting}
              aria-label={t(key)}
              data-tip={t(key)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                search.cancel()
                if (target) void applyJson(target, key === '压缩 JSON')
              }}
            >
              <Icon name={key === '格式化 JSON' ? 'format' : 'collapse'} size={15} />
            </button>
          ))}
      </div>
      {search.visible && (
        <div className="absolute top-8 left-0 z-10 w-[min(510px,80vw)] rounded border border-line bg-panel p-2 shadow-popup">
          {search.bar}
        </div>
      )}
      <div className="flex h-5 min-w-0 text-xs text-muted">
        {path && (
          <span
            className="flex min-w-0 items-center font-semibold text-fg"
            title={path}
            data-tip={path}
          >
            <FilePathTitle path={path} />
          </span>
        )}
        {notice}
      </div>
      <div
        ref={host}
        className="git-editor syntax-line min-h-0 min-w-0 flex-1 overflow-hidden rounded border border-line bg-bg"
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      />
      {menu && target && (
        <ContextMenu
          {...menu}
          anchor={null}
          focusFirstOnOpen
          onClose={() => {
            setMenu(undefined)
            target.focus()
          }}
          items={[
            undoAction,
            redoAction,
            { type: 'separator' },
            ...textMenu(t, target, clipboard, mod),
            { type: 'separator' },
            search.findAction,
            search.replaceAction,
          ]}
        />
      )}
    </section>
  )
}
