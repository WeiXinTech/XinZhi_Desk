/** Approved EX01 parameters preserve native defaults and locate the actual packaged executable. */

import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Packager } from 'app-builder-lib'
import { AppInfo } from 'app-builder-lib/out/appInfo.js'
import { getFileMatchers, type FileMatcher } from 'app-builder-lib/out/fileMatcher.js'
import { MacPackager } from 'app-builder-lib/out/macPackager.js'
import { computeFileSets, copyAppFiles } from 'app-builder-lib/out/util/appFileCopier.js'
import { getWindowsInstallationAppPackageName } from 'app-builder-lib/out/targets/targetUtil.js'
import { expect, it, onTestFinished } from 'vitest'
import { createXinZhiBuilderConfig } from '../../../aig/desktop/electron-builder.config.mjs'
import { readDeployment } from '../../../aig/desktop/deployment.mjs'
import { presentation } from '../../../aig/desktop/presentation.mjs'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { desktopElectronBuilderArguments, parseDesktopPackageInvocation } from '../scripts/package-target.ts'
import { prepareDesktopCli, resolveDesktopExecutableName } from '../scripts/prepare-cli.ts'

const appRoot = resolve(import.meta.dirname, '..')
const repositoryRoot = resolve(appRoot, '../..')
const privateBuilder = join(repositoryRoot, 'aig/desktop/electron-builder.config.mjs')
const privateName = 'DeepSeek Harness (AIG)'

it('brands Windows installer, shortcut and runtime icons without changing installation identity', () => {
  const root = temporaryDirectory()
  const deployment = join(root, 'deployment.json')
  copyFileSync(join(repositoryRoot, 'aig/desktop/deployment.example.json'), deployment)
  const env = { DSH_DESKTOP_APP_ID: 'com.example.xinzhi-fixture', DSH_DESKTOP_UNSIGNED: '1', XINZHI_DESKTOP_CONFIG_FILE: deployment,
    DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://api.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://auth.example.com'] }) }
  const native = createElectronBuilderConfig(env, 'win32', 'x64')
  const custom = createXinZhiBuilderConfig(env, 'win32', 'x64')
  expect(custom.appId).toBe(native.appId)
  expect(custom.extraMetadata).toMatchObject({ name: 'weixintech-xinzhi-desktop', dshDesktopAppId: native.appId })
  expect(custom.productName).toBe('心织')
  expect(custom.executableName).toBe(privateName)
  expect(custom.nsis).toMatchObject({ shortcutName: '心织', uninstallDisplayName: '心织 ${version}' })
  const brand = join(appRoot, '.desktop-build/targets/win-x64/xinzhi-brand')
  expect(custom.win?.icon).toBe(join(brand, 'xinzhi-mark.png'))
  expect(custom.extraResources).toContainEqual({ from: join(brand, 'xinzhi.ico'), to: 'tray.ico' })
  expect(custom.extraResources).toContainEqual({ from: join(brand, 'xinzhi-mark.png'), to: 'icon.png' })
  // Native version discovery and publication still own the artifact filename family.
  expect(custom.artifactName).toBe(native.artifactName)
  expect(custom.artifactName).toBe('deepseek-harness-${version}-${os}-${arch}-unsigned.${ext}')
  expect(custom.beforePack).toBeTypeOf('function')
  expect(custom.afterPack).toBeTypeOf('function')
  expect(custom.afterSign).toBeTypeOf('function')
  expect(Reflect.get(native, 'productName')).toBe('DeepSeek Harness')
})

function temporaryDirectory(parent = tmpdir()): string {
  const path = realpathSync(mkdtempSync(join(parent, 'xinzhi-packaging-')))
  onTestFinished(() => { rmSync(path, { recursive: true, force: true }) })
  return path
}

it('retains the native invocation shape and builder arguments when no EX01 parameter is supplied', () => {
  const invocation = parseDesktopPackageInvocation(['mac-arm64'], 'darwin', 'arm64')
  for (const field of ['builderConfig', 'executableName', 'unsignedAppId', 'extraWorkspacePackageDirectories']) expect(invocation).not.toHaveProperty(field)
  expect(desktopElectronBuilderArguments(invocation.target, false)).toEqual([
    'exec', 'electron-builder', '--config', 'electron-builder.config.mjs', '--mac', '--arm64', '--publish', 'never',
  ])
  expect(resolveDesktopExecutableName()).toBe('DeepSeek Harness')
})

it.each([
  { name: 'mac-arm64', platform: 'darwin', arch: 'arm64' },
  { name: 'mac-x64', platform: 'darwin', arch: 'x64' },
  { name: 'win-x64', platform: 'win32', arch: 'x64' },
] satisfies readonly { name: string; platform: NodeJS.Platform; arch: string }[])
('selects an explicit builder, filename and unsigned identity for $name', ({ name, platform, arch }) => {
  const invocation = parseDesktopPackageInvocation([
    name, '--unsigned', '--builder-config', 'aig/desktop/electron-builder.config.mjs',
    '--executable-name', privateName, '--app-id', 'com.example.xinzhi-fixture',
  ], platform, arch)
  expect(invocation).toMatchObject({
    builderConfig: realpathSync(privateBuilder), executableName: privateName, unsignedAppId: 'com.example.xinzhi-fixture',
  })
  const artifact = { format: 'zip' as const, appPath: '/fixture/application.app', output: '/fixture/artifacts' }
  const args = desktopElectronBuilderArguments(invocation.target, false, artifact, invocation.builderConfig)
  expect(args.slice(0, 4)).toEqual(['exec', 'electron-builder', '--config', realpathSync(privateBuilder)])
  expect(args).toContain('--prepackaged')
  expect(args.slice(args.indexOf('--publish'), args.indexOf('--publish') + 2)).toEqual(['--publish', 'never'])
})

it('rejects external files, directories and empty builder inputs before packaging', () => {
  const outside = join(temporaryDirectory(), 'builder.mjs')
  writeFileSync(outside, 'export default {}\n')
  for (const path of [outside, 'aig/desktop', '']) {
    expect(() => parseDesktopPackageInvocation(['mac-arm64', '--builder-config', path], 'darwin', 'arm64')).toThrow()
  }
})

it.skipIf(process.platform === 'win32')('rejects a repository symlink that resolves to an external builder', () => {
  const outside = join(temporaryDirectory(), 'builder.mjs')
  writeFileSync(outside, 'export default {}\n')
  const link = join(temporaryDirectory(import.meta.dirname), 'builder.mjs')
  symlinkSync(outside, link)
  expect(() => parseDesktopPackageInvocation(['mac-arm64', '--builder-config', link], 'darwin', 'arm64'))
    .toThrow(/inside the source checkout/u)
})

it('keeps signed identity in the platform environment', () => {
  expect(() => parseDesktopPackageInvocation(['mac-arm64', '--app-id', 'com.example.fixture'], 'darwin', 'arm64'))
    .toThrow(/limited to unsigned builds/u)
  expect(() => parseDesktopPackageInvocation(['mac-arm64', '--unsigned', '--app-id', 'invalid'], 'darwin', 'arm64'))
    .toThrow(/reverse-DNS/u)
})

it.each([
  '', '.', '..', '../app', 'app/name', 'app\\name', 'app"name', "app'name", 'app$name', 'app`name', 'app%name',
  'app!name', 'app:name', 'app?name', 'app*name', 'app|name', 'app<name', 'app>name', 'app\nname', 'app\rname',
  'app\u0000name', 'app\u0085name', 'app.', 'app ', 'con', 'CON.txt', 'prn', 'aux', 'nul', 'COM0', 'com9.txt', 'LPT0',
  'lpt9.txt', 'A'.repeat(252),
])('rejects an unsafe or unstable executable filename: %j', (name) => {
  expect(() => resolveDesktopExecutableName(name)).toThrow(/portable ASCII filename/u)
})

it('keeps every accepted fixture name unchanged through the installed builder sanitizer', () => {
  const builderRequire = createRequire(import.meta.resolve('app-builder-lib/package.json'))
  const filename: unknown = builderRequire('builder-util/out/filename')
  if (filename === null || typeof filename !== 'object' || !('sanitizeFileName' in filename)
    || typeof filename.sanitizeFileName !== 'function') throw new Error('installed builder has no filename sanitizer')
  for (const name of ['DeepSeek Harness', privateName, 'A'.repeat(251), 'Example_App-1.2']) {
    const accepted = resolveDesktopExecutableName(name)
    const actual: unknown = Reflect.apply(filename.sanitizeFileName, undefined, [accepted])
    expect(actual).toBe(name)
  }
})

it('isolates installed cleanup and updater identities through the actual builder metadata resolver', async () => {
  const root = temporaryDirectory()
  const sourceManifest = join(appRoot, 'package.json')
  const sourceBytes = readFileSync(sourceManifest)
  const fixtureManifest = join(root, 'package.json')
  writeFileSync(fixtureManifest, sourceBytes)
  const deployment = join(root, 'deployment.json')
  copyFileSync(join(repositoryRoot, 'aig/desktop/deployment.example.json'), deployment)
  const environment = {
    DSH_DESKTOP_APP_ID: 'com.example.xinzhi-fixture', DSH_DESKTOP_UNSIGNED: '1',
    XINZHI_DESKTOP_CONFIG_FILE: deployment,
  }
  const native = createElectronBuilderConfig(environment, 'darwin', 'arm64')
  const privateConfig = createXinZhiBuilderConfig(environment, 'darwin', 'arm64')
  expect(privateConfig.mac?.extendInfo).toEqual({ ...native.mac?.extendInfo,
    CFBundleDevelopmentRegion: 'en', CFBundleDisplayName: '未心-心织' })
  for (const locale of ['en', 'zh_CN']) {
    expect(privateConfig.mac?.extraResources).toContainEqual({
      from: join(repositoryRoot, 'aig/desktop', `${locale}.lproj`), to: `${locale}.lproj`, filter: ['InfoPlist.strings'],
    })
    expect(readFileSync(join(repositoryRoot, 'aig/desktop', `${locale}.lproj/InfoPlist.strings`), 'utf8'))
      .toBe('"CFBundleName" = "未心-心织";\n"CFBundleDisplayName" = "未心-心织";\n')
  }
  expect(privateConfig.mac?.icon).toBe(join(repositoryRoot, 'aig/desktop/icon.icns'))
  expect(privateConfig.files).toContainEqual(expect.objectContaining({ to: 'renderer/assets', filter: ['icon.svg'] }))
  expect(privateConfig.protocols).toEqual([])
  expect(native.protocols).toEqual([{ name: 'DeepSeek Harness', schemes: ['dsh'] }])
  const identities = []
  for (const config of [native, privateConfig]) {
    const productName: unknown = Reflect.get(config, 'productName')
    if (typeof productName !== 'string') throw new Error('builder config has no product name')
    const packager = new Packager({ projectDir: root, config: {
      extends: null, appId: config.appId, productName, extraMetadata: config.extraMetadata,
    } })
    await packager.validateConfig()
    const info = new AppInfo(packager, undefined)
    identities.push({
      packageName: getWindowsInstallationAppPackageName(info.name),
      cache: info.updaterCacheDirName, filename: info.productFilename,
    })
  }
  expect(identities).toEqual([
    { packageName: '@deepseek-ai\\dsh-desktop', cache: '@deepseek-aidsh-desktop-updater', filename: 'DeepSeek Harness' },
    { packageName: 'weixintech-xinzhi-desktop', cache: 'weixintech-xinzhi-desktop-updater', filename: privateName },
  ])
  expect(readFileSync(sourceManifest)).toEqual(sourceBytes)
  expect(readFileSync(fixtureManifest)).toEqual(sourceBytes)
})

it.each([false, true])('ships deployment bytes through the native copier and reads installed API settings (API group: %s)', async (includeApis) => {
  const root = temporaryDirectory()
  const deployment = join(root, 'release-input.json')
  const resources = join(root, 'resources')
  const example = join(repositoryRoot, 'aig/desktop/deployment.example.json')
  const input = readDeployment(example)
  const api = { baseURL: `${input.platform.inferenceOrigin}/v1/tools`, searchEnabled: false, fetchEnabled: false }
  const configured = {
    ...input,
    platform: { ...input.platform, inferencePaths: [...input.platform.inferencePaths, '/v1/tools/search', '/v1/tools/fetch'] },
    search: { ...input.search, aig: { ...input.search.aig, api } },
  }
  const bytes = includeApis ? Buffer.from(`${JSON.stringify(configured, null, 2)}\n`) : readFileSync(example)
  writeFileSync(deployment, bytes)
  const config = createXinZhiBuilderConfig({
    DSH_DESKTOP_APP_ID: 'com.example.xinzhi-fixture', DSH_DESKTOP_UNSIGNED: '1', XINZHI_DESKTOP_CONFIG_FILE: deployment,
  }, 'darwin', 'arm64')
  const matchers = getFileMatchers({ extraResources: [...config.extraResources] }, 'extraResources', resources, {
    macroExpander: value => value, customBuildOptions: {}, globalOutDir: join(root, 'output'), defaultSrc: appRoot,
  })?.filter(matcher => matcher.from === deployment)
  expect(matchers).toHaveLength(1)
  // electron-builder's runtime exports the same copier used for extraResources without a declaration.
  const { copyFiles } = createRequire(import.meta.url)('app-builder-lib/out/fileMatcher.js') as {
    copyFiles: (matchers: FileMatcher[]) => Promise<void>
  }
  await copyFiles(matchers!)
  const installed = join(resources, 'aig', 'deployment.json')
  expect(readFileSync(installed)).toEqual(bytes)
  expect(readDeployment(installed)).toEqual(readDeployment(deployment))
  expect(readDeployment(installed).search.aig.api).toEqual(includeApis ? api : undefined)
})

it('copies the welcome logo through the actual app-files walker to the renderer URL', async () => {
  const root = temporaryDirectory()
  const destination = join(root, 'application')
  const deployment = join(root, 'deployment.json')
  copyFileSync(join(appRoot, 'package.json'), join(root, 'package.json'))
  copyFileSync(join(repositoryRoot, 'aig/desktop/deployment.example.json'), deployment)
  const config = createXinZhiBuilderConfig({
    DSH_DESKTOP_APP_ID: 'com.example.xinzhi-fixture', DSH_DESKTOP_UNSIGNED: '1', XINZHI_DESKTOP_CONFIG_FILE: deployment,
  }, 'darwin', 'arm64')
  const files = config.files.map(file => typeof file === 'string' ? file : { ...file, filter: [...file.filter] })
  const matchers = getFileMatchers({ files }, 'files', destination, {
    macroExpander: value => value, customBuildOptions: {}, globalOutDir: join(root, 'output'), defaultSrc: appRoot,
  })?.filter(matcher => matcher.to === join(destination, 'renderer', 'assets')
    || matcher.to === join(destination, 'renderer', presentation.welcome.logo))
  expect(matchers).toHaveLength(2)
  const packager = new Packager({ projectDir: root, config: { extends: null } })
  await packager.validateConfig()
  const sets = await computeFileSets(matchers!, null, new MacPackager(packager), false)
  for (const set of sets) await copyAppFiles(set, packager, () => null)
  expect(readFileSync(join(destination, 'renderer', presentation.welcome.logo)))
    .toEqual(readFileSync(join(repositoryRoot, 'aig/desktop/assets/xinzhi-mark.svg')))
  expect(readFileSync(join(destination, 'renderer', presentation.welcome.logoDark)))
    .toEqual(readFileSync(join(repositoryRoot, 'aig/desktop/assets/xinzhi-mark-dark.svg')))
})

it.each(['darwin', 'win32'] as const)('copies the exact native %s launcher bytes for the default filename', (platform) => {
  const destination = temporaryDirectory()
  prepareDesktopCli(destination, platform)
  const command = platform === 'win32' ? 'dsh.cmd' : 'dsh'
  expect(readFileSync(join(destination, 'bin', command))).toEqual(readFileSync(join(appRoot, 'cli', command)))
})

it('runs the unchanged CLI command through the explicitly named packaged executable', () => {
  const root = temporaryDirectory()
  const windows = process.platform === 'win32'
  const application = join(root, `${privateName}.app`)
  const resources = join(application, ...windows ? ['resources'] : ['Contents', 'Resources'])
  const cli = join(resources, 'runtime', 'cli')
  prepareDesktopCli(cli, windows ? 'win32' : 'darwin', privateName)
  const executable = windows ? join(application, `${privateName}.exe`) : join(application, 'Contents', 'MacOS', privateName)
  mkdirSync(dirname(executable), { recursive: true })
  if (windows) copyFileSync(process.execPath, executable)
  else symlinkSync(process.execPath, executable)
  const entry = join(resources, 'app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
  mkdirSync(dirname(entry), { recursive: true })
  writeFileSync(entry, 'process.stdout.write(JSON.stringify(process.argv.slice(2))); process.exitCode = 23\n')
  const command = join(cli, 'bin', windows ? 'dsh.cmd' : 'dsh')
  const args = ['space value', '中文', '']
  const run = windows
    ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `""${command}" ${args.map(value => `"${value}"`).join(' ')}"`], {
      cwd: root, encoding: 'utf8', timeout: 10_000, windowsVerbatimArguments: true,
    })
    : spawnSync(command, args, { cwd: root, encoding: 'utf8', timeout: 10_000 })
  expect(run.error).toBeUndefined()
  expect(run.status, run.stderr).toBe(23)
  expect(JSON.parse(run.stdout)).toEqual(args)
})


it('composes private production feed and policy with native signing hooks and rejects an absent override', () => {
  const root = temporaryDirectory()
  const deployment = join(root, 'deployment.json')
  copyFileSync(join(repositoryRoot, 'aig/desktop/deployment.example.json'), deployment)
  const environment = {
    DSH_DESKTOP_APP_ID: 'com.example.xinzhi-fixture', XINZHI_DESKTOP_CONFIG_FILE: deployment,
    DSH_DESKTOP_AUTO_UPDATE_ENV: 'production', DOWNLOAD_PROD_ORIGIN: 'https://download.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN: 'https://api.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedPageOrigins: ['https://app.example.com'] }),
    DSH_DESKTOP_MACOS_SIGNING_IDENTITY: 'Synthetic identity (TESTTEAM01)', DSH_DESKTOP_MACOS_TEAM_ID: 'TESTTEAM01',
    APPLE_KEYCHAIN_PROFILE: 'synthetic-not-used',
  }
  const config = createXinZhiBuilderConfig(environment, 'darwin', 'arm64')
  expect(config.publish).toEqual([{ provider: 'generic', url: 'https://download.example.com/dsh-desk/feeds/mac-arm64/', channel: 'stable' }])
  expect(config.extraMetadata).toMatchObject({ dshMandatoryUpdatePolicy: {
    origin: 'https://api.example.com', allowedPageOrigins: ['https://app.example.com'], authentication: 'anonymous',
  } })
  expect(config.afterSign).toBeTypeOf('function')
  expect(config.afterPack).toBeTypeOf('function')
  expect(config.protocols).toEqual([])
  expect(() => createXinZhiBuilderConfig({ ...environment, DOWNLOAD_PROD_ORIGIN: undefined }, 'darwin', 'arm64'))
    .toThrow(/DOWNLOAD_PROD_ORIGIN/u)
})
