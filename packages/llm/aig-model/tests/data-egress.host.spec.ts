/** Shipped XinZhi profile privacy defaults and actual native request contributions. */
import { resolve } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import DeepSeekExtensions from '@deepseek-ai/dsh-deepseek-llm-api-extensions'
import * as SessionLog from '@deepseek-ai/dsh-session-log-deepseek'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import { chunks, options, sse, textEvents } from '../../llm-deepseek/tests/helpers.ts'
import { cleanFixtures, composition, jsonBody, MODEL } from './harness.ts'
import { AIG_ACCOUNT_PROVIDER } from '../src/index.ts'

const root = resolve(import.meta.dirname, '../../../..')
const privacyIds = ['session-log-deepseek', 'desktop-product-telemetry', 'product-analytics']

function entries(userPatch?: string): EntryOptions[] {
  const files = [
    'packages/bundle/base/cordis.patch.yml',
    'packages/bundle/web-app/cordis.patch.yml',
    'packages/bundle/web-app/cua.patch.yml',
    'packages/bundle/web-app/presets/standard.patch.yml',
    'packages/credentials/aig-platform/cordis.patch.yml',
    'packages/llm/aig-model/cordis.patch.yml',
    'packages/client/aig-office/cordis.patch.yml',
    'packages/client/aig-office/preset-defaults.patch.yml',
  ]
  const layers = files.map(file => loadOverlayPatches('XinZhi privacy test', resolve(root, file)))
  if (userPatch !== undefined) layers.push(loadOverlayPatches('XinZhi privacy test', userPatch))
  const composed = composeEntries(layers, (warning) => { throw new Error(warning) })
  const flat = (rows: readonly EntryOptions[]): EntryOptions[] => rows.flatMap(row =>
    row.group === true && Array.isArray(row.config) ? flat(row.config as EntryOptions[]) : [row],
  )
  return flat(composed)
}

afterEach(cleanFixtures)

it('disables extra model session logs and background product analytics in the shipped bundle layer', () => {
  const resolved = entries()
  for (const id of privacyIds) {
    const row = resolved.find(entry => entry.id === id)
    expect(row, `native row ${id} must still exist`).toBeDefined()
    expect(row?.disabled, `XinZhi must opt out ${id} by default`).toBe(true)
  }
})

it('keeps the DeepSeek account provider inactive while enabling API and custom providers', () => {
  const resolved = entries()
  const row = (id: string) => resolved.find(entry => entry.id === id)
  expect(row('llm-deepseek-account')?.disabled).toBe(true)
  for (const id of ['llm-deepseek', 'llm-pi-ai']) {
    expect(row(id), `native row ${id} must still exist`).toBeDefined()
    expect(row(id)?.disabled).not.toBe(true)
  }
  for (const id of ['web-search-deepseek', 'web-deepseek-api']) expect(row(id)?.disabled).toBe(true)
  for (const id of ['aig-model', 'aig-search']) {
    expect(row(id), `platform row ${id} must exist`).toBeDefined()
    expect(row(id)?.disabled).not.toBe(true)
  }
})

it('retains the native feedback-only collector and an explicit user opt-out', () => {
  const row = entries().find(entry => entry.id === 'session-telemetry-otel')
  expect(row?.name).toBe('@deepseek-ai/dsh-session-telemetry-otel')
  expect(row?.disabled).not.toBe(true)
  const directory = mkdtempSync(resolve(tmpdir(), 'xinzhi-feedback-opt-out-'))
  try {
    const file = resolve(directory, 'cordis.patch.yml')
    writeFileSync(file, JSON.stringify([{ id: 'session-telemetry-otel', disabled: true }]))
    expect(entries(file).find(entry => entry.id === 'session-telemetry-otel')?.disabled).toBe(true)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it('keeps an explicit user collection policy above the XinZhi defaults', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'xinzhi-privacy-overlay-'))
  try {
    const file = resolve(directory, 'cordis.patch.yml')
    writeFileSync(file, JSON.stringify(privacyIds.map(id => ({ id, disabled: false }))))
    const resolved = entries(file)
    for (const id of privacyIds) expect(resolved.find(entry => entry.id === id)?.disabled).toBe(false)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it('sends only the necessary model body when a native Session contains other local events', async () => {
  const http = vi.fn<typeof fetch>(async () => new Response(sse(textEvents), {
    headers: { 'content-type': 'text/event-stream' },
  }))
  vi.stubGlobal('fetch', http)
  const ctx = await composition()
  await ctx.plugin(DeepSeekExtensions)
  const row = entries().find(entry => entry.id === 'session-log-deepseek')!
  if (row.disabled !== true) await ctx.plugin(SessionLog)
  const session = await createLiveSession(ctx, { id: SessionId('synthetic-comp-local-history') })
  session.append('request/header', {
    reason: 'initial',
    header: { config: { provider: AIG_ACCOUNT_PROVIDER, model: MODEL } },
  })
  const result = await chunks(ctx.llm.stream(options({
    provider: AIG_ACCOUNT_PROVIDER, model: MODEL, sessionId: session.id,
  })))
  expect(result.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
  expect(http).toHaveBeenCalledTimes(1)
  const body = jsonBody(http.mock.calls[0]![1])
  expect(body).not.toHaveProperty('dsh_session_log')
  expect(JSON.stringify(body)).not.toContain('synthetic-comp-local-history')
  expect(body).toHaveProperty('messages', [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }])
})
