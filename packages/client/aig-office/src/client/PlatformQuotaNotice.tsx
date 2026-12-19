/** Visible before continuing a conversation, including one with historical BYO turns. */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './Office.module.css'

/** @param props - office-owned localized copy. @returns the platform charging notice. */
export function PlatformQuotaNotice({ t }: PropsLocale<'aig.office'>) {
  return <p className={css.description}>{t('platformQuotaNotice')}</p>
}
