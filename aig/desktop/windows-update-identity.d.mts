import type { WindowsFixedIdentity, WindowsFixedSignature } from '../../apps/desktop/scripts/windows-fixed-signature.mjs'
import type { XinZhiReleaseIdentity } from './release-identity.mjs'

/** Signed target declaration consumed by the actual NSIS installer verifier. */
export function xinZhiWindowsReleaseStamp(identity: XinZhiReleaseIdentity, version: string, arch?: string): string
/** Expected target from the installed identity and the confirmed update version. */
export interface XinZhiWindowsUpdateTarget extends XinZhiReleaseIdentity { version: string; arch: string }
/** Reject invalid signature, certificate, product, version, installation identity, platform or channel. */
export function assertXinZhiWindowsUpdateIdentity(actual: WindowsFixedSignature, expected: XinZhiWindowsUpdateTarget, signing: WindowsFixedIdentity): void
/** Return SHA-512 after full native signature and signed-target verification with stable bytes. */
export function verifyXinZhiWindowsUpdate(path: string, expected: XinZhiWindowsUpdateTarget, signing: WindowsFixedIdentity): Promise<string>
/** Repeat native verification and return SHA-512 immediately before installation. */
export function verifyXinZhiWindowsUpdateSync(path: string, expected: XinZhiWindowsUpdateTarget, signing: WindowsFixedIdentity): string
/** Public updater interfaces used by the thin Windows entry; the existing coordinator owns UI state. */
export interface XinZhiNsisUpdater {
  autoInstallOnAppQuit: boolean
  installerPath: string | null
  verifyUpdateCodeSignature: (publishers: string[], path: string) => Promise<string | null>
  on(event: 'update-available', listener: (info: { version: string }) => void): unknown
  downloadUpdate(...args: unknown[]): Promise<string[]>
  quitAndInstall(...args: unknown[]): unknown
}
/** Gate full and cached download completion and the synchronous native install handoff. */
export function installXinZhiWindowsUpdateVerifier(updater: XinZhiNsisUpdater, identity: XinZhiReleaseIdentity, signing: WindowsFixedIdentity,
  verify?: typeof verifyXinZhiWindowsUpdate, verifySync?: typeof verifyXinZhiWindowsUpdateSync): void
