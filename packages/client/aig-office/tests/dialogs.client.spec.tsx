// @vitest-environment jsdom
/** User-facing account interactions use the native modal primitives and exact native account actions. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { SignInDialog } from '../src/client/SignInDialog.tsx'
import { SignOutDialog } from '../src/client/SignOutDialog.tsx'
import { apply, inject } from '../src/client/index.ts'
import { accountClientMetadata, authorizeUrlWithTheme } from '../src/client/client-metadata.ts'
import { attemptId, initialSnapshot, signedOut, t } from './fixtures.client.ts'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the native single sign-out confirmation', () => {
  it.each([
    [false, 'signOutDescription'],
    [true, 'signOutRunningDescription'],
    ['unknown', 'signOutUnknownDescription'],
  ] as const)('preserves the %s task-impact branch and cancellation has no RPC', async (running, key) => {
    const signOut = vi.fn(async () => undefined)
    const close = vi.fn()
    render(<SignOutDialog running={running} signOut={signOut} close={close} t={t} />)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByText(t(key))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('cancel') }))
    expect(close).toHaveBeenCalledOnce()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('confirms once, blocks dismissal while pending, and keeps the same dialog for an error retry', async () => {
    const deferred = Promise.withResolvers<undefined>()
    const signOut = vi.fn<() => Promise<void>>().mockReturnValueOnce(deferred.promise).mockResolvedValueOnce(undefined)
    const close = vi.fn()
    render(<SignOutDialog running={true} signOut={signOut} close={close} t={t} />)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: t('signOut') }))
    fireEvent.click(screen.getByRole('button', { name: t('close') }))
    expect(signOut).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
    await act(async () => { deferred.reject(new Error('offline')) })
    expect(screen.getByRole('alert').textContent).toBe(t('failed'))
    expect(screen.getAllByRole('dialog')).toEqual([dialog])
    fireEvent.click(screen.getByRole('button', { name: t('signOut') }))
    await waitFor(() => { expect(close).toHaveBeenCalledOnce() })
    expect(signOut).toHaveBeenCalledTimes(2)
  })
})

describe('native sign-in ownership', () => {
  it('cancels the current waiting attempt before closing', async () => {
    const cancel = vi.fn(async () => undefined)
    const close = vi.fn()
    const account = { ...initialSnapshot, view: { ...signedOut, attempt: { id: attemptId, phase: 'waiting-browser' as const } } }
    render(<SignInDialog account={account} colorScheme="dark" start={vi.fn()} cancel={cancel}
      close={close} t={t} />)
    expect(screen.getByRole('heading', { name: '心织' })).toBeTruthy()
    expect(screen.getByText('重庆未心科技有限公司')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('cancel') }))
    expect(cancel).toHaveBeenCalledWith(attemptId)
    await waitFor(() => { expect(close).toHaveBeenCalledOnce() })
  })

  it('does not cancel or dismiss an admitted commit', () => {
    const cancel = vi.fn()
    const close = vi.fn()
    const account = { ...initialSnapshot, view: { ...signedOut, attempt: { id: attemptId, phase: 'committing' as const } } }
    render(<SignInDialog account={account} colorScheme="light" start={vi.fn()} cancel={cancel}
      close={close} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: t('close') }))
    fireEvent.click(screen.getByRole('button', { name: t('cancel') }))
    expect(cancel).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })

  it('closes without a Key continuation or invoking login', () => {
    const start = vi.fn()
    const close = vi.fn()
    render(<SignInDialog account={initialSnapshot} colorScheme="light" start={start} cancel={vi.fn()}
      close={close} t={t} />)
    expect(screen.queryByText(t('addApiKey'))).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: t('close') }).at(-1)!)
    expect(close).toHaveBeenCalledOnce()
    expect(start).not.toHaveBeenCalled()
  })

  it('copies the host authorization URL with the active theme and retains the authorization parameters', async () => {
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const account = { ...initialSnapshot, view: { ...signedOut, attempt: {
      id: attemptId, phase: 'waiting-browser' as const,
      authorizeUrl: 'https://account.example.test/authorize?code=opaque&state=original',
    } } }
    render(<SignInDialog account={account} colorScheme="dark" start={vi.fn()} cancel={vi.fn()}
      close={vi.fn()} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: t('copyLink') }))
    await waitFor(() => { expect(writeText).toHaveBeenCalledOnce() })
    const copied = new URL(writeText.mock.calls[0]![0])
    expect(copied.searchParams.get('code')).toBe('opaque')
    expect(copied.searchParams.get('state')).toBe('original')
    expect(copied.searchParams.get('theme')).toBe('dark')
  })
})

it('uses the same approved mark in both public slots at the owner-requested size', async () => {
  const runtime = await SlotTestRuntime.create()
  try {
    const locale = new LocaleRuntime(runtime.ctx)
    locale.setLocale('en')
    runtime.ctx.provide('locale', locale)
    runtime.slots.installLocale(locale)
    await runtime.declare({
      'sidebar.brand.mark': { kind: 'single', scope: 'root' },
      'sidebar.brand.name': { kind: 'single', scope: 'root' },
      'conversation.hero.brand.mark': { kind: 'single', scope: 'root' },
    })
    await runtime.mount({ inject, apply })
    // Only owner props cross the render call. The production locale seat supplies t.
    const sidebar = runtime.renderSlot('sidebar.brand.mark', { size: 24 })
    expect(sidebar.view.getByRole('img', { name: t('brandName') }).getAttribute('width')).toBe('24')
    expect(sidebar.container.querySelectorAll('svg path')).toHaveLength(3)
    const hero = runtime.renderSlot('conversation.hero.brand.mark', { size: 64 })
    expect(hero.view.getByRole('img', { name: t('brandTitle') }).getAttribute('width')).toBe('64')
    const name = runtime.renderSlot('sidebar.brand.name', {})
    expect(name.view.getByTitle(t('brandTitle')).textContent).toBe('心织')
  } finally {
    await runtime.dispose()
  }
})

it('samples native request metadata and refuses a versionless build', () => {
  expect(accountClientMetadata('zh-CN', 'test-version')).toEqual({
    version: 'test-version', locale: 'zh-CN', timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  })
  expect(() => accountClientMetadata('zh', undefined)).toThrow('DSH_CLIENT_VERSION')
  expect(new URL(authorizeUrlWithTheme('https://account.example.test/authorize?state=a', 'light')).searchParams.get('state')).toBe('a')
})
