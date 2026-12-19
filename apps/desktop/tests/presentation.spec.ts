import { expect, it } from 'vitest'
import { resolveDesktopLocale } from '../src/locale.ts'
import { parseDesktopPresentation, presentDesktopLocale, presentDesktopWindowTitle } from '../src/presentation.ts'
import { presentation } from '../../../aig/desktop/presentation.mjs'

it('changes native product captions and preserves session and custom title text', () => {
  const native = resolveDesktopLocale('zh').messages.aboutProduct
  expect(presentDesktopWindowTitle(native, native, presentation, 'win32')).toBe('心织')
  expect(presentDesktopWindowTitle(`草稿 — ${native}`, native, presentation, 'win32')).toBe('草稿 — 心织')
  expect(presentDesktopWindowTitle(`讨论 ${native} — ${native}`, native, presentation, 'win32')).toBe(`讨论 ${native} — 心织`)
  expect(presentDesktopWindowTitle('自定义标题', native, presentation, 'win32')).toBe('自定义标题')
  expect(presentDesktopWindowTitle(native, native, {}, 'win32')).toBe(native)
  expect(presentDesktopWindowTitle(native, native, presentation, 'darwin')).toBe('未心-心织')
  expect(presentDesktopWindowTitle(`草稿 — ${native}`, native, presentation, 'darwin')).toBe('草稿 — 未心-心织')
  expect(presentDesktopWindowTitle(native, native, {}, 'darwin')).toBe(native)
})

it('keeps native defaults and applies separate macOS and Windows display copy', () => {
  const locale = resolveDesktopLocale('zh')
  expect(presentDesktopLocale(locale, {}, 'darwin')).toBe(locale)
  const input = parseDesktopPresentation(JSON.stringify(presentation))
  const mac = presentDesktopLocale(locale, input, 'darwin')
  expect(mac.messages).toMatchObject({ aboutMenu: '关于 未心-心织', aboutProduct: '未心-心织',
    hideApplication: '隐藏 未心-心织', quitApplication: '退出 未心-心织',
    welcomeTitle: '欢迎使用心织', welcomeDescription: '你的智能办公空间', welcomeAuthRetry: '重试登录' })
  expect(mac.messages).toMatchObject({ welcomeTaglineBefore: '欢迎使用', welcomeTaglineBrand: '心织' })
  expect(presentDesktopLocale(locale, input, 'win32').messages).toMatchObject({ aboutProduct: '心织', aboutMenu: '关于 心织' })
  expect(presentDesktopLocale(locale, input, 'linux').messages.aboutProduct).toBe(locale.messages.aboutProduct)
})

it.each([
  'null', '[]', '{"accountOnly":"true"}', '{"macDisplayName":""}', '{"appId":"other"}',
  '{"windowsDisplayName":""}',
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome, logoDark: 'https://example.test/dark.svg' } }),
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome, logoDark: 'assets/../other.svg' } }),
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome, logo: 'https://example.test/logo.svg' } }),
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome, logo: 'assets/../other.svg' } }),
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome, en: {} } }),
  ...['', 7, null].map(value => JSON.stringify({ ...presentation, welcome: {
    ...presentation.welcome, en: { ...presentation.welcome.en, publisher: value },
  } })),
  JSON.stringify({ ...presentation, welcome: { ...presentation.welcome,
    en: { ...presentation.welcome.en, unknown: 'not permitted' },
  } }),
])('rejects malformed presentation: %s', (value) => {
  expect(() => parseDesktopPresentation(value)).toThrow('desktop: invalid')
})

it('preserves legacy distribution copy without split-heading or publisher fields', () => {
  const legacyCopy = Object.fromEntries(Object.entries(presentation.welcome.en)
    .filter(([key]) => key !== 'headingPrefix' && key !== 'publisher'))
  const input = parseDesktopPresentation(JSON.stringify({ welcome: {
    logo: presentation.welcome.logo, en: legacyCopy, 'zh-CN': legacyCopy,
  } }))
  const locale = presentDesktopLocale(resolveDesktopLocale('en'), input, 'darwin')
  expect(locale.messages.welcomeTaglineBefore).toBe('Welcome to XinZhi')
  expect(locale.messages.welcomeTaglineBrand).toBe('')
})
