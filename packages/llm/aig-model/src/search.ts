/** Native Messages search and opt-in Search/Fetch APIs restricted to XinZhi account destinations. */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { AigPlatform } from '@deepseek-ai/dsh-aig-platform'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'
import { WebError } from '@deepseek-ai/dsh-web'
import {
  Config as NativeSearchConfig, DeepSeekSearchProvider,
  DEEPSEEK_DEFAULT_API_VERSION,
  DEEPSEEK_DEFAULT_MAX_TOKENS, DEEPSEEK_DEFAULT_MAX_USES,
} from '@deepseek-ai/dsh-web-search-deepseek'
import type { DeepSeekSearchProviderOptions } from '@deepseek-ai/dsh-web-search-deepseek'
import {
  DEEPSEEK_DEFAULT_COUNT, DeepSeekFetchApiProvider, DeepSeekSearchApiProvider,
  type DeepSeekSearchApiOptions, type DeepSeekWebFailure,
} from '@deepseek-ai/dsh-web-deepseek-api'
import { AIG_ACCOUNT_PROVIDER } from './index.ts'
import { inferenceRoot } from './config.ts'

/** Loader diagnostic name for the search entry of the model collection. */
export const name = 'aig-model-search'

/** Account authorization, destination policy, and native search registry used by this entry. */
export const inject = ['web', 'aigPlatform', 'deepseekAuth']

/** Explicit platform API settings; each capability stays disabled until its deployment enables it. */
interface AigWebApiConfig {
  /** AIG API base including its version and tools prefix; never an official default. */
  baseURL: Volatile<string>
  /** Allow the independent Search provider; does not change the selected web provider. */
  searchEnabled: Volatile<boolean>
  /** Allow the independent Fetch provider; the gateway separately requires fetch:use. */
  fetchEnabled: Volatile<boolean>
  /** Native Search result bound, from 1 through 50. */
  count: Volatile<number>
  /** Supply the latest human question to the native, Unicode-bounded ori_question field. */
  sendOriginalQuestion: Volatile<boolean>
}

/** Explicit AIG search settings, independent of conversation and user-key endpoints. */
export interface AigSearchConfig {
  /** AIG Messages API base including the version path; `/messages` is appended. */
  baseURL: Volatile<string>
  /** Public search model alias approved for the configured gateway. */
  model: Volatile<string>
  /** Version of the native Anthropic request format. */
  apiVersion: Volatile<string>
  /** Native search output limit. */
  maxTokens: Volatile<number>
  /** Native server-tool maximum usage count. */
  maxUses: Volatile<number>
  /** Independent Search/Fetch settings; omitting this group leaves both capabilities disabled. */
  api?: AigWebApiConfig | null
}

/** Accepted legacy native search fields plus the required platform target. */
export interface Config extends NativeSearchConfig {
  /** Settings used only when the initiating session uses the account route. */
  aig: AigSearchConfig
}

/** Preserve the legacy configuration schema without using its key or destination. */
export const Config = z.object({
  // Native volatile fields require fixed object paths, including in an extended schema.
  ...NativeSearchConfig.dict,
  aig: z.object({
    baseURL: z.string().min(1).required().volatile(),
    model: z.string().min(1).required().volatile(),
    apiVersion: z.string().min(1).default(DEEPSEEK_DEFAULT_API_VERSION).volatile(),
    maxTokens: z.number().step(1).min(1).default(DEEPSEEK_DEFAULT_MAX_TOKENS).volatile(),
    maxUses: z.number().step(1).min(1).default(DEEPSEEK_DEFAULT_MAX_USES).volatile(),
    // Object schemas default to {}; leave the optional API group absent instead.
    api: z.object({
      baseURL: z.string().min(1).required().volatile(),
      searchEnabled: z.boolean().default(false).volatile(),
      fetchEnabled: z.boolean().default(false).volatile(),
      count: z.number().step(1).min(1).max(50).default(DEEPSEEK_DEFAULT_COUNT).volatile(),
      sendOriginalQuestion: z.boolean().default(true).volatile(),
    }).extra('default', undefined),
  }).required(),
})

function aigOptions(config: AigSearchConfig): Pick<
  DeepSeekSearchProviderOptions, 'baseURL' | 'model' | 'apiVersion' | 'maxTokens' | 'maxUses'
> {
  const options = {
    baseURL: config.baseURL.get().replace(/\/+$/u, ''),
    model: config.model.get(), apiVersion: config.apiVersion.get(),
    maxTokens: config.maxTokens.get(), maxUses: config.maxUses.get(),
  }
  const url = new URL(options.baseURL)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
    || options.model.length === 0 || options.apiVersion.length === 0
    || !Number.isSafeInteger(options.maxTokens) || options.maxTokens <= 0
    || !Number.isSafeInteger(options.maxUses) || options.maxUses <= 0) {
    throw /* plain-error: Deployment search configuration validation fails at load. */ new Error('aig-model-search: invalid account search configuration')
  }
  return options
}

function resolveOptions(ctx: Context, config: Config): DeepSeekSearchProviderOptions {
  const session = ctx.get('agents')?.currentInitiator()?.session
  const recordRequest: NonNullable<DeepSeekSearchProviderOptions['recordRequest']> = (request) => {
    session?.append('web/deepseek-search-llm-request', request)
  }
  if (session?.requestContext()?.provider !== AIG_ACCOUNT_PROVIDER) {
    throw new WebError('XinZhi search requires an active platform-model request.', 'WEB_PROVIDER_CREDENTIAL_MISSING')
  }
  return {
    ...aigOptions(config.aig),
    authorize: async (endpoint, signal) => {
      if (!ctx.aigPlatform.isInferenceDestinationAllowed(endpoint)) {
        throw new WebError('The XinZhi search destination is outside the deployment inference paths.', 'WEB_PROVIDER_CREDENTIAL_MISSING')
      }
      const credential = await ctx.deepseekAuth.authorize({
        consumer: name, accepts: ['account'], billing: 'account',
        destination: { url: endpoint }, connections: { account: { baseURL: inferenceRoot(config.aig.baseURL.get()) } },
      }, signal)
      if (credential === undefined) {
        throw new WebError('Sign in to XinZhi to use account search. The search destination must allow account authentication.', 'WEB_PROVIDER_CREDENTIAL_MISSING')
      }
      return credential
    },
    recordRequest,
  }
}

interface ApiSnapshot {
  readonly baseURL: string
  readonly searchEndpoint: string
  readonly fetchEndpoint: string
  readonly searchEnabled: boolean
  readonly fetchEnabled: boolean
  readonly count: number
  readonly sendOriginalQuestion: boolean
}

function apiSnapshot(config: AigWebApiConfig | null | undefined): ApiSnapshot | undefined {
  if (config === undefined || config === null) return undefined
  const baseURL = config.baseURL.get().replace(/\/+$/u, '')
  const url = new URL(baseURL)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw /* plain-error: Deployment search destination validation fails at load. */ new Error('aig-model-search: the platform Search/Fetch API base must be an HTTP(S) URL without credentials, query or fragment')
  }
  return {
    baseURL, searchEndpoint: `${baseURL}/search`, fetchEndpoint: `${baseURL}/fetch`,
    searchEnabled: config.searchEnabled.get(), fetchEnabled: config.fetchEnabled.get(),
    count: config.count.get(), sendOriginalQuestion: config.sendOriginalQuestion.get(),
  }
}

function checkApiDestinations(account: AigPlatform, snapshot: ApiSnapshot | undefined): void {
  if (snapshot === undefined) return
  if (![snapshot.searchEndpoint, snapshot.fetchEndpoint].every(url => account.isInferenceDestinationAllowed(url))) {
    throw /* plain-error: Deployment search destination validation fails at load. */ new Error('aig-model-search: both platform Search/Fetch API destinations must be explicitly allowed')
  }
}

function latestHumanQuestion(session: Session | undefined): string | undefined {
  const prompt = session?.deriveMessages().findLast(message => message.role === 'user' && message.source.kind === 'user')
  if (prompt === undefined) return undefined
  return prompt.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
}

function resolveApiOptions(ctx: Context, config: Config, capability: 'search' | 'fetch'): DeepSeekSearchApiOptions {
  const snapshot = apiSnapshot(config.aig.api)
  if (snapshot === undefined || !(capability === 'search' ? snapshot.searchEnabled : snapshot.fetchEnabled)) {
    throw new WebError(`XinZhi ${capability} API is disabled for this deployment.`, 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE')
  }
  const account = ctx.aigPlatform
  checkApiDestinations(account, snapshot)
  const session = ctx.get('agents')?.currentInitiator()?.session
  if (session?.requestContext()?.provider !== AIG_ACCOUNT_PROVIDER) {
    throw new WebError('XinZhi web APIs require an active platform-model request.', 'WEB_PROVIDER_CREDENTIAL_MISSING')
  }
  const endpoint = capability === 'search' ? snapshot.searchEndpoint : snapshot.fetchEndpoint
  const question = capability === 'search' && snapshot.sendOriginalQuestion ? latestHumanQuestion(session) : undefined
  return {
    auth: {
      sources: ctx.deepseekAuth.candidates({
        consumer: name, accepts: ['account'], billing: 'account',
        destination: { url: endpoint }, connections: { account: { baseURL: snapshot.baseURL } },
      }).map(entry => 'unresolved' in entry
        ? { kind: 'misconfigured' as const, message: `The XinZhi account credential is unavailable: ${String(entry.error)}` }
        : entry),
      missingCredentialMessage: 'Sign in to XinZhi to use its web APIs. Both API destinations must allow account authentication.',
      formatError: (failure: DeepSeekWebFailure) => {
        if (failure.phase === 'transport') {
          return 'The XinZhi web request did not complete. Its outcome is unknown; do not automatically repeat it.'
        }
        if (failure.phase === 'response') return 'XinZhi returned an invalid web API response.'
        const status = failure.status ?? 0
        const message = `XinZhi web API error (HTTP ${status})`
          + (failure.message === undefined ? '' : `: ${failure.message}`)
        return status === 401
          ? `${message}\n\nSign in to XinZhi again through its existing authorization flow.`
          : message
      },
    },
    guidance: {
      subject: capability === 'search' ? 'Search' : 'Fetch',
      plugin: 'aig-model',
      custom: true,
      baseURLField: 'aig.api.baseURL',
      apiKeyEnvField: 'aig.api.baseURL',
    },
    count: snapshot.count,
    requestsPerSecond: 10,
    ...question === undefined ? {} : { originalQuestion: () => question },
  }
}

/**
 * Keep Messages search and register independently gated native Search/Fetch API providers.
 * @param ctx - search plugin lifetime with the platform service injected.
 * @param config - platform search settings and inactive legacy native fields.
 */
export function apply(ctx: Context, config: Config): void {
  aigOptions(config.aig)
  checkApiDestinations(ctx.aigPlatform, apiSnapshot(config.aig.api))
  ctx.web.registerSearchProvider(new DeepSeekSearchProvider(() => resolveOptions(ctx, config)))
  const search = new DeepSeekSearchApiProvider(() => resolveApiOptions(ctx, config, 'search'))
  const fetch = new DeepSeekFetchApiProvider(() => resolveApiOptions(ctx, config, 'fetch'))
  ctx.web.registerSearchProvider({
    id: search.id,
    available: () => config.aig.api?.searchEnabled.get() === true && search.available(),
    search: (request, signal) => search.search(request, signal),
  })
  ctx.web.registerFetchProvider({
    id: fetch.id,
    available: () => config.aig.api?.fetchEnabled.get() === true && fetch.available(),
    fetch: (request, signal) => fetch.fetch(request, signal),
  })
}
