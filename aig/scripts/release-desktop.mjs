/** Build or upload an explicit XinZhi distribution through the native packaging commands. */
import { parseArgs } from 'node:util'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { parse } from 'semver'
import { xinZhiReleaseIdentity } from '../desktop/release-identity.mjs'
import { readDeployment } from '../desktop/deployment.mjs'
import { loadDesktopPackageEnvironment } from '../../apps/desktop/scripts/desktop-package-environment.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** Validate the release number independently from the upstream runtime version. */
export function xinZhiReleasePlan(channel, version, target, invitedManual = false) {
  const identity = xinZhiReleaseIdentity(channel)
  const parsed = typeof version === 'string' ? parse(version) : null
  if (identity === undefined || parsed === null || parsed.version !== version || parsed.build.length !== 0) {
    throw new Error('XinZhi release: explicit channel and canonical version are required')
  }
  const suffix = parsed.prerelease
  if (channel === 'local' && !(suffix.length === 3 && suffix[0] === 'local'
    && /^\d{8}$/u.test(String(suffix[1])) && typeof suffix[2] === 'number' && suffix[2] > 0)
    || channel === 'beta' && !(suffix.length === 1 && suffix[0] === 'beta')
    || channel === 'prod' && suffix.length !== 0) throw new Error('XinZhi release: version does not match the channel')
  if (!['mac-arm64', 'mac-x64', 'win-x64'].includes(target)) throw new Error('XinZhi release: unsupported target')
  if (invitedManual && (channel !== 'beta' || !['mac-arm64', 'win-x64'].includes(target))) {
    throw new Error('XinZhi release: invited manual packages are limited to Beta mac-arm64 and win-x64')
  }
  return { ...identity, version, target, artifactPrefix: 'Xinzhi', ...(invitedManual ? { distributionMode: 'manual' } : {}) }
}

/** Arguments shared by native package and upload validation. */
export function xinZhiDistributionArguments(plan) {
  return ['--distribution-version', plan.version, '--artifact-prefix', plan.artifactPrefix, '--download-prefix', plan.downloadPrefix,
    ...(plan.distributionMode === 'manual' ? ['--manual-distribution'] : [])]
}

/**
 * Whether a release target needs the signed macOS Computer Use helper staged before native packaging.
 * Windows builds its Computer Use helper in the native packaging stages.
 * @param {string} target - Selected release target.
 * @returns {boolean} True for macOS targets.
 */
export function xinZhiStagesMacCuaHelper(target) {
  return target.startsWith('mac-')
}

/** Execute only the explicitly selected action; plan never builds, signs or uploads. */
export function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    channel: { type: 'string' }, version: { type: 'string' }, target: { type: 'string' },
    deployment: { type: 'string' }, phase: { type: 'string' }, check: { type: 'boolean', default: false },
    'invited-manual': { type: 'boolean', default: false },
    'self-signed': { type: 'boolean', default: false },
  } })
  const action = positionals[0]
  if (positionals.length !== 1 || !['plan', 'package', 'upload'].includes(action)) {
    throw new Error('Usage: release-desktop.mjs plan|package|upload --channel local|beta|prod --version VERSION --target TARGET [--invited-manual|--self-signed] [--deployment FILE] [--check]')
  }
  const plan = xinZhiReleasePlan(values.channel, values.version, values.target, values['invited-manual'])
  let localTest = false
  if (values['self-signed'] && (plan.distributionMode === 'manual' || plan.edition === 'local' || !['mac-arm64', 'win-x64'].includes(plan.target))) {
    throw new Error('XinZhi release: self-signed releases require native Beta/production mac-arm64 or win-x64')
  }
  if (action === 'plan') { process.stdout.write(`${JSON.stringify({ ...plan, ...(values['self-signed'] ? { signingMode: 'self-signed', ...(plan.target === 'mac-arm64' ? { notarization: 'not-notarized' } : {}) } : {}) }, null, 2)}\n`); return 0 }
  if (plan.target === 'mac-arm64' && plan.edition !== 'local' && plan.distributionMode !== 'manual') {
    const settings = loadDesktopPackageEnvironment('darwin')
    localTest = settings.DSH_DESKTOP_LOCAL_TEST === '1'
    if ((settings.DSH_DESKTOP_MACOS_SIGNING_MODE === 'self-signed') !== values['self-signed']) {
      throw new Error('XinZhi release: --self-signed must match the selected platform signing configuration')
    }
  }
  if (plan.target === 'win-x64' && plan.edition !== 'local' && plan.distributionMode !== 'manual') {
    const settings = loadDesktopPackageEnvironment('win32')
    if ((settings.DSH_DESKTOP_WINDOWS_SIGNING_MODE === 'self-signed') !== values['self-signed']) {
      throw new Error('XinZhi release: --self-signed must match the selected Windows signing configuration')
    }
  }
  const environment = { ...process.env, XINZHI_RELEASE_CHANNEL: plan.edition, DSH_DESKTOP_UPDATE_CHANNEL: plan.channel }
  if (values['self-signed']) environment.XINZHI_SELF_SIGNED_RELEASE = '1'
  const common = xinZhiDistributionArguments(plan)
  let entry
  let args
  if (action === 'upload') {
    if (plan.edition === 'local') throw new Error('XinZhi release: local packages cannot enter public distribution')
    if (values.check) throw new Error('XinZhi release: use plan to inspect upload inputs; upload has external side effects')
    if (!['binaries', 'feed'].includes(values.phase)) throw new Error('XinZhi release: upload requires --phase binaries or --phase feed')
    if (plan.distributionMode === 'manual' && values.phase !== 'binaries') throw new Error('XinZhi release: manual distribution cannot publish an update feed')
    entry = 'apps/desktop/scripts/upload-target.ts'
    args = [plan.target, ...common, '--no-tag', '--phase', values.phase]
  } else {
    if (!values.deployment) throw new Error('XinZhi release: packaging requires an explicit deployment JSON')
    const deployment = resolve(values.deployment)
    readDeployment(deployment, { allowLoopbackHttp: localTest })
    environment.XINZHI_DESKTOP_CONFIG_FILE = deployment
    entry = 'apps/desktop/scripts/package-target.ts'
    args = [plan.target, ...common, '--builder-config', 'aig/desktop/electron-builder.config.mjs', '--executable-name', plan.executable,
      ...['@deepseek-ai/dsh-aig-platform', '@deepseek-ai/dsh-aig-model', '@deepseek-ai/dsh-client-aig-office',
        'dsh-redline', '@xmanrui/dsh-im', 'dsh-better-sidebar']
        .flatMap(name => ['--extra-workspace-package', name]),
      ...(plan.edition === 'local' || plan.distributionMode === 'manual' ? ['--unsigned', '--app-id', plan.appId] : []), ...(values.check ? ['--check'] : [])]
  }
  if (action === 'package' && xinZhiStagesMacCuaHelper(plan.target)) {
    const staged = spawnSync(process.execPath, [fileURLToPath(new URL('../desktop/stage-cua-helper.mjs', import.meta.url))], { stdio: 'inherit' })
    if (staged.status !== 0) throw new Error('XinZhi release: CUA helper staging failed')
  }
  const child = spawnSync(process.execPath, ['--import', 'tsx/esm', entry, ...args], { cwd: root, env: environment, stdio: 'inherit' })
  if (child.error) throw new Error('XinZhi release: native command could not start', { cause: child.error })
  return child.status ?? 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.exitCode = main(process.argv.slice(2)) }
  catch (error) { process.stderr.write(`${error instanceof Error ? error.message : 'XinZhi release failed'}\n`); process.exitCode = 1 }
}
