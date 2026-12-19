// @vitest-environment jsdom
/** The office bundle is read from disk and booted by the production client Loader. */
import { resolve } from 'node:path'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import {
  bundleRoster, createClientTest, type TestClient,
} from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'
import type {} from '@deepseek-ai/dsh-aig-platform/remote'
import type { OfficeAccountInjected } from '../src/client/types.ts'
import { attemptId, profile, signedOut, stored, t } from './fixtures.client.ts'

const SELF = '@deepseek-ai/dsh-client-aig-office'
const SIDEBAR = '@deepseek-ai/dsh-client-ui-sidebar'
// The desktop app owns resolution of its built-in packages. The web context
// matches the native account suite's carrier; dshDesktop enables only its UI.
const roster = bundleRoster(
  ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', SELF],
  resolve(import.meta.dirname, '../../../../apps/desktop/package.json'),
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
)
const it = createClientTest({ roster }, { mount: true })

function operations(client: TestClient): OfficeAccountInjected {
  const injected: object = client.ctx.slots.entries('settings.launcher')[0]!.inject!()
  return injected as OfficeAccountInjected
}

async function waitForAccountMenu(client: TestClient): Promise<void> {
  // The Remote namespace mounts before its dependent account scope registers
  // the public launcher and its inject face, including after a plugin reload.
  await waitFor(() => {
    const launchers = client.ctx.slots.entries('settings.launcher')
    expect(launchers).toHaveLength(1)
    expect(launchers[0]?.inject).toBeTypeOf('function')
  })
}

function expectNoWalletOrPreferenceCalls(client: TestClient): void {
  const forbidden = new Set([
    'account/getBalance',
    'session/initializeDefaultModel', 'session/setDefaultModel', 'settings/mutate',
  ])
  expect(client.mock.log.calls().filter(call => forbidden.has(call.endpoint))).toEqual([])
}

beforeEach(() => {
  // jsdom has no layout engine; the native Settings navigation scrolls the active row into view on focus.
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubEnv('DSH_CLIENT_VERSION', '0.0.0-test')
  vi.stubGlobal('__XINZHI_OFFICE_LINKS__', { feedbackEmail: 'operation@weixintech.com' })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('composes the real office patch, fills all public brand slots, and survives declaration reloads', async ({ start }) => {
  expect(roster.rows.some(row => row.name === SELF)).toBe(true)
  expect(roster.rows.some(row => row.name === '@deepseek-ai/dsh-client-ui-settings-account')).toBe(false)
  expect(roster.rows.some(row => row.name === '@deepseek-ai/dsh-client-ui-brand-official')).toBe(false)
  const client = await start()
  const failureRenderer = () => client.ctx.slots.entries('conversation.chat.node')
    .find(entry => entry.options.key === 'turn-error')
  expect(failureRenderer()?.locale).toBe('aig.office')
  for (const key of ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.brand.mark'] as const) {
    expect(client.ctx.slots.entries(key)).toHaveLength(1)
  }
  expect(screen.getAllByTitle(t('brandTitle')).length).toBeGreaterThan(0)
  expect(client.ctx.slots.entries('settings.launcher')).toHaveLength(0)
  expect(client.mock.log.streams().filter(stream => stream.endpoint === 'account/watch')).toEqual([])
  await client.reload(SIDEBAR)
  await client.reload(SELF)
  await client.flush()
  expect(failureRenderer()?.locale).toBe('aig.office')
  for (const key of ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.brand.mark'] as const) {
    expect(client.ctx.slots.entries(key)).toHaveLength(1)
  }
  await client.unload(SELF)
  expect(failureRenderer()?.locale).toBe('chat')
  for (const key of ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.brand.mark'] as const) {
    expect(client.ctx.slots.entries(key)).toHaveLength(0)
  }
}, 60_000)

it('renders safe user and organization identity, refreshes on Settings entry, and sends no wallet or preference requests', async ({ start, mock }) => {
  vi.stubGlobal('dshDesktop', { application: { version: '0.1.0-beta.2', productTitle: '心织 Beta' } })
  const client = await start()
  // Add the reply only after boot: this tier otherwise preinstalls a mock
  // namespace for every configured endpoint and hides a missing real $mount.
  await vi.waitFor(() => { expect(client.ctx.get('remote.aigAccount')).toBeDefined() })
  mock.load({ unary: { 'aigAccount/getProfile': ok(profile) } })
  await waitForAccountMenu(client)
  const actions = operations(client)
  mock.streams.push('account/watch', { type: 'snapshot', state: { ...stored, attempt: { id: attemptId, phase: 'succeeded' } } })
  await vi.waitFor(() => { expect(actions.hooks.account.getSnapshot().profile).toEqual(profile) })
  await client.flush()
  expect(mock.log.requests('aigAccount/getProfile').at(-1)).toMatchObject({ client: { version: '0.1.0-beta.2' } })
  const beforeSettings = mock.log.calls().filter(call => call.endpoint === 'aigAccount/getProfile').length
  fireEvent.click(screen.getByRole('button', { name: t('accountMenu') }))
  fireEvent.click(await screen.findByRole('menuitem', { name: /Settings/ }))
  await vi.waitFor(() => {
    expect(mock.log.calls().filter(call => call.endpoint === 'aigAccount/getProfile')).toHaveLength(beforeSettings + 1)
  })
  // Settings can contain several sections; selecting the account entry is
  // checked through its declared label without reaching into feature services.
  const section = client.ctx.slots.entries('settings.section').find(entry => entry.options.id === 'account')
  expect(section?.inject?.()).toBe(actions)
  expect(document.body.textContent).toContain('XinZhi User')
  expect(document.body.textContent).toContain('Example Organization')
  expect(document.body.textContent).not.toMatch(/Topped-up balance|Granted balance|充值余额|赠金余额/)
  expectNoWalletOrPreferenceCalls(client)
  const previous = actions.hooks.account.getSnapshot()
  await client.reload(SELF)
  await vi.waitFor(() => { expect(client.ctx.get('remote.aigAccount')).toBeDefined() })
  await waitForAccountMenu(client)
  const replacement = operations(client)
  expect(replacement).not.toBe(actions)
  mock.streams.push('account/watch', { type: 'snapshot', state: stored })
  await vi.waitFor(() => { expect(replacement.hooks.account.getSnapshot().profile).toEqual(profile) })
  expect(actions.hooks.account.getSnapshot()).toBe(previous)
  expectNoWalletOrPreferenceCalls(client)
}, 60_000)

it('uses the native task query and one logout confirmation, with no RPC when cancelled', async ({ start, mock }) => {
  vi.stubGlobal('dshDesktop', {})
  mock.remote.account.hasRunningAccountTasks.mockResolvedValue(ok(true))
  mock.remote.account.signOut.mockResolvedValue(ok(signedOut))
  const client = await start()
  await vi.waitFor(() => { expect(client.ctx.get('remote.aigAccount')).toBeDefined() })
  mock.load({ unary: { 'aigAccount/getProfile': ok(profile) } })
  await waitForAccountMenu(client)
  mock.streams.push('account/watch', { type: 'snapshot', state: stored })
  await vi.waitFor(() => { expect(operations(client).hooks.account.getSnapshot().profile).toEqual(profile) })
  await client.flush()
  const openConfirmation = async () => {
    fireEvent.click(screen.getByRole('button', { name: t('accountMenu') }))
    fireEvent.click(await screen.findByRole('menuitem', { name: t('signOut') }))
    await screen.findByRole('dialog', { name: t('signOut') })
  }
  await openConfirmation()
  expect(screen.getAllByRole('dialog', { name: t('signOut') })).toHaveLength(1)
  expect(screen.getByText(t('signOutRunningDescription'))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cancel') }))
  expect(mock.remote.account.signOut).not.toHaveBeenCalled()
  await openConfirmation()
  fireEvent.click(screen.getByRole('button', { name: t('signOut') }))
  await waitFor(() => { expect(mock.remote.account.signOut).toHaveBeenCalledOnce() })
  expect(mock.remote.account.hasRunningAccountTasks).toHaveBeenCalledTimes(2)
  mock.streams.push('account/watch', { type: 'snapshot', state: signedOut })
  await vi.waitFor(() => {
    expect(client.ctx.slots.entries('settings.section').some(entry => entry.options.id === 'account')).toBe(false)
  })
  expectNoWalletOrPreferenceCalls(client)
}, 60_000)

it('forwards native login metadata and cancellation, then removes account occupants on unload', async ({ start, mock }) => {
  vi.stubGlobal('dshDesktop', { application: { version: '0.1.0-beta.2', productTitle: '心织 Beta' } })
  vi.stubGlobal('__DSH_TRANSPORT__', { streamBaseUrl: 'http://127.0.0.1:3080/api/events' })
  mock.remote.account.startSignIn.mockResolvedValue(ok({ ...signedOut, attempt: { id: attemptId, phase: 'initializing' as const } }))
  mock.remote.account.cancelSignIn.mockResolvedValue(ok(signedOut))
  const client = await start()
  await vi.waitFor(() => { expect(client.ctx.get('remote.aigAccount')).toBeDefined() })
  mock.load({ unary: { 'aigAccount/getProfile': ok(null) } })
  await waitForAccountMenu(client)
  const actions = operations(client)
  await actions.start()
  expect(mock.remote.account.startSignIn).toHaveBeenCalledWith({
    version: '0.1.0-beta.2', locale: 'en', timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }, 'http://127.0.0.1:3080', 'desktop')
  await actions.cancel(attemptId)
  expect(mock.remote.account.cancelSignIn).toHaveBeenCalledWith(attemptId)
  const previous = actions.hooks.account.getSnapshot()
  await client.unload(SELF)
  expect(client.ctx.get('remote.aigAccount')).toBeUndefined()
  expect(client.ctx.slots.entries('settings.launcher')).toHaveLength(0)
  expect(client.ctx.slots.entries('settings.models.sign-in')).toHaveLength(0)
  actions.showLogin(false)
  expect(actions.hooks.account.getSnapshot()).toBe(previous)
  expectNoWalletOrPreferenceCalls(client)
}, 60_000)

it('composes fixed feedback mail and opens personal quota for signed-out and signed-in users without account mutations', async ({ start, mock }) => {
  vi.stubGlobal('dshDesktop', {})
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const writeText = vi.fn(async () => undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const client = await start()
  await vi.waitFor(() => { expect(client.ctx.get('remote.aigOffice')).toBeDefined() })
  mock.load({ unary: { 'aigAccount/getProfile': ok(null),
    'aigOffice/composeFeedback': ok({ opened: true, email: 'operation@weixintech.com' }) } })
  await waitForAccountMenu(client)
  for (const view of [signedOut, stored]) {
    const opened = view.status === 'credential-stored'
    mock.load({ unary: { 'aigOffice/composeFeedback': ok({ opened, email: 'operation@weixintech.com' }) } })
    const usageUrl = 'https://platform.example.test/aigongzuotai/credits'
    mock.streams.push('account/watch', { type: 'snapshot', state: { ...view, links: { ...view.links, usageUrl } } })
    await vi.waitFor(() => { expect(operations(client).hooks.account.getSnapshot().view?.status).toBe(view.status) })
    await client.flush()
    fireEvent.click(screen.getByRole('button', { name: t('accountMenu') }))
    fireEvent.click(await screen.findByRole('menuitem', { name: t('feedback') }))
    expect(await screen.findByText(t(opened ? 'feedbackDraft' : 'feedbackUnavailable'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('feedbackCopy') }))
    await vi.waitFor(() => { expect(writeText).toHaveBeenCalledWith('operation@weixintech.com') })
    fireEvent.click(screen.getAllByRole('button', { name: t('close') }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: t('accountMenu') }))
    fireEvent.click(await screen.findByRole('menuitem', { name: t('usageDetails') }))
    expect(open).toHaveBeenLastCalledWith(usageUrl, '_blank', 'noopener,noreferrer')
  }
  expect(open).toHaveBeenCalledTimes(2)
  expect(mock.log.calls().filter(call => call.endpoint === 'aigOffice/composeFeedback')).toHaveLength(2)
  expect(mock.log.calls().filter(call => ['account/startSignIn', 'account/signOut', 'account/hasRunningAccountTasks'].includes(call.endpoint))).toEqual([])
  expectNoWalletOrPreferenceCalls(client)
}, 60_000)
