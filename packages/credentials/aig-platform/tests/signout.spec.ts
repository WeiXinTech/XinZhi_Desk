/** The real native Remote sign-out stops only the active account route and preserves its inbox. */
import { afterEach, expect, it, vi } from 'vitest'
import LlmRuntime, { createUserMessage, LlmAdapter, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { installAccountTaskCancellation } from '@deepseek-ai/dsh-llm-deepseek-account'
import { browserCookie, client, fixture, remote } from './harness.ts'

/** Provider route the XinZhi account adapter registers; the native account Remote reports and cancels exactly this route. */
const ACCOUNT_ROUTE = 'deepseek-account'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  const failures: unknown[] = []
  while (cleanups.length > 0) {
    try { await cleanups.pop()!() } catch (error) { failures.push(error) }
  }
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (failures.length > 0) throw new AggregateError(failures, 'XinZhi sign-out teardown failed')
})

/** Only the external model response is scripted; Agent, registry, inbox, account and Remote are native. */
class WaitingAdapter extends LlmAdapter {
  readonly started = new Map<string, ReturnType<typeof Promise.withResolvers<AbortSignal>>>()

  constructor() {
    super()
    for (const provider of ['deepseek-account', 'fixture-byo']) this.started.set(provider, Promise.withResolvers<AbortSignal>())
  }

  override async *stream(request: GenerateOptions): AsyncIterable<StreamChunk> {
    const signal = request.signal
    if (signal === undefined) throw new Error('Agent request has no cancellation signal')
    this.started.get(request.provider)!.resolve(signal)
    yield { type: 'block-start', index: 0, blockType: 'text' }
    if (!signal.aborted) {
      await new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
    }
    signal.throwIfAborted()
  }
}

it('keeps BYO running while the real account Remote cancels an account request', async () => {
  const f = await fixture(cleanups)
  await f.seed()
  for (const plugin of [MemorySessionDataService, LlmRuntime, SessionStore, SessionProjectionRegistry, SystemPrompt,
    ToolRuntime, NativeToolRegistry, AgentRegistry]) {
    await f.ctx.plugin(plugin)
  }
  // The XinZhi model plugin installs this account-billing seam; mount the real registration so the
  // native account Remote's sign-out path is under test instead of being re-implemented here.
  await f.ctx.plugin((scope) => { installAccountTaskCancellation(scope, ACCOUNT_ROUTE) })
  await f.ctx.plugin(AgentLoop, {})
  const adapter = new WaitingAdapter()
  f.ctx.llm.registerAdapter(['deepseek-account', 'fixture-byo'], adapter)
  const account = await f.ctx.agentLoop.create(SessionId('xinzhi-account'), { provider: 'deepseek-account', model: 'fixture-model' })
  const byo = await f.ctx.agentLoop.create(SessionId('xinzhi-byo'), { provider: 'fixture-byo', model: 'fixture-model' })
  const cookie = browserCookie(f.ctx)
  const absent = await remote(f.ctx, 'account/hasRunningAccountTasks', {}, cookie)
  expect(await absent.json()).toMatchObject({ result: { ok: true, value: false } })
  const message = (text: string) => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
  account.followup(message('account request'))
  byo.followup(message('BYO request'))
  const [accountSignal, byoSignal] = await Promise.all([
    adapter.started.get('deepseek-account')!.promise, adapter.started.get('fixture-byo')!.promise,
  ])
  account.inbox.splice('next-turn', Infinity, 0, [message('queued')])
  const running = await remote(f.ctx, 'account/hasRunningAccountTasks', {}, cookie)
  expect(await running.json()).toMatchObject({ result: { ok: true, value: true } })
  const signedOut = await remote(f.ctx, 'account/signOut', { client }, cookie)
  expect(await signedOut.json()).toMatchObject({ result: { ok: true, value: { status: 'signed-out' } } })
  await account.whenIdle()
  expect(accountSignal.aborted).toBe(true)
  expect(byoSignal.aborted).toBe(false)
  expect(byo.status).toBe('running')
  expect(account.inbox.nextTurn).toHaveLength(1)
  expect(account.session.snapshotEvents().at(-1)?.data).toMatchObject({
    reason: { kind: 'aborted', reason: { kind: 'hook', reason: 'deepseek-account/signed-out' } },
  })
  const after = await remote(f.ctx, 'account/hasRunningAccountTasks', {}, cookie)
  expect(await after.json()).toMatchObject({ result: { ok: true, value: false } })
  byo.cancel({ kind: 'user' })
  await byo.whenIdle()
})
