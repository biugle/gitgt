import type { ReactNode } from 'react'

export function GitCommandTranscript({
  command,
  stdout,
  stderr,
  result,
  resultClassName = '',
  stderrTone = 'warning',
  outputLabel,
  errorLabel,
}: {
  command?: string
  stdout?: string
  stderr?: string
  result?: ReactNode
  resultClassName?: string
  stderrTone?: 'warning' | 'danger'
  outputLabel: string
  errorLabel: string
}) {
  const errorTone =
    stderrTone === 'danger' ? 'border-danger/40 text-danger' : 'border-warning/40 text-warning'
  return (
    <div className="min-w-0 font-mono text-xs">
      {command ? (
        <pre className="mt-1.5 min-w-0 whitespace-pre-wrap break-all font-semibold text-accent [overflow-wrap:anywhere]">
          $ {command}
        </pre>
      ) : null}
      {stdout ? (
        <section className="mt-1 border-l border-line-soft pl-2" aria-label={outputLabel}>
          <pre className="whitespace-pre-wrap break-all text-2xs leading-4 text-fg/90 [overflow-wrap:anywhere]">
            {stdout}
          </pre>
        </section>
      ) : null}
      {stderr ? (
        <section className={`mt-1 border-l pl-2 ${errorTone}`} aria-label={errorLabel}>
          <pre className="whitespace-pre-wrap break-all text-2xs leading-4 [overflow-wrap:anywhere]">
            {stderr}
          </pre>
        </section>
      ) : null}
      {result ? (
        <div
          className={`mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-2xs ${resultClassName}`}
        >
          {result}
        </div>
      ) : null}
    </div>
  )
}
