/** Client-safe account projection and Host inference destinations for XinZhi. */
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { AccountProfile } from '@deepseek-ai/dsh-deepseek-account/types'

/** Organization identity returned by the authenticated desktop profile endpoint. */
export type AigOrganizationId = Branded<'AigOrganizationId'>

/** Display identity without roles, billing, or authorization material. */
export interface AigProfile {
  readonly user: AccountProfile
  readonly organization: {
    readonly id: AigOrganizationId
    readonly name: string
  } | null
}

/** A signed-out or superseded read returns null; a failed current read remains visible. */
export type AigProfileResult = { readonly status: 'ready'; readonly value: AigProfile }
  | { readonly status: 'failed' }
  | null

/** An exact resource, optionally including every child path used by its native transport. */
export interface AigInferenceDestination {
  readonly url: string
  readonly descendants?: boolean
}
