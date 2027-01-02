import { useLineHistory } from '../git/components/useLineHistory'
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import type { EditorState } from '@codemirror/state'
import { isCompositionKey } from '../../shared/keyboard'
import { ContextMenu } from '../git/components/ContextMenu'
import { GitToolDialog } from '../git/components/GitToolDialog'
import { Icon } from '../git/components/Icon'
import { settingsButton } from '../git/components/SettingsControls'
import { useT } from '../git/i18n'
import { syntaxLanguage } from '../git/lib/syntax'
import { useSettings } from '../git/store/settings'
import { absoluteGitPath } from '../git/lib/gitFileMenu'
import { editorApi } from '../git/lib/editorApi'
import { editorClipboard, textMenu } from './clipboard'
import { useEditorSearch } from './useEditorSearch'
import { requestEditorClose } from './guard'
import { editorHighlight, highlightSupport } from './highlight'
import { highlighting, mountEditor } from './surface'
import { type EditorProps, useEditorSession } from './useEditorSession'
import { EditorFindButton, EditorTitle, EditorToolbar, iconButton } from './EditorToolbar'
import './editor.css'

const GitFileHistoryDialog = lazy(() => import('../git/components/GitFileHistoryDialog'))

export default function EditorDialog(props: EditorProps) {
  const t = useT()
  const host = useRef<HTMLDivElement>(null)
  const [limited, setLimited] = useState(false)
  const lineHistory = useLineHistory()
  const [historyOpen, setHistoryOpen] = useState(false)
  const historyFile =
    props.historyFile ??
    (!props.api && props.root ? { root: props.root, path: props.path } : undefined)
  const [menu, setMenu] = useState<{ x: number; y: number; line?: number }>()
  const [updating, setUpdating] = useState(false)
  const [commands, setCommands] = useState({ canUndo: false, canRedo: false, readOnly: false })
  const {
    file,
    baseline,
    view,
    dirty,
    formatted,
    edited,
    stale,
    notice,
    showNotice,
    dismissNotice,
    loading,
    saving,
    formatting,
    canFormat,
    formatJson,
    save,
    reload,
    question,
    answer,
  } = useEditorSession(props)
  const path = file?.path ?? props.path
  const revealFile = (props.api ?? editorApi).reveal
  const reveal =
    file && revealFile
      ? () => {
          void revealFile(props.root, props.path).catch(() =>
            showNotice(t('git.actions.notice.failed'), 'error'),
          )
        }
      : undefined

  const absolutePath = historyFile ? absoluteGitPath(historyFile.root, historyFile.path) : path
  // A linked worktree may keep its config in a different repository directory.
  const relativePath =
    historyFile?.path ??
    (props.root && path === absoluteGitPath(props.root, '.git/config') ? '.git/config' : undefined)
  const showEncoding = useSettings((s) => s.showFileEncoding)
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
    blocked: loading || saving || formatting || !!question,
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

  const disabled =
    (!dirty && !formatted) || saving || formatting || loading || stale || commands.readOnly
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
      <div
        data-shortcut-dialog
        inert={!!question || lineHistory.active || historyOpen}
        onKeyDownCapture={shortcuts}
      >
        <GitToolDialog
          wide
          fill
          scroll={false}
          dismissBackdrop={false}
          title={path}
          titleContent={<EditorTitle path={path} dirty={dirty} reveal={reveal} />}
          headerNotice={notice}
          onClose={() => {
            search.cancel()
            void requestEditorClose()
          }}
          busy={saving}
          headerActions={
            <>
              <EditorFindButton
                find={
                  search.visible
                    ? { ...search.findAction, onClick: search.close }
                    : search.findAction
                }
                searching={search.visible}
              />
              <EditorToolbar save={saveAction} undo={undoAction} redo={redoAction} />
            </>
          }
          footer={
            <>
              {file && (
                <span className="mr-auto flex min-w-0 items-center gap-1 text-xs text-muted">
                  {showEncoding && (
                    <span className="text-3xs">
                      {file.encoding === 'utf8-bom' ? 'UTF-8 BOM' : 'UTF-8'} ·{' '}
                      {file.eol === 'raw' ? 'LF / CRLF' : file.eol.toUpperCase()}
                    </span>
                  )}
                  <button
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded enabled:hover:bg-hover aria-pressed:bg-row-selected aria-pressed:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={t('语法高亮')}
                    data-tip={syntaxHint}
                    aria-pressed={!!language && !limited && syntax}
                    disabled={!language || limited || updating}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void toggleSyntax()}
                  >
                    <Icon name="code" size={16} />
                  </button>
                  {canFormat &&
                    (['格式化 JSON', '压缩 JSON'] as const).map((key) => {
                      const compact = key === '压缩 JSON'
                      return (
                        <button
                          key={key}
                          className={iconButton}
                          aria-label={t(key)}
                          data-tip={t(key)}
                          disabled={formatting || loading || saving || stale || commands.readOnly}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            search.cancel()
                            void formatJson(compact)
                          }}
                        >
                          <Icon
                            name={formatting ? 'spinner' : compact ? 'collapse' : 'format'}
                            size={16}
                          />
                        </button>
                      )
                    })}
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
                const editor = view.current
                if (!editor || editor.compositionStarted) return
                const cell = event.target instanceof Element && event.target.closest('.cm-line')
                const pos = cell ? editor.posAtDOM(cell) : null
                const line =
                  pos !== null
                    ? editor.state.doc.lineAt(pos).number
                    : event.target instanceof Element && event.target.closest('.cm-gutterElement')
                      ? editor.state.doc.lineAt(
                          editor.lineBlockAtHeight(event.clientY - editor.documentTop).from,
                        ).number
                      : undefined
                setMenu({ x: event.clientX, y: event.clientY, line })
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
                ...(historyFile
                  ? [{ label: t('文件历史'), onClick: () => setHistoryOpen(true) }]
                  : []),
                ...(historyFile && menu.line
                  ? [
                      {
                        label: t('行历史'),
                        disabled: target.state.doc.length > 1024 * 1024,
                        onClick: () =>
                          lineHistory.open({
                            root: historyFile.root,
                            rel: historyFile.path,
                            line: menu.line!,
                            source: { kind: 'draft', text: target.state.doc.toString() },
                          }),
                      },
                    ]
                  : []),
                ...(historyFile ? [{ type: 'separator' as const }] : []),
                undoAction,
                redoAction,
                { type: 'separator' },
                ...textMenu(t, target, clipboard, mod),
                { type: 'separator' },
                search.findAction,
                search.replaceAction,
                saveAction,
                { type: 'separator' },
                ...(relativePath
                  ? [
                      {
                        label: t('git.copyRelativePath'),
                        onClick: () => void clipboard.copyPath(relativePath),
                      },
                    ]
                  : []),
                {
                  label: t('git.copyAbsolutePath'),
                  onClick: () => void clipboard.copyPath(absolutePath),
                },
                ...(reveal ? [{ label: t('git.revealFile'), onClick: reveal }] : []),
              ]}
            />
          )}
        </GitToolDialog>
      </div>
      {lineHistory.dialog}
      {historyOpen && historyFile && (
        <Suspense fallback={null}>
          <GitFileHistoryDialog
            root={historyFile.root}
            rel={historyFile.path}
            revision={null}
            onClose={() => setHistoryOpen(false)}
          />
        </Suspense>
      )}
      {question && (
        <GitToolDialog
          dismissBackdrop={false}
          title={
            question === 'json'
              ? t('保存 JSON')
              : question === 'close' || question === 'changed'
                ? t('未保存的更改')
                : t('git.actions.reloadEnvironment')
          }
          onClose={() => answer('cancel')}
          closeLabel={t('common.cancel')}
          footer={
            <>
              {question === 'json' ? (
                <>
                  <button className={settingsButton} onClick={() => answer('compact')}>
                    {t('压缩保存')}
                  </button>
                  <button
                    className={settingsButton + ' git-button-primary'}
                    onClick={() => answer('pretty')}
                  >
                    {t('格式化保存')}
                  </button>
                </>
              ) : (
                <button
                  className={settingsButton + ' text-danger'}
                  onClick={() => answer('discard')}
                >
                  {question === 'close' || question === 'changed'
                    ? t('不保存')
                    : t('git.actions.reloadEnvironment')}
                </button>
              )}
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
            {question === 'json'
              ? t('选择 JSON 保存格式')
              : question === 'changed'
                ? t('编辑器外部修改')
                : question === 'close'
                  ? t('编辑器未保存', { path })
                  : t('编辑器重新加载确认')}
          </p>
        </GitToolDialog>
      )}
    </>
  )
}
