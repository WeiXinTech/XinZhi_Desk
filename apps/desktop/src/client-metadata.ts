/** Desktop client identity for one Platform account call. */
import type { AccountClientMetadata } from '@deepseek-ai/dsh-deepseek-account/types'

/**
 * Select the installed application version, or the compiled version for development.
 * @param installedVersion - packaged Electron application version, absent in development.
 * @returns the current client release version, independently of bundled package versions.
 * @throws Error when the selected version is empty, instead of reporting a guessed one.
 */
export function desktopClientVersion(installedVersion?: string): string {
  const version = installedVersion ?? process.env.DSH_CLIENT_VERSION
  if (version === undefined || version === '') {
    throw /* plain-error: Desktop startup rejects a build without its client version. */ new Error('desktop account: missing client version (DSH_CLIENT_VERSION in development)')
  }
  return version
}

/**
 * Sample the Desktop client identity for one Platform request.
 * @param locale - current resolved Desktop language.
 * @param installedVersion - packaged Electron application version, absent in development.
 * @returns this call's build version, the raw active language, and the UTC offset in whole seconds east.
 */
export function desktopClientMetadata(locale: string, installedVersion?: string): AccountClientMetadata {
  return {
    version: desktopClientVersion(installedVersion),
    locale,
    // Date.getTimezoneOffset reports minutes west of UTC; Platform wants seconds east.
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}
