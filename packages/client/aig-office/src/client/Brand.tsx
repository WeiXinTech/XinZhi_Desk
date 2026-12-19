/** The user-approved XinZhi mark, adapted from AIGWeb's existing vector asset. */
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import css from './Office.module.css'

/** @param props - host geometry and localized accessible name. @returns the original brand vector. */
function XinZhiMark({ size, label, className }: { size: number; label: string; className?: string | undefined }) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width={size} height={size}
    className={className} role="img" aria-label={label}>
    <title>{label}</title>
    <rect width="64" height="64" rx="16" fill="#fff7ed" />
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M32 49 15 32C8 25 9 18 15 15S25 15 29 19L43 33" stroke="#3565d8" strokeWidth="6" />
      <path d="M32 49 49 32C56 25 55 18 49 15S39 15 35 19L21 33" stroke="#fff7ed" strokeWidth="10" />
      <path d="M32 49 49 32C56 25 55 18 49 15S39 15 35 19L21 33" stroke="#e98562" strokeWidth="6" />
    </g>
  </svg>
}

/** @param props - declared sidebar mark props. @returns the sidebar mark. */
export function OfficeBrandMark({ size, t }: PropsRuntime<'sidebar.brand.mark'> & PropsLocale<'aig.office'>) {
  return <XinZhiMark size={size} label={t('brandName')} />
}

/** @param props - typed office translations. @returns the externally visible product name. */
export function OfficeBrandName({ t }: PropsRuntime<'sidebar.brand.name'> & PropsLocale<'aig.office'>) {
  return <span className={css.brandName} title={t('brandTitle')}>{t('brandName')}</span>
}

/** @param props - declared hero geometry. @returns the same mark without an official-brand fallback. */
export function OfficeHeroMark({ size, t }: PropsRuntime<'conversation.hero.brand.mark'> & PropsLocale<'aig.office'>) {
  return <XinZhiMark size={size} label={t('brandTitle')} />
}
