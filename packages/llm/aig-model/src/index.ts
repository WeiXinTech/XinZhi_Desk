/** XinZhi account routing through the native DeepSeek Messages and Files adapter. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-aig-platform'
import type {} from '@deepseek-ai/dsh-deepseek-auth'
import type {} from '@deepseek-ai/dsh-deepseek-llm-api-extensions'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-settings'
import { getOrCreateAnonymousUserId, type AnonymousUserId } from '@deepseek-ai/dsh-anonymous-user-id'
import { ACCOUNT_QUOTA_EXCEEDED_CODE, LlmError, QUOTA_EXCEEDED_CODE, resolveImageAttachmentAccess } from '@deepseek-ai/dsh-llm'
import { catalogModelInfo, DeepSeekAdapter } from '@deepseek-ai/dsh-llm-deepseek'
import { installAccountTaskCancellation } from '@deepseek-ai/dsh-llm-deepseek-account'
import type { DeepSeekRequestAuth, ResolvedDeepSeekOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { deepEqualJson } from '@deepseek-ai/dsh-util-values'
import { Config, inferenceRoot, resolveConnection } from './config.ts'
import { createAigFileStore } from './files.ts'

export { Config } from './config.ts'
export { createAigFileStore } from './files.ts'

/** Loader diagnostic name. */
export const name = 'aig-model'

/** Required account and model services. */
export const inject = ['llm', 'aigPlatform', 'deepseekAuth']

/** Native account route retained for the existing account task and cancellation semantics. */
export const AIG_ACCOUNT_PROVIDER = 'deepseek-account'

/**
 * Resolve one grant for the complete native Messages and Files destination set.
 * @param ctx - plugin lifetime with the restricted platform account injected.
 * @param connection - the immutable connection for this request.
 * @returns credential headers and an error callback bound to that grant.
 */
export async function resolveAigAuth(
  ctx: Context, connection: ResolvedDeepSeekOptions, _baseURL: string,
): Promise<DeepSeekRequestAuth | undefined> {
  // 0.3.0 passes the connection base URL; policy and authorization bind the request destinations.
  const root = inferenceRoot(connection.baseURL)
  const messages = `${root}/messages`
  const files = `${root}/files`
  if (!ctx.aigPlatform.allowsInferenceDestinations([{ url: messages }, { url: files, descendants: true }])) {
    throw LlmError.fromFailure({ message: 'The XinZhi model request destination is outside the deployment inference paths.', code: 'ROUTE_NOT_ALLOWED' })
  }
  const credential = await ctx.deepseekAuth.authorize({
    consumer: name, accepts: ['account'], billing: 'account',
    destination: { url: messages }, connections: { account: { baseURL: connection.baseURL } },
  })
  if (credential === undefined) {
    throw new LlmError('Sign in to XinZhi to use this model. Its Messages and Files destinations must allow account authentication.', 'ACCOUNT_SIGN_IN_REQUIRED')
  }
  return {
    ...credential,
    onRequestError: async (error) => {
      if (!(error instanceof LlmError)) return error
      if (error.code === QUOTA_EXCEEDED_CODE && error.failure.status === 402) {
        return new LlmError(error.message, ACCOUNT_QUOTA_EXCEEDED_CODE, { ...error.failure, cause: error })
      }
      if (error.failure.status !== 401) return error
      const rejected = new LlmError(error.message, 'ACCOUNT_TOKEN_INVALID', { ...error.failure, cause: error })
      try { await credential.reject?.() }
      catch (_credentialRemovalFailed) { /* Preserve the original request failure when local removal fails. */ }
      return rejected
    },
  }
}

/**
 * Register platform route policy and the native account adapter; stored keys remain intact.
 * @param ctx - model plugin lifetime.
 * @param config - explicit deployment endpoint, catalog, and native request settings.
 */
export function apply(ctx: Context, config: Config): void {
  const options = () => resolveConnection(config)
  options()
  installAccountTaskCancellation(ctx, AIG_ACCOUNT_PROVIDER)
  // XinZhi remains the default route, while user-configured providers stay selectable.
  ctx.llm.registerRoutePolicy(() => true)
  ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
  const files = createAigFileStore(ctx)
  let userId: AnonymousUserId | undefined
  const reported = new Set<string>()
  const reportOnce = (key: string, message: string): void => {
    if (reported.has(key)) return
    reported.add(key)
    ctx.logger.warn(message)
  }
  const adapter = new DeepSeekAdapter({
    options,
    resolveAuth: (connection, endpoint) => resolveAigAuth(ctx, connection, endpoint),
    providerName: '心织',
    discoverModels: provider => Promise.resolve(options().models.map(model => ({
      ...catalogModelInfo(provider, model), name: '自动路由模型',
    }))),
    resolveUserId: () => userId ??= getOrCreateAnonymousUserId(),
    resolveFiles: () => files,
    resolveAttachments: () => ctx.get('attachments'),
    resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(
      attachments, hostPath => ctx.get('fs')?.processPathFromHostPath(hostPath), ref,
    ),
    prepareExtensions: request => ctx.get('deepseekLlmApiExtensions')?.prepare(request)
      ?? Promise.resolve({ fields: {}, accept: () => Promise.resolve() }),
    onReplayDegrade: ({ provider, model, reason }) => {
      reportOnce(`replay:${provider}/${model}:${reason}`, `aig-model: native Messages replay unavailable for ${provider}/${model} (${reason}); provider-neutral history is used`)
    },
    onExtensionsOmitted: ({ provider, model, fields }) => {
      reportOnce(`omitted:${provider}/${model}`, `aig-model: native request extensions could not be serialized for ${provider}/${model}: ${fields.join(', ')}`)
    },
    onExtensionsUnaccepted: ({ provider, model }) => {
      reportOnce(`unaccepted:${provider}/${model}`, `aig-model: native request extensions were not accepted for ${provider}/${model}; contributors retain them for the next request`)
    },
  })
  const registration = ctx.llm.registerAdapter([AIG_ACCOUNT_PROVIDER], adapter)
  let registeredPolicy = options().retryPolicy
  ctx.on('loader/volatile-update', () => {
    let policy: typeof registeredPolicy
    try { policy = options().retryPolicy }
    catch (error) { ctx.logger.warn(error); return }
    if (deepEqualJson(policy, registeredPolicy)) return
    registration.replace([AIG_ACCOUNT_PROVIDER])
    registeredPolicy = policy
  })
}
