/** Public form bootstrap retains the adopted native default without account services. */
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { IndexInjection, WebServer } from '@deepseek-ai/dsh-host-webserver'
import * as Office from '../src/index.ts'
import open from 'open'

/** The Peer an index render speaks for; this listener reads no field of it. */
const PAGE_PEER = { principal: { kind: 'owner' } } as Parameters<WebServer['renderIndex']>[1]

vi.mock('open', () => ({ default: vi.fn() }))
afterEach(() => { vi.mocked(open).mockReset() })

it('publishes only the configured public form URL and removes its listener on disposal', async () => {
  const ctx = new Context()
  try {
    expect(Office.Config({}).contactFormUrl).toBe('https://trtgsjkv6r.feishu.cn/share/base/form/shrcnlCoGElW7MQznGy9r3YYXcg?hide_uid=1&hide_device_info=1&hide_harness_version=1')
    await ctx.plugin(Office, { contactFormUrl: 'https://feedback.example.test/form' })
    const table: IndexInjection[] = []
    ctx.emit('webserver/index-inject', table, PAGE_PEER)
    expect(table).toEqual([{ kind: 'global', name: '__XINZHI_OFFICE_LINKS__', value: { feedbackEmail: 'operation@weixintech.com' } }])
    expect(ctx.get('deepseekAccount')).toBeUndefined()
    await ctx.fiber.dispose()
    const disposed: IndexInjection[] = []
    ctx.emit('webserver/index-inject', disposed, PAGE_PEER)
    expect(disposed).toEqual([])
  } finally { await ctx.fiber.dispose() }
})

it('opens only the configured recipient and public subject with no body, identity, log or attachment', async () => {
  const ctx = new Context()
  try {
    const controller = new Office.OfficeFeedbackController(ctx, Office.Config({}))
    vi.mocked(open).mockResolvedValue({} as Awaited<ReturnType<typeof open>>)
    expect(await controller.composeFeedback()).toEqual({ opened: true, email: 'operation@weixintech.com' })
    const [destination, options] = vi.mocked(open).mock.calls[0]!
    const url = new URL(destination)
    expect(url.protocol).toBe('mailto:')
    expect(decodeURIComponent(url.pathname)).toBe('operation@weixintech.com')
    expect([...url.searchParams]).toEqual([['subject', '心织意见反馈']])
    expect(options).toEqual({ wait: false })
    vi.mocked(open).mockRejectedValueOnce(new Error('no mail client; private host details'))
    expect(await controller.composeFeedback()).toEqual({ opened: false, email: 'operation@weixintech.com' })
  } finally { await ctx.fiber.dispose() }
})

it.each(['mailto:operation@weixintech.com', 'https://example.test', 'a@example.test\r\nBcc:other@test.com',
  'a@example.test?body=private', 'a%0a@test.com', '.a@test.com', 'a..b@test.com', 'a@-host.test', 'a@test.com,other@test.com'])('rejects unsafe recipient %j', (email) => {
  expect(() => Office.Config({ feedbackEmail: email })).toThrow()
})
