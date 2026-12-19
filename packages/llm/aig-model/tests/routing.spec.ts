/** Real Loader and native Agent/Session commands: the distribution route policy never migrates a selection. */
import { afterEach, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { installModelSelection, type AgentOptions } from '@deepseek-ai/dsh-agent'
import AgentDefaultModel from '@deepseek-ai/dsh-agent-default-model'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import BasicCompaction from '@deepseek-ai/dsh-compaction-basic'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller'
import type { AttachmentAdmissionPart } from '@deepseek-ai/dsh-attachment'
import { ApiSessionAgentController } from '@deepseek-ai/dsh-api-session-controller/src/agent.ts'
import { SessionCommandController } from '@deepseek-ai/dsh-api-session-controller/src/commands.ts'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { sse, textEvents } from '../../llm-deepseek/tests/helpers.ts'
import { liveConfig } from '../../../settings/settings/tests/live-config.ts'
import { cleanFixtures, composition, jsonBody, MODEL, MODEL_OPTIONS } from './harness.ts'

afterEach(cleanFixtures)

/**
 * Mount the real composition a running Agent needs: the fixture services plus the
 * native tool executor every turn assembles its system prompt through.
 * @param options - model, search, and enablement overrides forwarded to the fixture.
 * @returns the composed context.
 */
async function runningComposition(options?: Parameters<typeof composition>[0]): Promise<Context> {
  const ctx = await composition(options)
  await ctx.plugin(NativeToolRegistry)
  return ctx
}

/**
 * The route an Agent without a recorded selection reads, through the same live
 * accessors the API Session controller supplies to its own Agents.
 * @param ctx - context carrying the mounted default-model service.
 * @returns live provider, model, and effort accessors.
 */
function liveAgentOptions(ctx: Context): AgentOptions {
  const defaults = ctx.agentDefaultModel
  return {
    get provider() { return defaults.currentSelection().provider },
    get model() { return defaults.currentSelection().model },
    get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
  }
}

it('does not migrate an empty Session whose live default is outside the platform catalog', async () => {
  const ctx = await runningComposition()
  await ctx.plugin(TypertRegistry)
  const defaults = await liveConfig(ctx, AgentDefaultModel, { provider: 'deepseek-account', model: MODEL })
  const agents = new ApiSessionAgentController(ctx)
  const commands = new SessionCommandController(ctx, agents, '/fixture')
  ctx.provide('sessionController', commands as never)
  ctx.provide('attachments', { admitPromptContent: async (content: readonly AttachmentAdmissionPart[]) => content.map((part) => {
    if (part.type !== 'text') throw new Error('the refused route never reaches attachment admission')
    return { type: 'text', text: part.text }
  }) } as never)
  ctx.provide('fileUploads', { bindPrompt: () => ({ commit() {}, [Symbol.dispose]() {} }) } as never)
  const legacy = new MockAdapter([textResponse('live default answer')])
  ctx.llm.registerAdapter(['deepseek-official'], legacy)
  const { agent } = await ctx.agents.create({ sessionId: SessionId('live-default-outside-catalog'),
    agentOptions: liveAgentOptions(ctx),
    setup: (scope) => { installModelSelection(scope) },
  })
  const history = agent.session.snapshotEvents()
  await defaults.update({ provider: 'deepseek-official', model: 'legacy-model' })
  expect(agent.session.snapshotEvents()).toEqual(history)
  expect(agent.model.current()?.provider).toBe('deepseek-official')
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  await expect(commands.prompt({ sessionId: agent.id, requestId: 'live-default-first' as SessionRequestId, mode: 'queue',
    content: [{ type: 'text', text: 'first platform question' }] }, { kind: 'user' })).resolves.toEqual({ accepted: true })
  await agent.whenIdle()
  // The live BYO default is used as recorded: no durable migration and no platform rewrite.
  expect(http).not.toHaveBeenCalled()
  expect(legacy.requests).toHaveLength(1)
  expect(agent.model.current()).toMatchObject({ provider: 'deepseek-official', model: 'legacy-model' })
  expect(agent.session.snapshotEvents().filter(event => event.type === 'model/selection')).toHaveLength(0)
})

it('refuses an image on the platform route before attachment storage or dispatch', async () => {
  const ctx = await runningComposition()
  await ctx.plugin(TypertRegistry)
  const agents = new ApiSessionAgentController(ctx)
  const commands = new SessionCommandController(ctx, agents, '/fixture')
  ctx.provide('sessionController', commands as never)
  ctx.provide('attachments', { admitPromptContent: async (content: readonly AttachmentAdmissionPart[]) => content.map((part) => {
    if (part.type !== 'text') throw new Error('the text-only platform must reject images before storage')
    return { type: 'text', text: part.text }
  }) } as never)
  ctx.provide('fileUploads', { bindPrompt: () => ({ commit() {}, [Symbol.dispose]() {} }) } as never)
  const { agent } = await ctx.agents.create({ sessionId: SessionId('platform-text-only'),
    agentOptions: { provider: 'deepseek-account', model: MODEL },
    setup: (scope) => { installModelSelection(scope) },
  })
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  await expect(commands.prompt({ sessionId: agent.id, requestId: 'platform-image' as SessionRequestId, mode: 'queue',
    content: [{ type: 'image', mediaType: 'image/png', data: 'AQ==' }] }, { kind: 'user' }))
    .rejects.toMatchObject({ code: 'session/attachment-invalid', details: { reason: 'MODEL_DOES_NOT_SUPPORT_IMAGES' } })
  expect(http).not.toHaveBeenCalled()
})

it('preserves an allowed live default instead of an empty Session creation option', async () => {
  const ctx = await runningComposition({ model: { ...MODEL_OPTIONS, models: [MODEL_OPTIONS.models[0], { ...MODEL_OPTIONS.models[0], id: 'aig-alternate' }] } })
  await ctx.plugin(TypertRegistry)
  const defaults = await liveConfig(ctx, AgentDefaultModel, { provider: 'deepseek-official', model: 'legacy-model' })
  const agents = new ApiSessionAgentController(ctx)
  const commands = new SessionCommandController(ctx, agents, '/fixture')
  ctx.provide('sessionController', commands as never)
  const { agent } = await ctx.agents.create({ sessionId: SessionId('live-allowed-default'),
    agentOptions: liveAgentOptions(ctx),
    setup: (scope) => { installModelSelection(scope) },
  })
  await defaults.update({ provider: 'deepseek-account', model: 'aig-alternate' })
  await ctx.parallel('api-session/before-prompt', agent)
  expect(agent.model.current()).toMatchObject({ provider: 'deepseek-account', model: 'aig-alternate' })
  expect(agent.session.snapshotEvents().filter(event => event.type === 'model/selection')).toHaveLength(0)
})

it('preserves ordinary history and continues on a configured BYO route', async () => {
  const ctx = await runningComposition({ modelDisabled: true })
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(AgentDefaultModel, { provider: 'deepseek-official', model: 'legacy-model' })
  const agents = new ApiSessionAgentController(ctx)
  const commands = new SessionCommandController(ctx, agents, '/fixture')
  // Narrow test facade: the production native command owns selection and persistence.
  ctx.provide('sessionController', commands as never)
  ctx.provide('attachments', { admitPromptContent: async (content: readonly AttachmentAdmissionPart[]) => content.map((part) => {
    if (part.type !== 'text') throw new Error('image storage is outside this text-admission fixture')
    return { type: 'text', text: part.text }
  }) } as never)
  ctx.provide('fileUploads', { bindPrompt: () => ({ commit() {}, [Symbol.dispose]() {} }) } as never)
  const legacy = new MockAdapter([textResponse('legacy answer'), textResponse('compact summary'), textResponse('continued answer')])
  ctx.llm.registerAdapter(['deepseek-official'], legacy)
  const { agent } = await ctx.agents.create({
    sessionId: SessionId('routing-ordinary'),
    agentOptions: { provider: 'deepseek-official', model: 'legacy-model' },
    setup: (scope) => { installModelSelection(scope) },
  })
  const prompt = (text: string) => {
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  }
  prompt('old question')
  await agent.whenIdle()
  expect(agent.session.requestHeader()?.config.provider).toBe('deepseek-official')
  const history = agent.session.snapshotEvents()
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const entry = [...ctx.loader.entries()].find(entry => entry.options.id === 'aig-model')!
  await entry.update({ disabled: false })
  await ctx.loader.await()
  await ctx.plugin(TokenMeter)
  await ctx.plugin(BasicCompaction, { headroomTokens: 2048 })
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(expect.arrayContaining(['deepseek-account', 'deepseek-official']))
  await ctx.llm.listModels('deepseek-account')
  expect(agent.session.snapshotEvents()).toEqual(history)
  expect(http).not.toHaveBeenCalled()
  await expect(commands.prompt({ sessionId: agent.id, requestId: 'text-continuation' as SessionRequestId, mode: 'queue',
    content: [{ type: 'text', text: 'continue on the ordinary route' }] }, { kind: 'user' })).resolves.toEqual({ accepted: true })
  await agent.whenIdle()
  // Continuation keeps the recorded BYO route and dispatches through it.
  expect(agent.session.requestHeader()?.config).toMatchObject({ provider: 'deepseek-official', model: 'legacy-model' })
  expect(agent.session.snapshotEvents().slice(0, history.length)).toEqual(history)
  expect(http).not.toHaveBeenCalled()
  expect(legacy.requests.length).toBeGreaterThan(1)
  expect(agent.session.snapshotEvents().slice(history.length).filter(event => event.type === 'model/selection')).toHaveLength(0)
})

it('leaves a subagent on the route it inherits from its runtime', async () => {
  const ctx = await runningComposition({ modelDisabled: true })
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(AgentDefaultModel, { provider: 'deepseek-official', model: 'legacy-model' })
  const agents = new ApiSessionAgentController(ctx)
  ctx.provide('sessionController', new SessionCommandController(ctx, agents, '/fixture') as never)
  const legacy = new MockAdapter([textResponse('legacy answer')])
  ctx.llm.registerAdapter(['deepseek-official'], legacy)
  const { agent } = await ctx.agents.create({
    sessionId: SessionId('routing-subagent'),
    agentOptions: { provider: 'deepseek-official', model: 'legacy-model' },
    meta: { origin: 'subagent' },
  })
  const prompt = (text: string) => {
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  }
  prompt('old question')
  await agent.whenIdle()
  const history = agent.session.snapshotEvents()
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const entry = [...ctx.loader.entries()].find(entry => entry.options.id === 'aig-model')!
  await entry.update({ disabled: false })
  await ctx.loader.await()
  await ctx.parallel('api-session/before-prompt', agent)
  prompt('continue on the inherited route')
  await agent.whenIdle()
  // Routing never rewrites a subagent's route: the runtime that delegated it owns
  // that choice, and a configured BYO route is allowed.
  expect(agent.session.snapshotEvents().slice(0, history.length)).toEqual(history)
  expect(agent.session.snapshotEvents().filter(event => event.type === 'model/selection')).toHaveLength(0)
  expect(agent.session.requestHeader()?.config).toMatchObject({ provider: 'deepseek-official', model: 'legacy-model' })
  expect(legacy.requests).toHaveLength(2)
  expect(http).not.toHaveBeenCalled()
})

it.each([MODEL, 'aig-alternate'])('uses a new fork selection for %s and preserves its own header on continuation and recovery', async (model) => {
  const ctx = await runningComposition({ model: {
    ...MODEL_OPTIONS, reasoningEffort: 'low',
    models: [MODEL_OPTIONS.models[0], { ...MODEL_OPTIONS.models[0], id: 'aig-alternate' }],
  } })
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const { agent: parent } = await ctx.agents.create({
    sessionId: SessionId('fork-source'), agentOptions: { provider: 'deepseek-account', model: MODEL, reasoningEffort: ReasoningEffortId('low') },
  })
  const prompt = async (agent: typeof parent): Promise<void> => {
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'question' }], source: { kind: 'user' } }))
    await agent.whenIdle()
  }
  await prompt(parent)
  const inherited = parent.session.snapshotEvents()
  const forkSelection = { provider: 'deepseek-account', model, reasoningEffort: ReasoningEffortId('high') }
  const { agent: child } = await ctx.agents.create({
    sessionId: SessionId('fork-child'), seed: inherited, inheritedEventCount: SessionLogOffset(inherited.length),
    meta: { origin: 'subagent', isSeeded: true, parentSession: parent.id },
    agentOptions: forkSelection,
    // Inherited history already records the parent's route, so a fork states its own
    // new selection durably; agentOptions alone is only a fallback for an empty Session.
    setup: (_scope, forked) => { forked.model.select(forkSelection) },
  })
  expect(child.session.requestHeader({ own: true })).toBeUndefined()
  await prompt(child)
  await prompt(child)
  expect(child.session.requestHeader({ own: true })?.config).toMatchObject({ model, reasoningEffort: 'high' })
  expect(http.mock.calls.slice(1).map(call => jsonBody(call[1]))).toEqual([
    expect.objectContaining({ model, output_config: { effort: 'high' } }),
    expect.objectContaining({ model, output_config: { effort: 'high' } }),
  ])
  const { agent: restored } = await ctx.agents.create({
    sessionId: SessionId('recovered-child'), seed: child.session.snapshotEvents(), inheritedEventCount: child.session.inheritedEventCount,
    meta: { origin: 'subagent', isSeeded: true, parentSession: parent.id },
    agentOptions: { provider: 'deepseek-account', model: MODEL, reasoningEffort: ReasoningEffortId('low') },
  })
  await prompt(restored)
  expect(restored.session.requestHeader({ own: true })?.config).toMatchObject({ model, reasoningEffort: 'high' })
  expect(jsonBody(http.mock.calls.at(-1)![1])).toMatchObject({ model, output_config: { effort: 'high' } })
  expect(restored.session.snapshotEvents().slice(0, inherited.length)).toEqual(inherited)
})

it('re-resolves adapter-defaulted child effort after a live default change', async () => {
  const ctx = await runningComposition({ model: { ...MODEL_OPTIONS, reasoningEffort: 'low' } })
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', http)
  const { agent } = await ctx.agents.create({
    sessionId: SessionId('child-default'), meta: { origin: 'subagent' },
    agentOptions: { provider: 'deepseek-account', model: MODEL },
  })
  const prompt = async (): Promise<void> => {
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'question' }], source: { kind: 'user' } }))
    await agent.whenIdle()
  }
  await prompt()
  expect(agent.session.requestHeader()?.adapterDefaults?.reasoningEffort).toBe(true)
  const entry = [...ctx.loader.entries()].find(entry => entry.options.id === 'aig-model')!
  await entry.update({ config: { ...MODEL_OPTIONS, reasoningEffort: 'high' } })
  await ctx.loader.await()
  await prompt()
  expect(http.mock.calls.map(call => jsonBody(call[1]))).toEqual([
    expect.objectContaining({ output_config: { effort: 'low' } }),
    expect.objectContaining({ output_config: { effort: 'high' } }),
  ])
  expect(agent.session.requestHeader()?.adapterDefaults?.reasoningEffort).toBe(true)
})
