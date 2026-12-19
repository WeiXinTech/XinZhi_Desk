/** Non-secret configuration passed to the three package-owned schemas. */
export interface XinZhiDeployment {
  readonly schemaVersion: 1
  readonly platform: Readonly<Record<string, unknown>> & {
    readonly platformOrigin: string
    readonly inferenceOrigin: string
    readonly inferencePaths: readonly string[]
    readonly allowLoopbackHttp?: boolean
  }
  readonly model: Readonly<Record<string, unknown>> & {
    readonly baseURL: string
    readonly models: readonly (Readonly<Record<string, unknown>> & { readonly id: string })[]
  }
  readonly search: Readonly<Record<string, unknown>> & {
    readonly aig: Readonly<Record<string, unknown>> & {
      readonly baseURL: string
      readonly model: string
      /** Omitting this group preserves Messages search and disables the independent APIs. */
      readonly api?: {
        /** Same-inference-origin API base whose search and fetch paths are both explicitly allowed. */
        readonly baseURL: string
        /** Defaults to false; enabling the provider does not change web.searchProvider. */
        readonly searchEnabled?: boolean
        /** Defaults to false; enabling the provider does not change web.fetchProvider or grant scopes. */
        readonly fetchEnabled?: boolean
        /** Native result count from 1 through 50, defaulting to 10. */
        readonly count?: number
        /** Native bounded ori_question input, enabled by default for an enabled Search API. */
        readonly sendOriginalQuestion?: boolean
      }
    }
  }
  readonly defaultModel: string
}
/** Validate explicit deployment fields; each plugin owns its complete configuration schema. */
export function parseDeployment(value: unknown, options?: { allowLoopbackHttp?: boolean }): XinZhiDeployment
/** Read and validate one explicit, non-secret JSON configuration file. */
export function readDeployment(path: string | URL, options?: { allowLoopbackHttp?: boolean }): XinZhiDeployment
