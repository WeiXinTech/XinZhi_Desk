/** Native JSON providers run through the real Loader and AIG account; only external HTTP is replaced. */
import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { DEEPSEEK_FETCH_API_PROVIDER_ID, DEEPSEEK_SEARCH_API_PROVIDER_ID } from '@deepseek-ai/dsh-web-deepseek-api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AIG_ACCOUNT_PROVIDER } from '../src/index.ts'
import { Config } from '../src/search.ts'
import {
  cleanFixtures, composition, GRANT, initiator, jsonBody, ORIGIN, PATHS,
  requestUrl, saveGrant, SEARCH_OPTIONS,
} from './harness.ts'

const API_BASE = `${ORIGIN}/v1/tools`
const API_PATHS = [...PATHS, '/v1/tools/search', '/v1/tools/fetch']
const PAGE = 'https://source.test/article'

function searchOptions(api: Readonly<Record<string, unknown>>) {
  return { ...SEARCH_OPTIONS, aig: { ...SEARCH_OPTIONS.aig, api } }
}

function loaderEntry(ctx: Context, id: string) {
  const entry = [...ctx.loader.entries()].find(entry => entry.options.id === id)
  if (entry === undefined) throw new Error(`test Loader has no ${id} entry`)
  return entry
}

async function selectApis(ctx: Context): Promise<void> {
  await loaderEntry(ctx, 'web').update({ config: {
    searchProvider: DEEPSEEK_SEARCH_API_PROVIDER_ID,
    fetchProvider: DEEPSEEK_FETCH_API_PROVIDER_ID,
  } })
  await ctx.loader.await()
}

async function apiComposition(
  api: Readonly<Record<string, unknown>> = {},
  options: { signedOut?: boolean; paths?: string[] } = {},
): Promise<Context> {
  const ctx = await composition({
    ...options, paths: options.paths ?? API_PATHS,
    search: searchOptions({ baseURL: API_BASE, searchEnabled: true, fetchEnabled: true, ...api }),
  })
  await selectApis(ctx)
  return ctx
}

function searchJson(): Response {
  return Response.json({ results: [{
    title: 'Source', url: PAGE, snippet: 'Verified excerpt', summary: 'Longer summary',
    content: '# Original content', site_name: 'Source site', site_icon: null,
    date: '2026-10-18T00:00:00Z', rerank_score: 2.5, authority: 3,
  }] })
}

afterEach(cleanFixtures)

describe('XinZhi independent Search/Fetch opt-ins', () => {
  it.each([undefined, { baseURL: API_BASE }])('leaves both providers disabled when omitted or using schema defaults: %j', async (api) => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await composition({ paths: API_PATHS, search: api === undefined ? SEARCH_OPTIONS : searchOptions(api) })
    await selectApis(ctx)
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'closed' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE' })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE' })
    expect(http).not.toHaveBeenCalled()
  })

  it('dispatches each operation once to the same AIG API base using only the current grant', async () => {
    const http = vi.fn<typeof fetch>(async input => requestUrl(input).endsWith('/search')
      ? searchJson() : Response.json({ title: 'Article', content: '# Markdown\n\n正文' }))
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition({ count: 7 })
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const search = await ctx.agents.withInitiator(agent, () => ctx.web.search({ query: '心织 API', maxResults: 3 }))
    const fetchResult = await ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE }))
    expect(search).toEqual({ sources: [{
      url: PAGE, title: 'Source', snippet: 'Verified excerpt', summary: 'Longer summary',
      publishedAt: '2026-10-18T00:00:00Z',
    }], truncated: false })
    expect(fetchResult).toEqual({ url: PAGE, statusCode: 200, body: { kind: 'text', content: '# Markdown\n\n正文' }, truncated: false })
    expect(http.mock.calls.map(([input]) => requestUrl(input))).toEqual([`${API_BASE}/search`, `${API_BASE}/fetch`])
    expect(http.mock.calls.map(([, init]) => jsonBody(init))).toEqual([
      { query: '心织 API', count: 3, need_content: false }, { url: PAGE },
    ])
    for (const [, init] of http.mock.calls) {
      expect(init?.method).toBe('POST')
      expect(init?.redirect).toBe('error')
      const headers = new Headers(init?.headers)
      expect(headers.get('x-dsh-auth-token')).toBe('synthetic-account-grant')
      expect(headers.get('content-type')).toBe('application/json')
      expect(headers.has('authorization')).toBe(false)
      expect(headers.has('x-api-key')).toBe(false)
    }
    expect(JSON.stringify(agent.session.snapshotEvents())).not.toMatch(/synthetic-account-grant|synthetic-user-key/)
  })

  it('keeps Search and Fetch independent across a real entry update', async () => {
    const http = vi.fn<typeof fetch>(async input => requestUrl(input).endsWith('/search')
      ? Response.json({ results: [] }) : Response.json({ title: '', content: '' }))
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition({ fetchEnabled: false })
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'no results' })))
      .resolves.toEqual({ sources: [], truncated: false })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE' })
    expect(http).toHaveBeenCalledTimes(1)
    await loaderEntry(ctx, 'aig-search').update({ config: searchOptions({
      baseURL: API_BASE, searchEnabled: false, fetchEnabled: true,
    }) })
    await ctx.loader.await()
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .resolves.toEqual({ url: PAGE, statusCode: 200, body: { kind: 'text', content: '' }, truncated: false })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'now closed' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_UNAVAILABLE' })
    expect(http).toHaveBeenCalledTimes(2)
  })

  it.each(['deepseek-official', 'user-provider', undefined])('rejects a non-account initiator without reading a BYO key or dispatching: %j', async (provider) => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    vi.stubEnv('DEEPSEEK_API_KEY', 'synthetic-ambient-key')
    const resolveKey = vi.spyOn(ctx.credentials, 'resolve')
    await initiator(ctx, AIG_ACCOUNT_PROVIDER, 'background-account')
    const run = async () => {
      // Provider availability is refused while options are resolved, before any credential or dispatch.
      await expect(ctx.web.search({ query: 'account only' }))
        .rejects.toMatchObject({ code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
      await expect(ctx.web.search({ query: 'account only' }))
        .rejects.toThrow('XinZhi web APIs require an active platform-model request.')
      await expect(ctx.web.fetch({ url: PAGE })).rejects.toMatchObject({ code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
    }
    if (provider === undefined) await run()
    else await ctx.agents.withInitiator(await initiator(ctx, provider), run)
    expect(resolveKey).not.toHaveBeenCalled()
    expect(http).not.toHaveBeenCalled()
  })

  it('throws on a missing grant so neither capability can reach the native API-key fallback', async () => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition({}, { signedOut: true })
    vi.stubEnv('DEEPSEEK_API_KEY', 'synthetic-ambient-key')
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'signed out' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
    expect(http).not.toHaveBeenCalled()
  })

  it.each([
    { api: { baseURL: 'https://api.deepseek.com/v1/tools' }, paths: API_PATHS },
    { api: { baseURL: 'https://foreign.test/v1/tools' }, paths: API_PATHS },
    { api: {}, paths: [...PATHS, '/v1/tools/search'] },
    { api: {}, paths: [...PATHS, '/v1/tools/fetch'] },
  ])('rejects the API group when either destination is outside the platform policy %#', async ({ api, paths }) => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    await expect(apiComposition(api, { paths })).rejects.toThrow()
    expect(http).not.toHaveBeenCalled()
  })

  it('uses native Unicode bounds for the captured human question and omits it when disabled', async () => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const question = `  问题\n\t${'🧵'.repeat(140)}  `
    agent.session.append('user/message', createUserMessage({ content: [{ type: 'text', text: question }], source: { kind: 'user' } }), { surfaceOp: 'append' })
    await ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'short query' }))
    expect(jsonBody(http.mock.calls[0]![1])).toEqual({
      query: 'short query', count: 10, need_content: false,
      ori_question: Array.from(question.replace(/\s+/gu, ' ').trim()).slice(0, 128).join(''),
    })
    await loaderEntry(ctx, 'aig-search').update({ config: searchOptions({
      baseURL: API_BASE, searchEnabled: true, fetchEnabled: true, sendOriginalQuestion: false,
    }) })
    await ctx.loader.await()
    await ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'private question' }))
    expect(jsonBody(http.mock.calls[1]![1])).toEqual({ query: 'private question', count: 10, need_content: false })
  })

  it('keeps a dispatched request snapshot when settings and the grant change', async () => {
    const gate = Promise.withResolvers<Response>()
    const http = vi.fn<typeof fetch>().mockImplementationOnce(() => gate.promise).mockImplementation(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition({ count: 3 }, { paths: [...API_PATHS, '/next/tools/search', '/next/tools/fetch'] })
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const pending = ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'first' }))
    try {
      await vi.waitFor(() => { expect(http).toHaveBeenCalledTimes(1) })
      await saveGrant(ctx, 'synthetic-next-grant')
      await loaderEntry(ctx, 'aig-search').update({ config: searchOptions({
        baseURL: `${ORIGIN}/next/tools`, searchEnabled: true, fetchEnabled: true, count: 9,
      }) })
      await ctx.loader.await()
      gate.resolve(searchJson())
      await pending
      await ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'next' }))
      expect(http.mock.calls.map(([input]) => requestUrl(input))).toEqual([`${API_BASE}/search`, `${ORIGIN}/next/tools/search`])
      expect(http.mock.calls.map(([, init]) => new Headers(init?.headers).get('x-dsh-auth-token')))
        .toEqual(['synthetic-account-grant', 'synthetic-next-grant'])
      expect(http.mock.calls.map(([, init]) => jsonBody(init))).toEqual([
        { query: 'first', count: 3, need_content: false }, { query: 'next', count: 9, need_content: false },
      ])
    } finally {
      gate.resolve(searchJson())
      await pending
    }
  })

  it.each([
    { status: 401, type: 'authentication_error', code: 'AUTH_REQUIRED', message: '请重新登录心织' },
    { status: 403, type: 'permission_error', code: 'SCOPE_DENIED', message: '当前凭据未授权网页抓取，请按原流程重新授权心织；原有模型和搜索仍可用。' },
    { status: 403, type: 'invalid_request_error', code: 'FETCH_TARGET_REJECTED', message: '网页地址被上游拒绝' },
    { status: 404, type: 'invalid_request_error', code: 'FETCH_CONTENT_UNAVAILABLE', message: '没有可获取的网页正文' },
    { status: 402, type: 'invalid_request_error', code: 'QUOTA_INSUFFICIENT', message: '个人额度不足' },
    { status: 429, type: 'rate_limit_error', code: 'RATE_LIMITED', message: '网页服务暂时限流' },
    { status: 503, type: 'api_error', code: 'UPSTREAM_UNAVAILABLE', message: '网页服务暂时不可用' },
  ])('preserves grant and error identity after HTTP $status / $code without replay or another provider', async ({ status, type, code, message }) => {
    const http = vi.fn<typeof fetch>(async () => Response.json({
      type: 'error', error: { type, code, message }, request_id: 'synthetic-web-request',
    }, { status }))
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    for (const [index, operation] of [() => ctx.web.fetch({ url: PAGE }), () => ctx.web.search({ query: 'failure' })].entries()) {
      const pending = ctx.agents.withInitiator(agent, async () => await operation())
      if (status === 401 && index === 1) {
        // The native transport invalidates the exact grant an HTTP 401 rejected, so a later
        // operation cannot resend it and stops before dispatch.
        await expect(pending).rejects.toMatchObject({ code: 'WEB_PROVIDER_CREDENTIAL_MISSING' })
        continue
      }
      await expect(pending).rejects.toMatchObject({ name: type, code })
      await expect(pending).rejects.toThrow(message)
      await expect(pending).rejects.toHaveProperty('message', expect.not.stringMatching(/DeepSeek|endpoint|Settings|Plugins/u))
    }
    if (status === 401) {
      expect(http).toHaveBeenCalledTimes(1)
      expect(http.mock.calls.map(([input]) => requestUrl(input))).toEqual([`${API_BASE}/fetch`])
      expect(await ctx.credentials.readRecord(GRANT)).toBeUndefined()
      return
    }
    expect(http).toHaveBeenCalledTimes(2)
    expect(http.mock.calls.map(([input]) => requestUrl(input))).toEqual([`${API_BASE}/fetch`, `${API_BASE}/search`])
    expect(await ctx.credentials.readRecord(GRANT)).toMatchObject({ payload: { token: 'synthetic-account-grant' } })
    http.mockImplementation(async () => searchJson())
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'existing permission' })))
      .resolves.toMatchObject({ sources: [{ url: PAGE }] })
    expect(http).toHaveBeenCalledTimes(3)
  })

  it('keeps a transport failure uncertain without a retry, endpoint guidance, or grant mutation', async () => {
    const http = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('connection reset')))
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const pending = ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE }))
    await expect(pending).rejects.toMatchObject({ code: 'WEB_PROVIDER_ERROR' })
    await expect(pending).rejects.toHaveProperty('cause', expect.any(TypeError))
    await expect(pending).rejects.toThrow('Its outcome is unknown; do not automatically repeat it.')
    await expect(pending).rejects.toHaveProperty('message', expect.not.stringMatching(/DeepSeek|endpoint|Settings|Plugins/u))
    expect(http).toHaveBeenCalledTimes(1)
    expect(await ctx.credentials.readRecord(GRANT)).toMatchObject({ payload: { token: 'synthetic-account-grant' } })
  })

  it('reports malformed responses through XinZhi without exposing official configuration instructions', async () => {
    const http = vi.fn<typeof fetch>(async () => Response.json({ content: null }))
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_ERROR', message: 'XinZhi returned an invalid web API response.' })
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('rejects an already aborted call before credential resolution or HTTP dispatch', async () => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const account = vi.spyOn(ctx.deepseekAccount, 'resolveRequestCredential')
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const controller = new AbortController()
    controller.abort()
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'cancelled' }, controller.signal)))
      .rejects.toMatchObject({ code: 'WEB_ABORTED' })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE }, controller.signal)))
      .rejects.toMatchObject({ code: 'WEB_ABORTED' })
    expect(account).not.toHaveBeenCalled()
    expect(http).not.toHaveBeenCalled()
  })

  it.each(['search', 'fetch'])('passes cancellation through a dispatched %s operation without retry', async (operation) => {
    let transportSignal: AbortSignal | undefined
    const http = vi.fn<typeof fetch>(async (_input, init) => {
      const signal = init?.signal
      if (!signal) throw new Error('native web API did not forward cancellation')
      transportSignal = signal
      signal.throwIfAborted()
      return await new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => { reject(new DOMException('caller stopped', 'AbortError')) }, { once: true })
      })
    })
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    const controller = new AbortController()
    const pending = ctx.agents.withInitiator(agent, async () => operation === 'search'
      ? await ctx.web.search({ query: 'cancel' }, controller.signal)
      : await ctx.web.fetch({ url: PAGE }, controller.signal))
    const outcome = pending.then(
      value => ({ status: 'fulfilled' as const, value }),
      (error: unknown) => ({ status: 'rejected' as const, error }),
    )
    try {
      await Promise.race([
        vi.waitFor(() => { expect(http).toHaveBeenCalledTimes(1) }),
        outcome.then((result) => { throw new Error('web API settled before the cancellation dispatch', { cause: result }) }),
      ])
      controller.abort()
      expect(await outcome).toMatchObject({ status: 'rejected', error: { code: 'WEB_ABORTED' } })
      expect(transportSignal?.aborted).toBe(true)
      expect(http).toHaveBeenCalledTimes(1)
    } finally {
      controller.abort()
      await outcome
    }
  })

  it('releases both provider IDs when the existing search entry is disabled', async () => {
    const http = vi.fn<typeof fetch>(async () => searchJson())
    vi.stubGlobal('fetch', http)
    const ctx = await apiComposition()
    const agent = await initiator(ctx, AIG_ACCOUNT_PROVIDER)
    await loaderEntry(ctx, 'aig-search').update({ disabled: true })
    await ctx.loader.await()
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.search({ query: 'disposed' })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' })
    await expect(ctx.agents.withInitiator(agent, () => ctx.web.fetch({ url: PAGE })))
      .rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' })
    expect(http).not.toHaveBeenCalled()
  })
})

describe('XinZhi independent API schema', () => {
  it.each([
    { baseURL: API_BASE, count: 0 },
    { baseURL: API_BASE, count: 51 },
    { baseURL: API_BASE, count: 1.5 },
    { baseURL: API_BASE, searchEnabled: 'true' },
    { baseURL: API_BASE, fetchEnabled: 'false' },
    { searchEnabled: true },
  ])('rejects invalid explicit API configuration %#', (api) => {
    expect(() => Config(searchOptions(api))).toThrow()
  })
})
