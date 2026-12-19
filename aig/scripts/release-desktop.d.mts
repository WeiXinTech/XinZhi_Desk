import type { XinZhiReleaseIdentity } from '../desktop/release-identity.mjs'
/** Complete non-secret inputs for a single distribution build. */
export interface XinZhiReleasePlan extends XinZhiReleaseIdentity {
  readonly version: string
  readonly target: string
  readonly artifactPrefix: 'Xinzhi'
  readonly distributionMode?: 'manual'
}
/** Validate one channel-specific release version and supported target. */
export function xinZhiReleasePlan(channel: string | undefined, version: string | undefined, target: string | undefined, invitedManual?: boolean): XinZhiReleasePlan
/** Native package and uploader arguments for exactly the same distribution. */
export function xinZhiDistributionArguments(plan: XinZhiReleasePlan): string[]
/** Whether the selected target stages the signed macOS Computer Use helper before native packaging. */
export function xinZhiStagesMacCuaHelper(target: string): boolean
/** Run plan, package or upload; package/upload are explicit actions. */
export function main(argv: string[]): number
