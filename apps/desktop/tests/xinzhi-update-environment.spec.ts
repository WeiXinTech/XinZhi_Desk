import { describe, expect, it } from 'vitest'
import { validateXinZhiUpdateEnvironment } from '../../../aig/desktop/update-environment.mjs'

const environment = { DSH_DESKTOP_AUTO_UPDATE_ENV: 'production', DOWNLOAD_PROD_ORIGIN: 'https://download.example.com',
  DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN: 'https://api.example.com',
  DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedPageOrigins: ['https://app.example.com'] }) }

describe('XinZhi production update inputs', () => {
  it.each([['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64']] as const)
  ('accepts explicit private origins for %s %s', (platform, arch) => {
    expect(() => { validateXinZhiUpdateEnvironment(environment, platform, arch) }).not.toThrow()
  })

  it.each([undefined, '', 'https://download.deepseek.com', 'https://DEEPSEEK.com',
    'https://download.example.invalid', 'https://127.0.0.1', 'http://download.example.com',
    'https://user@download.example.com', 'https://download.example.com/path', 'https://download.example.com:8443', 'https://download.example'])
  ('rejects missing or unsafe production download origin %j', (origin) => {
    expect(() => { validateXinZhiUpdateEnvironment({ ...environment, DOWNLOAD_PROD_ORIGIN: origin }, 'darwin', 'arm64') }).toThrow()
  })

  it.each(['https://chat.deepseek.com', 'https://api.example.invalid', 'https://api.example.com:8443', 'https://api.example'])('rejects unsafe policy origin %s', (origin) => {
    expect(() => { validateXinZhiUpdateEnvironment({ ...environment, DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN: origin }, 'darwin', 'arm64') }).toThrow()
    expect(() => { validateXinZhiUpdateEnvironment({ ...environment,
      DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedPageOrigins: [origin] }) }, 'darwin', 'arm64') }).toThrow()
  })

  it('keeps test and unsigned configuration in the native owner and does not mutate the environment', () => {
    const before = { ...environment }
    validateXinZhiUpdateEnvironment(environment, 'darwin', 'arm64')
    expect(environment).toEqual(before)
    expect(() => { validateXinZhiUpdateEnvironment({ DSH_DESKTOP_UNSIGNED: '1' }, 'darwin', 'arm64') }).not.toThrow()
    expect(() => { validateXinZhiUpdateEnvironment({ DSH_DESKTOP_AUTO_UPDATE_ENV: 'test' }, 'darwin', 'arm64') }).not.toThrow()
  })
})

it('accepts normalized standard HTTPS origins without changing native values', () => {
  expect(() => { validateXinZhiUpdateEnvironment({ ...environment,
    DOWNLOAD_PROD_ORIGIN: ' https://DOWNLOAD.example.com:443/ ',
    DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN: 'https://API.example.com:443/',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedPageOrigins: ['https://APP.example.com:443/'] }),
  }, 'darwin', 'arm64') }).not.toThrow()
})
