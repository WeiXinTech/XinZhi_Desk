type NativeBuilderConfig = ReturnType<typeof import('../../apps/desktop/scripts/electron-builder-config.mjs').createElectronBuilderConfig>

/** Native hooks and release fields with the private entry files and installation name. */
export interface XinZhiElectronBuilderConfig extends Omit<NativeBuilderConfig, 'files' | 'extraResources' | 'extraMetadata' | 'protocols' | 'mac' | 'win' | 'nsis'> {
  readonly productName: string
  readonly executableName?: string
  readonly win: NativeBuilderConfig['win'] & { readonly icon: string }
  readonly nsis: NativeBuilderConfig['nsis'] & { readonly shortcutName?: string; readonly uninstallDisplayName?: string }
  readonly protocols: readonly []
  readonly mac: NativeBuilderConfig['mac'] & {
    readonly icon: string
    readonly extendInfo: NativeBuilderConfig['mac']['extendInfo'] & { readonly CFBundleDevelopmentRegion: 'en'; readonly CFBundleDisplayName: string }
    readonly extraResources: readonly import('electron-builder').FileSet[]
  }
  readonly extraMetadata: NativeBuilderConfig['extraMetadata'] & {
    readonly name: string
    readonly xinzhiReleaseChannel?: string
    readonly xinzhiDistributionMode?: 'manual'
    readonly main: 'lib/aig/main.mjs'
  }
  readonly files: readonly [
    ...NativeBuilderConfig['files'],
    { readonly from: string; readonly to: 'lib/aig'; readonly filter: readonly ['main.mjs', 'deployment.mjs', 'runtime.mjs', 'presentation.mjs', 'release-identity.mjs'] },
    { readonly from: string; readonly to: 'renderer/assets'; readonly filter: readonly ['icon.svg'] },
    { readonly from: string; readonly to: 'renderer/assets'; readonly filter: readonly ['xinzhi-mark.svg', 'xinzhi-mark-dark.svg'] },
  ]
  readonly extraResources: readonly [
    ...NativeBuilderConfig['extraResources'],
    { readonly from: string; readonly to: 'aig/deployment.json' },
  ]
}

/** Compose the bounded XinZhi entry and installation identity with the native builder factory. */
export function createXinZhiBuilderConfig(env?: NodeJS.ProcessEnv, hostPlatform?: NodeJS.Platform, hostArch?: string): XinZhiElectronBuilderConfig

/** Resolve release inputs only when electron-builder invokes the configuration factory. */
declare const createDefaultXinZhiBuilderConfig: () => XinZhiElectronBuilderConfig
export default createDefaultXinZhiBuilderConfig
