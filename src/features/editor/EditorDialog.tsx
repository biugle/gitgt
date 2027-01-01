import { redo, redoDepth, selectAll, undo, undoDepth } from '@codemirror/commands'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { EditorState } from '@codemirror/state'
import { isCompositionKey } from '../../shared/keyboard'
import { ContextMenu } from '../git/components/ContextMenu'
import { GitToolDialog } from '../git/components/GitToolDialog'
import { Icon } from '../git/components/Icon'
import { settingsButton } from '../git/components/SettingsControls'
import { useT } from '../git/i18n'
import { syntaxLanguage } from '../git/lib/syntax'
import { useSettings } from '../git/store/settings'
import { editorClipboard } from './clipboard'
import { useEditorSearch } from './useEditorSearch'
import { requestEditorClose } from './guard'
import { editorHighlight, highlightSupport } from './highlight'
import { highlighting, mountEditor } from './surface'
import { type EditorProps, useEditorSession } from './useEditorSession'
import { EditorTitle, EditorToolbar } from './EditorToolbar'
import './editor.css'

export default function EditorDialog(props: EditorProps) {
  const t = useT()
  const host = useRef<HTMLDivElement>(null)
  const [limited, setLimited] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number }>()
  const [updating, setUpdating] = useState(false)
  const [commands, setCommands] = useState({ canUndo: false, canRedo: false, readOnly: false })
  const {
    file,
    baseline,
    view,
    dirty,
    edited,
    stale,
    notice,
    showNotice,
    dismissNotice,
    loading,
    saving,
    save,
    reload,
    question,
    answer,
  } = useEditorSession(props)
  const path = file?.path ?? props.path
  const preference = useSettings((state) => state.editorSyntaxHighlight)
  const [temporarySyntax, setTemporarySyntax] = useState<boolean>()
  const syntax = temporarySyntax ?? preference
  const light = useSettings((state) => state.lightweightMode)
  const language = props.syntaxLanguage ?? syntaxLanguage(path)
  const mac = navigator.platform.includes('Mac')
  const mod = mac ? '⌘' : 'Ctrl+'
  const search = useEditorSearch({
    file,
    view,
    showNotice,
    dismissNotice,
    mac,
    blocked: loading || saving || !!question,
    readOnly: commands.readOnly,
  })
  const showLimit = (reason?: 'lines') =>
    showNotice(t(reason === 'lines' ? '编辑器行数过多' : '编辑器文件过大'), 'error')
  const clipboard = useMemo(
    () =>
      editorClipboard(
        () => view.current,
        () => showNotice(t('剪贴板不可用'), 'error'),
        showLimit,
        file?.maxBytes,
      ),
    [file],
  )

  useLayoutEffect(() => {
    if (!file || !host.current) return
    const update = (state: EditorState, docChanged: boolean) => {
      if (docChanged) edited()
      setLimited(!highlightSupport(state.doc, useSettings.getState().lightweightMode))
      const readOnly = state.readOnly
      const canUndo = !readOnly && undoDepth(state) > 0
      const canRedo = !readOnly && redoDepth(state) > 0
      setCommands((old) =>
        old.canUndo === canUndo && old.canRedo === canRedo && old.readOnly === readOnly
          ? old
          : { canUndo, canRedo, readOnly },
      )
    }
    const editor = mountEditor(host.current, file, path, clipboard.events, update, showLimit, () =>
      showNotice(t('查找失败'), 'error'),
    )
    view.current = editor
    baseline.current = { doc: editor.state.doc, version: file.version }
    update(editor.state, false)
    return () => {
      editor.destroy()
      view.current = undefined
      baseline.current = undefined
    }
  }, [file])

  // Transient dialog focus runs first, including when a validated snapshot is already loaded.
  useEffect(() => view.current?.focus(), [file])

  useLayoutEffect(() => {
    if (!view.current) return
    setLimited(!highlightSupport(view.current.state.doc, light))
    view.current.dispatch({
      effects: highlighting.reconfigure(syntax && language ? editorHighlight(language, light) : []),
    })
  }, [syntax, language, light, file])

  async function toggleSyntax() {
    // Writing the highlight preference would invalidate an open preferences.json.
    if (props.temporarySyntax) {
      setTemporarySyntax(!syntax)
      return
    }
    setUpdating(true)
    const saved = await useSettings
      .getState()
      .patch({ editorSyntaxHighlight: !syntax }, { notifyOnError: false })
    setUpdating(false)
    if (!saved) {
      if (useSettings.getState().editorSyntaxHighlight === !syntax)
        useSettings.setState({ editorSyntaxHighlight: syntax })
      showNotice(t('git.settings.saveFailed'), 'error')
    }
  }

  function saveDraft() {
    search.cancel()
    void save()
  }

  function shortcuts(event: KeyboardEvent) {
    if (!view.current || question || menu) return
    if (
      isCompositionKey(event.nativeEvent) ||
      (event.key.length === 1 && event.getModifierState('AltGraph') && !(mac && event.metaKey)) ||
      view.current.compositionStarted
    ) {
      event.stopPropagation()
      return
    }
    const key = event.key.toLowerCase()
    const modified =
      (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey
    if (modified && key === 's' && !event.shiftKey) saveDraft()
    else if (!search.shortcut(event, modified)) return
    event.stopPropagation()
    event.preventDefault()
  }

  const disabled = !dirty || saving || loading || stale || commands.readOnly
  const target = view.current
  const historyAction = (redoing: boolean) => ({
    label: t(redoing ? '重做' : '撤销'),
    shortcut: redoing ? (mac ? '⌘⇧Z' : 'Ctrl+Y') : mod + 'Z',
    disabled: loading || !(redoing ? commands.canRedo : commands.canUndo),
    onClick: () => {
      const editor = view.current
      if (!editor || editor.compositionStarted || editor.state.readOnly) return
      search.cancel()
      if (redoing) redo(editor)
      else undo(editor)
      editor.focus()
    },
  })
  const undoAction = historyAction(false)
  const redoAction = historyAction(true)
  const saveAction = {
    label: t('common.save'),
    shortcut: mod + 'S',
    disabled,
    onClick: saveDraft,
  }
  const syntaxHint = !language
    ? t('此文件不支持语法高亮')
    : limited
      ? t('大文件或超长行已暂停语法高亮')
      : t('语法高亮')
  return (
    <>
      <div data-shortcut-dialog inert={!!question} onKeyDownCapture={shortcuts}>
        <GitToolDialog
          wide
          fill
          scroll={false}
          dismissBackdrop={false}
          title={path}
          titleContent={<EditorTitle path={path} dirty={dirty} />}
          headerNotice={notice}
          onClose={() => {
            search.cancel()
            void requestEditorClose()
          }}
          busy={saving}
          headerActions={
            <EditorToolbar
              save={saveAction}
              undo={undoAction}
              redo={redoAction}
              find={
                search.visible ? { ...search.findAction, onClick: search.close } : search.findAction
              }
              searching={search.visible}
            />
          }
          footer={
            <>
              {file && (
                <span className="mr-auto flex min-w-0 items-center gap-3 text-xs text-muted">
                  <span>
                    {file.encoding === 'utf8-bom' ? 'UTF-8 BOM' : 'UTF-8'} ·{' '}
                    {file.eol === 'raw' ? 'LF / CRLF' : file.eol.toUpperCase()}
                  </span>
                  <button
                    className="flex h-7 shrink-0 items-center gap-1 rounded px-2 enabled:hover:bg-hover aria-pressed:bg-row-selected aria-pressed:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={t('语法高亮')}
                    data-tip={syntaxHint}
                    aria-pressed={!!language && !limited && syntax}
                    disabled={!language || limited || updating}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void toggleSyntax()}
                  >
                    <Icon name="code" size={16} />
                    {t('语法高亮')}
                  </button>
                </span>
              )}
              {stale && (
                <button
                  className={settingsButton}
                  disabled={loading || saving}
                  onClick={() => {
                    search.cancel()
                    void reload()
                  }}
                >
                  {t('git.actions.reloadEnvironment')}
                </button>
              )}
              <button
                className={settingsButton + ' git-button-primary'}
                disabled={saveAction.disabled}
                onClick={saveAction.onClick}
              >
                {saveAction.label}
              </button>
            </>
          }
        >
          {search.bar}
          {file ? (
            <div
              ref={host}
              className="git-editor syntax-line min-h-0 min-w-0 flex-1 overflow-hidden rounded border border-line bg-bg"
              onKeyDown={(event) => {
                if (event.defaultPrevented) event.stopPropagation()
              }}
              onContextMenu={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (view.current && !view.current.compositionStarted)
                  setMenu({ x: event.clientX, y: event.clientY })
              }}
            />
          ) : (
            !loading && (
              <button className={settingsButton + ' self-center'} onClick={() => void reload()}>
                {t('common.retry')}
              </button>
            )
          )}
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
                {
                  label: t('剪切'),
                  shortcut: mod + 'X',
                  disabled: commands.readOnly,
                  onClick: () => void clipboard.run('cut'),
                },
                {
                  label: t('diff.copy'),
                  shortcut: mod + 'C',
                  onClick: () => void clipboard.run('copy'),
                },
                {
                  label: t('粘贴'),
                  disabled: commands.readOnly,
                  shortcut: mod + 'V',
                  onClick: () => void clipboard.run('paste'),
                },
                { label: t('全选'), shortcut: mod + 'A', onClick: () => selectAll(target) },
                { type: 'separator' },
                search.findAction,
                search.replaceAction,
                saveAction,
              ]}
            />
          )}
        </GitToolDialog>
      </div>
      {question && (
        <GitToolDialog
          dismissBackdrop={false}
          title={question === 'close' ? t('未保存的更改') : t('git.actions.reloadEnvironment')}
          onClose={() => answer('cancel')}
          closeLabel={t('common.cancel')}
          footer={
            <>
              <button className={settingsButton + ' text-danger'} onClick={() => answer('discard')}>
                {question === 'close' ? t('不保存') : t('git.actions.reloadEnvironment')}
              </button>
              {question === 'close' && (
                <button
                  className={settingsButton + ' git-button-primary'}
                  disabled={disabled}
                  onClick={() => answer('save')}
                >
                  {t('common.save')}
                </button>
              )}
            </>
          }
        >
          <p className="break-words text-sm">
            {question === 'close' ? t('编辑器未保存', { path }) : t('编辑器重新加载确认')}
          </p>
        </GitToolDialog>
      )}
    </>
  )
}
