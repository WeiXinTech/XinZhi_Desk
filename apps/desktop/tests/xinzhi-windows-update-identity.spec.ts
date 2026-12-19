import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { assertXinZhiWindowsUpdateIdentity, installXinZhiWindowsUpdateVerifier, xinZhiWindowsReleaseStamp } from '../../../aig/desktop/windows-update-identity.mjs'
import { xinZhiReleaseIdentity } from '../../../aig/desktop/release-identity.mjs'
import type { WindowsFixedIdentity, WindowsFixedSignature } from '../scripts/windows-fixed-signature.mjs'

const identity = xinZhiReleaseIdentity('beta')!
const expected = { ...identity, arch: 'x64', version: '0.1.0-beta.9' }
const signing: WindowsFixedIdentity = { mode: 'self-signed', certificateSha256: 'a'.repeat(64), certificateDer: '', timestamp: 'none', validity: 'current-time' }
function signed(): WindowsFixedSignature {
  return { path: 'installer.exe', status: 'Valid', systemStatus: 'NotTrusted', nativeStatus: 0, timestamped: false,
    thumbprint: 'A'.repeat(40), certificateSha256: signing.certificateSha256,
    productName: identity.name, productVersion: expected.version, releaseIdentity: xinZhiWindowsReleaseStamp(identity, expected.version) }
}

it('requires actual native success with the complete certificate and signed release declaration', () => {
  expect(() => { assertXinZhiWindowsUpdateIdentity(signed(), expected, signing) }).not.toThrow()
})

it.each([
  { status: 'NotTrusted' }, { nativeStatus: 0x80096010 }, { certificateSha256: 'b'.repeat(64) },
  { productName: 'Another Product' }, { productVersion: '0.1.0-beta.8' },
  { releaseIdentity: xinZhiWindowsReleaseStamp({ ...identity, appId: 'com.example.another' }, expected.version) },
  { releaseIdentity: xinZhiWindowsReleaseStamp(xinZhiReleaseIdentity('prod')!, '0.1.0') },
  { releaseIdentity: signed().releaseIdentity!.replace('win32;x64', 'darwin;arm64') },
  { releaseIdentity: signed().releaseIdentity!.replace('win32;x64', 'win32;arm64') },
  { releaseIdentity: '' },
])('rejects validly signed but wrong or invalid targets %j', (change) => {
  expect(() => { assertXinZhiWindowsUpdateIdentity({ ...signed(), ...change }, expected, signing) }).toThrow()
})

function updater() {
  return Object.assign(new EventEmitter(), { autoInstallOnAppQuit: true, installerPath: 'installer.exe',
    verifyUpdateCodeSignature: vi.fn(async (_publishers: string[], _path: string): Promise<string | null> => null),
    downloadUpdate: vi.fn(async () => ['installer.exe']), quitAndInstall: vi.fn() })
}

it('uses the public setter and validates cached download completion before install', async () => {
  const native = updater()
  const install = native.quitAndInstall
  const verify = vi.fn(async () => 'exact-digest')
  const verifySync = vi.fn(() => 'exact-digest')
  installXinZhiWindowsUpdateVerifier(native, identity, signing, verify, verifySync)
  expect(native.autoInstallOnAppQuit).toBe(false)
  native.emit('update-available', { version: expected.version })
  expect(await native.verifyUpdateCodeSignature(['fixed publisher'], 'temp.exe')).toBeNull()
  await native.downloadUpdate()
  expect(verify).toHaveBeenCalledWith('installer.exe', expected, signing)
  native.quitAndInstall()
  expect(verifySync).toHaveBeenCalledWith('installer.exe', expected, signing)
  expect(install).toHaveBeenCalledOnce()
})

it('does not resolve readiness while the cached installer still needs verification', async () => {
  const native = updater()
  let finish!: (digest: string) => void
  const pending = new Promise<string>((resolve) => { finish = resolve })
  installXinZhiWindowsUpdateVerifier(native, identity, signing, () => pending, () => 'exact-digest')
  native.emit('update-available', { version: expected.version })
  let completed = false
  const download = native.downloadUpdate().then(() => { completed = true })
  await Promise.resolve()
  expect(completed).toBe(false)
  expect(() => { native.quitAndInstall() }).toThrow('unavailable or changed')
  finish('exact-digest')
  await download
  expect(completed).toBe(true)
})

it('blocks cached target failures, replacement bytes and a changed installer path', async () => {
  const native = updater()
  const install = native.quitAndInstall
  const verify = vi.fn(async () => 'exact-digest')
  installXinZhiWindowsUpdateVerifier(native, identity, signing, verify, () => 'replacement-digest')
  native.emit('update-available', { version: expected.version })
  await native.downloadUpdate()
  expect(() => { native.quitAndInstall() }).toThrow()
  native.installerPath = 'another.exe'
  expect(() => { native.quitAndInstall() }).toThrow()
  verify.mockRejectedValueOnce(new Error('wrong signed target'))
  await expect(native.downloadUpdate()).rejects.toThrow('wrong signed target')
  expect(() => { native.quitAndInstall() }).toThrow()
  expect(install).not.toHaveBeenCalled()
})

it('rejects missing publisher names and does not reuse readiness across processes', async () => {
  const native = updater()
  const verify = vi.fn(async () => 'exact-digest')
  installXinZhiWindowsUpdateVerifier(native, identity, signing, verify, () => 'exact-digest')
  expect(await native.verifyUpdateCodeSignature([], 'temp.exe')).toContain('missing')
  expect(verify).not.toHaveBeenCalled()
  expect(() => { native.quitAndInstall() }).toThrow()
  await expect(native.downloadUpdate()).rejects.toThrow('invalid Windows release identity')
})
