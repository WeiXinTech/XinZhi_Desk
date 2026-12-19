import type { XinZhiDeployment } from './deployment.mjs'
/** Native base/web, the three XinZhi-owned layers, the distribution plugin bundles, and the default optional experimental bundles. */
export const XINZHI_RETIRED_BUNDLES: readonly string[]
export const XINZHI_DEFAULT_OFF_BUNDLES: readonly string[]
export const XINZHI_GLOBAL_INSTRUCTIONS: string
/** Seed AGENTS.md, or replace an untouched shipped template while preserving user edits. */
export function ensureXinZhiGlobalInstructions(home: string, template?: string): boolean
export const XINZHI_BUNDLES: readonly string[]
export function readXinZhiToolsScope(home: string): 'client' | 'global'
export function writeXinZhiToolsScope(home: string, scope: 'client' | 'global'): void
export function xinZhiToolsInstallDirs(home: string, scope: 'client' | 'global', userHome?: string, platform?: NodeJS.Platform, env?: NodeJS.ProcessEnv): { skillDir: string; cliDir: string; binDir: string }
export function installXinZhiTools(options: { home: string; toolsRoot: string; scope?: 'client' | 'global'; userHome?: string; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv }): { skillDir: string; cliDir: string; binDir: string }
export function ensureXinZhiTools(home: string, toolsRoot: string, options?: { userHome?: string; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv }): 'client' | 'global'
export function switchXinZhiToolsScope(options: { home: string; toolsRoot: string; scope: 'client' | 'global'; userHome?: string; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv }): { skillDir: string; cliDir: string; binDir: string }
/** Public native profile functions resolved only after private paths are set. */
export interface NativeProfileApi {
  readonly installAnchor: string
  readonly initProfile: (directory: string, bundles: readonly string[]) => void
  readonly loadProfileDirectory: (binName: string, directory: string, installAnchor: string, options: { userLayer: boolean }) => {
    readonly skippedBundles: readonly { readonly packageName: string; readonly reason: string }[]
    readonly layers: readonly { readonly packageName: string }[]
  }
}
/** Thin Electron interface used before the original main module loads. */
export interface RuntimePreparation {
  readonly app: { getPath(name: 'appData'): string; setPath(name: 'userData', path: string): void }
  readonly deployment: XinZhiDeployment
  readonly env?: NodeJS.ProcessEnv
  /** Packaged or source tools directory containing cli/ and skill/. */
  readonly toolsRoot?: string
  readonly loadProfileApi: () => Promise<NativeProfileApi>
}
/** Resolve stable private Host and Electron directories under native per-user appData. */
export function resolveXinZhiPaths(appData: string): { home: string; userData: string }
/** Validate canonical local-test paths against the real system user home and existing private data. */
export function validateXinZhiLocalTestHome(input: string, appData?: string): string
/** Put required bundles first in an existing manifest, preserving user-added bundles; throws on a malformed list. */
export function migrateXinZhiProfile(directory: string): boolean
/** Seed only missing files, then migrate the bundle list and reject selected bundle load failures. */
export function initializeXinZhiProfile(directory: string, api: NativeProfileApi): boolean
/** Inject paths before loading the public native profile initializer; preserve existing profile files. */
export function prepareRuntime(options: RuntimePreparation): Promise<{ home: string; userData: string }>
