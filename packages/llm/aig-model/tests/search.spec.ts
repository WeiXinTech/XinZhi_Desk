/** Search remains native while the initiating account route controls destination and credentials. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AIG_ACCOUNT_PROVIDER } from '../src/index.ts'
import { Config } from '../src/search.ts'
import { cleanFixtures, composition, GRANT, initiator, jsonBody, ORIGIN, searchResponse, SEARCH_OPTIONS } from './harness.ts'

afterEach(cleanFixtures)

describe('XinZhi native non-streaming search', () => {
  it('uses the initiating account session and records the original native request without a secret', async () => {
    const http = vi.fn<typeof fetch>(async () => searchResponse())
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const result = await ctx.agents.withInitiator(agent, () => ctx.web.search({ query: '心织测试' }))
    expect(result).toEqual({ sources: [{ url: 'https://source.test', title: 'Source', snippet: 'Verified excerpt' }], truncated: false })
    expect(http).toHaveBeenCalledTimes(1)
    const [url, init] = http.mock.calls[0]!
    expect(url).toBe(`${ORIGIN}/gateway/search/v1/messages`)
    expect(init?.redirect).toBe('error')
    const headers = new Headers(init?.headers)
    expect(headers.get('x-dsh-auth-token')).toBe('synthetic-account-grant')
    expect(headers.has('authorization')).toBe(false)
    expect(headers.has('x-api-key')).toBe(false)
    const body = jsonBody(init)
    expect(body).toMatchObject({ model: 'aig-search', messages: [{ role: 'user' }], tools: [{ name: 'web_search' }] })
    expect(body).not.toHaveProperty('stream', true)
    const recorded = agent.session.snapshotEvents().filter(event => event.type === 'web/deepseek-search-llm-request')
    expect(recorded).toHaveLength(1)
    expect(JSON.stringify(recorded)).toContain('心织测试')
    expect(JSON.stringify(recorded)).not.toMatch(/synthetic-account-grant|synthetic-user-key/)
  })

  it.each(['deepseek-official', 'user-provider', undefined])('rejects old BYO or agentless search without resolving a key or dispatching: %j', async (provider) => {
    const http = vi.fn<typeof fetch>(async () => searchResponse())
    vi.stubGlobal('fetch', http)
    vi.stubEnv('DEEPSEEK_API_KEY', 'synthetic-ambient-key')
    vi.stubEnv('DEEPSEEK_SEARCH_BASE_URL', 'https://ambient.test/v1')
    const ctx = await composition()
    const resolveKey = vi.spyOn(ctx.credentials, 'resolve')
    await initiator(ctx, AIG_ACCOUNT_PROVIDER, 'background-account')
    const search = () => ctx.web.search({ query: 'local view must not use BYO' })
    const result = provider === undefined ? search()
      : ctx.agents.withInitiator(await initiator(ctx, provider), search)
    await expect(result).rejects.toThrow('active platform-model request')
    expect(resolveKey).not.toHaveBeenCalled()
    expect(http).not.toHaveBeenCalled()
  })

  it.each([
    { signedOut: true },
    { search: { ...SEARCH_OPTIONS, aig: { ...SEARCH_OPTIONS.aig, baseURL: 'https://foreign.test/v1' } } },
    { search: { ...SEARCH_OPTIONS, aig: { ...SEARCH_OPTIONS.aig, baseURL: `${ORIGIN}/unapproved/v1` } } },
  ])('never falls back to the user key when the account grant or endpoint is ineligible %#', async (config) => {
    const http = vi.fn<typeof fetch>(async () => searchResponse())
    vi.stubGlobal('fetch', http)
    const ctx = await composition(config)
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'account only' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_ERROR', cause: { code: 'WEB_PROVIDER_CREDENTIAL_MISSING' } })
    expect(http).not.toHaveBeenCalled()
  })

  it.each([401, 403, 402, 429, 503])('keeps native search failure reporting for HTTP %i without clearing an unrelated grant', async (status) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => new Response('provider rejected', { status })))
    const ctx = await composition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'rejected' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_ERROR' })
    // The native transport invalidates the exact account credential an HTTP 401 rejected, so a
    // later request cannot resend it; every other status leaves the stored grant untouched.
    if (status === 401) expect(await ctx.credentials.readRecord(GRANT)).toBeUndefined()
    else expect(await ctx.credentials.readRecord(GRANT)).toMatchObject({ payload: { token: 'synthetic-account-grant' } })
  })

  it('forwards cancellation to the native non-streaming transport', async () => {
    let transportSignal: AbortSignal | undefined
    const http = vi.fn<typeof fetch>(async (_url, init) => {
      const signal = init?.signal
      if (!signal) throw new Error('native search did not forward cancellation')
      transportSignal = signal
      signal.throwIfAborted()
      return await new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const reason: unknown = signal.reason
          reject(reason instanceof Error ? reason : new Error('native search cancellation lost its Error reason', { cause: reason }))
        }, { once: true })
      })
    })
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const controller = new AbortController()
    const cancelled = new Error('caller stopped')
    const search = ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'cancel' }, controller.signal))
    const outcome = search.then(
      value => ({ status: 'fulfilled' as const, value }),
      (error: unknown) => ({ status: 'rejected' as const, error }),
    )
    try {
      await Promise.race([
        vi.waitFor(() => { expect(http).toHaveBeenCalledTimes(1) }),
        outcome.then((result) => { throw new Error('search settled before the cancellation dispatch', { cause: result }) }),
      ])
      controller.abort(cancelled)
      expect(await outcome).toMatchObject({ status: 'rejected', error: { code: 'WEB_ABORTED' } })
      expect(transportSignal?.aborted).toBe(true)
      expect(transportSignal?.reason).toBe(cancelled)
    } finally {
      controller.abort()
      await outcome
    }
  })

  it('rejects an already cancelled account search without dispatch', async () => {
    const http = vi.fn<typeof fetch>(async () => searchResponse())
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const controller = new AbortController()
    controller.abort()
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'cancelled' }, controller.signal)))
      .rejects.toMatchObject({ code: 'WEB_ABORTED' })
    expect(http).not.toHaveBeenCalled()
  })
})

describe('explicit account search configuration', () => {
  it('retains native user-key fields and account fields as valid volatile object paths', () => {
    // The native public schema dictionary is dynamic; this validated result implements the declared plugin contract.
    const config = Config(SEARCH_OPTIONS) as Config
    expect(config.baseURL.get()).toBe('https://byo.test/v1')
    expect(config.model.get()).toBe('byo-search')
    expect(config.apiKey.get()).toBe('synthetic-user-key')
    expect(config.apiKeyEnv.get()).toBe('DEEPSEEK_API_KEY')
    expect(config.aig.baseURL.get()).toBe(`${ORIGIN}/gateway/search/v1`)
    expect(config.aig.model.get()).toBe('aig-search')
    expect(config.aig.apiVersion.get()).toBe('2023-06-01')
    expect(config.aig.maxTokens.get()).toBe(4096)
    expect(config.aig.maxUses.get()).toBe(5)
  })

  it.each([{}, { aig: {} }, { aig: { baseURL: ORIGIN } }, { aig: { model: 'aig-search' } },
    { ...SEARCH_OPTIONS, aig: { ...SEARCH_OPTIONS.aig, maxUses: 0 } },
  ])('rejects missing deployment facts and invalid limits %#', (config) => {
    expect(() => Config(config)).toThrow()
  })
})
