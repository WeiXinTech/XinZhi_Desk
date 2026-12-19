/** Consumer regression for the exact AIG service response fixture, not a real installed upgrade. */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, it, onTestFinished, vi } from 'vitest'
import { DesktopMandatoryUpdatePolicy, resolveDesktopPolicyConfig } from '../src/mandatory-update-policy.ts'

it.each([['darwin', 'arm64', 'desktop-mac'], ['darwin', 'x64', 'desktop-mac'], ['win32', 'x64', 'desktop-win']] as const)
('consumes AIG decisions through the original %s %s policy state machine', async (platform, arch, wirePlatform) => {
  const bytes = readFileSync(new URL('./fixtures/aig-update-policy.json', import.meta.url))
  expect(createHash('sha256').update(bytes).digest('hex')).toBe('f12f707c551a2124b1084aede4d9e1b3bdd03a294c77f51a4a50c70f7fde3422')
  const fixture = JSON.parse(bytes.toString('utf8')) as { mandatory: unknown; noForce: unknown }
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(fixture.mandatory))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ message: 'not a decision' }))
    .mockResolvedValueOnce(Response.json(fixture.noForce))
  const policy = new DesktopMandatoryUpdatePolicy(resolveDesktopPolicyConfig({ origin: 'https://api.example.com',
    allowedPageOrigins: ['https://app.example.com'] })!, { platform, arch, bundledDshVersion: '1.2.3-alpha.1', channel: 'stable' },
  () => {}, request, () => ({ version: '1.2.3-alpha.1', locale: 'zh-CN', timezoneOffsetSeconds: 28_800 }))
  onTestFinished(async () => { await policy.dispose() })
  expect(await policy.check('launch')).toMatchObject({ blocking: true, checking: false,
    title: '客户端需要更新', page: 'https://app.example.com/desktop' })
  expect(await policy.check('manual', true)).toMatchObject({ blocking: true, error: 'unavailable' })
  expect(await policy.check('manual', true)).toMatchObject({ blocking: true, error: 'unavailable' })
  expect(await policy.check('manual', true)).toEqual({ blocking: false, checking: false })
  expect(request).toHaveBeenCalledTimes(4)
  const [url, options] = request.mock.calls[0]!
  expect(url).toBeInstanceOf(URL)
  expect((url as URL).href).toBe('https://api.example.com/api/v0/check_client_update?scenario=launch')
  expect(options).toMatchObject({ credentials: 'omit', redirect: 'error', cache: 'no-store', headers: {
    'x-client-platform': wirePlatform, 'x-client-arch': arch, 'x-client-version': '1.2.3-alpha.1',
    'x-client-bundled-dsh-version': '1.2.3-alpha.1', 'x-client-update-channel': 'stable',
  } })
})
