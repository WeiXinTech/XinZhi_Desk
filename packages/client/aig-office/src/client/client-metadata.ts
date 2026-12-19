/** Native request metadata sampled at the moment of an account action. */
import type { AccountClientMetadata } from '@deepseek-ai/dsh-deepseek-account/types'

/**
 * Capture the active client locale, required installed or Web build version, and current timezone offset.
 * @param locale - active UI locale.
 * @param version - installed Desktop version or compiled Web version.
 * @returns safe account request metadata with no credentials.
 */
export function accountClientMetadata(locale: string, version: string | undefined): AccountClientMetadata {
  if (version === undefined || version === '') throw /* plain-error: Client build injects the version; a missing one is a build defect. */ new Error('aig-office: missing DSH_CLIENT_VERSION')
  return { version, locale, timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60 }
}

/**
 * Add the active theme to a native browser authorization URL.
 * @param authorizeUrl - native attempt URL.
 * @param colorScheme - resolved palette.
 * @returns the authorization link with its theme query parameter set.
 */
export function authorizeUrlWithTheme(authorizeUrl: string, colorScheme: 'light' | 'dark'): string {
  const url = new URL(authorizeUrl)
  url.searchParams.set('theme', colorScheme)
  return url.href
}
