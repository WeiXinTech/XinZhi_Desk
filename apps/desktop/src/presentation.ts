/** Optional distribution presentation; never changes Electron's application identity. */
import type { DesktopLocale } from './locale.ts'

/** Localized text for an account-only welcome flow. */
export interface WelcomePresentationCopy {
  readonly brand: string
  readonly title: string
  readonly description: string
  readonly signIn: string
  readonly later: string
  readonly retry: string
  readonly back: string
  /** Optional introduction above a separate, centered brand line. */
  readonly headingPrefix?: string
  /** Localized publisher attribution below the welcome actions. */
  readonly publisher?: string
}

/** Non-secret input supplied before native main loads. Omission preserves upstream behavior. */
export interface DesktopPresentation {
  readonly macDisplayName?: string
  readonly windowsDisplayName?: string
  readonly accountOnly?: boolean
  readonly welcome?: {
    /** Packaged local renderer asset, with no traversal or remote destination. */
    readonly logo: string
    /** Optional transparent artwork chosen by the renderer's resolved dark theme. */
    readonly logoDark?: string
    readonly en: WelcomePresentationCopy
    readonly 'zh-CN': WelcomePresentationCopy
  }
}


/**
 * Localized welcome copy the distribution supplies for one native locale.
 * @param welcome - validated optional welcome input.
 * @param id - resolved native locale id.
 * @returns the supplied copy, or undefined when the locale keeps native text.
 */
export function welcomeCopyFor(
  welcome: DesktopPresentation['welcome'], id: DesktopLocale['id'],
): WelcomePresentationCopy | undefined {
  if (welcome === undefined) return undefined
  return id === 'zh-CN' ? welcome['zh-CN'] : id === 'en' ? welcome.en : undefined
}

/**
 * Present the native caption while preserving the renderer's selected session title.
 * @param title - title supplied by the document.
 * @param nativeName - upstream product name used as the document's suffix.
 * @param presentation - optional distribution display copy.
 * @param platform - native window platform.
 * @returns original title or the same session prefix with the platform display name.
 */
export function presentDesktopWindowTitle(
  title: string, nativeName: string, presentation: DesktopPresentation, platform: string,
): string {
  const name = platform === 'darwin' ? presentation.macDisplayName : platform === 'win32' ? presentation.windowsDisplayName : undefined
  if (name === undefined) return title
  if (title === nativeName) return name
  const suffix = ` — ${nativeName}`
  return title.endsWith(suffix) ? `${title.slice(0, -suffix.length)} — ${name}` : title
}

/**
 * Parse the bounded presentation payload shared by main and the isolated preload.
 * @param raw - optional non-secret JSON supplied by the distribution entry.
 * @returns validated presentation, or an empty native-default input when omitted.
 */
export function parseDesktopPresentation(raw: string | undefined): DesktopPresentation {
  if (raw === undefined) return {}
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw /* plain-error: Deployment presentation JSON is a startup input. */ new Error('desktop: invalid presentation')
  const input = value as Record<string, unknown>
  if (Object.keys(input).some(key => !['macDisplayName', 'windowsDisplayName', 'accountOnly', 'welcome'].includes(key))
    || input.macDisplayName !== undefined && (typeof input.macDisplayName !== 'string' || !input.macDisplayName.trim())
    || input.windowsDisplayName !== undefined && (typeof input.windowsDisplayName !== 'string' || !input.windowsDisplayName.trim())
    || input.accountOnly !== undefined && typeof input.accountOnly !== 'boolean') throw /* plain-error: Deployment presentation JSON is a startup input. */ new Error('desktop: invalid presentation')
  if (input.welcome !== undefined) {
    if (typeof input.welcome !== 'object' || input.welcome === null || Array.isArray(input.welcome)) throw /* plain-error: Deployment presentation JSON is a startup input. */ new Error('desktop: invalid welcome presentation')
    const welcome = input.welcome as Record<string, unknown>
    if (typeof welcome.logo !== 'string' || !/^assets\/[a-z0-9-]+\.svg$/u.test(welcome.logo)
      || welcome.logoDark !== undefined && (typeof welcome.logoDark !== 'string' || !/^assets\/[a-z0-9-]+\.svg$/u.test(welcome.logoDark))
      || Object.keys(welcome).some(key => !['logo', 'logoDark', 'en', 'zh-CN'].includes(key))) throw /* plain-error: Deployment presentation JSON is a startup input. */ new Error('desktop: invalid welcome asset')
    for (const language of ['en', 'zh-CN']) {
      const copy = welcome[language]
      const keys = ['brand', 'title', 'description', 'signIn', 'later', 'retry', 'back']
      const optional = ['headingPrefix', 'publisher']
      if (typeof copy !== 'object' || copy === null || Array.isArray(copy)
        || Object.keys(copy).some(key => !keys.includes(key) && !optional.includes(key))
        || keys.some(key => typeof Reflect.get(copy, key) !== 'string' || !String(Reflect.get(copy, key)).trim())
        || optional.some(key => key in copy && (typeof Reflect.get(copy, key) !== 'string' || !String(Reflect.get(copy, key)).trim()))) {
        throw /* plain-error: Deployment presentation JSON is a startup input. */ new Error('desktop: invalid welcome copy')
      }
    }
  }
  return input
}

/**
 * Apply optional presentation copy while keeping the original locale and identity.
 * @param locale - selected native dictionary.
 * @param presentation - validated optional distribution input.
 * @param platform - native platform choosing its optional system display name.
 * @returns original locale when unchanged, or detached display copy.
 */
export function presentDesktopLocale(locale: DesktopLocale, presentation: DesktopPresentation, platform: string): DesktopLocale {
  const name = platform === 'darwin' ? presentation.macDisplayName : platform === 'win32' ? presentation.windowsDisplayName : undefined
  const welcome = welcomeCopyFor(presentation.welcome, locale.id)
  if (name === undefined && welcome === undefined) return locale
  const zh = locale.id === 'zh-CN'
  return { ...locale, messages: {
    ...locale.messages,
    ...(name === undefined ? {} : {
      aboutProduct: name, aboutMenu: zh ? `关于 ${name}` : `About ${name}`,
      hideApplication: zh ? `隐藏 ${name}` : `Hide ${name}`,
      quitApplication: zh ? `退出 ${name}` : `Quit ${name}`,
      openApplication: zh ? `打开 ${name}` : `Open ${name}`,
      quitTitle: zh ? `退出 ${name}？` : `Quit ${name}?`,
      startupFailed: zh ? `${name} 无法使用` : `${name} is unavailable`,
      updateTitle: zh ? `${name} 更新` : `${name} Update`,
    }),
    ...(welcome === undefined ? {} : {
      welcomeTitle: welcome.title, welcomeBrand: welcome.brand,
      welcomeTaglineBefore: welcome.headingPrefix ?? welcome.title,
      welcomeTaglineBrand: welcome.headingPrefix === undefined ? '' : welcome.brand, welcomeTaglineAfter: '',
      welcomeDescription: welcome.description, welcomeSignIn: welcome.signIn,
      welcomeAuthRetry: welcome.retry,
    }),
  } }
}
