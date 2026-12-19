export interface XinZhiMacUpdateIdentity {
  readonly appId: string
  readonly executable: string
  readonly packageName: string
  readonly edition: string
  readonly channel: string
  readonly version: string
  readonly arch: string
  readonly localTest?: boolean
}

/** Values read from the verified candidate application. */
export interface XinZhiMacUpdatePayload {
  readonly info: Readonly<Record<string, unknown>>
  readonly manifest: Readonly<Record<string, unknown>>
  readonly runtime: Readonly<Record<string, unknown>>
  readonly architectures: readonly string[]
}

export function assertXinZhiMacUpdateIdentity(actual: XinZhiMacUpdatePayload, expected: XinZhiMacUpdateIdentity): void
export function verifyXinZhiMacUpdate(path: string, expected: XinZhiMacUpdateIdentity, currentApp: string): Promise<void>
export function installXinZhiMacUpdateVerifier(updater: object, identity: Omit<XinZhiMacUpdateIdentity, 'version' | 'arch'>,
  currentApp: string, verify?: typeof verifyXinZhiMacUpdate): void
