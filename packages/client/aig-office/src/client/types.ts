/** Safe observable and action types shared by the office surfaces. */
import type { AigProfileResult } from '@deepseek-ai/dsh-aig-platform/types'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { AccountView, SignInAttemptId } from '@deepseek-ai/dsh-deepseek-account/types'

/** The credential owner remains the native account service; this is a view projection only. */
export interface OfficeAccountSnapshot {
  readonly view: AccountView | undefined
  readonly profile: AigProfileResult | undefined
  readonly failed: boolean
  readonly loginVisible: boolean
  readonly loginFailed: boolean
  readonly onboarding: boolean
}

/** Private inject face; the renderer turns observables into selector hooks. */
export interface OfficeAccountInjected {
  hooks: {
    account: HostObservable<OfficeAccountSnapshot>
    theme: HostObservable<ThemeSnapshot>
  }
  refreshProfile: () => Promise<void>
  openFeedback: () => Promise<{ opened: boolean; email: string }>
  openUsage: () => void
  showLogin: (visible: boolean) => void
  setOnboarding: (active: boolean) => void
  start: () => Promise<void>
  cancel: (id: SignInAttemptId) => Promise<void>
  hasRunningAccountTasks: () => Promise<boolean>
  signOut: () => Promise<void>
  subscribeSessionExpired: (listener: () => void) => () => void
  subscribeModelSignInRequired: (listener: () => void) => () => void
}

