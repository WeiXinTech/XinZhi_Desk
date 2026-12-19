/** Independently installed XinZhi release channel. */
export type XinZhiReleaseChannel = 'local' | 'beta' | 'prod'
/** Build and presentation identifiers; none select a user-data directory. */
export interface XinZhiReleaseIdentity {
  readonly edition: XinZhiReleaseChannel
  readonly name: string
  readonly executable: string
  readonly appId: string
  readonly channel: 'nightly' | 'stable'
  readonly packageName: string
  readonly downloadPrefix: string
}
/** Resolve an edition, or preserve existing candidates when omitted. */
export function xinZhiReleaseIdentity(edition: string | undefined): XinZhiReleaseIdentity | undefined
