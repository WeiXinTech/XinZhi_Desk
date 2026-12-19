/** Sign runtime code and verify that packaged macOS artifacts carry the company release identity. */

import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { resolveMacOSSigningEnvironment } from './desktop-release-environment.mjs'
import { loadDesktopPackageEnvironment } from './desktop-package-environment.mjs'

/**
 * Reject signature metadata that does not name the company release authority and team.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function assertMacOSSignatureDetails(details, expected) {
  const fields = new Set(details.split(/\r?\n/u).map(line => line.trim()))
  const expectedAuthority = `Authority=${expected.mode === 'self-signed' ? '' : 'Developer ID Application: '}${expected.signingIdentity}`
  const expectedTeam = `TeamIdentifier=${expected.mode === 'self-signed' ? 'not set' : expected.teamId}`
  const missing = [expectedAuthority, expectedTeam].filter(field => !fields.has(field))
  if (missing.length > 0) {
    throw new Error(`desktop macOS signing: signature does not match the release identity; missing ${missing.join(', ')}`)
  }
}

/**
 * Require the signature properties Apple validates for executable runtime content.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function assertMacOSRuntimeSignatureDetails(details, expected) {
  assertMacOSSignatureDetails(details, expected)
  const fields = details.split(/\r?\n/u).map(line => line.trim())
  if (expected.mode !== 'self-signed' && !fields.some(line => /^Timestamp=.+/u.test(line))) {
    throw new Error('desktop macOS signing: runtime signature has no secure timestamp')
  }
  if (!fields.some(line => /\bflags=0x[0-9a-f]+\(runtime\)(?:\s|$)/iu.test(line))) {
    throw new Error('desktop macOS signing: runtime signature does not enable hardened runtime')
  }
}

/**
 * Execute one Apple release tool and return its diagnostic streams.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {string} Combined stdout and stderr.
 */
function runAppleCommand(command, args, label) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.error !== undefined) {
    throw new Error(`desktop macOS signing: could not execute ${label}: ${result.error.message}`)
  }
  if (result.signal !== null) {
    throw new Error(`desktop macOS signing: ${label} was terminated by ${result.signal}`)
  }
  if (result.status !== 0) {
    const diagnostic = `${result.stdout}${result.stderr}`.trim()
    throw new Error(`desktop macOS signing: ${label} exited with ${String(result.status)}${diagnostic === '' ? '' : `: ${diagnostic}`}`)
  }
  return `${result.stdout}${result.stderr}`
}

/**
 * Execute one Apple release tool without blocking other independent runtime signers.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {Promise<string>} Combined stdout and stderr after process exit.
 */
function runAppleCommandAsync(command, args, label) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let spawnError
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', error => { spawnError = error })
    child.once('close', (code, signal) => {
      if (spawnError !== undefined) {
        reject(new Error(`desktop macOS signing: could not execute ${label}: ${spawnError.message}`))
        return
      }
      if (signal !== null) {
        reject(new Error(`desktop macOS signing: ${label} was terminated by ${signal}`))
        return
      }
      if (code !== 0) {
        const diagnostic = `${stdout}${stderr}`.trim()
        reject(new Error(`desktop macOS signing: ${label} exited with ${String(code)}${diagnostic === '' ? '' : `: ${diagnostic}`}`))
        return
      }
      resolvePromise(`${stdout}${stderr}`)
    })
  })
}

/**
 * Execute Apple's code-signing tool and return its diagnostic streams.
 * @param {readonly string[]} args - Arguments passed to `/usr/bin/codesign`.
 * @returns {string} Combined stdout and stderr.
 */
function runCodeSign(args) {
  return runAppleCommand('/usr/bin/codesign', args, 'codesign')
}

/**
 * Sign one Mach-O file using the packaging-owned CSC_KEYCHAIN; missing setup rejects before signing.
 * @param {string} path - Writable standalone Mach-O file.
 * @param {string} identifier - Stable code-signing identifier derived from the release app ID and CAS digest.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @param {string | undefined} entitlements - Optional entitlement plist for this executable.
 * @returns {Promise<void>} Resolves after codesign exits successfully.
 */
export async function signMacOSRuntimeCode(path, identifier, expected, entitlements) {
  const keychain = process.env.CSC_KEYCHAIN
  if (!keychain) throw new Error('desktop macOS signing: run through the package command to prepare the signing keychain')
  await runAppleCommandAsync('/usr/bin/codesign', [
    '--force',
    '--sign', expected.signingIdentity,
    '--keychain', keychain,
    '--identifier', identifier,
    expected.mode === 'self-signed' ? '--timestamp=none' : '--timestamp',
    '--options', 'runtime',
    ...(entitlements === undefined ? [] : ['--entitlements', entitlements]),
    path,
  ], 'codesign')
}

/**
 * Verify one Mach-O file embedded in the runtime tree.
 * @param {string} path - Mach-O file to inspect.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSRuntimeCode(path, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', path])
  const details = runCodeSign(['--display', '--verbose=4', path])
  assertMacOSRuntimeSignatureDetails(details, expected)
  verifyMacOSSigningCertificate(path, expected)
}

/**
 * Verify the full application signature and its release owner.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSSignature(appPath, expected) {
  runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
  const details = runCodeSign(['--display', '--verbose=4', appPath])
  assertMacOSSignatureDetails(details, expected)
  verifyMacOSSigningCertificate(appPath, expected)
}

/**
 * Bind a self-signed artifact to the full leaf certificate, independently of its display name.
 * @param {string} path Signed code or disk image.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected Public identity.
 * @returns {void}
 */
export function verifyMacOSSigningCertificate(path, expected) {
  if (expected.mode !== 'self-signed') return
  const directory = mkdtempSync(join(tmpdir(), 'dsh-signing-certificate-'))
  try {
    const prefix = join(directory, 'certificate')
    runCodeSign(['--display', `--extract-certificates=${prefix}`, path])
    const certificate = new X509Certificate(readFileSync(`${prefix}0`))
    if (certificate.fingerprint256.replaceAll(':', '').toLowerCase() !== expected.certificateSha256
      || certificate.issuer !== certificate.subject || !certificate.verify(certificate.publicKey)
      || !certificate.keyUsage?.includes('1.3.6.1.5.5.7.3.3')
      || Date.now() < Date.parse(certificate.validFrom) || Date.now() > Date.parse(certificate.validTo)) {
      throw new Error('desktop macOS signing: artifact does not carry the fixed, currently valid self-signed code-signing certificate')
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
}

/**
 * Use the builder's per-file signing options with a pinned non-Apple identity.
 * The builder's '-' selector only reaches its public custom-sign hook; this hook never signs ad-hoc.
 * @param {{ app: string }} options Builder-owned signing options, including entitlements and file walk.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected Public identity.
 * @param {NodeJS.ProcessEnv} environment Packaging-owned keychain and verified probe.
 * @returns {Promise<void>} Resolves after signing and independent certificate verification.
 */
export async function signMacOSSelfSignedApplication(options, expected, environment) {
  if (expected.mode !== 'self-signed' || !environment.CSC_KEYCHAIN || !environment.DSH_DESKTOP_MACOS_SIGNING_PROBE) {
    throw new Error('desktop macOS signing: self-signed application requires the packaging-owned keychain and probe')
  }
  verifyMacOSSigningCertificate(environment.DSH_DESKTOP_MACOS_SIGNING_PROBE, expected)
  const require = createRequire(import.meta.url)
  const builderRequire = createRequire(require.resolve('app-builder-lib/package.json'))
  const { signAsync } = builderRequire('@electron/osx-sign')
  await signAsync({ ...options, identity: expected.signingIdentity, identityValidation: false,
    keychain: environment.CSC_KEYCHAIN, preAutoEntitlements: false, strictVerify: true, gatekeeperAssess: false })
  verifyMacOSSignature(options.app, expected)
}

/**
 * Sign the final self-signed disk image before the existing verification hook.
 * @param {string} path Completed disk image.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected Public identity.
 * @param {NodeJS.ProcessEnv} environment Packaging-owned keychain.
 * @returns {void}
 */
export function signMacOSSelfSignedDiskImage(path, expected, environment) {
  if (expected.mode !== 'self-signed' || !environment.CSC_KEYCHAIN) throw new Error('desktop macOS signing: owned keychain required')
  runCodeSign(['--force', '--sign', expected.signingIdentity, '--keychain', environment.CSC_KEYCHAIN, '--timestamp=none', path])
  verifyMacOSDiskImageSignature(path, expected)
}

/**
 * Verify an independently distributed application's signature, ticket, and Gatekeeper acceptance.
 * @param {string} appPath - Path to the stapled `.app` directory.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSNotarizedApplication(appPath, expected) {
  if (expected.mode === 'self-signed') {
    // XinZhi keeps the upstream CUA helper's official notarized signature; it is the one nested app
    // that is not re-signed with the company self-signed certificate.
    runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
    const details = runCodeSign(['--display', '--verbose=4', appPath])
    const fields = new Set(details.split(/\r?\n/u).map(line => line.trim()))
    if (!fields.has('Authority=Developer ID Application: Hangzhou DeepSeek Artificial Intelligence Co., Ltd (NAN929V4UM)')
      || !fields.has('TeamIdentifier=NAN929V4UM')) {
      throw new Error('desktop macOS signing: self-signed build helper is not the official notarized DeepSeek Computer Use helper')
    }
  } else {
    verifyMacOSSignature(appPath, expected)
  }
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', appPath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=4', appPath], 'spctl')
}

/**
 * Verify the release identity, stapled ticket, and Gatekeeper acceptance of one disk image.
 * @param {string} diskImagePath - Path to the packaged `.dmg` file.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSDiskImage(diskImagePath, expected) {
  verifyMacOSDiskImageSignature(diskImagePath, expected)
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', diskImagePath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'install', '--verbose=4', diskImagePath], 'spctl')
}

/**
 * Verify the macOS application produced by electron-builder's signing phase.
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { appInfo: { productFilename: string } } }} context - electron-builder hook context.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSSignatureAfterSign(context, expected) {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = resolve(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  verifyMacOSSignature(appPath, expected)
  process.stdout.write(`desktop macOS signing: verified ${expected.mode === 'self-signed' ? 'self-signed certificate' : 'Developer ID Application'}: ${expected.signingIdentity}\n`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const cliArgs = process.argv[2] === '--' ? process.argv.slice(3) : process.argv.slice(2)
  const appPath = cliArgs[0]
  if (appPath === undefined || cliArgs.length !== 1) {
    throw new Error('usage: node scripts/verify-macos-signature.mjs <path-to-app>')
  }
  const expected = resolveMacOSSigningEnvironment(loadDesktopPackageEnvironment('darwin'))
  verifyMacOSSignature(resolve(appPath), expected)
  process.stdout.write(`desktop macOS signing: verified ${expected.mode === 'self-signed' ? 'self-signed certificate' : 'Developer ID Application'}: ${expected.signingIdentity}\n`)
}

/**
 * Verify a disk image's code signature and Developer ID without requiring a notarization ticket.
 * @param {string} diskImagePath Path to the packaged `.dmg` file.
 * @param {import('./desktop-release-environment.mjs').MacOSSigningEnvironment} expected Public signing identity.
 * @returns {void}
 */
export function verifyMacOSDiskImageSignature(diskImagePath, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', diskImagePath])
  const details = runCodeSign(['--display', '--verbose=4', diskImagePath])
  assertMacOSSignatureDetails(details, expected)
  verifyMacOSSigningCertificate(diskImagePath, expected)
}
