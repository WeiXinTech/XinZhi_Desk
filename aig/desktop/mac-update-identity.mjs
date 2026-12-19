/** Bind the signed Mac payload to the release the user confirmed before Squirrel preparation. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import nodeFs from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
// Traverse and remove physical bundles, while keeping ASAR-aware reads only for signed metadata.
// Electron's patched fs treats *.asar files as directories and cannot remove the resulting tree.
const physicalFs = process.versions.electron === undefined ? nodeFs : createRequire(import.meta.url)('original-fs')
const { createReadStream } = physicalFs
const { lstat, mkdtemp, readdir, realpath, rm } = physicalFs.promises

async function apple(command, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/KEY|SECRET|TOKEN|PASSWORD|^NODE_OPTIONS$|^NODE_PATH$/iu.test(name)))
  try { return await execute(command, args, { env, timeout: 120_000, maxBuffer: 32 * 1024 ** 2, encoding: 'utf8' }) }
  catch { throw new Error('XinZhi update: package inspection failed') }
}

async function digest(path) {
  const hash = createHash('sha512')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('base64')
}

function contained(root, path) {
  const child = relative(root, path)
  return child !== '..' && !child.startsWith('../') && !child.startsWith('/')
}

async function verifyLinks(root, directory = root) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isSymbolicLink()) {
      if (!contained(root, await realpath(path))) throw new Error('XinZhi update: package link escapes the application')
    } else if (entry.isDirectory()) await verifyLinks(root, path)
  }
}

/** Check values read from the signed bundle, never values supplied only by a feed. */
export function assertXinZhiMacUpdateIdentity(actual, expected) {
  if (actual.info.CFBundleIdentifier !== expected.appId || actual.info.CFBundleExecutable !== expected.executable
    || actual.info.CFBundleShortVersionString !== expected.version
    || actual.manifest.version !== expected.version || actual.manifest.name !== expected.packageName
    || actual.manifest.dshDesktopAppId !== expected.appId || actual.manifest.xinzhiReleaseChannel !== expected.edition
    || actual.manifest.dshDesktopUpdateChannel !== expected.channel || actual.manifest.xinzhiSigningMode !== 'self-signed'
    || (actual.manifest.dshDesktopLocalTest === true) !== (expected.localTest === true)
    || actual.runtime.schemaVersion !== 1 || actual.runtime.platform !== 'darwin' || actual.runtime.arch !== expected.arch
    || actual.architectures.length !== 1 || actual.architectures[0] !== expected.arch) {
    throw new Error('XinZhi update: signed package does not match the confirmed version, product, channel or architecture')
  }
}

/** Inspect the complete archive in an owned directory; preserve normal platform signature verification. */
export async function verifyXinZhiMacUpdate(path, expected, currentApp) {
  const before = await digest(path)
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'xinzhi-update-')))
  try {
    const appName = `${expected.executable}.app`
    const listing = (await apple('/usr/bin/tar', ['-tf', path])).stdout.trim().split('\n')
    if (!listing.length || listing.length > 200_000 || listing.some(entry => /[\\\x00-\x1f\x7f]/u.test(entry)
      || entry.split('/').some(part => part === '..') || !(entry === appName || entry.startsWith(`${appName}/`)))) {
      throw new Error('XinZhi update: invalid archive layout')
    }
    // bsdtar's default path/symlink protections remain enabled; never pass -P or -U.
    await apple('/usr/bin/tar', ['-xf', path, '-C', directory, '--no-same-owner', '--safe-writes'])
    const candidate = join(directory, appName)
    if (!(await lstat(candidate)).isDirectory()) throw new Error('XinZhi update: application bundle is missing')
    await verifyLinks(candidate)
    const signed = await apple('/usr/bin/codesign', ['--display', '-r-', currentApp])
    const requirement = `${signed.stdout}\n${signed.stderr}`.match(/^designated => (.+)$/mu)?.[1]
    if (!requirement) throw new Error('XinZhi update: installed signing identity is unavailable')
    await apple('/usr/bin/codesign', ['--verify', '--deep', '--strict', '-R', `=${requirement}`, candidate])
    const info = JSON.parse((await apple('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(candidate, 'Contents/Info.plist')])).stdout)
    const archive = join(candidate, 'Contents/Resources/app.asar')
    const manifest = JSON.parse(await readFile(join(archive, 'package.json'), 'utf8'))
    const runtime = JSON.parse(await readFile(join(archive, 'dsh/desktop-runtime.json'), 'utf8'))
    const architectures = (await apple('/usr/bin/lipo', ['-archs', join(candidate, 'Contents/MacOS', expected.executable)])).stdout.trim().split(/\s+/u)
    assertXinZhiMacUpdateIdentity({ info, manifest, runtime, architectures }, expected)
    if (await digest(path) !== before) throw new Error('XinZhi update: archive changed during verification')
  } finally { await rm(directory, { recursive: true, force: true }) }
}

/** The pinned electron-updater runs this method for full, differential and cached ZIP downloads. */
export function installXinZhiMacUpdateVerifier(updater, identity, currentApp, verify = verifyXinZhiMacUpdate) {
  if (typeof updater.updateDownloaded !== 'function') throw new Error('XinZhi update: the pinned Mac updater preparation hook is unavailable')
  const prepare = updater.updateDownloaded
  updater.updateDownloaded = async function (file, event) {
    await verify(event.downloadedFile, { ...identity, arch: process.arch, version: event.version }, resolve(currentApp))
    return prepare.call(this, file, event)
  }
}
