/** The summarization target is the configured one; no route policy rewrites it. */
import { afterEach, expect, it, vi } from 'vitest'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { summarizeWithLlm } from '@deepseek-ai/dsh-compaction-basic/src/summarizer.ts'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { sse, textEvents } from '../../llm-deepseek/tests/helpers.ts'
import { cleanFixtures, composition, initiator, jsonBody, MODEL, ORIGIN } from './harness.ts'

afterEach(cleanFixtures)

const input = {
  messages: [createUserMessage({ content: [{ type: 'text', text: 'old conversation' }], source: { kind: 'user' } })],
}

it('routes the configured platform summary through the platform destinations without changing history', async () => {
  const ctx = await composition()
  const agent = await initiator(ctx, 'deepseek-official', 'configured-platform')
  const history = agent.session.snapshotEvents()
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const result = await summarizeWithLlm(ctx, {
    summarizationProvider: 'deepseek-account', summarizationModel: MODEL, maxTokens: 2048,
  }, input, agent, undefined)
  expect(result).toMatchObject({ provider: 'deepseek-account', model: MODEL, llmStreamCall: true })
  expect(http).toHaveBeenCalledOnce()
  const [url, init] = http.mock.calls[0]!
  expect(url).toBe(`${ORIGIN}/v1/messages`)
  expect(new Headers(init?.headers).get('x-dsh-auth-token')).toBe('synthetic-account-grant')
  expect(jsonBody(init)).toMatchObject({ model: MODEL, max_tokens: 2048 })
  expect(agent.session.snapshotEvents()).toEqual(history)
})

it('routes a summary to a configured BYO provider without changing history', async () => {
  const ctx = await composition()
  const agent = await initiator(ctx, 'deepseek-official', 'inherited-byo')
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const byo = new MockAdapter([textResponse('user-provider summary')])
  ctx.llm.registerAdapter(['user-provider'], byo)
  const result = await summarizeWithLlm(ctx, {
    summarizationProvider: 'user-provider', summarizationModel: 'user-model', maxTokens: 2048,
  }, input, agent, undefined)
  expect(result).toMatchObject({ provider: 'user-provider', model: 'user-model' })
  expect(byo.requests).toHaveLength(1)
  expect(http).not.toHaveBeenCalled()
  expect(agent.session.snapshotEvents().filter(event => event.type === 'model/selection')).toHaveLength(0)
})

