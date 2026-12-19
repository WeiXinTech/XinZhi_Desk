/** Authenticated Remote projection of the XinZhi user and organization. */
import { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { AccountClientMetadata } from '@deepseek-ai/dsh-deepseek-account/types'
import type {} from './index.ts'
import type { AigProfileResult } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Display-only XinZhi account Remote binding. */
    aigAccountController: AigAccountController
  }
}

/** Supplements the native account controller without exposing an inference credential. */
export class AigAccountController extends TypertRemoteService {
  static inject = ['aigPlatform']
  /** @param ctx - Host with the XinZhi account provider initialized. */
  constructor(ctx: Context) { super(ctx, 'aigAccountController', { namespace: 'aigAccount' }) }

  /**
   * Query display-safe user and organization fields from the desktop profile API.
   * @param client - requesting UI identity, never an authorization or destination input.
   * @returns the safe profile, a visible failure, or null for a removed or superseded grant.
   */
  @Remote
  getProfile(client: AccountClientMetadata): Promise<AigProfileResult> {
    return this.ctx.aigPlatform.getAigProfile(client)
  }

  /**
   * Read the configured personal-quota destination instead of the native provider's default link.
   * @returns absolute same-origin Web URL used by the account menu.
   */
  @Remote
  getUsageUrl(): Promise<string> {
    return Promise.resolve(this.ctx.aigPlatform.personalQuotaUrl())
  }
}

export default AigAccountController
