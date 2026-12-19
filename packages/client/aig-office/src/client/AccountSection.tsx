/** Compact identity settings; all account detail work is a safe profile query. */
import { Button, IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { OfficeAccountInjected } from './types.ts'
import { AccountAvatar } from './AccountAvatar.tsx'
import css from './Office.module.css'

/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Fork account surfaces rebuild handlers from current state as one unit. */
/** Account content composed by the native Settings shell. */
export type OfficeAccountSectionProps = PropsRuntime<'settings.section'>
  & PropsLocale<'aig.office'> & InjectFace<OfficeAccountInjected>

/** @param props - safe identity selector and explicit retry. @returns the account and organization card. */
export function OfficeAccountSection({ useAccount, refreshProfile, t }: OfficeAccountSectionProps) {
  const account = useAccount(value => value)
  const profile = account.profile?.status === 'ready' ? account.profile.value : undefined
  const failed = account.failed || account.profile === null || account.profile?.status === 'failed'
  const signedIn = account.view?.status === 'credential-stored'
  return <section className={css.section} aria-label={t('account')}>
    <div className={css.card}>
      <div className={css.identity}>
        <span className={css.avatar}><AccountAvatar url={profile?.user.avatarUrl} /></span>
        <div className={css.identityCopy}>
          <span className={css.name}>{profile?.user.name ?? profile?.user.contact ?? t(signedIn ? 'signedIn' : 'signedOut')}</span>
          {profile?.user.contact && <span className={css.secondary}>{profile.user.contact}</span>}
          {profile && <span className={css.secondary}>
            {t('organization')}: {profile.organization?.name ?? t('noOrganization')}
          </span>}
          {failed && <span className={css.secondary} role="status">{t('profileUnavailable')}</span>}
        </div>
      </div>
      {signedIn && !profile && !failed && <IconLoadingOutlineRegular className={css.spinner} aria-hidden />}
      {failed && signedIn && <Button variant="outline" onClick={() => { void refreshProfile() }}>{t('refresh')}</Button>}
    </div>
  </section>
}
