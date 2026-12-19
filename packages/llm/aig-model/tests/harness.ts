/** Real Loader, account, authorization, credential, Agent, and web services with owned temporary storage. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { vi } from 'vitest'
import { Context, FiberState } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import LocalCredentials from '@deepseek-ai/dsh-credentials-local'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import AuthorizationService from '@deepseek-ai/dsh-authorization'
import * as DeepSeekAccount from '@deepseek-ai/dsh-deepseek-account'
import DeepSeekAuth from '@deepseek-ai/dsh-deepseek-auth'
import * as AigPlatform from '@deepseek-ai/dsh-aig-platform'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import WebRuntime from '@deepseek-ai/dsh-web'
import { DEEPSEEK_PROVIDER_ID } from '@deepseek-ai/dsh-web-search-deepseek'
import { sourceModuleLoader } from '../../llm-deepseek/tests/helpers.ts'
import * as Model from '../src/index.ts'
import * as Search from '../src/search.ts'
import { resolveAigAuth } from '../src/index.ts'
import { Config, inferenceRoot, resolveConnection } from '../src/config.ts'

export const ORIGIN = 'https://aig.test'
export const MODEL = 'aig-chat'
export const GRANT = credentialKey('deepseek-account-platform', 'default')
export const MODEL_OPTIONS = {
  baseURL: ORIGIN,
  models: [{ id: MODEL, name: '心织对话', contextWindow: 128_000, maxTokens: 4096 }],
}
export const SEARCH_OPTIONS = {
  baseURL: 'https://byo.test/v1', model: 'byo-search', apiKey: 'synthetic-user-key',
  aig: { baseURL: `${ORIGIN}/gateway/search/v1`, model: 'aig-search' },
}
export const PATHS = ['/v1/messages', '/v1/files', '/v1/files/*', '/gateway/search/v1/messages']

const cleanups: (() => Promise<unknown>)[] = []

/** Release every fixture, including failed constructions, before restoring process globals. */
export async function cleanFixtures(): Promise<void> {
  while (cleanups.length > 0) await cleanups.pop()!()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
}

/** Seed only the public native credential record boundary; no login or server is simulated. */
export async function saveGrant(ctx: Context, token: string): Promise<void> {
  await ctx.credentials.modifyRecord(GRANT, async () => ({
    kind: 'grant', payload: { version: 1, token, issuer: ORIGIN },
  }))
}

/**
 * Resolve the account request authorization the native adapter sends for the fixture Messages endpoint.
 * @param ctx - composed test context with the native account and authorization services.
 * @returns the released account credential headers and their invalidation.
 */
export async function accountAuth(ctx: Context): Promise<NonNullable<Awaited<ReturnType<typeof resolveAigAuth>>>> {
  const connection = resolveConnection(Config(MODEL_OPTIONS))
  const auth = await resolveAigAuth(ctx, connection, `${inferenceRoot(connection.baseURL)}/messages`)
  if (auth === undefined) throw new Error('fixture composition released no account authorization')
  return auth
}

/** Load actual source modules from a real include document, never replacing an internal service. */
export async function composition(options: {
  model?: Record<string, unknown>
  search?: Record<string, unknown>
  paths?: string[]
  signedOut?: boolean
  modelDisabled?: boolean
} = {}): Promise<Context> {
  const home = await mkdtemp(join(tmpdir(), 'xinzhi-model-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))
  vi.stubEnv('DSH_HOME', home)
  vi.stubEnv('DEEPSEEK_API_KEY', '')
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  ctx.baseUrl = `${pathToFileURL(home).href}/`
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-llm', LlmRuntime],
    ['@deepseek-ai/dsh-agent', AgentRegistry],
    ['@deepseek-ai/dsh-agent-loop', AgentLoop],
    ['@deepseek-ai/dsh-session-store', SessionStore],
    ['@deepseek-ai/dsh-agent-loop-testkit', { default: MemorySessionDataService }],
    ['@deepseek-ai/dsh-session-projection', SessionProjectionRegistry],
    ['@deepseek-ai/dsh-system-prompt', SystemPrompt],
    ['@deepseek-ai/dsh-tools', ToolRuntime],
    ['@deepseek-ai/dsh-credentials-local', LocalCredentials],
    ['@deepseek-ai/dsh-authorization', AuthorizationService],
    ['@deepseek-ai/dsh-deepseek-account', DeepSeekAccount],
    ['@deepseek-ai/dsh-deepseek-auth', DeepSeekAuth],
    ['@deepseek-ai/dsh-aig-platform', AigPlatform],
    ['@deepseek-ai/dsh-web', WebRuntime],
    ['@deepseek-ai/dsh-aig-model', Model],
    ['@deepseek-ai/dsh-aig-model/search', Search],
  ])
  const names = new Set([...modules.keys()].map(name => name.split('/').slice(0, 2).join('/')))
  for (const name of names) {
    const directory = join(home, 'node_modules', name)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'package.json'), `${JSON.stringify({ name, version: '0.2.1-alpha.2', type: 'module' })}\n`)
  }
  ctx.loader.internal = sourceModuleLoader(async (name) => {
    if (!modules.has(name)) throw new Error(`unexpected Loader import: ${name}`)
    return modules.get(name)
  })
  const rows = [
    { id: 'llm', name: '@deepseek-ai/dsh-llm' },
    { id: 'session-data', name: '@deepseek-ai/dsh-agent-loop-testkit' },
    { id: 'session', name: '@deepseek-ai/dsh-session-store' },
    { id: 'session-projection', name: '@deepseek-ai/dsh-session-projection' },
    { id: 'system-prompt', name: '@deepseek-ai/dsh-system-prompt' },
    { id: 'tools', name: '@deepseek-ai/dsh-tools' },
    { id: 'agents', name: '@deepseek-ai/dsh-agent' },
    { id: 'agent-loop', name: '@deepseek-ai/dsh-agent-loop' },
    { id: 'credentials', name: '@deepseek-ai/dsh-credentials-local', config: { path: join(home, 'credentials.yaml'), watch: false } },
    { id: 'authorization', name: '@deepseek-ai/dsh-authorization' },
    { id: 'deepseek-account', name: '@deepseek-ai/dsh-deepseek-account', config: {
      platformOrigin: ORIGIN, inferenceOrigin: ORIGIN, desktopPlatform: null, logoutMaxRetries: 0,
    } },
    { id: 'deepseek-auth', name: '@deepseek-ai/dsh-deepseek-auth' },
    { id: 'aig-platform', name: '@deepseek-ai/dsh-aig-platform', config: {
      platformOrigin: ORIGIN, inferenceOrigin: ORIGIN, inferencePaths: options.paths ?? PATHS,
    } },
    { id: 'web', name: '@deepseek-ai/dsh-web', config: { searchProvider: DEEPSEEK_PROVIDER_ID } },
    { id: 'aig-model', name: '@deepseek-ai/dsh-aig-model', disabled: options.modelDisabled ?? false, config: options.model ?? MODEL_OPTIONS },
    { id: 'aig-search', name: '@deepseek-ai/dsh-aig-model/search', config: options.search ?? SEARCH_OPTIONS },
  ]
  const path = join(home, 'cordis.yml')
  await writeFile(path, `${JSON.stringify(rows, null, 2)}\n`)
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(path).href } })
  await ctx.loader.await()
  for (const entry of ctx.loader.entries()) {
    if (entry.disabled) continue
    if (entry.fiber === undefined) throw new Error(`test Loader did not import ${entry.options.name}`)
    await entry.fiber.await()
    if (entry.fiber.state !== FiberState.ACTIVE) throw new Error(`test Loader did not activate ${entry.options.name}`)
  }
  if (!options.signedOut) await saveGrant(ctx, 'synthetic-account-grant')
  return ctx
}

/** Establish one real Agent and the native request context consumed by search routing. */
export async function initiator(ctx: Context, provider: string, id = provider) {
  const handle = await ctx.agents.create({
    sessionId: SessionId(`xinzhi-search-${id}`), agentOptions: { provider, model: MODEL },
  })
  handle.agent.session.append('turn/start', { turn: 1 })
  handle.agent.session.append('request/context', { provider, model: MODEL })
  return handle.agent
}

/** The real native search parser consumes this external HTTP response fixture. */
export function searchResponse(): Response {
  return new Response(JSON.stringify({ content: [
    { type: 'text', text: 'Results', citations: [{ type: 'web_search_result_location', url: 'https://source.test', cited_text: 'Verified excerpt' }] },
    { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://source.test', title: 'Source' }] },
  ] }), { headers: { 'content-type': 'application/json' } })
}

/** Reject malformed test observations instead of accepting unchecked wire casts. */
export function jsonBody(init: RequestInit | undefined): unknown {
  if (typeof init?.body !== 'string') throw new Error('expected a JSON request body')
  return JSON.parse(init.body)
}

/** Normalize an actual fetch destination for assertions. */
export function requestUrl(input: RequestInfo | URL): string {
  return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).href
}
