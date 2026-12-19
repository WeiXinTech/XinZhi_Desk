// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { ChatNode, ModelRetryNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import { act, cleanup, render } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { OfficeModelRetry, OfficeTurnError } from '../src/client/RequestFailure.tsx'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => { cleanup(); vi.useRealTimers() })

function translate(language: 'en' | 'zh') {
  const locale = new LocaleRuntime(new Context())
  locale.register('aig.office', { en, zh })
  locale.setLocale(language)
  return locale.bind('aig.office')
}

const identity = { key: 'failure', id: '1', target: 'chat', anchorSeq: 1,
  location: { kind: 'session' }, visibility: 'visible' } as const

function failure(code?: string, message = 'server-safe-message'): ChatNode<'turn-error'> {
  return { ...identity, kind: 'turn-error', data: {
    kind: 'turn-error', seq: 1, time: 0, turn: 1, step: 0, message, ...(code === undefined ? {} : { code }),
  } }
}

function retry(retryState: ModelRetryNode['retryState'] = 'scheduled', seq = 1): ChatNode<'model-retry'> {
  const current: ModelRetryNode = {
    kind: 'model-retry', retryId: 'office-retry' as ModelRetryNode['retryId'], seq, time: 0,
    provider: 'deepseek-account', turn: 1, step: 0, policyKey: 'explicit-test-policy',
    mode: 'normal', retry: 1, maxRetries: 2, delayMs: 3000, retryState,
    failure: { code: 'ACCOUNT_SIGN_IN_REQUIRED', message: 'Sign in to XinZhi.' },
  }
  return { ...identity, kind: 'model-retry', data: { current, attempts: [current], inFlight: false, failed: false } }
}

it.each(['en', 'zh'] as const)('renders %s failure classifications without changing codes or exposing AUTH diagnostics', async (language) => {
  const codes = ['ACCOUNT_SIGN_IN_REQUIRED', 'ACCOUNT_SIGNED_OUT', 'INTERRUPTED', 'QUOTA', 'ACCOUNT_QUOTA', 'AUTH', 'SCOPE_DENIED', undefined]
  const nodes = codes.map(code => failure(code, code === 'AUTH' ? 'private-auth-diagnostic' : 'server-safe-message'))
  const original = JSON.stringify(nodes)
  const t = translate(language)
  const view = render(<>{nodes.map(node => <OfficeTurnError key={node.data.code ?? 'unknown'} node={node} t={t} />)}</>)
  expect(view.getByText(t('signInRequiredFailure'))).toBeTruthy()
  expect(view.container.textContent).not.toContain('DeepSeek')
  expect(view.container.textContent).not.toContain('private-auth-diagnostic')
  expect(view.container.querySelectorAll('code')).toHaveLength(6)
  expect(view.getByText('SCOPE_DENIED')).toBeTruthy()
  expect(view.getAllByText('server-safe-message')).toHaveLength(2)
  expect(JSON.stringify(nodes)).toBe(original)
  await expect(view.getAllByRole('status').map(row => row.textContent).join('\n') + '\n')
    .toMatchFileSnapshot(`./expected/request-failures/${language}.expected.txt`)
})

it('keeps retry countdown and lifecycle presentation while localizing only the displayed failure', () => {
  vi.useFakeTimers()
  const t = translate('zh')
  const node = retry()
  const original = JSON.stringify(node)
  const view = render(<OfficeModelRetry node={node} t={t} />)
  expect(view.getByText(t('signInRequiredFailure'))).toBeTruthy()
  expect(view.container.textContent).toContain('3秒')
  act(() => { vi.advanceTimersByTime(2500) })
  expect(view.container.textContent).toContain('1秒')
  expect(vi.getTimerCount()).toBe(0)
  view.rerender(<OfficeModelRetry node={retry('scheduled', 2)} t={t} />)
  expect(view.container.textContent).toContain('3秒')
  view.rerender(<OfficeModelRetry node={retry('cancelled', 2)} t={t} />)
  expect(view.container.textContent).toContain(t('retryCancelled'))
  expect(vi.getTimerCount()).toBe(0)
  view.rerender(<OfficeModelRetry node={retry('started', 2)} t={t} />)
  expect(view.container.textContent).toContain(t('retryStarted'))
  expect(JSON.stringify(node)).toBe(original)
})

it('refreshes the retry countdown when its first passive effect runs near the deadline', () => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  const t = translate('zh')
  function DelayedEffect() {
    useLayoutEffect(() => { vi.setSystemTime(2500) }, [])
    return <OfficeModelRetry node={retry()} t={t} />
  }
  const view = render(<DelayedEffect />)
  expect(view.container.textContent).toContain('1秒')
  expect(vi.getTimerCount()).toBe(0)
})
