/** XinZhi registration, request authentication, and native wire behavior through Loader. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_QUOTA_EXCEEDED_CODE, LlmError, QUOTA_EXCEEDED_CODE } from '@deepseek-ai/dsh-llm'
import * as OfficialAccount from '@deepseek-ai/dsh-llm-deepseek-account'
import * as NativeSearch from '@deepseek-ai/dsh-web-search-deepseek'
import { assemble, chunks, options, sse, textEvents } from '../../llm-deepseek/tests/helpers.ts'
import { Config, inferenceRoot, resolveConnection } from '../src/config.ts'
import { AIG_ACCOUNT_PROVIDER } from '../src/index.ts'
import * as Model from '../src/index.ts'
import * as Search from '../src/search.ts'
import { accountAuth, cleanFixtures, composition, GRANT, jsonBody, MODEL, MODEL_OPTIONS, ORIGIN, saveGrant } from './harness.ts'

afterEach(cleanFixtures)

const success = (): Response => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } })
const request = (signal?: AbortSignal) => options({
  provider: AIG_ACCOUNT_PROVIDER, model: MODEL, ...(signal === undefined ? {} : { signal }),
})

describe('XinZhi model Loader composition', () => {
  it('loads both named entries and exposes only the configured public catalog while signed out', async () => {
    const http = vi.fn<typeof fetch>(async () => { throw new Error('discovery must not dispatch HTTP') })
    vi.stubGlobal('fetch', http)
    const ctx = await composition({ signedOut: true })
    expect('default' in Model).toBe(false)
    expect('default' in Search).toBe(false)
    expect(ctx.loader.unwrapExports(Model) === Model).toBe(true)
    expect(ctx.loader.unwrapExports(Search) === Search).toBe(true)
    expect(ctx.llm.listProviders()).toEqual([{ id: AIG_ACCOUNT_PROVIDER, name: '心织' }])
    expect(await ctx.llm.listModels(AIG_ACCOUNT_PROVIDER)).toEqual([
      expect.objectContaining({ provider: AIG_ACCOUNT_PROVIDER, id: MODEL, name: '自动路由模型' }),
    ])
    expect(ctx.llm.listConfigurableProviders()).toEqual([])
    expect(ctx.aigPlatform.personalQuotaUrl()).toBe(`${ORIGIN}/credits`)
    expect(await ctx.deepseekAccount.getState()).toMatchObject({ status: 'signed-out' })
    expect(http).not.toHaveBeenCalled()
  })

  it('streams the native Messages body, attribution, and usage with one account header', async () => {
    const http = vi.fn<typeof fetch>(async () => success())
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const response = await assemble(ctx.llm.stream(request()), MODEL)
    expect(response.message.content).toEqual([{ type: 'text', text: 'Hello 世界' }])
    expect(response.assembler.finish.kind).toBe('stop')
    expect(http).toHaveBeenCalledTimes(1)
    const [url, init] = http.mock.calls[0]!
    expect(url).toBe(`${ORIGIN}/v1/messages`)
    expect(init?.redirect).toBe('error')
    const headers = new Headers(init?.headers)
    expect(headers.get('x-dsh-auth-token')).toBe('synthetic-account-grant')
    expect(headers.get('anthropic-version')).toBe('2023-06-01')
    expect(headers.get('x-deepseek-harness-user-id')).toBeTruthy()
    expect(headers.has('authorization')).toBe(false)
    expect(headers.has('x-api-key')).toBe(false)
    expect(jsonBody(init)).toMatchObject({ model: MODEL, stream: true, max_tokens: 4096,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    })
  })

  it.each([
    { config: { model: { ...MODEL_OPTIONS, baseURL: 'https://foreign.test' } }, code: 'ROUTE_NOT_ALLOWED' },
    { config: { model: { ...MODEL_OPTIONS, baseURL: `${ORIGIN}/unapproved` } }, code: 'ROUTE_NOT_ALLOWED' },
    { config: { paths: ['/v1/messages', '/v1/files', '/gateway/search/v1/messages'] }, code: 'ROUTE_NOT_ALLOWED' },
    { config: { signedOut: true }, code: 'ACCOUNT_SIGN_IN_REQUIRED' },
  ])('refuses an ineligible complete destination set or missing grant before HTTP %#', async ({ config, code }) => {
    const http = vi.fn<typeof fetch>(async () => success())
    vi.stubGlobal('fetch', http)
    const ctx = await composition(config)
    expect((await chunks(ctx.llm.stream(request()))).at(-1)).toMatchObject({
      type: 'finish', reason: { kind: 'error', failure: { code } },
    })
    expect(http).not.toHaveBeenCalled()
  })

  it.each([
    { status: 401, body: 'Unauthorized', code: 'ACCOUNT_TOKEN_INVALID', clears: true },
    { status: 401, body: JSON.stringify({ error: { message: 'quota exhausted' } }), code: 'ACCOUNT_TOKEN_INVALID', clears: true },
    { status: 403, body: JSON.stringify({ error: { message: 'invalid token' } }), code: 'AUTH', clears: false },
    { status: 402, body: 'Payment Required', code: ACCOUNT_QUOTA_EXCEEDED_CODE, clears: false },
    { status: 429, body: 'Too Many Requests', code: 'RATE_LIMIT', clears: false },
    { status: 503, body: 'Unavailable', code: 'SERVER', clears: false },
  ])('classifies HTTP $status independently of body and preserves non-401 grants', async ({ status, body, code, clears }) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => new Response(body, { status })))
    const ctx = await composition()
    expect((await chunks(ctx.llm.stream(request()))).at(-1)).toMatchObject({
      type: 'finish', reason: { kind: 'error', failure: { code, status } },
    })
    const saved = await ctx.credentials.readRecord(GRANT)
    if (clears) expect(saved).toBeUndefined()
    else expect(saved).toMatchObject({ payload: { token: 'synthetic-account-grant' } })
  })

  it('does not clear a replacement login when an older request later returns 401', async () => {
    const response = Promise.withResolvers<Response>()
    const http = vi.fn<typeof fetch>(() => response.promise)
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const operation = chunks(ctx.llm.stream(request()))
    await vi.waitFor(() => { expect(http).toHaveBeenCalledTimes(1) })
    await saveGrant(ctx, 'replacement-account-grant')
    response.resolve(new Response('Unauthorized', { status: 401 }))
    expect((await operation).at(-1)).toMatchObject({ reason: { kind: 'error', failure: { code: 'ACCOUNT_TOKEN_INVALID' } } })
    expect(await ctx.credentials.readRecord(GRANT)).toMatchObject({ payload: { token: 'replacement-account-grant' } })
  })

  it('does not turn an in-band quota classification without HTTP 402 into an account top-up action', async () => {
    const ctx = await composition()
    const auth = await accountAuth(ctx)
    const quota = new LlmError('provider stream quota detail', QUOTA_EXCEEDED_CODE)
    const ordinary = new Error('ordinary failure')
    expect(await auth.onRequestError?.(quota)).toBe(quota)
    expect(await auth.onRequestError?.(ordinary)).toBe(ordinary)
    expect(await ctx.credentials.readRecord(GRANT)).toMatchObject({ payload: { token: 'synthetic-account-grant' } })
  })

  it('preserves the original 401 classification when local credential removal fails', async () => {
    const ctx = await composition()
    const credential = await ctx.deepseekAccount.resolveRequestCredential(`${ORIGIN}/v1/messages`)
    if (credential === undefined) throw new Error('fixture account released no request credential')
    vi.spyOn(ctx.deepseekAccount, 'resolveRequestCredential').mockResolvedValue({
      ...credential, reject: () => Promise.reject(new Error('temporary local storage failure')),
    })
    const auth = await accountAuth(ctx)
    expect(await auth.onRequestError?.(new LlmError('Unauthorized', 'AUTH', { status: 401 })))
      .toMatchObject({ code: 'ACCOUNT_TOKEN_INVALID', failure: { status: 401 } })
  })

  it('refuses native registrar collisions and disposes the existing routes with their Loader lifetime', async () => {
    const ctx = await composition()
    await expect(ctx.plugin(OfficialAccount, { baseURL: ORIGIN })).rejects.toMatchObject({ code: 'DUPLICATE_ADAPTER' })
    await expect(ctx.plugin(NativeSearch, {})).rejects.toMatchObject({ code: 'WEB_DUPLICATE_PROVIDER' })
    expect(ctx.llm.listProviders()).toEqual([{ id: AIG_ACCOUNT_PROVIDER, name: '心织' }])
    const llm = ctx.llm
    const web = ctx.web
    await ctx.fiber.dispose()
    expect(llm.listProviders()).toEqual([])
    await expect(web.search({ query: 'disposed' })).rejects.toMatchObject({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' })
    expect(ctx.get('aigPlatform')).toBeUndefined()
    expect(ctx.get('deepseekAccount')).toBeUndefined()
  })

  it('honors pre-cancellation before any account HTTP request', async () => {
    const http = vi.fn<typeof fetch>(async () => success())
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const controller = new AbortController()
    controller.abort(new Error('caller stopped'))
    const result = await chunks(ctx.llm.stream(request(controller.signal)))
    expect(result.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED' } } })
    expect(http).not.toHaveBeenCalled()
  })
})

describe('explicit native model configuration', () => {
  it.each([
    {}, { baseURL: ORIGIN }, { models: [{ id: MODEL }] }, { ...MODEL_OPTIONS, models: [] },
  ])('rejects missing deployment facts instead of using official defaults %#', (config) => {
    expect(() => resolveConnection(Config(config))).toThrow()
  })

  it.each([
    [`${ORIGIN}/`, `${ORIGIN}/v1`],
    [`${ORIGIN}/v1/`, `${ORIGIN}/v1`],
    [`${ORIGIN}/gateway`, `${ORIGIN}/gateway/v1`],
  ])('uses the native version-root convention for %s', (base, root) => {
    expect(inferenceRoot(base)).toBe(root)
  })

  it('does not adopt ambient model endpoints or catalogs', () => {
    vi.stubEnv('DEEPSEEK_BASE_URL', 'https://foreign.test')
    const resolved = resolveConnection(Config(MODEL_OPTIONS))
    expect(resolved.baseURL).toBe(ORIGIN)
    expect(resolved.models.map(model => model.id)).toEqual([MODEL])
  })
})
