/** Bind each native Files transport to the exact Files root in its operation's connection. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-aig-platform'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { DeepSeekFileStore } from '@deepseek-ai/dsh-llm-deepseek'
import type { DeepSeekFileConnection } from '@deepseek-ai/dsh-llm-deepseek'
import { inferenceRoot } from './config.ts'

/** Public-method delegation retains the native cache and single-flight implementations. */
class AigFileStore extends DeepSeekFileStore {
  private readonly stores = new Map<string, DeepSeekFileStore>()

  constructor(private readonly ctx: Context) { super() }

  private forConnection(connection: DeepSeekFileConnection) {
    const captured = { baseURL: connection.baseURL, headers: { ...connection.headers } }
    const root = new URL(`${inferenceRoot(captured.baseURL)}/files`)
    let store = this.stores.get(root.href)
    if (store === undefined) {
      const account = this.ctx.aigPlatform
      store = new DeepSeekFileStore({
        fetch: async (input, init) => {
          const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
          const inFiles = url.origin === root.origin
            && (url.pathname === root.pathname || url.pathname.startsWith(`${root.pathname}/`))
          if (!inFiles || !account.isInferenceDestinationAllowed(url.href)) {
            throw new LlmError('XinZhi refused a Files request outside its permitted API paths.', 'AUTH')
          }
          return await fetch(input, init)
        },
      })
      this.stores.set(root.href, store)
    }
    return { store, connection: captured }
  }

  override ensureUploaded(...args: Parameters<DeepSeekFileStore['ensureUploaded']>) {
    const [version, connection, policy, signal] = args
    const target = this.forConnection(connection)
    return target.store.ensureUploaded(version, target.connection, policy, signal)
  }

  override invalidate(...args: Parameters<DeepSeekFileStore['invalidate']>) {
    const [generations, connection] = args
    const target = this.forConnection(connection)
    return target.store.invalidate(generations, target.connection)
  }

  override release(...args: Parameters<DeepSeekFileStore['release']>) {
    const [version, connection, policy, signal] = args
    const target = this.forConnection(connection)
    return target.store.release(version, target.connection, policy, signal)
  }

  override reclaimOldestOwned(...args: Parameters<DeepSeekFileStore['reclaimOldestOwned']>) {
    const [connection, count, signal] = args
    const target = this.forConnection(connection)
    return target.store.reclaimOldestOwned(target.connection, count, signal)
  }

  override releaseAll(...args: Parameters<DeepSeekFileStore['releaseAll']>) {
    const [connection, signal] = args
    const target = this.forConnection(connection)
    return target.store.releaseAll(target.connection, signal)
  }
}

/**
 * Create native stores whose fetch closures capture each operation's permitted Files root.
 * @param ctx - plugin lifetime supplying the platform destination policy.
 * @returns a native-compatible upload store without another Files protocol implementation.
 */
export function createAigFileStore(ctx: Context): DeepSeekFileStore {
  return new AigFileStore(ctx)
}
