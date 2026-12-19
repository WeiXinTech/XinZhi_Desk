/** Safe account fixtures shared by behavior and assembled-client checks. */
import type { AigOrganizationId, AigProfileResult } from '@deepseek-ai/dsh-aig-platform/types'
import type { AccountUserId, AccountView, SignInAttemptId } from '@deepseek-ai/dsh-deepseek-account/types'
import type { OfficeAccountSnapshot } from '../src/client/types.ts'
import type { OfficeKey } from '../src/client/locales.ts'
import { en } from '../src/client/locales.ts'

export const signedOut: AccountView = {
  status: 'signed-out', attempt: null,
  links: { usageUrl: 'https://account.example.test/account', topUpUrl: 'https://account.example.test/account' },
}
export const stored: AccountView = { ...signedOut, status: 'credential-stored' }
export const profile: AigProfileResult = {
  status: 'ready',
  value: {
    user: { id: 'account-user' as AccountUserId, name: 'XinZhi User', contact: 'u***@example.test' },
    organization: { id: 'organization' as AigOrganizationId, name: 'Example Organization' },
  },
}
export const attemptId = 'attempt-1' as SignInAttemptId
export const initialSnapshot: OfficeAccountSnapshot = {
  view: signedOut, profile: undefined, failed: false, loginVisible: true, loginFailed: false, onboarding: false,
}
export const t = (key: OfficeKey): string => en[key]
