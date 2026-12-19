/** Native account lifecycle, safe Remote projection, and generation-sensitive failure handling. */
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { interpolate } from '@deepseek-ai/cordis-plugin-loader'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials'
import type { DeepSeekAuthRequest } from '@deepseek-ai/dsh-deepseek-auth'
import { accountKey, browserCookie, client, envelope, fixture, json, remote, token, wireProfile } from './harness.ts'

/** The account request authentication the XinZhi model and search layers ask the native service for. */
function accountRequest(origin: string): DeepSeekAuthRequest {
  return {
    consumer: 'aig-platform-test', accepts: ['account'], billing: 'account',
    destination: { url: `${origin}/v1/messages` }, connections: { account: { baseURL: origin } },
  }
}

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  const failures: unknown[] = []
  while (cleanups.length > 0) {
    try { await cleanups.pop()!() } catch (error) { failures.push(error) }
  }
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (failures.length > 0) throw new AggregateError(failures, 'XinZhi fixture teardown failed')
})

describe('XinZhi over the real Loader and native account provider', () => {
  it('publishes the first-party Web fees link without fetching wallet data', async () => {
    const f = await fixture(cleanups)
    expect(f.ctx.aigPlatform.personalQuotaUrl()).toBe(`${f.origin}/credits`)
    await f.seed()
    expect(f.ctx.aigPlatform.personalQuotaUrl()).toBe(`${f.origin}/credits`)
    expect(f.requests).toEqual([])
  })

  it('supports the existing Web fees deployment base path', async () => {
    const f = await fixture(cleanups, { usageUrl: '/aigongzuotai/credits' })
    expect(f.ctx.aigPlatform.personalQuotaUrl()).toBe(`${f.origin}/aigongzuotai/credits`)
  })

  it.each([
    { profile: 'desktop', platform: 'win32', expected: 'desktop-win' },
    { profile: 'desktop', platform: 'darwin', expected: 'desktop-mac' },
    { profile: 'desktop', platform: 'linux', expected: 'web' },
    { profile: 'xinzhi', platform: 'win32', expected: 'web' },
    { profile: 'xinzhi', platform: 'darwin', expected: 'web' },
  ] as const)('keeps native client headers for $profile/$platform', async ({ profile, platform, expected }) => {
    const bundle = loadOverlayPatches('fixture', fileURLToPath(new URL('../cordis.patch.yml', import.meta.url)))
    const entries = composeEntries([[{ insert: [{ id: 'deepseek-account', name: 'fixture-disabled-native' }] }], bundle])
    const resolve = (id: string): Record<string, unknown> => {
      const row = entries.find(entry => entry.id === id)
      expect(row).toBeDefined()
      const value: unknown = interpolate({
        get: (name: string) => name === 'profileContext' ? { name: profile } : undefined,
        process: { platform, env: {} },
      }, row!.config)
      if (typeof value !== 'object' || value === null) throw new Error(`bundle did not resolve ${id}`)
      return value as Record<string, unknown>
    }
    // The native row supplies the client headers; the policy layer reports the same identity.
    const desktopPlatform = resolve('deepseek-account').desktopPlatform
    if (desktopPlatform !== null && desktopPlatform !== 'win32' && desktopPlatform !== 'darwin') {
      throw new Error('bundle resolved an invalid native desktop client identity')
    }
    expect(resolve('aig-platform').desktopPlatform).toBe(desktopPlatform)
    const f = await fixture(cleanups, { desktopPlatform })
    await f.ctx.deepseekAccount.startSignIn(client, f.callbackOrigin, profile === 'desktop' ? 'desktop' : 'web')
    const waiting = await f.wait('waiting-browser')
    await f.ctx.deepseekAccount.cancelSignIn(waiting.attempt!.id)
    await f.cancelled.promise
    await f.seed()
    expect(await f.ctx.aigPlatform.getAigProfile(client)).toMatchObject({ status: 'ready' })
    await f.ctx.deepseekAccount.signOut(client)
    await f.loggedOut.promise
    expect(f.requests.map(request => [request.path, request.platform])).toEqual([
      ['/auth-api/v0/dsh/auth_init', expected], ['/auth-api/v0/dsh/auth_cancel', expected],
      ['/auth/desktop/profile', expected], ['/auth-api/v0/users/logout', expected],
    ])
    expect(f.failures).toEqual([])
  })

  it('judges every resource of one inference operation without reading the native grant', async () => {
    const f = await fixture(cleanups)
    await f.seed()
    const read = vi.spyOn(f.ctx.credentials, 'readRecord')
    read.mockClear()
    const allowed = [{ url: `${f.origin}/v1/messages` }, { url: `${f.origin}/v1/files`, descendants: true }]
    expect(f.ctx.aigPlatform.allowsInferenceDestinations(allowed)).toBe(true)
    expect(f.ctx.aigPlatform.allowsInferenceDestinations([...allowed, { url: `${f.origin}/api/v0/anything` }])).toBe(false)
    expect(f.ctx.aigPlatform.isInferenceDestinationAllowed(`${f.origin}/v1/models`)).toBe(false)
    expect(read).not.toHaveBeenCalled()
    // The policy layer releases nothing; the native authorization layer owns the one grant read.
    const authorized = await f.ctx.deepseekAuth.authorize(accountRequest(f.origin))
    expect(authorized?.headers['x-dsh-auth-token']).toBe(token)
    expect(read.mock.calls.filter(([key]) => key === accountKey)).toHaveLength(1)
    expect((await f.ctx.deepseekAccount.resolveRequestCredential(`${f.origin}/v1/messages`))?.headers['x-dsh-auth-token']).toBe(token)
    expect(f.requests).toEqual([])
  })

  it('rejects foreign issuers and native development grants', async () => {
    const f = await fixture(cleanups)
    await f.seed(token, 'https://foreign.example.test')
    // The native resolver withholds a grant issued by another environment instead of throwing.
    expect(await f.ctx.deepseekAuth.authorize(accountRequest(f.origin))).toBeUndefined()
    await expect(f.ctx.aigPlatform.getAigProfile(client)).rejects.toThrow()
    expect(f.requests).toEqual([])
    await f.seed('dsh_mock_fixture')
    expect(await f.ctx.deepseekAuth.authorize(accountRequest(f.origin))).toBeUndefined()
  })

  it('completes native PKCE and logout without deleting BYO keys or device identity', async () => {
    const f = await fixture(cleanups)
    const apiKey = credentialRef('XINZHI_FIXTURE_BYO_KEY')
    await f.ctx.credentials.set(apiKey, 'fixture-byo-key')
    await f.ctx.deepseekAccount.startSignIn(client, f.callbackOrigin, 'desktop')
    await f.wait('waiting-browser')
    const wrong = await fetch(f.callback('wrong'), { redirect: 'manual' })
    expect(wrong.status).toBe(400)
    await wrong.body?.cancel()
    const callback = await fetch(f.callback(), { redirect: 'manual' })
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location')).toContain(`${f.origin}/dsh/authorized`)
    await callback.body?.cancel()
    expect((await f.ctx.deepseekAccount.getState()).status).toBe('credential-stored')
    const exchange = f.requests.find(request => request.path.endsWith('/auth_exchange'))?.body as Record<string, string>
    expect(exchange.code_verifier).toBeDefined()
    expect(createHash('sha256').update(exchange.code_verifier!).digest('base64url')).toBe(f.init().code_challenge)
    expect((await f.ctx.deepseekAuth.authorize(accountRequest(f.origin)))?.headers['x-dsh-auth-token']).toBe(token)
    expect(await f.ctx.aigPlatform.getAigProfile(client)).toMatchObject({ status: 'ready', value: { organization: { id: 'org-1' } } })
    expect((await f.ctx.deepseekAccount.signOut(client)).status).toBe('signed-out')
    await f.loggedOut.promise
    expect(await f.ctx.credentials.readRecord(accountKey)).toBeUndefined()
    expect((await f.ctx.credentials.describeRecord(credentialKey('deepseek-account-platform', 'device'))).configured).toBe(true)
    expect((await f.ctx.credentials.resolve(apiKey))?.value).toBe('fixture-byo-key')
    expect(f.requests.find(request => request.path.endsWith('/users/logout'))?.token).toBe(token)
    expect(f.requests.every(request => request.authorization === undefined)).toBe(true)
    expect(f.failures).toEqual([])
  })

  it('cancels an exchange before a late response can commit a grant', async () => {
    const f = await fixture(cleanups)
    const release = f.barrier()
    f.replies.exchange = async (_request, response) => {
      await release.promise
      json(response, envelope({ token, authorized_url: `${f.origin}/dsh/authorized` }))
    }
    await f.ctx.deepseekAccount.startSignIn(client, f.callbackOrigin, 'desktop')
    const waiting = await f.wait('waiting-browser')
    const callback = fetch(f.callback(), { redirect: 'manual' })
    await f.exchangeStarted.promise
    const cancelled = await f.ctx.deepseekAccount.cancelSignIn(waiting.attempt!.id)
    expect(cancelled.attempt?.phase).toBe('cancelled')
    await f.cancelled.promise
    release.resolve()
    const response = await callback
    expect(response.status).toBe(204)
    expect(await f.ctx.credentials.readRecord(accountKey)).toBeUndefined()
    expect(await f.ctx.deepseekAuth.authorize(accountRequest(f.origin))).toBeUndefined()
  })

  it('rejects browser authorization redirects to another origin', async () => {
    const f = await fixture(cleanups)
    f.replies.init = (_request, response) => {
      json(response, envelope({ authorize_url: 'https://foreign.example.test/dsh/authorize', authorize_id: 'fixture', expires_in: 600 }))
    }
    await f.ctx.deepseekAccount.startSignIn(client, f.callbackOrigin, 'desktop')
    expect((await f.wait('failed')).attempt?.errorCode).toBe('protocol')
    expect(await f.ctx.credentials.readRecord(accountKey)).toBeUndefined()
    expect(f.requests.some(request => request.path.endsWith('/auth_exchange'))).toBe(false)
  })
})

describe('display-safe profile and failure ownership', () => {
  it('authenticates the real Remote carrier and excludes token, role, and server-only fields from the response', async () => {
    const f = await fixture(cleanups)
    await f.seed()
    f.replies.profile = (_request, response) => { json(response, {
      ...wireProfile, token: 'must-not-cross', grant: 'must-not-cross',
      user: { ...wireProfile.user, token: 'must-not-cross' },
      organization: { ...wireProfile.organization, privateBilling: 'must-not-cross' },
    }) }
    const denied = await remote(f.ctx, 'aigAccount/getProfile', { client })
    expect(denied.status).toBe(401)
    await denied.body?.cancel()
    expect(f.requests).toEqual([])
    const cookie = browserCookie(f.ctx)
    const response = await remote(f.ctx, 'aigAccount/getProfile', { client }, cookie)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ type: 'server-response', rpcId: 'fixture-rpc', result: {
      ok: true, value: { status: 'ready', value: {
        user: { id: 'user-1', name: '测试用户', contact: '138****5678', avatarUrl: null },
        organization: { id: 'org-1', name: '测试企业' },
      } },
    } })
    expect(f.requests).toMatchObject([{ path: '/auth/desktop/profile', token, locale: 'zh_CN' }])
    const usage = await remote(f.ctx, 'aigAccount/getUsageUrl', {}, cookie)
    expect(await usage.json()).toMatchObject({ result: { ok: true, value: `${f.origin}/credits` } })
    // The native provider keeps every account/* Remote; the XinZhi projection adds no inference credential.
    const native = await remote(f.ctx, 'account/getState', {}, cookie)
    expect(await native.json()).toMatchObject({ result: { ok: true, value: { status: 'credential-stored' } } })
    const inaccessible = await remote(f.ctx, 'aigAccount/resolveInferenceToken', { destinations: [] }, cookie)
    expect(inaccessible.status).toBe(404)
    await inaccessible.body?.cancel()
    expect(f.requests).toMatchObject([{ path: '/auth/desktop/profile', token, locale: 'zh_CN' }])
  })

  it('projects no wallet operation through the XinZhi account Remote', async () => {
    const f = await fixture(cleanups)
    await f.seed()
    const response = await remote(f.ctx, 'aigAccount/getBalance', { client }, browserCookie(f.ctx))
    expect(response.status).toBe(404)
    await response.body?.cancel()
    expect(f.requests).toEqual([])
  })

  it.each([
    'http', 'schema', 'size', 'redirect',
  ])('reports a current %s failure without replacing or leaking the grant', async (failure) => {
    const f = await fixture(cleanups)
    await f.seed()
    f.replies.profile = (_request, response) => {
      if (failure === 'http') response.writeHead(503).end('sensitive diagnostic')
      else if (failure === 'schema') json(response, { token, user: {} })
      else if (failure === 'size') json(response, { ...wireProfile, diagnostic: 'x'.repeat(65_536) })
      else response.writeHead(302, { location: `${f.origin}/redirect-target` }).end()
    }
    expect(await f.ctx.aigPlatform.getAigProfile(client)).toEqual({ status: 'failed' })
    expect((await f.ctx.deepseekAuth.authorize(accountRequest(f.origin)))?.headers['x-dsh-auth-token']).toBe(token)
    expect(f.requests.map(request => request.path)).toEqual(['/auth/desktop/profile'])
  })

  it('expires the current grant on an exact 401', async () => {
    const f = await fixture(cleanups)
    await f.seed()
    const expired = vi.fn()
    f.ctx.on('deepseek-account/session-expired', expired)
    f.replies.profile = (_request, response) => { response.writeHead(401).end() }
    expect(await f.ctx.aigPlatform.getAigProfile(client)).toBeNull()
    expect(await f.ctx.credentials.readRecord(accountKey)).toBeUndefined()
    expect(expired).toHaveBeenCalledOnce()
  })

  it.each([200, 401])('drops an old account response with status %i after the grant changes', async (status) => {
    const f = await fixture(cleanups)
    await f.seed()
    const entered = f.barrier()
    const release = f.barrier()
    const expired = vi.fn()
    f.ctx.on('deepseek-account/session-expired', expired)
    f.replies.profile = async (_request, response) => {
      entered.resolve()
      await release.promise
      if (status === 401) response.writeHead(401).end()
      else json(response, wireProfile)
    }
    const read = f.ctx.aigPlatform.getAigProfile(client)
    await entered.promise
    await f.seed('replacement-grant')
    release.resolve()
    expect(await read).toBeNull()
    expect((await f.ctx.deepseekAuth.authorize(accountRequest(f.origin)))?.headers['x-dsh-auth-token']).toBe('replacement-grant')
    expect(expired).not.toHaveBeenCalled()
  })

  it('aborts in-flight profile reads on sign-out', async () => {
    const f = await fixture(cleanups)
    await f.seed()
    const entered = f.barrier()
    const release = f.barrier()
    f.replies.profile = async (_request, response) => { entered.resolve(); await release.promise; json(response, wireProfile) }
    const read = f.ctx.aigPlatform.getAigProfile(client)
    await entered.promise
    await f.ctx.deepseekAccount.signOut(client)
    expect(await read).toBeNull()
    expect(await f.ctx.aigPlatform.getAigProfile(client)).toBeNull()
    release.resolve()
  })
})
