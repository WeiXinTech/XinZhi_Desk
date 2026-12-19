/** Sidebar identity launcher retaining the native Settings, login and single-confirmation logout flow. */
import { useEffect, useRef, useState } from 'react'
import { Button, Modal, IconEllipsisOutlineMedium, IconSettingsOutlineMedium, IconUserOutlineMedium, Menu, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { OfficeAccountInjected } from './types.ts'
import { AccountAvatar } from './AccountAvatar.tsx'
import { SignInDialog } from './SignInDialog.tsx'
import { SignOutDialog } from './SignOutDialog.tsx'
import css from './Office.module.css'

/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Fork account surfaces rebuild handlers from current state as one unit. */
/** Slot-derived launcher props; components never receive raw services. */
export type OfficeAccountMenuProps = PropsRuntime<'settings.launcher'>
  & PropsLocale<'aig.office'> & InjectFace<OfficeAccountInjected>

/** @param props - account selectors, native operations and settings owner actions. @returns the account launcher. */
export function OfficeAccountMenu({
  wide, settingsShortcut, settingsOpen, openSettings, useAccount, useTheme,
  subscribeSessionExpired, subscribeModelSignInRequired, refreshProfile, hasRunningAccountTasks,
  signOut, showLogin, start, cancel, openFeedback, openUsage, t,
}: OfficeAccountMenuProps) {
  const account = useAccount(value => value)
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const signedIn = account.view?.status === 'credential-stored'
  const profile = account.profile?.status === 'ready' ? account.profile.value : undefined
  const settingsWasOpen = useRef(false)
  useEffect(() => {
    if (settingsOpen && !settingsWasOpen.current) void refreshProfile()
    settingsWasOpen.current = settingsOpen
  }, [refreshProfile, settingsOpen])
  const [signInNotice, setSignInNotice] = useState(0)
  const [expiryNotice, setExpiryNotice] = useState(false)
  useEffect(() => subscribeModelSignInRequired(() => { setSignInNotice(value => value + 1) }), [subscribeModelSignInRequired])
  useEffect(() => subscribeSessionExpired(() => { setExpiryNotice(true) }), [subscribeSessionExpired])
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ opened: boolean; email: string }>()
  const [copyFeedback, setCopyFeedback] = useState<'feedbackCopy' | 'feedbackCopied' | 'feedbackCopyFailed'>('feedbackCopy')
  const [signOutImpact, setSignOutImpact] = useState<boolean | 'unknown'>()
  const requestSignOut = async () => {
    setBusy(true)
    try { setSignOutImpact(await hasRunningAccountTasks()) }
    catch { setSignOutImpact('unknown') }
    finally { setOpen(false); setBusy(false) }
  }
  return <div className={css.launcher}>
    {signInNotice > 0 && <Toast key={signInNotice} text={t('modelSignInRequired')} onDone={() => { setSignInNotice(0) }} />}
    {expiryNotice && <Toast text={t('sessionExpired')} onDone={() => { setExpiryNotice(false) }} />}
    <Menu open={open} side="top" portal autoFocus
      anchor={<button ref={trigger} type="button" className={css.trigger} data-collapsed={!wide}
        aria-label={t('accountMenu')} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}>
        {signedIn ? <span className={css.avatar}><AccountAvatar url={profile?.user.avatarUrl} /></span>
          : <IconEllipsisOutlineMedium size={16} />}
        {wide && <span className={css.identityCopy}>
          <span className={css.name}>{signedIn ? profile?.user.name ?? profile?.user.contact ?? t('signedIn') : t('signedOut')}</span>
          {signedIn && profile?.organization && <span className={css.organization}>{profile.organization.name}</span>}
        </span>}
      </button>}
      items={[
        { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineMedium size={16} />,
          ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
        { id: 'usage', label: t('usageDetails'), disabled: account.view === undefined },
        { id: 'feedback', label: t('feedback') },
        ...(signedIn ? [{ id: 'signout', label: t('signOut'), disabled: busy }]
          : [{ id: 'signin', label: t('signIn'), icon: <IconUserOutlineMedium size={16} /> }]),
      ]}
      onClose={() => { setOpen(false) }}
      onSelect={(id) => {
        if (id === 'settings') { setOpen(false); trigger.current?.focus(); openSettings() }
        else if (id === 'signin') { setOpen(false); void start().catch(() => undefined) }
        else if (id === 'usage') { setOpen(false); openUsage() }
        else if (id === 'feedback') {
          setOpen(false); setCopyFeedback('feedbackCopy')
          void openFeedback().then(setFeedback)
        }
        else if (id === 'signout') void requestSignOut()
      }} />
    {account.loginVisible && !account.onboarding && <SignInDialog account={account} colorScheme={colorScheme}
      start={start} cancel={cancel} t={t} close={() => { showLogin(false) }} />}
    {feedback !== undefined && <Modal open title={t('feedback')} closeLabel={t('close')}
      onClose={() => { setFeedback(undefined) }} footer={<>
        <Button variant="outline" onClick={() => {
          void navigator.clipboard.writeText(feedback.email).then(() => { setCopyFeedback('feedbackCopied') },
            () => { setCopyFeedback('feedbackCopyFailed') })
        }}>{t(copyFeedback)}</Button>
        <Button variant="primary" onClick={() => { setFeedback(undefined) }}>{t('close')}</Button>
      </>}>
      <p>{t(feedback.opened ? 'feedbackDraft' : 'feedbackUnavailable')}</p>
      <p>{feedback.email}</p>
    </Modal>}
    {signedIn && signOutImpact !== undefined && <SignOutDialog running={signOutImpact} signOut={signOut}
      close={() => { setSignOutImpact(undefined) }} t={t} />}
  </div>
}
