/** Bind Windows NSIS downloads and installation to the user's confirmed signed release. */
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, openSync, readSync } from 'node:fs'
import { valid } from 'semver'
import { inspectWindowsFixedSignatures, inspectWindowsFixedSignatureSync } from '../../apps/desktop/scripts/windows-fixed-signature.mjs'

/** The thin NSIS include places this target in the installer's signed VERSIONINFO Comments. */
export function xinZhiWindowsReleaseStamp(identity, version, arch = 'x64') {
  if (valid(version) !== version || !['beta', 'prod'].includes(identity.edition) || arch !== 'x64') throw new Error('XinZhi update: invalid Windows release identity')
  return ['XinzhiRelease/v1', identity.appId, identity.packageName, identity.edition, identity.channel, 'win32', arch, version].join(';')
}

/** Compare the native-verified PE's protected product, complete version and target declaration. */
export function assertXinZhiWindowsUpdateIdentity(actual, expected, signing) {
  if (actual.status !== 'Valid' || actual.nativeStatus !== 0 || actual.certificateSha256 !== signing.certificateSha256
    || actual.productName !== expected.name || actual.productVersion !== expected.version
    || actual.releaseIdentity !== xinZhiWindowsReleaseStamp(expected, expected.version, expected.arch)) {
    throw new Error('XinZhi update: signed Windows installer does not match the fixed certificate, confirmed version, product, channel or architecture')
  }
}

async function digest(path) {
  const hash = createHash('sha512')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('base64')
}

function digestSync(path) {
  const file = openSync(path, 'r')
  const hash = createHash('sha512')
  const buffer = Buffer.alloc(4 * 1024 ** 2)
  try {
    for (;;) {
      const count = readSync(file, buffer, 0, buffer.length, null)
      if (count === 0) return hash.digest('base64')
      hash.update(buffer.subarray(0, count))
    }
  } finally { closeSync(file) }
}

/** Verify actual content and target before download readiness, including a reused native cache. */
export async function verifyXinZhiWindowsUpdate(path, expected, signing) {
  const before = await digest(path)
  const [actual] = await inspectWindowsFixedSignatures([path], signing)
  assertXinZhiWindowsUpdateIdentity(actual, expected, signing)
  if (await digest(path) !== before) throw new Error('XinZhi update: Windows installer changed during verification')
  return before
}

/** Reverify the actual cached bytes immediately before native quitAndInstall. */
export function verifyXinZhiWindowsUpdateSync(path, expected, signing) {
  const before = digestSync(path)
  assertXinZhiWindowsUpdateIdentity(inspectWindowsFixedSignatureSync(path, signing), expected, signing)
  if (digestSync(path) !== before) throw new Error('XinZhi update: Windows installer changed before installation')
  return before
}

/** Keep the pinned updater and coordinator; public method completion gates readiness and install. */
export function installXinZhiWindowsUpdateVerifier(updater, identity, signing,
  verify = verifyXinZhiWindowsUpdate, verifySync = verifyXinZhiWindowsUpdateSync) {
  if (typeof updater.verifyUpdateCodeSignature !== 'function' || typeof updater.downloadUpdate !== 'function'
    || typeof updater.quitAndInstall !== 'function') throw new Error('XinZhi update: the pinned NSIS updater interfaces are unavailable')
  let candidate
  let ready
  updater.autoInstallOnAppQuit = false
  updater.on('update-available', info => { candidate = info.version })
  const expected = version => ({ ...identity, arch: 'x64', version })
  updater.verifyUpdateCodeSignature = async (publishers, path) => {
    if (!Array.isArray(publishers) || publishers.length === 0 || publishers.some(name => typeof name !== 'string' || !name.trim())) {
      return 'XinZhi update: installed publisher identity is missing'
    }
    try { await verify(path, expected(candidate), signing); return null }
    catch (error) { return error instanceof Error ? error.message : 'XinZhi update: Windows signature verification failed' }
  }
  const download = updater.downloadUpdate
  updater.downloadUpdate = async function (...args) {
    const version = candidate
    xinZhiWindowsReleaseStamp(identity, version)
    ready = undefined
    const files = await download.apply(this, args)
    if (!Array.isArray(files) || files.length !== 1 || typeof files[0] !== 'string') throw new Error('XinZhi update: expected one complete NSIS installer')
    const sha512 = await verify(files[0], expected(version), signing)
    ready = { path: files[0], version, sha512 }
    return files
  }
  const install = updater.quitAndInstall
  updater.quitAndInstall = function (...args) {
    if (ready === undefined || this.installerPath !== ready.path || candidate !== ready.version
      || verifySync(ready.path, expected(ready.version), signing) !== ready.sha512) {
      throw new Error('XinZhi update: verified Windows installer is unavailable or changed')
    }
    return install.apply(this, args)
  }
}
