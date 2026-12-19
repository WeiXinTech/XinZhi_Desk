/** Real Loader, native account provider, credential/lifecycle services, and bounded loopback AUTH fixtures. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader, { type ModuleLoaderV2 } from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import Authorization from '@deepseek-ai/dsh-authorization'
import CredentialsLocal from '@deepseek-ai/dsh-credentials-local'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import * as DeepSeekAccount from '@deepseek-ai/dsh-deepseek-account'
import type { Config as AccountConfig } from '@deepseek-ai/dsh-deepseek-account'
import type { AccountClientMetadata, AccountView, SignInAttemptView } from '@deepseek-ai/dsh-deepseek-account/types'
import DeepSeekAuth from '@deepseek-ai/dsh-deepseek-auth'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import TypertGateway from '@deepseek-ai/dsh-api-gateway'
import RemoteAccess from '@deepseek-ai/dsh-api-remote-access'
import * as Connection from '@deepseek-ai/dsh-client-connection'
import * as AigPlatform from '../src/index.ts'
import type { Config } from '../src/index.ts'
import AigAccountController from '../src/account-controller.ts'

export const client: AccountClientMetadata = { version: '0.2.1-alpha.2', locale: 'zh-CN', timezoneOffsetSeconds: 28_800 }
export const accountKey = credentialKey('deepseek-account-platform', 'default')
export const token = 'fixture-desktop-grant'
export const wireProfile = {
  user: { id: 'user-1', email: '', mobile: '138****5678', id_profile: { name: '测试用户', picture: null } },
  organization: { organizationId: 'org-1', organizationName: '测试企业', role: 'MEMBER' },
}

type Reply = (request: IncomingMessage, response: ServerResponse) => Promise<void> | void
interface ObservedRequest {
  readonly path: string
  readonly token: string | undefined
  readonly authorization: string | undefined
  readonly platform: string | undefined
  readonly locale: string | undefined
  readonly body: unknown
}

export function json(response: ServerResponse, body: unknown): void {
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify(body))
}

export function envelope(value: unknown): unknown { return { code: 0, data: { biz_code: 0, biz_data: value } } }

function sourceModules(importModule: ModuleLoaderV2['import']): ModuleLoaderV2 {
  return {
    version: 'v2', import: importModule, loadCache: new Map(),
    register(): never { throw new Error('unexpected module hook registration') },
    getOrCreateModuleJob(): never { throw new Error('unexpected module job creation') },
    resolveSync(): never { throw new Error('unexpected synchronous resolution') },
    load(): never { throw new Error('unexpected module load') },
  }
}

/** Create a fixture and register teardown immediately after each resource acquisition. */
export async function fixture(cleanups: Array<() => Promise<unknown>>, options: Partial<Config> = {}) {
  const home = await mkdtemp(join(tmpdir(), 'xinzhi-platform-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))
  vi.stubEnv('DSH_HOME', home)
  vi.stubEnv('DEEPSEEK_API_KEY', '')
  const barriers: Array<() => void> = []
  const barrier = () => {
    const deferred = Promise.withResolvers<undefined>()
    const resolve = (): void => { deferred.resolve(undefined) }
    barriers.push(resolve)
    return { promise: deferred.promise, resolve }
  }
  const requests: ObservedRequest[] = []
  const failures: unknown[] = []
  let origin = ''
  let init: Record<string, string> = {}
  const exchangeStarted = barrier()
  const cancelled = barrier()
  const loggedOut = barrier()
  const replies: { profile: Reply; exchange: Reply; init?: Reply } = {
    profile: (_request, response) => { json(response, wireProfile) },
    exchange: (_request, response) => {
      json(response, envelope({ token, user: wireProfile.user, authorized_url: `${origin}/dsh/authorized` }))
    },
  }
  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    request.setEncoding('utf8')
    let body = ''
    for await (const chunk of request) {
      if (typeof chunk !== 'string') throw new Error('expected UTF-8 HTTP request')
      body += chunk
    }
    const decoded: unknown = body === '' ? undefined : JSON.parse(body)
    const path = request.url ?? ''
    requests.push({ path, token: request.headers['x-dsh-auth-token'] as string | undefined,
      authorization: request.headers.authorization, platform: request.headers['x-client-platform'] as string | undefined,
      locale: request.headers['x-client-locale'] as string | undefined, body: decoded })
    if (path === '/auth/desktop/profile') { await replies.profile(request, response); return }
    if (path === '/auth-api/v0/dsh/auth_init') {
      init = decoded as Record<string, string>
      if (replies.init !== undefined) await replies.init(request, response)
      else json(response, envelope({ authorize_url: `${origin}/dsh/authorize?authorize_id=fixture`, authorize_id: 'fixture', expires_in: 600 }))
      return
    }
    if (path === '/auth-api/v0/dsh/auth_exchange') {
      exchangeStarted.resolve()
      await replies.exchange(request, response)
      return
    }
    if (path === '/auth-api/v0/dsh/auth_cancel') { json(response, envelope(null)); cancelled.resolve(); return }
    if (path === '/auth-api/v0/users/current') { json(response, envelope(wireProfile.user)); return }
    if (path === '/auth-api/v0/users/logout') { json(response, envelope(null)); loggedOut.resolve(); return }
    response.writeHead(404).end()
  }
  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      failures.push(error)
      if (!response.destroyed) response.writeHead(500).end()
    })
  })
  cleanups.push(async () => {
    for (const release of barriers) release()
    if (!server.listening) { server.closeAllConnections(); return }
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error === undefined) resolve()
        else reject(error)
      })
      server.closeAllConnections()
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('missing loopback port')
  origin = `http://127.0.0.1:${address.port}`
  const config: Config = { platformOrigin: origin, inferenceOrigin: origin, allowLoopbackHttp: true,
    inferencePaths: ['/v1/messages', '/v1/files', '/v1/files/*', '/gateway/search/v1/messages'],
    desktopPlatform: 'win32', ...options }
  // Shared endpoints and the native desktop identity reach both rows; native-only lifecycle settings stay here.
  const accountConfig: AccountConfig = {
    platformOrigin: config.platformOrigin, inferenceOrigin: config.inferenceOrigin,
    allowLoopbackHttp: config.allowLoopbackHttp ?? false, desktopPlatform: config.desktopPlatform ?? null,
    logoutMaxRetries: 0,
  }
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-credentials-local', CredentialsLocal],
    ['@deepseek-ai/dsh-authorization', Authorization],
    ['@deepseek-ai/dsh-host-webserver', WebServer],
    ['@deepseek-ai/dsh-typert-registry', TypertRegistry],
    ['@deepseek-ai/dsh-api-gateway', TypertGateway],
    ['@deepseek-ai/dsh-api-remote-access', RemoteAccess],
    ['@deepseek-ai/dsh-client-connection', Connection],
    ['@deepseek-ai/dsh-deepseek-account', DeepSeekAccount],
    ['@deepseek-ai/dsh-deepseek-auth', DeepSeekAuth],
    ['@deepseek-ai/dsh-aig-platform', AigPlatform],
    ['@deepseek-ai/dsh-aig-platform/account-controller', AigAccountController],
  ])
  const ctx = new Context()
  cleanups.push(async () => {
    for (const release of barriers) release()
    await ctx.fiber.dispose()
  })
  ctx.baseUrl = `${pathToFileURL(home).href}/`
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  ctx.loader.internal = sourceModules(async (specifier) => {
    if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
    return modules.get(specifier)
  })
  await Promise.all([...modules.keys()].filter(name => name.split('/').length === 2).map(async (name) => {
    const directory = join(home, 'node_modules', ...name.split('/'))
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'package.json'), JSON.stringify({ name, version: '0.2.1-alpha.2', type: 'module' }))
  }))
  const configPath = join(home, 'cordis.yml')
  await writeFile(configPath, JSON.stringify([
    { id: 'credentials', name: '@deepseek-ai/dsh-credentials-local', config: { path: join(home, 'credentials.yaml'), watch: false } },
    { id: 'authorization', name: '@deepseek-ai/dsh-authorization' },
    { id: 'webserver', name: '@deepseek-ai/dsh-host-webserver', config: { host: '127.0.0.1', port: 0 } },
    { id: 'typert', name: '@deepseek-ai/dsh-typert-registry' },
    { id: 'remote-access', name: '@deepseek-ai/dsh-api-remote-access' },
    { id: 'gateway', name: '@deepseek-ai/dsh-api-gateway' },
    { id: 'connection', name: '@deepseek-ai/dsh-client-connection' },
    { id: 'deepseek-account', name: '@deepseek-ai/dsh-deepseek-account', config: accountConfig },
    { id: 'deepseek-auth', name: '@deepseek-ai/dsh-deepseek-auth' },
    { id: 'aig-platform', name: '@deepseek-ai/dsh-aig-platform', config },
    { id: 'aig-account-controller', name: '@deepseek-ai/dsh-aig-platform/account-controller' },
  ]))
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  if (ctx.get('deepseekAccount') === undefined || ctx.get('aigPlatform') === undefined) {
    throw new Error('test Loader did not activate the native account provider and the policy layer')
  }
  const callbackOrigin = `http://127.0.0.1:${ctx.webServer.port}`
  async function seed(value = token, issuer = origin): Promise<void> {
    await ctx.credentials.modifyRecord(accountKey, () => Promise.resolve({ kind: 'grant', payload: { version: 1, token: value, issuer } }))
  }
  async function wait(phase: SignInAttemptView['phase']): Promise<AccountView> {
    const controller = new AbortController()
    try {
      for await (const update of ctx.deepseekAccount.watch(AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]))) {
        if (update.state.attempt?.phase === phase) return update.state
      }
    } finally { controller.abort() }
    throw new Error(`missing account phase: ${phase}`)
  }
  return { ctx, home, origin, callbackOrigin, config, seed, wait, requests, failures, replies, barrier,
    exchangeStarted, cancelled, loggedOut, init: () => init,
    callback: (state = init.state) => `${init.redirect_uri}?code=fixture&state=${state}` }
}

/** Fixture browser cookie admitted by the real Connection gate once {@link browserCookie} registers it. */
export const browserCookieName = 'dsh_fixture_browser'

/**
 * Admit one fixture browser cookie through the real Connection authentication registry and return it.
 * The carrier, its Host/Origin fence, and its Remote dispatch stay native; only the credential
 * verifier that would otherwise be a Token login is a fixture.
 * @param ctx - context with the real Connection service mounted.
 * @returns the `cookie` header value the Remote carrier accepts.
 */
export function browserCookie(ctx: Context): string {
  const issued = `${browserCookieName}=fixture-login`
  ctx.connection.authentication.register({
    authenticate: (request) => {
      const header = request.headers instanceof Headers
        ? request.headers.get('cookie') ?? undefined
        : request.headers.cookie
      const raw = typeof header === 'string' ? header : header?.join('; ')
      const presented = raw?.split(';').map(part => part.trim()) ?? []
      return presented.includes(issued) ? ctx.connection.browserPeer : undefined
    },
  })
  return issued
}

/** Exercise the actual unary HTTP carrier and its authentication gate. */
export function remote(ctx: Context, method: string, args: Record<string, unknown>, cookie?: string): Promise<Response> {
  return fetch(`http://127.0.0.1:${ctx.webServer.port}/api/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...cookie === undefined ? {} : { cookie } },
    body: JSON.stringify({ type: 'client-request', rpcId: 'fixture-rpc', method, payload: { args } }),
  })
}
