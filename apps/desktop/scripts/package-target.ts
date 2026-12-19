/** Build one release target with matching Electron and dsh architecture. */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, globSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { releaseFamily } from '../../../scripts/release/families.ts'
import {
  desktopBuildRecordFilename,
  desktopUpdateMetadataFilename,
  resolveDesktopAutoUpdateConfig,
} from '@deepseek-ai/dsh-desktop-publisher/desktop-auto-update-environment.mjs'
import { desktopArtifactPrefix, desktopDistributionVersion, desktopDownloadPrefix, desktopManualDistribution } from './desktop-distribution-environment.mjs'
import { desktopArtifactOutput, desktopTargetBuildPaths, type DesktopBuildTarget } from './desktop-build-paths.mjs'
import { packageMacOSArtifacts, type DesktopPrepackagedArtifact } from './package-macos.ts'
import { resolveDesktopExecutableName } from './prepare-cli.ts'
import { loadDesktopPackageEnvironment, localUnsignedPackageEnvironment, validateDesktopPackageEnvironment } from './desktop-package-environment.mjs'
import { createPackagingRun, recordPackagingEvent } from './packaging-run.mjs'
import { withWindowsSigningStage } from './windows-signing-stage.mjs'
import { prepareWindowsSignatureCacheDirectory, resolveWindowsSignatureCacheDirectory } from './windows-signature-cache-directory.mjs'
import { withMacOSSigningKeychain } from './macos-signing-keychain.mjs'
import { macOSDownloadEnvironment, resolveMacOSPackageSettings } from './macos-package-settings.mjs'
import { resolveWindowsPackageSettings } from './windows-package-settings.mjs'
import { packagingErrorDetails, packagingStep } from './packaging-step.mjs'
import { notarizeMacOS } from './notarize-macos.mjs'
import { resolveDesktopAppId, resolveMacOSNotarizationEnvironment, resolveMacOSSigningEnvironment } from './desktop-release-environment.mjs'
import { DESKTOP_BUILD_VERSION_ENV, resolveDesktopBuildVersion, validateDesktopBuildVersion } from './desktop-build-version.mjs'
import { suggestDesktopBuildVersion } from './desktop-build-version-discovery.ts'
import { desktopBuildCommitEnvironment, readDesktopBuildCommit, resolveDesktopBuildCommit } from './desktop-build-commit.mjs'
import { requireDesktopToolchain } from './desktop-toolchain-preflight.ts'
import { resolveWindowsFixedIdentity } from './windows-fixed-signature.mjs'
import { nativeBuildEnvironment } from './native-package-builds.mjs'
import { withMacOSNotarizationProxy } from './macos-notarization-proxy.ts'

const APP_ROOT = resolve(import.meta.dirname, '..')
const REPOSITORY_ROOT = resolve(APP_ROOT, '..', '..')
const WINDOWS_SIGNING_ENV_PREFIX = 'DSH_DESKTOP_WINDOWS_'
const WINDOWS_SIGNING_ENV_NAMES = [
  'DSH_DESKTOP_WINDOWS_SIGNING_MODE',
  'DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256',
  'DSH_DESKTOP_WINDOWS_PFX_FILE',
  'DSH_DESKTOP_WINDOWS_PFX_PASSWORD_FILE',
  'DSH_DESKTOP_WINDOWS_CER_FILE',
  'DSH_DESKTOP_WINDOWS_KEY_CONTAINER',
  'DSH_DESKTOP_WINDOWS_SIGNTOOL',
  'DSH_DESKTOP_WINDOWS_TOKEN_PIN',
  'DSH_DESKTOP_WINDOWS_SIGNATURE_CACHE_DIR',
  'DSH_DESKTOP_WINDOWS_SIGNATURE_CACHE_CONCURRENCY',
] as const
const DESKTOP_UPLOAD_CREDENTIAL_ENV_NAMES = new Set([
  'DOWNLOAD_TEST_COS_SECRET_ID',
  'DOWNLOAD_TEST_COS_SECRET_KEY',
  'DOWNLOAD_PROD_COS_SECRET_ID',
  'DOWNLOAD_PROD_COS_SECRET_KEY',
])

/** `--build-version` value that numbers a build after the ones already taken. */
const AUTOMATIC_BUILD_VERSION = 'auto'

/** Fixed platform and architecture identifiers exposed by package scripts. */
export type DesktopPackageTargetName = DesktopBuildTarget

/** One supported release target and its electron-builder selectors. */
export interface DesktopPackageTarget {
  readonly name: DesktopBuildTarget
  readonly platform: 'darwin' | 'win32' | 'linux'
  readonly arch: 'arm64' | 'x64'
  readonly builderPlatform: '--mac' | '--win' | '--linux'
  readonly builderArch: '--arm64' | '--x64'
}

const TARGETS: Record<DesktopBuildTarget, DesktopPackageTarget> = {
  'linux-x64': { name: 'linux-x64', platform: 'linux', arch: 'x64', builderPlatform: '--linux', builderArch: '--x64' },
  'mac-arm64': {
    name: 'mac-arm64',
    platform: 'darwin',
    arch: 'arm64',
    builderPlatform: '--mac',
    builderArch: '--arm64',
  },
  'mac-x64': {
    name: 'mac-x64',
    platform: 'darwin',
    arch: 'x64',
    builderPlatform: '--mac',
    builderArch: '--x64',
  },
  'win-x64': {
    name: 'win-x64',
    platform: 'win32',
    arch: 'x64',
    builderPlatform: '--win',
    builderArch: '--x64',
  },
}

/**
 * Remove Windows signing configuration from package preparation subprocesses.
 * @param environment - Packaging command environment.
 * @returns A copy without Windows signing fields.
 */
export function withoutWindowsSigningEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment)
    .filter(([name]) => !name.startsWith(WINDOWS_SIGNING_ENV_PREFIX)))
}

/**
 * Select signing mode and strip unsigned-build credentials for packaging subprocesses.
 * @param environment - Target packaging environment.
 * @param unsigned - Whether to create a local artifact without release signing or notarization.
 * @returns Packaging environment without certificate inputs for unsigned builds.
 */
export function desktopElectronBuilderEnvironment(environment: NodeJS.ProcessEnv, unsigned: boolean): NodeJS.ProcessEnv {
  const selected: NodeJS.ProcessEnv = { ...environment, DSH_DESKTOP_UNSIGNED: unsigned ? '1' : '0' }
  // The bundled NSIS decoder cannot extract 7-Zip's automatic ARM64-filtered entries.
  if (environment.DSH_DESKTOP_TARGET_PLATFORM === 'win32') selected.ELECTRON_BUILDER_7Z_FILTER = 'BCJ'
  if (!unsigned) return selected
  return {
    ...Object.fromEntries(Object.entries(withoutWindowsSigningEnvironment(selected))
      .filter(([name]) => !/^(?:(?:WIN_)?CSC_|APPLE_|DSH_DESKTOP_MACOS_(?:SIGNING_|TEAM_ID$))/iu.test(name))),
    CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    DSH_DESKTOP_UNSIGNED: '1',
  }
}

/**
 * Remove upload-only COS credentials from every packaging subprocess.
 * @param environment - Packaging command environment.
 * @returns A copy without Desktop upload credentials.
 */
export function withoutDesktopUploadCredentials(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment)
    .filter(([name]) => !DESKTOP_UPLOAD_CREDENTIAL_ENV_NAMES.has(name)))
}

function isTargetName(value: string): value is DesktopBuildTarget {
  return Object.hasOwn(TARGETS, value)
}

function packageVersion(path: string, label: string): string {
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown }
  if (typeof manifest.version !== 'string' || manifest.version === '') {
    throw new Error(`desktop package: ${label} has no version`)
  }
  return manifest.version
}

/**
 * Record a completed native package after its runtime smoke succeeds.
 * @param target - Native platform and architecture.
 * @param environment - Exact build version, source and distribution inputs.
 * @param artifactsRoot - Directory containing the completed installer.
 * @returns Resolves after recording automatic qualification or the hashed manual installer.
 */
export async function writeDesktopReleaseRecord(
  target: DesktopPackageTarget,
  environment: NodeJS.ProcessEnv,
  artifactsRoot: string,
): Promise<void> {
  const desktopVersion = packageVersion(join(APP_ROOT, 'package.json'), 'desktop package')
  const dshVersion = packageVersion(join(REPOSITORY_ROOT, 'package.json'), 'dsh package')
  if (desktopVersion !== dshVersion) {
    throw new Error(`desktop package: desktop version ${desktopVersion} does not match dsh version ${dshVersion}`)
  }
  const buildVersion = resolveDesktopBuildVersion(environment, dshVersion)
  const packaged = resolveDesktopBuildCommit(environment)
  const base = `${desktopArtifactPrefix(environment)}-${buildVersion}-${target.name}`
  const manual = desktopManualDistribution(environment)
  let qualification: object
  if (manual) {
    if (environment.DSH_DESKTOP_UNSIGNED !== '1') throw new Error('desktop package: manual distribution requires unsigned packaging')
    const filename = `${base}-unsigned.${target.platform === 'darwin' ? 'dmg' : 'exe'}`
    const path = join(artifactsRoot, filename)
    qualification = {
      distributionMode: 'manual', qualification: 'unsigned', appId: resolveDesktopAppId(environment),
      channel: 'nightly', installer: { filename, ...await hashCompletedArtifact(path, 'manual installer') },
    }
  } else {
    const update = resolveDesktopAutoUpdateConfig(environment, target.platform, target.arch)
    // XinZhi ships only the fixed macOS and Windows targets; Linux keeps the upstream record without digests.
    const filenames = target.platform === 'linux'
      ? []
      : target.platform === 'darwin'
        ? [`${base}.dmg`, `${base}.zip`, `${base}.zip.blockmap`]
        : [`${base}.exe`, `${base}.exe.blockmap`]
    if (filenames.length > 0) filenames.push(desktopUpdateMetadataFilename(buildVersion, target.platform, update.channel))
    const artifacts = []
    for (const filename of filenames) {
      artifacts.push({ filename, ...await hashCompletedArtifact(join(artifactsRoot, filename), 'native artifact') })
    }
    qualification = {
      environment: update.environment, channel: update.channel, publicUrl: update.publicUrl,
      ...(artifacts.length === 0 ? {} : {
        appId: resolveDesktopAppId(environment), artifacts,
        ...(target.platform === 'darwin' && environment.DSH_DESKTOP_MACOS_SIGNING_MODE === 'self-signed'
          ? { signing: resolveMacOSSigningEnvironment(environment) } : {}),
        ...(target.platform === 'win32' && environment.DSH_DESKTOP_WINDOWS_SIGNING_MODE === 'self-signed'
          ? { signing: resolveWindowsFixedIdentity(environment) } : {}),
      }),
    }
  }
  const recordPath = join(artifactsRoot, desktopBuildRecordFilename(target.name))
  const temporaryPath = `${recordPath}.tmp`
  writeFileSync(temporaryPath, `${JSON.stringify({
    schemaVersion: 1,
    target: target.name,
    version: buildVersion,
    productVersion: dshVersion,
    distributionVersion: desktopDistributionVersion(environment, dshVersion),
    artifactPrefix: desktopArtifactPrefix(environment),
    downloadPrefix: desktopDownloadPrefix(environment),
    ...(environment.DSH_DESKTOP_LOCAL_TEST === '1' ? { localTest: true } : {}),
    ...qualification,
    // Upload reads this to tag the commit a production release was packaged from.
    ...packaged === undefined ? {} : { commit: packaged.commit, dirty: packaged.dirty },
  }, null, 2)}\n`)
  renameSync(temporaryPath, recordPath)
}

/**
 * Hash one completed artifact so upload can reject replacement after packaging.
 * @param path - Artifact written by packaging.
 * @param label - Name used in diagnostics.
 * @returns The stable size, SHA-256 and SHA-512 of the artifact.
 */
async function hashCompletedArtifact(path: string, label: string): Promise<{ size: number; sha256: string; sha512: string }> {
  const info = lstatSync(path)
  if (!info.isFile() || info.size === 0) throw new Error(`desktop package: ${label} must be a non-empty regular file`)
  const sha256 = createHash('sha256')
  const sha512 = createHash('sha512')
  let size = 0
  for await (const bytes of createReadStream(path)) { size += bytes.length; sha256.update(bytes); sha512.update(bytes) }
  if (size !== info.size) throw new Error(`desktop package: ${label} changed while hashing`)
  return { size, sha256: sha256.digest('hex'), sha512: sha512.digest('base64') }
}

/**
 * Resolve a named release target and reject hosts that cannot execute its packaged runtime.
 * @param name - One of the fixed Desktop release target names.
 * @param hostPlatform - Build-host Node.js platform.
 * @param hostArch - Build-host Node.js architecture.
 * @returns The target selectors shared by runtime preparation and electron-builder.
 */
export function resolveDesktopPackageTarget(
  name: string,
  hostPlatform: NodeJS.Platform = process.platform,
  hostArch: string = process.arch,
): DesktopPackageTarget {
  if (!isTargetName(name)) {
    throw new Error(`desktop package: unsupported target ${JSON.stringify(name)}; expected ${Object.keys(TARGETS).join(', ')}`)
  }
  const target = TARGETS[name]
  if (target.platform === 'linux' && (hostPlatform !== 'linux' || hostArch !== 'x64')) {
    throw new Error('desktop package: linux-x64 requires a Linux x64 build host')
  }
  if (target.platform === 'win32' && (hostPlatform !== 'win32' || hostArch !== 'x64')) {
    throw new Error('desktop package: win-x64 requires a Windows x64 build host')
  }
  if (target.platform === 'darwin' && hostPlatform !== 'darwin') {
    throw new Error(`desktop package: ${name} requires a macOS build host`)
  }
  if (name === 'mac-arm64' && hostArch !== 'arm64') {
    throw new Error('desktop package: mac-arm64 requires an Apple Silicon build host')
  }
  if (name === 'mac-x64' && hostArch !== 'arm64' && hostArch !== 'x64') {
    throw new Error('desktop package: mac-x64 requires an Intel Mac or Apple Silicon with Rosetta')
  }
  return target
}

interface DesktopPackageInvocation {
  readonly target: DesktopPackageTarget
  readonly directory: boolean
  readonly prepareOnly: boolean
  readonly unsigned: boolean
  /** Explicit unsigned manual Beta installer; never qualifies an automatic update feed. */
  readonly manualDistribution?: true
  readonly skipNotarization: boolean
  readonly check: boolean
  /** Optional distribution release family; omission retains the runtime product family. */
  readonly distributionVersion?: string
  /** Optional portable installer prefix; omission retains the upstream prefix. */
  readonly artifactPrefix?: string
  /** Optional relative update namespace; omission retains the upstream namespace. */
  readonly downloadPrefix?: string
  /** Build identifier to publish under, when this build does not publish the product version. */
  readonly requestedBuildVersion: string | undefined
  /** Repository-owned electron-builder configuration; omitted for the ordinary release entry. */
  readonly builderConfig?: string
  /** Validated private workspace directories packed beside the ordinary local package set. */
  readonly extraWorkspacePackageDirectories?: readonly string[]
  /** Actual builder product filename shared by prepared launchers and packaged-runtime checks. */
  readonly executableName?: string
  /** Explicit local unsigned identity; signed releases retain the platform dotenv setting. */
  readonly unsignedAppId?: string
}

/** Resolve one readable builder configuration from this source checkout. */
function resolveBuilderConfig(value: string): string {
  if (value.trim() === '') throw new Error('desktop package: --builder-config requires a value')
  const path = realpathSync(resolve(REPOSITORY_ROOT, value))
  const source = relative(realpathSync(REPOSITORY_ROOT), path)
  if (source === '..' || source.startsWith(`..${sep}`) || isAbsolute(source) || !statSync(path).isFile()) {
    throw new Error('desktop package: --builder-config must select a file inside the source checkout')
  }
  return path
}

/** Resolve exact private package names without accepting shell commands or arbitrary directories. */
function resolveExtraWorkspacePackages(names: readonly string[]): readonly string[] {
  if (new Set(names).size !== names.length) throw new Error('desktop package: extra workspace packages must be unique')
  const requested = new Set(names)
  const selected = new Map<string, string>()
  const version = packageVersion(join(REPOSITORY_ROOT, 'package.json'), 'root dsh package')
  for (const path of globSync([...releaseFamily('dsh').patterns], { cwd: REPOSITORY_ROOT })) {
    const manifest: unknown = JSON.parse(readFileSync(join(REPOSITORY_ROOT, path), 'utf8'))
    if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)
      || !('name' in manifest) || typeof manifest.name !== 'string' || !requested.has(manifest.name)) continue
    const firstParty = manifest.name.startsWith('@deepseek-ai/')
    const versionMatches = 'version' in manifest && (firstParty
      ? manifest.version === version
      : typeof manifest.version === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(manifest.version))
    if (!('private' in manifest) || manifest.private !== true || !versionMatches) {
      throw new Error(firstParty
        ? `desktop package: ${manifest.name} must be private and match the root release version`
        : `desktop package: ${manifest.name} must be private and declare a semver version`)
    }
    if (manifest.name === '@deepseek-ai/dsh-desktop-host' || selected.has(manifest.name)) {
      throw new Error(`desktop package: ${manifest.name} is already selected for packing`)
    }
    selected.set(manifest.name, resolve(REPOSITORY_ROOT, dirname(path)))
  }
  return names.map((name) => {
    const directory = selected.get(name)
    if (directory === undefined) throw new Error(`desktop package: no private DSH workspace package named ${name}`)
    return directory
  })
}

function hostTargetName(platform: NodeJS.Platform, arch: string): DesktopBuildTarget {
  const name = `${platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : platform}-${arch}`
  if (!isTargetName(name)) throw new Error(`desktop package: unsupported build host ${platform}-${arch}`)
  return name
}

/**
 * Parse the fixed-target packaging command line.
 * @param argv - Arguments after the script entry point.
 * @param hostPlatform - Build-host Node.js platform.
 * @param hostArch - Build-host Node.js architecture.
 * @returns The validated target and whether to emit an unpacked directory.
 */
export function parseDesktopPackageInvocation(
  argv: readonly string[],
  hostPlatform: NodeJS.Platform = process.platform,
  hostArch: string = process.arch,
): DesktopPackageInvocation {
  const { values, positionals } = parseArgs({
    // `pnpm run <script> -- --build-version x` forwards the separator itself, and the script's own
    // preset arguments come first, so it can land anywhere; parseArgs would read the rest as targets.
    args: argv.filter(argument => argument !== '--'),
    allowPositionals: true,
    options: {
      dir: { type: 'boolean', default: false },
      'prepare-only': { type: 'boolean', default: false },
      unsigned: { type: 'boolean', default: false },
      'manual-distribution': { type: 'boolean', default: false },
      'skip-notarization': { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
      'build-version': { type: 'string' },
      'distribution-version': { type: 'string' },
      'artifact-prefix': { type: 'string' },
      'download-prefix': { type: 'string' },
      'builder-config': { type: 'string' },
      'extra-workspace-package': { type: 'string', multiple: true },
      'executable-name': { type: 'string' },
      'app-id': { type: 'string' },
    },
  })
  if (positionals.length > 1) throw new Error('desktop package: expected at most one target')
  const name = positionals[0] ?? hostTargetName(hostPlatform, hostArch)
  if (values.unsigned && values['prepare-only']) throw new Error('desktop package: --unsigned cannot use --prepare-only')
  if (values['manual-distribution']) {
    desktopManualDistribution({ DSH_DESKTOP_DISTRIBUTION_MODE: 'manual', DSH_DESKTOP_DISTRIBUTION_VERSION: values['distribution-version'] })
    if (!values.unsigned || values.dir || values['prepare-only']) throw new Error('desktop package: manual distribution requires a complete unsigned installer')
    if (!name.startsWith('mac-') && name !== 'win-x64') throw new Error('desktop package: manual distribution requires a macOS or Windows target')
  }
  if (values['app-id'] !== undefined && !values.unsigned) {
    throw new Error('desktop package: --app-id is limited to unsigned builds; signed identity belongs in the platform dotenv file')
  }
  if (values['skip-notarization'] && (!name.startsWith('mac-') || values.unsigned || values['prepare-only'])) {
    throw new Error('desktop package: --skip-notarization requires a signed macOS build, without --prepare-only')
  }
  const requestedBuildVersion = values['build-version']?.trim()
  if (values['build-version'] !== undefined && (requestedBuildVersion === undefined || requestedBuildVersion === '')) {
    throw new Error('desktop package: --build-version requires a value')
  }
  return {
    target: resolveDesktopPackageTarget(name, hostPlatform, hostArch),
    directory: values.dir,
    prepareOnly: values['prepare-only'],
    unsigned: values.unsigned,
    ...(values['manual-distribution'] ? { manualDistribution: true as const } : {}),
    skipNotarization: values['skip-notarization'],
    check: values.check,
    requestedBuildVersion,
    ...(values['distribution-version'] === undefined ? {} : { distributionVersion: desktopDistributionVersion({ DSH_DESKTOP_DISTRIBUTION_VERSION: values['distribution-version'] }, '') }),
    ...(values['artifact-prefix'] === undefined ? {} : { artifactPrefix: desktopArtifactPrefix({ DSH_DESKTOP_ARTIFACT_PREFIX: values['artifact-prefix'] }) }),
    ...(values['download-prefix'] === undefined ? {} : { downloadPrefix: desktopDownloadPrefix({ DSH_DESKTOP_DOWNLOAD_PREFIX: values['download-prefix'] }) }),
    ...(values['builder-config'] === undefined ? {} : { builderConfig: resolveBuilderConfig(values['builder-config']) }),
    ...(values['extra-workspace-package'] === undefined ? {} : {
      extraWorkspacePackageDirectories: resolveExtraWorkspacePackages(values['extra-workspace-package']),
    }),
    ...(values['executable-name'] === undefined ? {} : {
      executableName: resolveDesktopExecutableName(values['executable-name']),
    }),
    ...(values['app-id'] === undefined ? {} : {
      unsignedAppId: resolveDesktopAppId({ DSH_DESKTOP_APP_ID: values['app-id'] }),
    }),
  }
}

/**
 * Build the electron-builder command arguments for one validated target.
 * @param target - Supported release target.
 * @param directory - Whether to stop at an unpacked application directory.
 * @param artifact - Optional single artifact built from an existing signed application.
 * @param builderConfig - Validated explicit configuration, or the ordinary release entry.
 * @returns Arguments that keep publishing under the separate validated upload command.
 */
export function desktopElectronBuilderArguments(
  target: DesktopPackageTarget,
  directory: boolean,
  artifact?: DesktopPrepackagedArtifact,
  builderConfig: string = 'electron-builder.config.mjs',
): readonly string[] {
  return [
    'exec',
    'electron-builder',
    '--config',
    builderConfig,
    target.builderPlatform,
    ...(artifact === undefined ? [] : [artifact.format]),
    target.builderArch,
    '--publish',
    'never',
    ...(directory ? ['--dir'] : []),
    ...(artifact === undefined ? [] : [
      ...(target.platform === 'darwin' ? ['--config.mac.notarize=false'] : []),
      '--prepackaged', artifact.appPath,
      '--config.directories.output', artifact.output,
    ]),
  ]
}

function runPnpm(
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = APP_ROOT,
  run?: ReturnType<typeof createPackagingRun>,
): Promise<void> {
  const pnpmEntry = process.env.npm_execpath
  if (pnpmEntry === undefined || pnpmEntry === '') {
    throw new Error('desktop package: invoke this script through a pnpm package command')
  }
  if (run !== undefined) return run.run(args.join(' '), process.execPath, [pnpmEntry, ...args], { cwd, env })
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [pnpmEntry, ...args], {
      cwd,
      env,
      stdio: 'inherit',
    })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`desktop package: pnpm ${args.join(' ')} exited with ${String(code ?? signal)}`))
    })
  })
}

/**
 * Resolve the version one run publishes from what its command line asked for.
 * @param invocation - Validated packaging request.
 * @param productVersion - Version the manifests declare.
 * @param environment - Release settings, which name the bucket automatic numbering reads.
 * @returns The product version, the requested version, or the next free index for today.
 */
async function resolveRequestedBuildVersion(
  invocation: DesktopPackageInvocation,
  productVersion: string,
  environment: NodeJS.ProcessEnv,
): Promise<string> {
  const requested = invocation.requestedBuildVersion
  if (requested === undefined) return productVersion
  if (requested !== AUTOMATIC_BUILD_VERSION) return validateDesktopBuildVersion(requested, productVersion)
  if (invocation.target.name === 'linux-x64') throw new Error('desktop package: Linux local builds require an explicit build version for version overrides')
  const paths = desktopTargetBuildPaths(invocation.target.name, environment)
  return suggestDesktopBuildVersion({
    productVersion, target: invocation.target.name,
    // Machine presets own packaging, not upload credentials; local auto numbering uses existing artifacts.
    environment: environment.DSH_PACKAGING_PRESET === undefined ? environment : {},
    // Unsigned builds land beside the signed output, so numbering has to read the directory this run writes.
    artifactsRoot: desktopArtifactOutput(paths, invocation).directory,
  })
}

async function main(): Promise<void> {
  const invocation = parseDesktopPackageInvocation(process.argv.slice(2))
  const { target } = invocation
  if (invocation.skipNotarization) {
    process.stdout.write('desktop package: skipping notarization and stapling; internal debugging only, not qualified for distribution or update publishing\n')
  }
  const environment = (target.platform !== 'win32' && invocation.unsigned)
    ? localUnsignedPackageEnvironment()
    : loadDesktopPackageEnvironment(target.platform, process.env, APP_ROOT, {
      unsigned: invocation.unsigned, prepareOnly: invocation.prepareOnly,
    })
  if (invocation.distributionVersion !== undefined) environment.DSH_DESKTOP_DISTRIBUTION_VERSION = invocation.distributionVersion
  if (invocation.manualDistribution) environment.DSH_DESKTOP_DISTRIBUTION_MODE = 'manual'
  if (invocation.artifactPrefix !== undefined) environment.DSH_DESKTOP_ARTIFACT_PREFIX = invocation.artifactPrefix
  if (invocation.downloadPrefix !== undefined) environment.DSH_DESKTOP_DOWNLOAD_PREFIX = invocation.downloadPrefix
  if (invocation.unsignedAppId !== undefined) environment.DSH_DESKTOP_APP_ID = invocation.unsignedAppId
  const productVersion = packageVersion(join(APP_ROOT, 'package.json'), 'desktop package')
  // Release settings come from the selected configuration files, so the version this run publishes is an
  // argument; the environment variable below only carries it to the child processes that build.
  const buildVersion = await resolveRequestedBuildVersion(invocation, desktopDistributionVersion(environment, productVersion), environment)
  environment[DESKTOP_BUILD_VERSION_ENV] = buildVersion
  if (invocation.check) {
    validateDesktopPackageEnvironment(environment, target, invocation)
    await requireDesktopToolchain(target.platform, environment)
    process.stdout.write(`desktop package: ${target.name} would build ${buildVersion}; local configuration and toolchain valid, signing and notarization were not attempted\n`)
    return
  }
  process.stdout.write(`desktop package: ${target.name} builds ${buildVersion}${buildVersion === productVersion ? '' : ` for product version ${productVersion}`}\n`)
  const packaged = readDesktopBuildCommit(REPOSITORY_ROOT)
  Object.assign(environment, desktopBuildCommitEnvironment(packaged))
  const secrets = Object.entries(environment).filter(([name]) => /KEY|SECRET|TOKEN|PASSWORD|APPLE_ID/iu.test(name)).map(([, value]) => value ?? '')
  const run = createPackagingRun(join(APP_ROOT, '.desktop-build', 'packaging-runs'), {
    target: target.name, unsigned: invocation.unsigned, skipNotarization: invocation.skipNotarization,
    directory: invocation.directory, prepareOnly: invocation.prepareOnly,
    version: buildVersion, productVersion, node: process.version,
    commit: packaged.commit,
    dirty: packaged.dirty,
  }, { parallel: true, secrets })
  console.log(`DESKTOP_PACKAGING_RECORD ${run.directory}`)
  const previousDirectory = process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
  process.env.DSH_DESKTOP_PACKAGING_RUN_DIR = run.directory
  let success = false
  try {
    await packagingStep(run.directory, 'configuration', async () => { validateDesktopPackageEnvironment(environment, target, invocation) }, secrets)
    await packagingStep(run.directory, 'toolchain', () => requireDesktopToolchain(target.platform, environment), secrets)
    if (target.platform === 'darwin') {
      const settings = resolveMacOSPackageSettings(environment)
      recordPackagingEvent(run.directory, { type: 'macos-settings', packConcurrency: settings.packConcurrency, zipCompressionLevel: settings.zipCompressionLevel,
        downloadProxyConfigured: settings.downloadProxy !== undefined,
        notarizationProxyConfigured: settings.notarizationProxy !== undefined })
      await packagingStep(run.directory, 'macos-package', () => invocation.unsigned
        ? packageTarget(invocation, environment, run)
        : withMacOSSigningKeychain(environment, signingEnvironment => packageTarget(invocation, signingEnvironment, run)), secrets)
    } else {
      await packagingStep(run.directory, target.platform === 'linux' ? 'linux-package' : 'windows-package', () => packageTarget(invocation, environment, run), secrets)
    }
    success = true
  } catch (error) {
    process.stderr.write(`${packagingErrorDetails(error, secrets)}\n`)
    process.stderr.write(`desktop package: failed; see ${run.directory}/events.jsonl\n`)
    process.exitCode = 1
  } finally {
    if (previousDirectory === undefined) delete process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
    else process.env.DSH_DESKTOP_PACKAGING_RUN_DIR = previousDirectory
    run.finish(success)
  }
  if (success && target.platform === 'darwin' && !invocation.directory && !invocation.prepareOnly) {
    const paths = desktopTargetBuildPaths(target.name, environment)
    const output = desktopArtifactOutput(paths, invocation)
    const filename = `${desktopArtifactPrefix(environment)}-${buildVersion}-mac-${target.arch}${output.suffix}.dmg`
    console.log(`DMG: ${join(output.directory, filename)}`)
  }
}

/**
 * Prepare one release only after its signing preflight, without publishing from the builder.
 * @param invocation Validated host, target and packaging mode.
 * @param environment File-owned release configuration.
 * @param run Persistent stage supervisor; required for signed Windows packaging and enabled for all release commands.
 * @returns Resolves after preparation or complete packaging; any failed stage prevents a release record.
 */
export async function packageTarget(
  invocation: DesktopPackageInvocation,
  environment: NodeJS.ProcessEnv,
  run: ReturnType<typeof createPackagingRun> | undefined,
): Promise<void> {
  const { target } = invocation
  const execute = (args: readonly string[], env: NodeJS.ProcessEnv, cwd: string = APP_ROOT) => runPnpm(args, env, cwd, run)
  const executableName = resolveDesktopExecutableName(invocation.executableName)
  const executableArguments = invocation.executableName === undefined ? [] : ['--executable-name', executableName]
  const smokeArguments = ['exec', 'tsx', 'scripts/smoke-packaged-runtime.ts', ...executableArguments]
  const journal = target.platform === 'darwin' ? process.env.DSH_DESKTOP_PACKAGING_RUN_DIR : undefined
  const proxyEvent = (status: string) => { if (journal) recordPackagingEvent(journal, { type: 'notarization-proxy', status }) }
  const mac = target.platform === 'darwin' ? resolveMacOSPackageSettings(environment) : undefined
  const selfSigned = target.platform === 'darwin' && !invocation.unsigned
    && environment.DSH_DESKTOP_MACOS_SIGNING_MODE === 'self-signed'
  const packConcurrency = target.platform === 'win32' ? resolveWindowsPackageSettings(environment).packConcurrency : mac?.packConcurrency
  const packArguments = packConcurrency === undefined ? [] : ['--concurrency', String(packConcurrency)]
  const buildPaths = desktopTargetBuildPaths(target.name, environment)
  const artifactsRoot = desktopArtifactOutput(buildPaths, invocation).directory
  if (invocation.manualDistribution || (!invocation.prepareOnly && !invocation.unsigned && !invocation.skipNotarization)) {
    const releaseRecordPath = join(artifactsRoot, desktopBuildRecordFilename(target.name))
    rmSync(releaseRecordPath, { force: true })
    rmSync(`${releaseRecordPath}.tmp`, { force: true })
  }
  const buildEnv = withoutWindowsSigningEnvironment(withoutDesktopUploadCredentials(
    desktopElectronBuilderEnvironment(environment, invocation.unsigned)))
  const targetEnv: NodeJS.ProcessEnv = {
    ...buildEnv,
    ...(target.platform === 'win32' && environment.DSH_DESKTOP_WINDOWS_SIGNING_MODE === 'self-signed' ? {
      DSH_DESKTOP_WINDOWS_SIGNING_MODE: environment.DSH_DESKTOP_WINDOWS_SIGNING_MODE,
      DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256: environment.DSH_DESKTOP_WINDOWS_CERTIFICATE_SHA256,
      DSH_DESKTOP_WINDOWS_CER_FILE: environment.DSH_DESKTOP_WINDOWS_CER_FILE,
    } : {}),
    DSH_DESKTOP_MACOS_SKIP_NOTARIZATION: invocation.skipNotarization ? '1' : '0',
    DSH_DESKTOP_TARGET_PLATFORM: target.platform,
    DSH_DESKTOP_TARGET_ARCH: target.arch,
  }
  const downloadEnv = macOSDownloadEnvironment(targetEnv, mac?.downloadProxy)
  const electronBuilderEnv = desktopElectronBuilderEnvironment(downloadEnv, invocation.unsigned)
  if (target.platform === 'win32') {
    electronBuilderEnv.ELECTRON_BUILDER_COMPRESSION_LEVEL = String(resolveWindowsPackageSettings(environment).compressionLevel)
  }
  for (const name of WINDOWS_SIGNING_ENV_NAMES) {
    if (!invocation.unsigned && environment[name] !== undefined) electronBuilderEnv[name] = environment[name]
  }
  const signPrimaryRuntime = target.platform === 'win32' && !invocation.unsigned && !invocation.prepareOnly
  const signedStage = async (stage: string, operation: () => Promise<void>): Promise<void> => {
    if (!signPrimaryRuntime) return operation()
    if (run === undefined) throw new Error('desktop package: signed Windows packaging requires a supervised run')
    const controller = new AbortController()
    const interrupted = (): void => controller.abort()
    const detach = (): void => {
      process.removeListener('SIGINT', interrupted)
      process.removeListener('SIGTERM', interrupted)
    }
    process.once('SIGINT', interrupted)
    process.once('SIGTERM', interrupted)
    try {
      const options = { stage, signal: controller.signal, record: (event: object): void => recordPackagingEvent(run.directory, event) }
      await withWindowsSigningStage(options, async () => {
        detach()
        await operation()
      })
    } finally { detach() }
  }
  if (signPrimaryRuntime) {
    if (run === undefined) throw new Error('desktop package: signed Windows packaging requires a supervised run')
    await signedStage('preflight', async () => {
      await prepareWindowsSignatureCacheDirectory(resolveWindowsSignatureCacheDirectory(environment))
      await run.run('preflight:windows-signing', process.execPath,
        ['--import', 'tsx/esm', join(APP_ROOT, 'scripts/windows-signing-preflight.ts')],
        { cwd: APP_ROOT, env: electronBuilderEnv, timeoutMs: 60_000 })
    })
  }
  await execute(invocation.unsigned ? ['run', 'build', '--profile', 'local'] : ['run', 'build:official'], buildEnv, REPOSITORY_ROOT)
  if (target.platform === 'darwin' || target.platform === 'win32') await execute(['run', 'build:native', '--arch', target.arch], buildEnv)
  let preparationFailure: { error: unknown } | undefined
  const executePreparation = async (args: readonly string[], env: NodeJS.ProcessEnv, cwd?: string): Promise<void> => {
    if (preparationFailure !== undefined) throw preparationFailure.error
    try { await execute(args, env, cwd) }
    catch (error) { preparationFailure ??= { error }; throw error }
  }
  if (target.platform === 'win32') {
    const clearHelperOutput = (output: string, executable: string): void => {
      try {
        rmSync(output, { recursive: true, force: true })
      } catch (cause) {
        throw new Error(`desktop package: cannot clear ${output}; stop any running ${executable} and retry`, { cause })
      }
    }
    await packagingStep(run?.directory, 'windows:cua-helper', async () => {
      const provider = 'packages/computer-use/cua-windows'
      clearHelperOutput(join(REPOSITORY_ROOT, provider, 'native/bin', `win-${target.arch}`), 'dsh-cua-windows.exe')
      const script = `build:native:${target.arch}`
      await executePreparation(['--dir', provider, 'run', script], buildEnv, REPOSITORY_ROOT)
      // dotnet publish leaves intermediate PE files in native/.build; do not let electron-builder copy and sign them.
      rmSync(join(REPOSITORY_ROOT, provider, 'native/.build'), { recursive: true, force: true })
    })
    await packagingStep(run?.directory, 'windows:app-cast-helper', async () => {
      const provider = 'packages/computer-use/app-cast'
      // The package ships every Windows helper under this directory, so a helper left for another CPU goes too.
      clearHelperOutput(join(REPOSITORY_ROOT, provider, 'native/bin'), 'dsh-app-cast-helper.exe')
      await executePreparation(['--dir', provider, 'run', 'build:native', '--arch', target.arch],
        nativeBuildEnvironment(target.arch, buildEnv), REPOSITORY_ROOT)
    })
  }
  const pack = async (): Promise<void> => {
    await executePreparation([
      ...(invocation.unsigned
        ? ['exec', 'tsx', 'apps/desktop/scripts/pack-local-packages.ts']
        : ['run', 'release:pack', '--family', 'dsh']),
      '--out', buildPaths.packedDsh, ...packArguments,
    ], buildEnv, REPOSITORY_ROOT)
    await executePreparation([
      '--dir',
      'apps/desktop-host',
      'pack',
      '--pack-destination',
      buildPaths.packedDsh,
    ], buildEnv, REPOSITORY_ROOT)
    for (const directory of invocation.extraWorkspacePackageDirectories ?? []) {
      await executePreparation(['--dir', directory, 'pack', '--pack-destination', buildPaths.packedDsh], buildEnv, REPOSITORY_ROOT)
    }
    await executePreparation(['run', 'release:pack', '--family', 'vendor', '--out', buildPaths.packedVendor, ...packArguments], buildEnv, REPOSITORY_ROOT)
    rmSync(buildPaths.packedLandlock, { recursive: true, force: true })
    mkdirSync(buildPaths.packedLandlock, { recursive: true })
    await executePreparation(['--dir', 'native/system', 'run', 'build:ts'], buildEnv, REPOSITORY_ROOT)
    await executePreparation([
      '--dir',
      'native/system/packages/entry',
      'pack',
      '--pack-destination',
      buildPaths.packedLandlock,
    ], buildEnv, REPOSITORY_ROOT)
  }
  const prepareRuntime = () => executePreparation(
    ['run', 'prepare:runtime', ...(signPrimaryRuntime ? ['--defer-primary-runtime-smoke'] : []), ...executableArguments], downloadEnv)
  if (target.platform === 'win32') {
    const results = await Promise.allSettled([pack(), prepareRuntime()])
    for (const result of results) if (result.status === 'rejected') throw result.reason
  } else {
    await pack()
    await prepareRuntime()
  }
  if (signPrimaryRuntime) await execute(['run', 'sign:primary-runtime'], electronBuilderEnv)
  await execute(['run', 'prepare:packages'], targetEnv)
  await execute(['run', 'prepare:dsh', ...(signPrimaryRuntime ? ['--defer-runtime-smoke'] : [])], downloadEnv)
  if (signPrimaryRuntime) await execute(['run', 'sign:primary-runtime', '--dsh'], electronBuilderEnv)
  if (invocation.prepareOnly) return
  const buildMacArtifact = (artifact: DesktopPrepackagedArtifact) => execute(
    desktopElectronBuilderArguments(target, false, artifact, invocation.builderConfig), artifact.format === 'zip'
      ? { ...electronBuilderEnv, ELECTRON_BUILDER_COMPRESSION_LEVEL: String(mac?.zipCompressionLevel) }
      : electronBuilderEnv)
  if (target.platform === 'darwin' && !invocation.unsigned && !invocation.skipNotarization && !selfSigned && !invocation.directory) {
    await execute([
      ...desktopElectronBuilderArguments(target, true, undefined, invocation.builderConfig),
      '--config.mac.notarize=false',
    ], electronBuilderEnv)
    await execute(smokeArguments, targetEnv)
    await withMacOSNotarizationProxy(mac?.notarizationProxy, () => packageMacOSArtifacts({
      arch: target.arch,
      // electron-builder named these artifacts after the published version, so locating them uses the same identifier.
      version: resolveDesktopBuildVersion(environment, packageVersion(join(APP_ROOT, 'package.json'), 'desktop package')),
      artifactsRoot: buildPaths.artifacts,
      environment: electronBuilderEnv,
      ...(invocation.executableName === undefined ? {} : {
        appPath: join(buildPaths.artifacts, target.arch === 'arm64' ? 'mac-arm64' : 'mac', `${executableName}.app`),
      }),
    }, buildMacArtifact), undefined, undefined, proxyEvent)
  } else if (target.platform === 'darwin' && !invocation.unsigned && !invocation.skipNotarization && !selfSigned) {
    await execute([
      ...desktopElectronBuilderArguments(target, true, undefined, invocation.builderConfig), '--config.mac.notarize=false',
    ], electronBuilderEnv)
    await execute(smokeArguments, targetEnv)
    const appPath = join(buildPaths.artifacts, target.arch === 'arm64' ? 'mac-arm64' : 'mac', `${executableName}.app`)
    await withMacOSNotarizationProxy(mac?.notarizationProxy,
      () => notarizeMacOS({ appPath, ...resolveMacOSNotarizationEnvironment(environment) }), undefined, undefined, proxyEvent)
  } else {
    if (target.platform === 'darwin' && invocation.skipNotarization && !invocation.directory) {
      await execute(desktopElectronBuilderArguments(target, true, undefined, invocation.builderConfig), electronBuilderEnv)
      const appPath = join(artifactsRoot, target.arch === 'arm64' ? 'mac-arm64' : 'mac', `${executableName}.app`)
      for (const format of ['dmg', 'zip'] as const) {
        await buildMacArtifact({ format, appPath, output: artifactsRoot })
      }
    } else {
      await signedStage('artifacts', () => execute(
        desktopElectronBuilderArguments(target, invocation.directory, undefined, invocation.builderConfig), electronBuilderEnv,
      ))
    }
    await execute([...smokeArguments,
      ...(invocation.unsigned ? ['--unsigned'] : []), ...(invocation.skipNotarization ? ['--skip-notarization'] : [])], targetEnv)
  }
  if (invocation.manualDistribution || (!invocation.directory && !invocation.unsigned && !invocation.skipNotarization)) {
    await writeDesktopReleaseRecord(target, electronBuilderEnv, artifactsRoot)
  }
  if (journal) recordPackagingEvent(journal, { type: 'artifacts', directory: artifactsRoot })
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) await main()
