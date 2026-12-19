import { xinZhiReleaseIdentity } from './release-identity.mjs'
/** Public XinZhi shell copy; no authentication or installation identity lives here. */
export const presentation = {
  macDisplayName: '未心-心织',
  windowsDisplayName: '心织',
  accountOnly: true,
  welcome: {
    logo: 'assets/xinzhi-mark.svg',
    logoDark: 'assets/xinzhi-mark-dark.svg',
    en: {
      brand: 'XinZhi', title: 'Welcome to XinZhi', description: 'Your intelligent workspace',
      headingPrefix: 'Welcome to ', publisher: '重庆未心科技有限公司',
      signIn: 'Sign in', later: 'Sign in later', retry: 'Retry sign in', back: 'Back',
    },
    'zh-CN': {
      brand: '心织', title: '欢迎使用心织', description: '你的智能办公空间',
      headingPrefix: '欢迎使用', publisher: '重庆未心科技有限公司',
      signIn: '登录', later: '稍后登录', retry: '重试登录', back: '返回',
    },
  },
}

/** Present the distribution through existing welcome and native locale inputs. */
export function xinZhiReleasePresentation(edition) {
  const identity = xinZhiReleaseIdentity(edition)
  if (identity === undefined) return presentation
  return {
    ...presentation,
    macDisplayName: identity.name,
    windowsDisplayName: identity.name,
    welcome: {
      ...presentation.welcome,
      en: { ...presentation.welcome.en, brand: identity.name, title: `Welcome to ${identity.name}` },
      'zh-CN': { ...presentation.welcome['zh-CN'], brand: identity.name, title: `欢迎使用${identity.name}` },
    },
  }
}
