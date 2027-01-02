import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../git/components/Icon'
import { compactInput, settingsButton } from '../git/components/SettingsControls'
import { useT } from '../git/i18n'
import { iconButton } from './EditorToolbar'
import { runEditorSearch, type SearchAction } from './search'
import type { useEditorSession } from './useEditorSession'

type SearchProps = Pick<
  ReturnType<typeof useEditorSession>,
  'file' | 'view' | 'showNotice' | 'dismissNotice'
> & {
  mac: boolean
  blocked: boolean
  readOnly: boolean
}

const modeButton = iconButton + ' aria-pressed:bg-row-selected aria-pressed:text-accent'
const queryLimit = 512

export function useEditorSearch({
  file,
  view,
  showNotice,
  dismissNotice,
  mac,
  blocked,
  readOnly,
}: SearchProps) {
  const t = useT()
  const searchInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [search, setSearch] = useState('')
  const [replace, setReplace] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regex, setRegex] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [composing, setComposing] = useState(false)
  const active = useRef<AbortController | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  function cancel() {
    active.current?.abort()
    active.current = undefined
    setBusy(false)
  }
  useLayoutEffect(() => {
    if (blocked || readOnly) cancel()
  }, [blocked, readOnly])
  useLayoutEffect(() => {
    setBusy(false)
    return () => {
      active.current?.abort()
      active.current = undefined
    }
  }, [file])

  function focusField(input: HTMLInputElement | null) {
    input?.focus()
    input?.select()
  }
  useLayoutEffect(() => {
    if (visible) focusField(expanded && search ? replaceInput.current : searchInput.current)
  }, [visible, expanded])
  function open(replacing: boolean) {
    const editor = view.current
    if (!editor || blocked || editor.compositionStarted || (replacing && editor.state.readOnly))
      return
    cancel()
    const { from, to } = editor.state.selection.main
    let term = search
    if ((!visible || editor.hasFocus) && to > from && to - from <= queryLimit) {
      const selected = editor.state.sliceDoc(from, to)
      if (!/[\r\n]/.test(selected)) {
        term = selected
        setSearch(term)
      }
    }
    setVisible(true)
    if (replacing) setExpanded(true)
    focusField(replacing && term ? replaceInput.current : searchInput.current)
  }
  function close() {
    cancel()
    setVisible(false)
    setExpanded(false)
    setComposing(false)
    view.current?.focus()
  }

  const disabled = !search || busy || blocked || composing
  async function run(action: SearchAction) {
    const editor = view.current
    if (!editor || !file || active.current || disabled || editor.compositionStarted) return
    if ((action === 'replace' || action === 'replaceAll') && editor.state.readOnly) return
    const controller = new AbortController()
    active.current = controller
    dismissNotice()
    setBusy(true)
    try {
      const result = await runEditorSearch(
        editor,
        { search, caseSensitive, wholeWord, regex, replace },
        action,
        controller.signal,
        file,
      )
      if (controller.signal.aborted || view.current !== editor) return
      if (result === 'none') showNotice(t('未找到匹配项'), 'warning')
      else if (result === 'tooLarge') showNotice(t('编辑器文件过大'), 'error')
      else if (result === 'tooManyLines') showNotice(t('编辑器行数过多'), 'error')
      else if (result === 'invalidRegex') showNotice(t('无效的正则表达式'), 'error')
      else if (result === 'timeout') showNotice(t('处理超时'), 'error')
      else if (typeof result === 'number')
        showNotice(t('已替换 {count} 处', { count: result }), 'success')
    } catch {
      if (!controller.signal.aborted) showNotice(t('查找失败'), 'error')
    } finally {
      if (active.current === controller) {
        active.current = undefined
        setBusy(false)
      }
    }
  }

  const findAction = {
    label: t('查找'),
    shortcut: mac ? '⌘F' : 'Ctrl+F',
    disabled: !file || blocked,
    onClick: () => open(false),
  }
  const replaceAction = {
    label: t('替换'),
    shortcut: mac ? '⌘⌥F' : 'Ctrl+H',
    disabled: !file || blocked || readOnly,
    onClick: () => open(true),
  }
  function shortcut(event: KeyboardEvent, modified: boolean) {
    const key = event.key.toLowerCase()
    // On macOS Option+F can report "ƒ" instead of "f".
    const replaceShortcut = mac
      ? event.metaKey && event.altKey && !event.ctrlKey && (key === 'f' || event.code === 'KeyF')
      : modified && key === 'h'
    if (replaceShortcut && !event.shiftKey) replaceAction.onClick()
    else if (modified && key === 'f' && !event.shiftKey) findAction.onClick()
    else if (
      (modified && key === 'g') ||
      key === 'f3' ||
      (key === 'enter' && event.target === searchInput.current)
    ) {
      if (visible) void run(event.shiftKey ? 'previous' : 'next')
      else findAction.onClick()
    } else if (key === 'enter' && event.target === replaceInput.current) {
      if (!event.repeat) void run('replace')
    } else if (key === 'escape' && visible) close()
    else return false
    return true
  }

  const bar = visible && (
    <div
      role="search"
      aria-label={t('查找')}
      aria-busy={busy}
      className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1"
      onCompositionStart={() => {
        cancel()
        setComposing(true)
      }}
      onCompositionEnd={() => setComposing(false)}
      onMouseDown={(event) => {
        if ((event.target as Element).closest('button')) event.preventDefault()
      }}
    >
      <button
        className={iconButton + ' aria-expanded:text-accent'}
        aria-label={replaceAction.label}
        aria-expanded={expanded}
        data-tip={replaceAction.label + ' (' + replaceAction.shortcut + ')'}
        disabled={composing || (!expanded && replaceAction.disabled)}
        onClick={() => {
          cancel()
          setExpanded(!expanded)
        }}
      >
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={14} />
      </button>
      <div className="relative flex min-w-0 items-center">
        <input
          ref={searchInput}
          className={compactInput}
          aria-label={t('查找')}
          placeholder={t('查找')}
          value={search}
          maxLength={queryLimit}
          style={busy ? { paddingInlineEnd: 28 } : undefined}
          onChange={(event) => {
            cancel()
            setSearch(event.target.value)
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
        />
        {busy && (
          <span
            role="status"
            aria-label={t('查找中')}
            data-tip={t('查找中')}
            className="absolute right-2 text-accent"
          >
            <Icon name="spinner" size={14} className="animate-spin" />
          </span>
        )}
      </div>
      <div className="flex items-center justify-end gap-1">
        <button
          className={modeButton}
          aria-label={t('区分大小写')}
          data-tip={t('区分大小写')}
          aria-pressed={caseSensitive}
          onClick={() => {
            cancel()
            setCaseSensitive(!caseSensitive)
          }}
        >
          Aa
        </button>
        <button
          className={modeButton}
          aria-label={t('全词匹配')}
          data-tip={t('全词匹配')}
          aria-pressed={wholeWord}
          onClick={() => {
            cancel()
            setWholeWord(!wholeWord)
          }}
        >
          <span className="border-b border-current">ab</span>
        </button>
        <button
          className={modeButton}
          aria-label={t('正则表达式')}
          data-tip={t('正则表达式')}
          aria-pressed={regex}
          onClick={() => {
            cancel()
            setRegex(!regex)
          }}
        >
          .*
        </button>
        <button
          className={iconButton}
          aria-label={t('上一个匹配项')}
          data-tip={t('上一个匹配项')}
          disabled={disabled}
          onClick={() => void run('previous')}
        >
          <Icon name="arrow-up" size={14} />
        </button>
        <button
          className={iconButton}
          aria-label={t('下一个匹配项')}
          data-tip={t('下一个匹配项')}
          disabled={disabled}
          onClick={() => void run('next')}
        >
          <Icon name="arrow-down" size={14} />
        </button>
        <button
          className={iconButton}
          aria-label={t(busy ? 'common.cancel' : 'common.close')}
          data-tip={t(busy ? 'common.cancel' : 'common.close')}
          onClick={busy ? cancel : close}
        >
          <Icon name={busy ? 'stop' : 'close'} size={13} />
        </button>
      </div>
      {expanded && (
        <>
          <input
            ref={replaceInput}
            className={compactInput + ' col-start-2'}
            aria-label={t('替换为')}
            placeholder={t('替换为')}
            value={replace}
            maxLength={4096}
            disabled={readOnly}
            onChange={(event) => {
              cancel()
              setReplace(event.target.value)
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
          />
          <div className="flex items-center justify-end gap-1">
            {(['replace', 'replaceAll'] as const).map((action) => {
              const label = t(action === 'replace' ? '替换当前' : '全部替换')
              return (
                <button
                  key={action}
                  className={settingsButton}
                  disabled={disabled || readOnly}
                  onClick={() => void run(action)}
                >
                  <span className="truncate" data-tip={label}>
                    {label}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
  return { bar, visible, findAction, replaceAction, close, shortcut, cancel }
}
