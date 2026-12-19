/** Native account authorization behavior with XinZhi-owned copy and no automatic model-setting writes. */
import { useEffect, useState } from 'react'
import { Button, IconLoadingOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SignInAttemptId } from '@deepseek-ai/dsh-deepseek-account/types'
import type { OfficeAccountSnapshot } from './types.ts'
import type { OfficeKey } from './locales.ts'
import { authorizeUrlWithTheme } from './client-metadata.ts'
import css from './Office.module.css'

/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Fork account surfaces rebuild handlers from current state as one unit. */
/** @param props - safe attempt state and native actions. @returns the sign-in dialog. */
export function SignInDialog({ account, colorScheme, start, cancel, close, t }: {
  account: OfficeAccountSnapshot
  colorScheme: 'light' | 'dark'
  start: () => Promise<void>
  cancel: (id: SignInAttemptId) => Promise<void>
  close: () => void
  t: (key: OfficeKey) => string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [copyResult, setCopyResult] = useState<{ key: 'copiedLink' | 'copyFailed'; id: SignInAttemptId }>()
  useEffect(() => {
    if (copyResult === undefined) return
    const timer = setTimeout(() => { setCopyResult(undefined) }, 2000)
    return () => { clearTimeout(timer) }
  }, [copyResult])
  const attempt = account.view?.attempt
  const phase = attempt?.phase
  const active = busy || phase === 'initializing' || phase === 'waiting-browser' || phase === 'exchanging' || phase === 'committing'
  const localFailure = failed || account.loginFailed || account.failed
  const error = localFailure || phase === 'failed'
  const expired = phase === 'expired'
  const waiting = active && !error
  const committing = phase === 'committing'
  const failureKey = !localFailure && phase === 'failed' && attempt?.errorCode === 'no-response' ? 'noResponse' : 'failed'
  useEffect(() => { if (account.view?.status === 'credential-stored') close() }, [account.view?.status, close])
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try { await action() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  const dismiss = () => {
    if (committing || busy) return
    if (active && attempt) void run(async () => { await cancel(attempt.id); close() })
    else close()
  }
  const retry = async () => {
    if (active && attempt) await cancel(attempt.id)
    await start()
  }
  const copyLink = async () => {
    if (attempt?.authorizeUrl === undefined) return
    try {
      await navigator.clipboard.writeText(authorizeUrlWithTheme(attempt.authorizeUrl, colorScheme))
      setCopyResult({ key: 'copiedLink', id: attempt.id })
    } catch { setCopyResult({ key: 'copyFailed', id: attempt.id }) }
  }
  const title = t(error ? 'failureTitle' : active ? 'browserTitle' : expired ? 'timeoutTitle' : 'loginTitle')
  return <Modal open title={title} closeLabel={t('close')} onClose={dismiss}
    footer={<>
      <Button variant="outline" disabled={committing || busy} onClick={dismiss}>
        {t(active ? 'cancel' : 'close')}
      </Button>
      <Button variant="primary" disabled={busy || committing || waiting || account.view === undefined}
        aria-label={waiting ? t('waiting') : undefined} onClick={() => { void run(retry) }}>
        {waiting ? <IconLoadingOutlineRegular className={css.spinner} /> : t(expired || error ? 'retry' : 'signIn')}
      </Button>
    </>}>
    <h2 className={css.signInBrand}>{t('brandName')}</h2>
    <p className={css.description}>
      {waiting ? <>{t('browserPrompt')}<button type="button" className={css.linkButton} disabled={!attempt?.authorizeUrl}
        onClick={() => { void copyLink() }}>
        {t(copyResult?.id === attempt?.id ? copyResult?.key ?? 'copyLink' : 'copyLink')}
      </button>{t('browserDescription')}</> : t(error ? failureKey : expired ? 'timeoutDescription' : 'loginDescription')}
    </p>
    <p className={css.publisher}>{t('publisher')}</p>
  </Modal>
}
