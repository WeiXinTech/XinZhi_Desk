/** Thin EX01 packaging configuration; all original packaging and signing hooks remain owned upstream. */
import { fileURLToPath } from 'node:url'
import { resolve, join, isAbsolute } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { xinZhiReleaseIdentity } from './release-identity.mjs'
import { xinZhiReleasePlan } from '../scripts/release-desktop.mjs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createElectronBuilderConfig } from '../../apps/desktop/scripts/electron-builder-config.mjs'
import { resolveDesktopAppId } from '../../apps/desktop/scripts/desktop-release-environment.mjs'
import { readDeployment } from './deployment.mjs'
import { validateXinZhiUpdateEnvironment } from './update-environment.mjs'
import { desktopTargetBuildPaths, resolveDesktopBuildTarget } from '../../apps/desktop/scripts/desktop-build-paths.mjs'
import { scrubWindowsSigningEnvironment } from '../../apps/desktop/scripts/windows-sign.mjs'
import { desktopManualDistribution } from '../../apps/desktop/scripts/desktop-distribution-environment.mjs'
import { validateXinZhiLocalTestHome } from './runtime.mjs'
import { resolveWindowsFixedIdentity } from '../../apps/desktop/scripts/windows-fixed-signature.mjs'
import { xinZhiWindowsReleaseStamp } from './windows-update-identity.mjs'

/**
 * Compose the approved private entry and installation-name suffix with native packaging.
 * Installer protocol declarations are empty; the private entry also disables runtime OS association registration.
 * Native packaging hooks and EX02 release qualification retain their existing owners.
 * @param {NodeJS.ProcessEnv} env - Explicit release configuration and native signing references.
 * @param {NodeJS.Platform} hostPlatform - Native build platform.
 * @param {string} hostArch - Native build architecture.
 * @returns {import('electron-builder').Configuration} Native configuration plus bounded EX01 fields.
 */
export function createXinZhiBuilderConfig(env = process.env, hostPlatform = process.platform, hostArch = process.arch) {
  const identity = xinZhiReleaseIdentity(env.XINZHI_RELEASE_CHANNEL)
  const manual = desktopManualDistribution(env)
  const windowsTarget = (env.DSH_DESKTOP_TARGET_PLATFORM ?? hostPlatform) === 'win32'
  const windowsSigning = windowsTarget && env.DSH_DESKTOP_UNSIGNED !== '1' ? resolveWindowsFixedIdentity(env) : undefined
  const selfSigned = windowsTarget ? windowsSigning !== undefined : env.DSH_DESKTOP_MACOS_SIGNING_MODE === 'self-signed'
  const localTest = env.DSH_DESKTOP_LOCAL_TEST === '1'
  if (localTest && (!env.XINZHI_LOCAL_TEST_HOME || !isAbsolute(env.XINZHI_LOCAL_TEST_HOME))) {
    throw new Error('XinZhi release: local tests require an absolute isolated XINZHI_LOCAL_TEST_HOME')
  }
  const localHome = localTest ? validateXinZhiLocalTestHome(env.XINZHI_LOCAL_TEST_HOME) : undefined
  if (selfSigned && (env.XINZHI_SELF_SIGNED_RELEASE !== '1' || manual || env.DSH_DESKTOP_UNSIGNED === '1'
    || !['beta', 'prod'].includes(identity?.edition) || !['mac-arm64', 'win-x64'].includes(resolveDesktopBuildTarget(env, hostPlatform, hostArch)))) {
    throw new Error('XinZhi release: fixed self-signed mode requires the explicit release flag and a native Beta/production mac-arm64 or win-x64 target')
  }
  if (manual && (identity?.edition !== 'beta' || env.DSH_DESKTOP_UNSIGNED !== '1'
    || !['mac-arm64', 'win-x64'].includes(resolveDesktopBuildTarget(env, hostPlatform, hostArch)))) {
    throw new Error('XinZhi release: manual qualification requires an unsigned invited Beta target')
  }
  if (identity !== undefined) {
    xinZhiReleasePlan(identity.edition, env.DSH_DESKTOP_DISTRIBUTION_VERSION, resolveDesktopBuildTarget(env, hostPlatform, hostArch))
    if (env.DSH_DESKTOP_BUILD_VERSION !== undefined && env.DSH_DESKTOP_BUILD_VERSION !== env.DSH_DESKTOP_DISTRIBUTION_VERSION) {
      throw new Error('XinZhi release: build version differs from its selected release version')
    }
  }
  const appId = resolveDesktopAppId(env)
  if (identity !== undefined && (appId !== identity.appId || env.DSH_DESKTOP_ARTIFACT_PREFIX !== 'Xinzhi'
    || env.DSH_DESKTOP_DOWNLOAD_PREFIX !== identity.downloadPrefix || env.DSH_DESKTOP_DISTRIBUTION_VERSION === undefined
    || env.DSH_DESKTOP_UPDATE_CHANNEL !== identity.channel)) throw new Error('XinZhi release: packaging identifiers do not match the selected channel')
  if (!manual && identity !== undefined && identity.edition !== 'local' && (env.DSH_DESKTOP_UNSIGNED === '1'
    || env.DSH_DESKTOP_MACOS_SKIP_NOTARIZATION === '1')) throw new Error('XinZhi release: external channels require native release signing and notarization')
  if (appId.toLowerCase() === 'com.deepseek.harness') {
    throw new Error('XinZhi Desktop: DSH_DESKTOP_APP_ID must use the private application identity')
  }
  const input = env.XINZHI_DESKTOP_CONFIG_FILE
  if (input === undefined || input.trim() === '') throw new Error('XinZhi Desktop: XINZHI_DESKTOP_CONFIG_FILE must select the release deployment JSON')
  const deploymentFile = resolve(input)
  readDeployment(deploymentFile, { allowLoopbackHttp: localTest })
  validateXinZhiUpdateEnvironment(env, hostPlatform, hostArch)
  const native = createElectronBuilderConfig(env, hostPlatform, hostArch)
  const windows = (env.DSH_DESKTOP_TARGET_PLATFORM ?? hostPlatform) === 'win32'
  const paths = desktopTargetBuildPaths(resolveDesktopBuildTarget(env, hostPlatform, hostArch))
  const brandRoot = resolve(paths.root, 'xinzhi-brand')
  const localeRoot = resolve(paths.root, 'xinzhi-locales')
  const asset = name => resolve(brandRoot, name)
  const run = promisify(execFile)
  const tools = { env: scrubWindowsSigningEnvironment(env), windowsHide: true }
  return {
    ...native,
    productName: identity === undefined ? windows ? '心织' : 'DeepSeek Harness (AIG)' : windows ? identity.name : identity.executable,
    ...(identity !== undefined ? { executableName: identity.executable } : windows ? { executableName: 'DeepSeek Harness (AIG)' } : {}),
    protocols: [],
    beforeBuild: async () => {
      if (localHome !== undefined) {
        mkdirSync(localHome, { recursive: true, mode: 0o700 })
        validateXinZhiLocalTestHome(localHome)
      }
      if (identity !== undefined && !windows) {
        for (const language of ['en', 'zh_CN']) {
          const directory = join(localeRoot, `${language}.lproj`)
          mkdirSync(directory, { recursive: true })
          writeFileSync(join(directory, 'InfoPlist.strings'), `"CFBundleName" = ${JSON.stringify(identity.name)};\n"CFBundleDisplayName" = ${JSON.stringify(identity.name)};\n`)
        }
      }
      if (windows || identity !== undefined) await run(process.execPath, [fileURLToPath(new URL('./generate-windows-brand.mjs', import.meta.url)), brandRoot], tools)
      if (windowsSigning !== undefined) {
        const include = fileURLToPath(new URL('../../apps/desktop/scripts/installer.nsh', import.meta.url)).replaceAll('$', '$$')
        writeFileSync(asset('windows-release.nsh'), `!include "${include}"\nVIAddVersionKey /LANG=1033 "Comments" "${xinZhiWindowsReleaseStamp(identity, env.DSH_DESKTOP_DISTRIBUTION_VERSION)}"\n`)
      }
      const result = await native.beforeBuild()
      if (windows) {
        await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
          fileURLToPath(new URL('./prepare-windows-brand.ps1', import.meta.url)),
          '-SourceDirectory', resolve(brandRoot, 'windows'), '-OutputDirectory', resolve(paths.root, 'installer-ui')], tools)
      }
      return result
    },
    win: { ...native.win, ...(windows ? { icon: asset('xinzhi-mark.png') } : {}) },
    nsis: { ...native.nsis, ...(windows ? { shortcutName: identity?.name ?? '心织', uninstallDisplayName: `${identity?.name ?? '心织'} \${version}` } : {}),
      ...(windowsSigning === undefined ? {} : { include: asset('windows-release.nsh') }) },
    dmg: { ...native.dmg, ...(identity === undefined ? {} : { title: identity.name }) },
    mac: {
      ...native.mac,
      icon: fileURLToPath(new URL('./icon.icns', import.meta.url)),
      extendInfo: { ...native.mac?.extendInfo, CFBundleDevelopmentRegion: 'en', CFBundleDisplayName: identity?.name ?? '未心-心织',
        ...(localTest ? { LSEnvironment: { CFFIXED_USER_HOME: localHome } } : {}),
        ...(identity === undefined ? {} : { NSMicrophoneUsageDescription: `${identity.name} uses your microphone to transcribe speech into message drafts.` }) },
      extraResources: [
        ...native.mac?.extraResources ?? [],
        { from: identity === undefined ? fileURLToPath(new URL('./en.lproj', import.meta.url)) : join(localeRoot, 'en.lproj'), to: 'en.lproj', filter: ['InfoPlist.strings'] },
        { from: identity === undefined ? fileURLToPath(new URL('./zh_CN.lproj', import.meta.url)) : join(localeRoot, 'zh_CN.lproj'), to: 'zh_CN.lproj', filter: ['InfoPlist.strings'] },
      ],
    },
    extraMetadata: { ...native.extraMetadata, name: identity?.packageName ?? 'weixintech-xinzhi-desktop', ...(identity === undefined ? {} : { productName: identity.name }), main: 'lib/aig/main.mjs',
      ...(identity === undefined ? {} : { xinzhiReleaseChannel: identity.edition }),
      ...(selfSigned ? { xinzhiSigningMode: 'self-signed' } : {}),
      ...(windowsSigning === undefined ? {} : { xinzhiWindowsSigning: windowsSigning }),
      ...(manual ? { xinzhiDistributionMode: 'manual' } : {}) },
    files: [
      ...native.files,
      { from: fileURLToPath(new URL('.', import.meta.url)), to: 'lib/aig', filter: ['main.mjs', 'deployment.mjs', 'runtime.mjs', 'presentation.mjs', 'release-identity.mjs', 'mac-update-identity.mjs', 'windows-update-identity.mjs', 'global-instructions.md'] },
      ...(windowsSigning === undefined ? [] : [{ from: fileURLToPath(new URL('../../apps/desktop/scripts/', import.meta.url)), to: 'apps/desktop/scripts', filter: ['windows-fixed-signature.mjs', 'windows-fixed-signature.ps1'] }]),
      { from: fileURLToPath(new URL('../../packages/client/aig-office/', import.meta.url)), to: 'renderer/assets', filter: ['icon.svg'] },
      { from: fileURLToPath(new URL('./assets/', import.meta.url)), to: 'renderer/assets', filter: ['xinzhi-mark.svg', 'xinzhi-mark-dark.svg'] },
    ],
    extraResources: [
      ...native.extraResources.map(resource => resource.to === 'icon.png' && (windows || identity !== undefined)
        ? { ...resource, from: asset('xinzhi-mark.png') } : windows && resource.to === 'tray.ico' ? { ...resource, from: asset('xinzhi.ico') } : resource),
      { from: deploymentFile, to: 'aig/deployment.json' },
      { from: fileURLToPath(new URL('../xinzhi-tools', import.meta.url)), to: 'aig/xinzhi-tools' },
    ],
  }
}

export default () => createXinZhiBuilderConfig()
