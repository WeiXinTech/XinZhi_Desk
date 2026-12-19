import { execFile } from 'node:child_process'
import { globSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { X509Certificate } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it, onTestFinished } from 'vitest'
import { inspectWindowsFixedSignatures, resolveWindowsFixedIdentity } from '../scripts/windows-fixed-signature.mjs'
import { assertXinZhiWindowsUpdateIdentity } from '../../../aig/desktop/windows-update-identity.mjs'
import { xinZhiReleaseIdentity } from '../../../aig/desktop/release-identity.mjs'

it.skipIf(process.platform !== 'win32')('verifies real PE content, target resources and a complete certificate without system trust', async () => {
  const root = await mkdtemp(join(tmpdir(), 'xinzhi-fixed-signature-'))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const kits = join(process.env['ProgramFiles(x86)']!, 'Windows Kits/10/bin').replaceAll('\\', '/')
  const signTool = globSync(`${kits}/*/x64/signtool.exe`).sort().at(-1)
  if (!signTool) throw new Error('Native fixed-signature regression requires Windows SDK SignTool')
  await promisify(execFile)('pwsh', ['-NoProfile', '-NonInteractive', '-File', join(import.meta.dirname, 'fixtures/windows-fixed-signature.ps1'),
    '-Directory', root, '-SignTool', signTool], { windowsHide: true, timeout: 90_000 })
  const leaf = new X509Certificate(await readFile(join(root, 'certificate.der')))
  const environment = { DSH_DESKTOP_WINDOWS_SIGNING_MODE: 'self-signed', DSH_DESKTOP_WINDOWS_CER_FILE: join(root, 'certificate.der'),
    DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256: leaf.fingerprint256.replaceAll(':', '').toLowerCase() }
  const signing = resolveWindowsFixedIdentity(environment)!
  const names = ['good', 'old', 'product', 'channel', 'arch', 'reissued', 'corrupt']
  const rows = await inspectWindowsFixedSignatures(names.map(name => join(root, `${name}.exe`)), signing)
  const expected = { ...xinZhiReleaseIdentity('beta')!, arch: 'x64', version: '0.1.0-beta.9' }
  expect(rows[0]!.nativeStatus).toBe(0)
  expect(rows[0]!.timestamped).toBe(false)
  expect(() => { assertXinZhiWindowsUpdateIdentity(rows[0]!, expected, signing) }).not.toThrow()
  for (const row of rows.slice(1)) expect(() => { assertXinZhiWindowsUpdateIdentity(row, expected, signing) }).toThrow()
  expect(rows.at(-1)!.nativeStatus).toBe(0x80096010)
  expect(rows[5]!.certificateSha256).not.toBe(signing.certificateSha256)
  expect(() => resolveWindowsFixedIdentity({ ...environment, DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256: '0'.repeat(64) })).toThrow()
  expect(() => resolveWindowsFixedIdentity({ ...environment, DSH_DESKTOP_WINDOWS_SIGNING_MODE: 'token' })).toThrow()
}, 120_000)
