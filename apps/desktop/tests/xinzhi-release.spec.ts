import { mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { xinZhiReleasePlan, xinZhiDistributionArguments, xinZhiStagesMacCuaHelper, main } from '../../../aig/scripts/release-desktop.mjs'
import { xinZhiReleasePresentation } from '../../../aig/desktop/presentation.mjs'
import { createXinZhiBuilderConfig } from '../../../aig/desktop/electron-builder.config.mjs'
import { parseDesktopPackageInvocation } from '../scripts/package-target.ts'
import { resolveDesktopBuildVersion } from '../scripts/desktop-build-version.mjs'
import { resolveDesktopAutoUpdateConfig } from '../scripts/desktop-auto-update-environment.mjs'
import { presentDesktopLocale, presentDesktopWindowTitle } from '../src/presentation.ts'
import { resolveDesktopLocale } from '../src/locale.ts'

it.each([
  ['local', '0.1.0-local.20261023.1', '心织（本地测试）'],
  ['beta', '0.2.0-beta', '心织 Beta'],
  ['prod', '0.1.0', '心织'],
])('uses distinct names, application IDs, caches and update paths for %s', (channel, version, name) => {
  const plan = xinZhiReleasePlan(channel, version, 'win-x64')
  expect(plan.name).toBe(name)
  expect(plan.packageName).toBe(`weixintech-xinzhi-desktop-${channel}`)
  expect(plan.downloadPrefix).toBe(`xinzhi/${channel}`)
  const invocation = parseDesktopPackageInvocation(['win-x64', ...xinZhiDistributionArguments(plan)], 'win32', 'x64')
  expect(invocation.distributionVersion).toBe(version)
  expect(invocation.artifactPrefix).toBe('Xinzhi')
  const native = resolveDesktopAutoUpdateConfig({ DSH_DESKTOP_AUTO_UPDATE_ENV: 'production',
    DOWNLOAD_PROD_ORIGIN: 'https://downloads.weixintech.com', DSH_DESKTOP_DOWNLOAD_PREFIX: plan.downloadPrefix }, 'win32', 'x64')
  expect(native.publicUrl).toBe(`https://downloads.weixintech.com/xinzhi/${channel}/feeds/win-x64/`)
})

it.each([
  ['local', '0.1.0'], ['local', '0.1.0-local.20261023.0'], ['local', '0.1.0-beta.1'],
  ['beta', '0.1.0-local.20261023.1'], ['beta', '0.2.0'], ['beta', '0.2.0-beta.1'], ['prod', '0.1.0-beta.1'],
  ['prod', '0.1.0+different-bytes'], ['prod', 'v0.1.0'], ['unknown', '0.1.0'],
])('rejects the wrong version namespace %s/%s', (channel, version) => {
  expect(() => xinZhiReleasePlan(channel, version, 'win-x64')).toThrow()
})

it('carries its independent version through native package resolution without changing the runtime version', () => {
  const plan = xinZhiReleasePlan('beta', '0.2.0-beta', 'mac-arm64')
  const invocation = parseDesktopPackageInvocation(['mac-arm64', ...xinZhiDistributionArguments(plan)], 'darwin', 'arm64')
  const env = { DSH_DESKTOP_DISTRIBUTION_VERSION: plan.version }
  expect(invocation.distributionVersion).toBe(plan.version)
  expect(resolveDesktopBuildVersion(env, '0.2.1-rc.2')).toBe(plan.version)
  expect(resolveDesktopBuildVersion({}, '0.2.1-rc.2')).toBe('0.2.1-rc.2')
})

it.each(['../prod', '/xinzhi/prod', 'xinzhi//prod', 'xinzhi/prod?key=value'])('rejects unsafe object namespaces %s', (prefix) => {
  expect(() => parseDesktopPackageInvocation(['win-x64', '--download-prefix', prefix], 'win32', 'x64')).toThrow()
})

it.each([
  ['local', '0.1.0-local.20261027.1', 'mac-arm64'],
  ['beta', '0.2.0-beta', 'mac-x64'],
])('rejects unsupported self-signed release plans %s/%s/%s', (channel, version, target) => {
  expect(() => main(['plan', '--channel', channel, '--version', version, '--target', target, '--self-signed'])).toThrow('native Beta/production mac-arm64')
})

it('constructs a local distribution with native hooks, XinZhi filenames and fixed native user data', () => {
  const root = mkdtempSync(join(tmpdir(), 'xinzhi-release-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const deployment = join(root, 'deployment.json')
  copyFileSync(resolve(import.meta.dirname, '../../../aig/desktop/deployment.example.json'), deployment)
  const plan = xinZhiReleasePlan('local', '0.1.0-local.20261023.1', 'mac-arm64')
  const env = { DSH_DESKTOP_UNSIGNED: '1', DSH_DESKTOP_APP_ID: plan.appId,
    XINZHI_DESKTOP_CONFIG_FILE: deployment, XINZHI_RELEASE_CHANNEL: plan.edition,
    DSH_DESKTOP_DISTRIBUTION_VERSION: plan.version, DSH_DESKTOP_ARTIFACT_PREFIX: plan.artifactPrefix,
    DSH_DESKTOP_DOWNLOAD_PREFIX: plan.downloadPrefix, DSH_DESKTOP_UPDATE_CHANNEL: plan.channel }
  const config = createXinZhiBuilderConfig(env, 'darwin', 'arm64')
  expect(config.productName).toBe('XinzhiLocal')
  expect(config.mac.extendInfo.CFBundleDisplayName).toBe(plan.name)
  expect(config.artifactName).toBe('Xinzhi-${version}-${os}-${arch}-unsigned.${ext}')
  expect(config.extraMetadata).toMatchObject({ version: plan.version, xinzhiReleaseChannel: 'local', name: plan.packageName })
  expect(config.extraResources.find(resource => resource.to === 'icon.png')?.from).toMatch(/xinzhi-brand[\\/]xinzhi-mark\.png$/u)
  expect(config.protocols).toEqual([])
  expect(config.afterPack).toBeTypeOf('function')
  expect(config.afterSign).toBeTypeOf('function')
  expect(() => createXinZhiBuilderConfig({ ...env, XINZHI_RELEASE_CHANNEL: 'beta' }, 'darwin', 'arm64')).toThrow()
  expect(() => createXinZhiBuilderConfig({ ...env, DSH_DESKTOP_BUILD_VERSION: '0.1.0-local.20261023.2' }, 'darwin', 'arm64')).toThrow('build version differs')
  const beta = xinZhiReleasePlan('beta', '0.2.0-beta', 'mac-arm64')
  expect(() => createXinZhiBuilderConfig({ ...env, XINZHI_RELEASE_CHANNEL: beta.edition, DSH_DESKTOP_APP_ID: beta.appId,
    DSH_DESKTOP_DISTRIBUTION_VERSION: beta.version, DSH_DESKTOP_DOWNLOAD_PREFIX: beta.downloadPrefix }, 'darwin', 'arm64')).toThrow('external channels require')
  expect(() => main(['upload', '--channel', 'local', '--version', plan.version, '--target', plan.target])).toThrow('cannot enter public')
})

it.each(['darwin', 'win32'])('brands native dialogs without replacing the %s state machines', (platform) => {
  for (const language of ['en-US', 'zh-CN']) {
    const locale = presentDesktopLocale(resolveDesktopLocale(language), xinZhiReleasePresentation('beta'), platform)
    const nativeName = resolveDesktopLocale(language).messages.aboutProduct
    expect(presentDesktopWindowTitle(`draft — ${nativeName}`, nativeName, xinZhiReleasePresentation('beta'), platform)).toBe('draft — 心织 Beta')
    for (const key of ['aboutProduct', 'aboutMenu', 'openApplication', 'quitTitle', 'startupFailed', 'updateTitle'] as const) {
      expect(locale.messages[key]).toContain('心织 Beta')
      expect(locale.messages[key]).not.toContain('DeepSeek')
    }
  }
})

it.each(['mac-arm64', 'win-x64'])('allows only explicit invited manual Beta packaging for %s', (target) => {
  const plan = xinZhiReleasePlan('beta', '0.2.0-beta', target, true)
  const env = { DSH_DESKTOP_UNSIGNED: '1', DSH_DESKTOP_APP_ID: plan.appId,
    XINZHI_DESKTOP_CONFIG_FILE: resolve(import.meta.dirname, '../../../aig/desktop/deployment.beta.json'),
    XINZHI_RELEASE_CHANNEL: plan.edition, DSH_DESKTOP_DISTRIBUTION_VERSION: plan.version,
    DSH_DESKTOP_ARTIFACT_PREFIX: plan.artifactPrefix, DSH_DESKTOP_DOWNLOAD_PREFIX: plan.downloadPrefix,
    DSH_DESKTOP_UPDATE_CHANNEL: plan.channel, DSH_DESKTOP_DISTRIBUTION_MODE: 'manual',
    DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://beta-app.weixintech.com',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://beta-app.weixintech.com'] }) }
  const windows = target === 'win-x64'
  const invocation = parseDesktopPackageInvocation([target, ...xinZhiDistributionArguments(plan), '--unsigned', '--app-id', plan.appId],
    windows ? 'win32' : 'darwin', windows ? 'x64' : 'arm64')
  expect(invocation).toMatchObject({ manualDistribution: true, unsigned: true, unsignedAppId: plan.appId })
  const config = createXinZhiBuilderConfig(env, windows ? 'win32' : 'darwin', windows ? 'x64' : 'arm64')
  expect(config.appId).toBe('com.weixintech.xinzhi.desktop.beta')
  expect(config.productName).toBe(windows ? '心织 Beta' : 'XinzhiBeta')
  expect(config.extraMetadata).toMatchObject({ version: plan.version, xinzhiReleaseChannel: 'beta', xinzhiDistributionMode: 'manual' })
  expect(config.publish).toBeNull()
  expect(config.mac).toMatchObject({ target: ['dmg'], forceCodeSigning: false })
  expect(() => createXinZhiBuilderConfig({ ...env, DSH_DESKTOP_DISTRIBUTION_MODE: undefined }, windows ? 'win32' : 'darwin', windows ? 'x64' : 'arm64'))
    .toThrow('external channels require')
  expect(() => createXinZhiBuilderConfig({ ...env, DSH_DESKTOP_UNSIGNED: '0' }, windows ? 'win32' : 'darwin', windows ? 'x64' : 'arm64'))
    .toThrow('manual qualification')
  expect(() => main(['upload', '--channel', 'beta', '--version', plan.version, '--target', target, '--invited-manual', '--phase', 'feed']))
    .toThrow('cannot publish an update feed')
})

it.each([
  ['prod', '0.1.0', 'win-x64'], ['local', '0.1.0-local.20261024.1', 'mac-arm64'], ['beta', '0.2.0-beta', 'mac-x64'],
])('rejects invited manual qualification outside the approved %s/%s/%s scope', (channel, version, target) => {
  expect(() => xinZhiReleasePlan(channel, version, target, true)).toThrow('limited to Beta')
})

it('stages the signed macOS Computer Use helper only for macOS targets', () => {
  expect(xinZhiStagesMacCuaHelper('mac-arm64')).toBe(true)
  expect(xinZhiStagesMacCuaHelper('mac-x64')).toBe(true)
  expect(xinZhiStagesMacCuaHelper('win-x64')).toBe(false)
})

it.each([
  [], ['--distribution-version', '0.1.0'], ['--distribution-version', '0.1.0-local.20261024.1'],
  ['--distribution-version', '0.2.0-beta', '--dir'],
].map(args => [args]))('rejects incomplete or non-Beta native manual invocations %j', (args) => {
  expect(() => parseDesktopPackageInvocation(['mac-arm64', '--unsigned', '--manual-distribution', ...args], 'darwin', 'arm64')).toThrow()
})
