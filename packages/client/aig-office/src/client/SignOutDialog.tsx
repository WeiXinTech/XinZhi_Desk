/** The native single confirmation flow, with its existing task-query failure branch. */
import { useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { OfficeKey } from './locales.ts'
import css from './Office.module.css'

/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Fork account surfaces rebuild handlers from current state as one unit. */
/** @param props - native task impact and sign-out action. @returns one confirmation, retained on failure. */
export function SignOutDialog({ running, signOut, close, t }: {
  running: boolean | 'unknown'
  signOut: () => Promise<void>
  close: () => void
  t: (key: OfficeKey) => string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const dismiss = () => { if (!busy) close() }
  const confirm = async () => {
    setBusy(true)
    setFailed(false)
    try { await signOut(); close() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  return <Modal open title={t('signOut')} closeLabel={t('close')} onClose={dismiss}
    description={t(running === 'unknown' ? 'signOutUnknownDescription' : running ? 'signOutRunningDescription' : 'signOutDescription')}
    footer={<>
      <Button variant="outline" disabled={busy} onClick={dismiss}>{t('cancel')}</Button>
      <Button variant="primary" disabled={busy} onClick={() => { void confirm() }}>{t('signOut')}</Button>
    </>}>
    {failed && <p className={css.error} role="alert">{t('failed')}</p>}
  </Modal>
}
