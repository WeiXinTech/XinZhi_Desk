import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it, onTestFinished, vi } from 'vitest'
import {
  assertXinZhiMacUpdateIdentity, installXinZhiMacUpdateVerifier,
} from '../../../aig/desktop/mac-update-identity.mjs'
import { xinZhiReleaseIdentity } from '../../../aig/desktop/release-identity.mjs'
import { createPackagingRun } from '../scripts/packaging-run.mjs'

const identity = xinZhiReleaseIdentity('beta')!
const expected = { ...identity, version: '0.1.0-beta.3', arch: 'arm64' }
function payload() {
  return { info: { CFBundleIdentifier: identity.appId, CFBundleExecutable: identity.executable,
    CFBundleShortVersionString: expected.version },
  manifest: { version: expected.version, name: identity.packageName, dshDesktopAppId: identity.appId,
    xinzhiReleaseChannel: 'beta', dshDesktopUpdateChannel: 'nightly', xinzhiSigningMode: 'self-signed' },
  runtime: { schemaVersion: 1, platform: 'darwin', arch: 'arm64' }, architectures: ['arm64'] }
}

it('accepts a matching signed-bundle identity', () => {
  expect(() => { assertXinZhiMacUpdateIdentity(payload(), expected) }).not.toThrow()
})

// Mac arm64 is the supported self-signed target. The existing supervisor owns the complete tool process group.
it.skipIf(process.platform !== 'darwin' || process.arch !== 'arm64')('verifies a signed archive with native Mac tools', async () => {
  const root = await mkdtemp(join(tmpdir(), 'xinzhi-native-requirement-'))
  let operation: Promise<void> = Promise.resolve()
  onTestFinished(async () => {
    await operation.catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  const supervisor = createPackagingRun(join(root, 'supervision'), { target: 'mac-arm64-synthetic-signature' })
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/KEY|SECRET|TOKEN|PASSWORD|APPLE_ID|^NODE_OPTIONS$|^NODE_PATH$/iu.test(name)))
  operation = supervisor.run('native-signature-regression', process.execPath,
    [fileURLToPath(new URL('./fixtures/xinzhi-mac-update-identity.mjs', import.meta.url)), root],
    { cwd: root, env: { ...environment, TMPDIR: root }, timeoutMs: 60_000 })
  try { await operation; supervisor.finish(true) }
  catch (error) { supervisor.finish(false); throw error }
  // The supervisor's whole-group deadline precedes Vitest and awaits close before fixture removal.
}, 90_000)

it.each([
  ['old signed bundle', (value: ReturnType<typeof payload>) => { value.info.CFBundleShortVersionString = '0.1.0-beta.2'; value.manifest.version = '0.1.0-beta.2' }],
  ['different product', (value: ReturnType<typeof payload>) => { value.info.CFBundleIdentifier = 'com.other.app' }],
  ['different package', (value: ReturnType<typeof payload>) => { value.manifest.name = 'other-product' }],
  ['different edition', (value: ReturnType<typeof payload>) => { value.manifest.xinzhiReleaseChannel = 'prod' }],
  ['different channel', (value: ReturnType<typeof payload>) => { value.manifest.dshDesktopUpdateChannel = 'latest' }],
  ['manual payload', (value: ReturnType<typeof payload>) => { value.manifest.xinzhiSigningMode = 'ad-hoc' }],
  ['different runtime platform', (value: ReturnType<typeof payload>) => { value.runtime.platform = 'win32' }],
  ['different runtime architecture', (value: ReturnType<typeof payload>) => { value.runtime.arch = 'x64' }],
  ['different executable architecture', (value: ReturnType<typeof payload>) => { value.architectures = ['x86_64'] }],
])('rejects %s even when supplied by an otherwise valid signer', (_name, change) => {
  const actual = payload(); change(actual)
  expect(() => { assertXinZhiMacUpdateIdentity(actual, expected) }).toThrow('confirmed version, product, channel or architecture')
})

it('separates local test packages from publicly distributable packages', () => {
  const actual = { ...payload(), manifest: { ...payload().manifest, dshDesktopLocalTest: true } }
  expect(() => { assertXinZhiMacUpdateIdentity(actual, expected) }).toThrow('confirmed version')
  expect(() => { assertXinZhiMacUpdateIdentity(actual, { ...expected, localTest: true }) }).not.toThrow()
})

it('waits for verification before native preparation and keeps the updater receiver', async () => {
  const appPath = resolve('/Applications/XinzhiBeta.app')
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const verify = vi.fn(async () => gate)
  const prepare = vi.fn(function (this: unknown, _file: object, _event: object) { return this })
  const updater = { updateDownloaded: prepare }
  installXinZhiMacUpdateVerifier(updater, identity, appPath, verify)
  const event = { version: expected.version, downloadedFile: '/cache/release.zip' }
  const operation = updater.updateDownloaded({}, event)
  expect(verify).toHaveBeenCalledWith(event.downloadedFile, { ...identity, version: event.version, arch: process.arch }, appPath)
  expect(prepare).not.toHaveBeenCalled()
  release()
  expect(await operation).toBe(updater)
  expect(prepare).toHaveBeenCalledWith({}, event)
})

it('rejects verification failure before native preparation and refuses an incompatible updater', async () => {
  const prepare = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {})
  const updater = { updateDownloaded: prepare }
  installXinZhiMacUpdateVerifier(updater, identity, '/Applications/XinzhiBeta.app', async () => { throw Error('wrong signed target') })
  await expect(updater.updateDownloaded({}, { version: expected.version, downloadedFile: '/cache/old.zip' })).rejects.toThrow('wrong signed target')
  expect(prepare).not.toHaveBeenCalled()
  expect(() => { installXinZhiMacUpdateVerifier({}, identity, '/Applications/XinzhiBeta.app') }).toThrow('pinned Mac updater')
})
