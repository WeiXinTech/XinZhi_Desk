/** Distribution policies constrain live catalogs and every execution entry, including prepared calls. */
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, PreparedAdapterCall, StreamChunk } from '@deepseek-ai/dsh-llm'

class Adapter extends LlmAdapter {
  readonly dispatch = vi.fn()
  override async listModels(provider: string) {
    return ['allowed', 'other'].map(id => ({ provider, id, name: id }))
  }
  override async * stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.dispatch()
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
const contexts: Context[] = []
afterEach(async () => { for (const ctx of contexts.splice(0)) await ctx.fiber.dispose(); vi.unstubAllEnvs() })
async function fixture(adapter = new Adapter()) {
  const ctx = new Context(); contexts.push(ctx)
  await ctx.plugin(LlmRuntime)
  ctx.llm.registerAdapter(['platform', 'byo'], adapter)
  ctx.llm.registerConfigurableProviders([
    { provider: 'byo', displayName: 'saved BYO', settingsNs: 'saved', settingsPath: [] },
  ])
  return { ctx, adapter }
}
const request = (provider = 'platform', model = 'allowed'): GenerateOptions => ({ provider, model, messages: [] })

async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

it('filters existing and newly registered routes and blocks discovery and dispatch without modifying the request', async () => {
  const { ctx, adapter } = await fixture()
  const prepare = vi.spyOn(adapter, 'prepareCall')
  const middleware = vi.fn((_options: GenerateOptions, next: () => AsyncIterable<StreamChunk>) => next())
  ctx.on('llm/stream', middleware)
  const discover = vi.fn(async () => [])
  ctx.llm.registerModelDiscovery('saved', discover)
  ctx.llm.registerRoutePolicy((provider, model) => provider === 'platform' && (model === undefined || model === 'allowed'))
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform'])
  expect(ctx.llm.listConfigurableProviders()).toEqual([])
  expect((await ctx.llm.listModels('platform')).map(entry => entry.id)).toEqual(['allowed'])
  ctx.llm.registerAdapter(['later-byo'], new Adapter())
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform'])
  await expect(ctx.llm.discoverModels('saved', { provider: 'byo' })).rejects.toMatchObject({ code: 'ROUTE_NOT_ALLOWED' })
  expect(discover).not.toHaveBeenCalled()
  for (const input of [request('byo'), request('platform', 'other')]) {
    Object.freeze(input.messages); Object.freeze(input)
    await expect(ctx.llm.prepareCall(input)).rejects.toMatchObject({ code: 'ROUTE_NOT_ALLOWED' })
    await expect(ctx.llm.resolveCallConfig(input)).rejects.toMatchObject({ code: 'ROUTE_NOT_ALLOWED' })
    await expect(collect(ctx.llm.stream(input))).resolves.toMatchObject([
      { type: 'finish', reason: { kind: 'error', failure: { code: 'ROUTE_NOT_ALLOWED' } } },
    ])
  }
  expect(middleware).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
  expect(adapter.dispatch).not.toHaveBeenCalled()
})

it('checks a prepared call again after policy changes and intersects lifetime-owned policies', async () => {
  const { ctx, adapter } = await fixture()
  const prepared = await ctx.llm.prepareCall(request('byo'))
  const dispose = ctx.llm.registerRoutePolicy(provider => provider === 'platform')
  await expect(collect(prepared.stream(request('byo')))).resolves.toMatchObject([
    { type: 'finish', reason: { kind: 'error', failure: { code: 'ROUTE_NOT_ALLOWED' } } },
  ])
  expect(() => prepared.stream(request('byo'))).toThrow('a prepared LLM call can only be dispatched once')
  expect(adapter.dispatch).not.toHaveBeenCalled()
  const child = await ctx.plugin({ inject: ['llm'], apply: (scope: Context) => {
    scope.llm.registerRoutePolicy(() => false)
  } })
  expect(ctx.llm.listProviders()).toEqual([])
  await child.dispose()
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform'])
  await dispose()
  expect(ctx.llm.listConfigurableProviders().map(entry => entry.provider)).toEqual(['byo'])
})

it('fails closed while a required policy is absent, including after unload, and permits native-only recovery', async () => {
  const { ctx } = await fixture()
  vi.stubEnv('DSH_LLM_REQUIRE_ROUTE_POLICY', '1')
  expect(() => ctx.llm.listProviders()).toThrow('required distribution model policy is unavailable')
  await expect(collect(ctx.llm.stream(request('byo')))).resolves.toMatchObject([
    { type: 'finish', reason: { kind: 'error', failure: { code: 'ROUTE_POLICY_REQUIRED' } } },
  ])
  const dispose = ctx.llm.registerRoutePolicy(provider => provider === 'platform')
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform'])
  await dispose()
  await expect(ctx.llm.prepareCall(request('byo'))).rejects.toMatchObject({ code: 'ROUTE_POLICY_REQUIRED' })
  await expect(collect(ctx.llm.stream(request('byo')))).resolves.toMatchObject([
    { type: 'finish', reason: { kind: 'error', failure: { code: 'ROUTE_POLICY_REQUIRED' } } },
  ])
  vi.stubEnv('DSH_LLM_REQUIRE_ROUTE_POLICY', '')
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform', 'byo'])
})

it('reports cancellation as a terminal outcome when policy denies the route', async () => {
  const { ctx, adapter } = await fixture()
  ctx.llm.registerRoutePolicy(() => false)
  await expect(collect(ctx.llm.stream({ ...request(), signal: AbortSignal.abort() }))).resolves.toMatchObject([
    { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ROUTE_NOT_ALLOWED' } } },
  ])
  expect(adapter.dispatch).not.toHaveBeenCalled()
})

it.each([
  { kind: 'ordinary Error', defect: new Error('policy predicate failed') },
  { kind: 'non-policy LlmError', defect: LlmError.fromFailure({ message: 'policy predicate failed', code: 'POLICY_BUG' }) },
])('keeps $kind predicate defects thrown without entering middleware or the adapter', async ({ defect }) => {
  const { ctx, adapter } = await fixture()
  ctx.llm.registerRoutePolicy(() => { throw defect })
  const middleware = vi.fn((_options: GenerateOptions, next: () => AsyncIterable<StreamChunk>) => next())
  ctx.on('llm/stream', middleware)
  expect(() => ctx.llm.stream(request())).toThrow(defect)
  expect(middleware).not.toHaveBeenCalled()
  expect(adapter.dispatch).not.toHaveBeenCalled()
})

it('keeps repeated registrations of the same predicate independently owned', async () => {
  const { ctx } = await fixture()
  const accepts = (provider: string): boolean => provider === 'platform'
  const first = ctx.llm.registerRoutePolicy(accepts)
  const second = ctx.llm.registerRoutePolicy(accepts)
  await first()
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform'])
  await second()
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['platform', 'byo'])
})

it.each(['stream', 'prepare'] as const)('rechecks %s after policy changes during adapter preparation', async (entry) => {
  for (const change of ['tighten', 'unload'] as const) {
    const entered = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    class GatedAdapter extends Adapter {
      override async prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedAdapterCall> {
        entered.resolve(undefined)
        await release.promise
        return super.prepareCall(provider, model, signal)
      }
    }
    const adapter = new GatedAdapter()
    const { ctx } = await fixture(adapter)
    vi.stubEnv('DSH_LLM_REQUIRE_ROUTE_POLICY', '1')
    const dispose = ctx.llm.registerRoutePolicy(() => true)
    const input = request('byo')
    Object.freeze(input.messages); Object.freeze(input)
    const operation = entry === 'stream'
      ? collect(ctx.llm.stream(input))
      : ctx.llm.prepareCall(input)
    try {
      await entered.promise
      if (change === 'tighten') ctx.llm.registerRoutePolicy(provider => provider === 'platform')
      else await dispose()
      release.resolve(undefined)
      const code = change === 'tighten' ? 'ROUTE_NOT_ALLOWED' : 'ROUTE_POLICY_REQUIRED'
      if (entry === 'stream') {
        const result = await operation
        if (!Array.isArray(result)) throw new Error('expected stream chunks')
        expect(result).toHaveLength(1)
        const finish = result[0]
        if (finish?.type !== 'finish' || finish.reason.kind !== 'error') throw new Error('expected an error finish')
        expect(finish.reason.failure.code).toBe(code)
      } else await expect(operation).rejects.toMatchObject({ code })
      expect(adapter.dispatch).not.toHaveBeenCalled()
    } finally {
      release.resolve(undefined)
      await Promise.allSettled([operation])
    }
  }
})
