/** Verify Windows PE signatures against one application-local, complete self-signed certificate. */
import { execFile, execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

/** Resolve public fixed identity; default signing remains owned by the hardware signer. */
export function resolveWindowsFixedIdentity(environment) {
  const mode = environment.DSH_DESKTOP_WINDOWS_SIGNING_MODE
  if (mode !== undefined && !['token', 'self-signed'].includes(mode)) throw new Error('Windows signing: unsupported signing mode')
  if (mode !== 'self-signed') {
    if (environment.DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256 !== undefined || environment.DSH_DESKTOP_WINDOWS_PFX_FILE !== undefined
      || environment.DSH_DESKTOP_WINDOWS_PFX_PASSWORD_FILE !== undefined) throw new Error('Windows signing: fixed-certificate inputs require explicit self-signed mode')
    return undefined
  }
  const certificateSha256 = environment.DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256
  if (!/^[a-f0-9]{64}$/u.test(certificateSha256 ?? '') || environment.DSH_DESKTOP_WINDOWS_TOKEN_PIN !== undefined
    || environment.DSH_DESKTOP_WINDOWS_KEY_CONTAINER !== undefined) throw new Error('Windows signing: self-signed mode requires one fixed SHA-256 identity and no hardware-token inputs')
  const certificate = new X509Certificate(readFileSync(environment.DSH_DESKTOP_WINDOWS_CER_FILE))
  if (certificate.ca || !certificate.keyUsage?.includes('1.3.6.1.5.5.7.3.3') || certificate.subject !== certificate.issuer || !certificate.verify(certificate.publicKey)
    || certificate.fingerprint256.replaceAll(':', '').toLowerCase() !== certificateSha256
    || Date.now() < Date.parse(certificate.validFrom) || Date.now() > Date.parse(certificate.validTo)) {
    throw new Error('Windows signing: fixed certificate must be a currently valid, self-signed Code Signing leaf matching SHA-256')
  }
  return { mode: 'self-signed', certificateSha256, timestamp: 'none', validity: 'current-time', certificateDer: certificate.raw.toString('base64') }
}

function invocation(files, identity) {
  const certificate = new X509Certificate(Buffer.from(identity.certificateDer, 'base64'))
  if (certificate.fingerprint256.replaceAll(':', '').toLowerCase() !== identity.certificateSha256) throw new Error('Windows signature: public certificate differs from the fixed identity')
  const script = readFileSync(new URL('./windows-fixed-signature.ps1', import.meta.url), 'utf8')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  if (encoded.length > 28_000) throw new Error('Windows signature: inspection command exceeds the Windows command-line limit')
  return { executable: join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    options: { env: { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/KEY|SECRET|TOKEN|PASSWORD|^NODE_OPTIONS$|^NODE_PATH$|^DSH_DESKTOP_WINDOWS_/iu.test(name))),
      DSH_FIXED_SIGNATURE_CERTIFICATE: identity.certificateDer, DSH_FIXED_SIGNATURE_SHA256: identity.certificateSha256, DSH_FIXED_SIGNATURE_FILES: JSON.stringify(files) },
    windowsHide: true, timeout: 120_000, maxBuffer: 1024 * 1024, encoding: 'utf8' } }
}

function parseRows(stdout, stderr, files) {
  const rows = stdout.trim().split(/\r?\n/u).map(row => JSON.parse(row))
  if (stderr || rows.length !== files.length || rows.some((row, index) => row.path !== files[index] || typeof row.status !== 'string'
    || typeof row.systemStatus !== 'string' || typeof row.timestamped !== 'boolean'
    || !(row.thumbprint === null || /^[A-F\d]{40}$/iu.test(row.thumbprint))
    || !(row.certificateSha256 === null || /^[a-f\d]{64}$/u.test(row.certificateSha256))
    || !(row.nativeStatus === null || Number.isSafeInteger(row.nativeStatus) && row.nativeStatus >= 0)
    || [row.productName, row.productVersion, row.releaseIdentity].some(value => value !== null && typeof value !== 'string'))) throw new Error('Windows signature: incomplete or invalid inspection result')
  return rows
}

/** Inspect a bounded file batch without reading a private key or changing system trust. */
export async function inspectWindowsFixedSignatures(files, identity) {
  if (files.length === 0) return []
  const call = invocation(files, identity)
  let result
  try { result = await promisify(execFile)(call.executable, call.args, call.options) }
  catch { throw new Error('Windows signature: native inspection failed; installation remains blocked') }
  const { stdout, stderr } = result
  return parseRows(stdout, stderr, files)
}

/** Recheck the actual installer synchronously immediately before the native installation handoff. */
export function inspectWindowsFixedSignatureSync(path, identity) {
  const call = invocation([path], identity)
  let result
  try { result = execFileSync(call.executable, call.args, call.options) }
  catch { throw new Error('Windows signature: native inspection failed before installation') }
  return parseRows(result, '', [path])[0]
}
