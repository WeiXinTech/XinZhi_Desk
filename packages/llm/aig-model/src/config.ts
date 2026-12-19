/** Explicit XinZhi connection and catalog configuration with native request options. */
import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import {
  deepSeekConfigFields, plainOptions, resolveAdapterOptions,
} from '@deepseek-ai/dsh-llm-deepseek'
import type {
  Config as ProtocolConfig, DeepSeekCatalogModel, ResolvedDeepSeekOptions,
} from '@deepseek-ai/dsh-llm-deepseek'

/** Messages options; the deployment must supply its endpoint and actual public catalog. */
export interface Config extends ProtocolConfig {
  /** Explicit AIG Messages root; no environment or official-origin fallback. */
  baseURL: Volatile<string>
  /** Explicit public aliases and capabilities; the server authorizes every request independently. */
  models: Volatile<DeepSeekCatalogModel[]>
  /** Platform route for a migrated conversation; empty uses the first catalog entry. */
  defaultModel: Volatile<string>
}

/** Validated native request fields with required deployment endpoint and catalog. */
export const Config = z.object({
  ...deepSeekConfigFields,
  baseURL: z.string().min(1).required().volatile(),
  models: deepSeekConfigFields.models.extra('default', undefined).required().min(1),
  defaultModel: z.string().default('').volatile(),
})

/**
 * Capture one validated connection without adopting ambient DeepSeek defaults.
 * @param config - parsed plugin configuration.
 * @returns the connection used for one discovery or request operation.
 */
export function resolveConnection(config: Config): ResolvedDeepSeekOptions {
  const values = plainOptions(config)
  if (!values.baseURL || !values.models?.length) {
    throw /* plain-error: Deployment model configuration validation fails at load. */ new Error('aig-model: baseURL and a non-empty public model catalog are required')
  }
  const selected = config.defaultModel.get()
  if (selected !== '' && !values.models.some(model => model.id === selected)) {
    throw /* plain-error: Deployment model configuration validation fails at load. */ new Error('aig-model: defaultModel must occur in the platform catalog')
  }
  return resolveAdapterOptions(values)
}

/**
 * Resolve the resource root used by the native Messages and Files transports.
 * @param baseURL - validated explicit connection base.
 * @returns the common versioned API root.
 */
export function inferenceRoot(baseURL: string): string {
  const base = baseURL.replace(/\/+$/u, '')
  return new URL(base).pathname.endsWith('/v1') ? base : `${base}/v1`
}
