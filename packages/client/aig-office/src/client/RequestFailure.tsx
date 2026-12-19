/** XinZhi failure copy over the public Chat node renderer seats. */
import { useEffect, useMemo, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { StateDot, TextShimmer } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './Office.module.css'

type FailureProps<Kind extends 'turn-error' | 'model-retry'> =
  Pick<PropsRuntime<'conversation.chat.node', Kind>, 'node'> & PropsLocale<'aig.office'>

function failureMessage(message: string, code: string | undefined, t: PropsLocale<'aig.office'>['t']): string {
  switch (code) {
    case 'ACCOUNT_SIGN_IN_REQUIRED': return t('signInRequiredFailure')
    case 'ACCOUNT_SIGNED_OUT': return t('signedOutFailure')
    case 'INTERRUPTED': return t('interruptedFailure')
    case 'QUOTA':
    case 'ACCOUNT_QUOTA': return t('quotaFailure')
    case 'AUTH': return t('authFailure')
    default: return message
  }
}

/** @param props - persisted failure and office locale. @returns localized copy with the original machine code. */
export function OfficeTurnError({ node: { data }, t }: FailureProps<'turn-error'>) {
  const stopped = data.code === 'ACCOUNT_SIGNED_OUT' || data.code === 'INTERRUPTED'
  return <div className={css.failureRow} role="status">
    <StateDot state="error" />
    <div className={css.failureCopy}>
      <span className={css.failureTitle}>{t(stopped ? 'taskStopped' : 'turnFailed')}</span>
      <span>{failureMessage(data.message, data.code, t)}</span>
    </div>
    {data.code !== undefined && data.code !== 'INTERRUPTED' && <code className={css.failureCode}>{data.code}</code>}
  </div>
}

/** @param props - existing retry facts and office locale. @returns display-only retry state without dispatching requests. */
export function OfficeModelRetry({ node: { data: { current } }, t }: FailureProps<'model-retry'>) {
  const active = current.retryState === 'scheduled'
  const deadline = useMemo(() => Date.now() + current.delayMs, [current.seq, current.delayMs])
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    const now = Date.now()
    setClock(now)
    if (!active || deadline - now <= 1000) return
    const interval = window.setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (deadline - now <= 1000) window.clearInterval(interval)
    }, 250)
    return () => { window.clearInterval(interval) }
  }, [active, deadline])
  const seconds = Math.max(1, Math.ceil((active ? deadline - Math.max(clock, deadline - current.delayMs) : current.delayMs) / 1000))
  const label = t(active ? 'retryActive' : current.retryState === 'cancelled' ? 'retryCancelled'
    : current.retryState === 'started' ? 'retryStarted' : 'retryScheduled')
  return <details className={css.retryRow} data-active={active || undefined}>
    <summary><span role="status"><TextShimmer active={active}>
      {t('retryStatus', { label, retry: current.retry, maximum: current.mode === 'normal' ? current.maxRetries : '∞', seconds })}
    </TextShimmer></span></summary>
    <div className={css.retryDetails}>
      <div>{t('retryDelay', { milliseconds: Math.round(current.delayMs) })}</div>
      <div>{failureMessage(current.failure.message, current.failure.code, t)}</div>
    </div>
  </details>
}
