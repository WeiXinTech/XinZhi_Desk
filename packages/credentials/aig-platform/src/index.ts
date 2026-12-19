/** XinZhi policy layer over the native account provider: destinations, usage link, and safe profile. */
import { Context, Service } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import { platformClientHeaders } from '@deepseek-ai/dsh-deepseek-account/client-metadata'
import type { AccountClientMetadata } from '@deepseek-ai/dsh-deepseek-account/types'
import { allowsInferenceDestination, resolveAigOrigin, resolveInferencePolicy, type InferencePolicy } from './policy.ts'
import { readAigProfile } from './profile.ts'
import type { AigInferenceDestination, AigProfileResult } from './types.ts'

export type { AigInferenceDestination, AigOrganizationId, AigProfile, AigProfileResult } from './types.ts'
export { AigAccountController } from './account-controller.ts'

/** Deployment destinations and presentation inputs the policy layer enforces. */
export interface Config {
  /** Origin serving browser authorization and the desktop profile endpoint. */
  platformOrigin: string
  /** Sole origin permitted to receive the account grant for inference. */
  inferenceOrigin: string
  /** Canonical exact paths and terminal slash-star descendant paths. */
  inferencePaths: string[]
  /** Same-origin Web fees page, including any deployment base path; defaults to /credits. */
  usageUrl?: string
  /** Allow HTTP only on loopback for development fixtures. */
  allowLoopbackHttp?: boolean
  /** Deadline for the desktop profile request; defaults to 10 seconds. */
  requestTimeoutMs?: number
  /** Native desktop identity reported to the platform profile endpoint; null identifies the client as web. */
  desktopPlatform?: 'darwin' | 'win32' | null
}

/** Validated deployment choices; the native account row owns the remaining lifecycle settings. */
export const Config = Schema.object({
  platformOrigin: Schema.string().required(),
  inferenceOrigin: Schema.string().required(),
  inferencePaths: Schema.array(Schema.string()).min(1).required(),
  usageUrl: Schema.string().default('/credits'),
  allowLoopbackHttp: Schema.boolean().default(false),
  requestTimeoutMs: Schema.number().default(10_000),
  desktopPlatform: Schema.union([Schema.const('darwin'), Schema.const('win32'), Schema.const(null)]).default(null),
})

/** Loader name for the XinZhi account policy layer. */
export const name = 'aig-platform'

/** The native account provider must exist before policy calls resolve. */
export const inject = ['deepseekAccount']

/**
 * Mount the policy layer once the native account provider is available.
 * @param ctx - Host with the native account provider mounted.
 * @param config - explicit deployment endpoints and presentation inputs.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  await ctx.plugin(AigPlatform, config)
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Policy layer over the native account provider. */
    aigPlatform: AigPlatform
  }
}

/**
 * Enforce XinZhi destinations, expose the configured fees page, and read the safe organization profile.
 * The native provider keeps credentials, PKCE, cancellation, and every `account/*` Remote.
 */
export class AigPlatform extends Service {
  static inject = ['deepseekAccount']

  private readonly inferencePolicy: InferencePolicy
  private readonly usageUrl: string
  private readonly profileTimeout: number
  private readonly desktopPlatform: 'darwin' | 'win32' | null
  private readonly profileReads = new Map<AbortController, Promise<AigProfileResult>>()
  private profileClosed = false

  /**
   * @param ctx - Host with the native account provider mounted.
   * @param config - explicit deployment endpoints and presentation inputs.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'aigPlatform')
    const resolved = Config(config)
    const origin = resolveAigOrigin(resolved.platformOrigin, resolved.allowLoopbackHttp)
    const usage = new URL(resolved.usageUrl, origin)
    if (usage.origin !== origin || usage.username || usage.password || usage.search || usage.hash) {
      throw /* plain-error: Deployment configuration validation fails at load. */ new Error('aig-platform: usageUrl must be a same-origin Web URL without credentials, query or fragment')
    }
    this.inferencePolicy = resolveInferencePolicy(resolved.inferenceOrigin, resolved.inferencePaths, resolved.allowLoopbackHttp)
    this.usageUrl = usage.href
    this.profileTimeout = resolved.requestTimeoutMs
    this.desktopPlatform = resolved.desktopPlatform
    const cancelReads = (): void => { for (const controller of this.profileReads.keys()) controller.abort() }
    ctx.on('deepseek-account/signed-out', cancelReads)
    ctx.on('deepseek-account/session-expired', cancelReads)
    ctx.effect(() => async () => {
      this.profileClosed = true
      cancelReads()
      await Promise.allSettled(this.profileReads.values())
    }, 'aig-platform: profile request lifetime')
  }

  /**
   * The configured fees destination; the native account view keeps its own default link.
   * @returns absolute same-origin Web URL of the personal quota page.
   */
  personalQuotaUrl(): string { return this.usageUrl }

  /**
   * Check the actual normalized request destination without reading or returning credentials.
   * @param url - actual Messages, Files, or search request URL.
   * @returns whether its origin and resource path are explicitly allowed.
   */
  isInferenceDestinationAllowed(url: string): boolean {
    return allowsInferenceDestination({ url }, this.inferencePolicy)
  }

  /**
   * Whether one operation's complete resource set stays inside the configured inference destinations.
   * @param destinations - exact resources, marking any required complete descendant subtree.
   * @returns whether every destination is allowed.
   */
  allowsInferenceDestinations(destinations: readonly AigInferenceDestination[]): boolean {
    return destinations.every(destination => allowsInferenceDestination(destination, this.inferencePolicy))
  }

  /**
   * Read the display-safe user and organization for the captured native account grant.
   * @param client - requesting UI identity; its metadata never selects an endpoint.
   * @returns null for signed-out, cancelled, or superseded reads; failed for a current response failure.
   */
  getAigProfile(client: AccountClientMetadata): Promise<AigProfileResult> {
    if (this.profileClosed) return Promise.resolve(null)
    const controller = new AbortController()
    const request = this.readProfile(client, controller.signal).finally(() => { this.profileReads.delete(controller) })
    this.profileReads.set(controller, request)
    return request
  }

  private async readProfile(client: AccountClientMetadata, lifetime: AbortSignal): Promise<AigProfileResult> {
    const isAborted = (): boolean => lifetime.aborted
    const account = this.ctx.deepseekAccount
    const captured = await account.getPlatformSession()
    if (captured === null || isAborted()) return null
    let result: AigProfileResult
    const profileUrl = new URL('/auth/desktop/profile', captured.origin)
    try {
      const response = await fetch(profileUrl, {
        method: 'GET', redirect: 'error',
        signal: AbortSignal.any([lifetime, AbortSignal.timeout(this.profileTimeout)]),
        headers: { ...captured.requestHeaders, ...platformClientHeaders(this.desktopPlatform, client), 'x-dsh-auth-token': captured.token },
      })
      if (response.status === 401) {
        await response.body?.cancel()
        // The public credential path invalidates only destinations under the inference origin. When the deployment
        // shares that origin with the profile endpoint, reject the exact grant so a dead token is not kept.
        const credential = await account.resolveRequestCredential(profileUrl.href)
        const rejected = credential?.credentialHeaders?.['x-dsh-auth-token'] ?? credential?.headers['x-dsh-auth-token']
        if (rejected !== undefined && rejected === captured.token) await credential?.reject()
        return null
      }
      if (!response.ok) {
        await response.body?.cancel()
        result = { status: 'failed' }
      } else result = { status: 'ready', value: await readAigProfile(response) }
    } catch (_requestFailed) {
      result = { status: 'failed' }
    }
    if (isAborted()) return null
    const current = await account.getPlatformSession()
    if (current === null || current.token !== captured.token || isAborted()) return null
    return result
  }
}
