import { afterEach, expect, it, vi } from 'vitest'
import { desktopClientMetadata, desktopClientVersion } from '../src/client-metadata.ts'

afterEach(() => { vi.unstubAllEnvs() })

it('reports the inlined client build version and the requested language', () => {
  vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3')
  expect(desktopClientVersion()).toBe('1.2.3')
  expect(desktopClientMetadata('zh-CN')).toMatchObject({ version: '1.2.3', locale: 'zh-CN',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60 })
})

it('refuses a build that carries no client version instead of guessing one', () => {
  vi.stubEnv('DSH_CLIENT_VERSION', undefined)
  expect(() => desktopClientVersion()).toThrow(/DSH_CLIENT_VERSION/)
  vi.stubEnv('DSH_CLIENT_VERSION', '')
  expect(() => desktopClientMetadata('en')).toThrow(/DSH_CLIENT_VERSION/)
})

it('reports the installed distribution version independently of the bundled runtime', () => {
  vi.stubEnv('DSH_CLIENT_VERSION', '0.2.1-rc.2')
  const installed = '0.1.0-local.20261023.2'
  expect(desktopClientVersion(installed)).toBe(installed)
  expect(desktopClientMetadata('zh-CN', installed).version).toBe(installed)
  expect(() => desktopClientVersion('')).toThrow(/client version/)
})
