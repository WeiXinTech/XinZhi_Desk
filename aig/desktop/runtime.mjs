/** Approved EX01 path injection before any native Desktop main module evaluates. */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { homedir, userInfo } from 'node:os'
import { fileURLToPath } from 'node:url'

/** Bundles earlier XinZhi releases preinstalled but the current composition retires, even from user profiles. */
export const XINZHI_RETIRED_BUNDLES = Object.freeze(['dsh-cost-meter', '@magonglei/session-status-colors'])

/** Official optional bundles that stay available in the plugin page but off by default. */
export const XINZHI_DEFAULT_OFF_BUNDLES = Object.freeze([
  '@deepseek-ai/dsh-experimental-forge-bundle',
  '@deepseek-ai/dsh-experimental-terminal-bundle',
  '@deepseek-ai/dsh-feishu',
  '@deepseek-ai/dsh-wecom',
  '@deepseek-ai/dsh-dingtalk',
  '@deepseek-ai/dsh-tencent-meeting',
  '@deepseek-ai/dsh-notion',
  '@deepseek-ai/dsh-tencent-docs',
  '@deepseek-ai/dsh-linear',
])

/** Global instructions copied from the git-maintained template into $DSH_HOME/AGENTS.md. */
export const XINZHI_GLOBAL_INSTRUCTIONS = readFileSync(fileURLToPath(new URL('./global-instructions.md', import.meta.url)), 'utf8')

/** Saved install scope for the bundled xinzhi-cli and xinzhi Skill. */
const XINZHI_TOOLS_STATE_FILE = 'xinzhi-tools.json'

/**
 * Read the chosen install scope; an absent or invalid state defaults to client-only.
 * @param {string} home - isolated XinZhi DSH home.
 * @returns {'client' | 'global'} the saved scope.
 */
export function readXinZhiToolsScope(home) {
  try {
    const state = JSON.parse(readFileSync(join(home, XINZHI_TOOLS_STATE_FILE), 'utf8'))
    return state?.version === 1 && state.scope === 'global' ? 'global' : 'client'
  } catch (_error) {
    // An absent or unreadable preference means the documented default, not a failure to start.
    return 'client'
  }
}

/**
 * Persist the chosen install scope.
 * @param {string} home - isolated XinZhi DSH home.
 * @param {'client' | 'global'} scope - selected scope.
 */
export function writeXinZhiToolsScope(home, scope) {
  if (scope !== 'client' && scope !== 'global') throw new Error('XinZhi tools: scope must be client or global')
  writeFileSync(join(home, XINZHI_TOOLS_STATE_FILE), JSON.stringify({ version: 1, scope }) + '\n', { mode: 0o600 })
}

/**
 * Resolve the installed Skill, CLI and executable directory for a scope.
 * @param {string} home - isolated XinZhi DSH home.
 * @param {'client' | 'global'} scope - selected scope.
 * @param {string} userHome - current user home directory.
 * @param {NodeJS.Platform} platform - current platform.
 * @param {NodeJS.ProcessEnv} env - current process environment.
 * @returns {{ skillDir: string, cliDir: string, binDir: string }} install destinations.
 */
export function xinZhiToolsInstallDirs(home, scope, userHome = homedir(), platform = process.platform, env = process.env) {
  if (scope === 'client') {
    return { skillDir: join(home, 'skills', 'xinzhi'), cliDir: join(home, 'tools', 'xinzhi-cli'), binDir: join(home, 'bin') }
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA ?? join(userHome, 'AppData', 'Local')
    return {
      skillDir: join(userHome, '.agents', 'skills', 'xinzhi'),
      cliDir: join(localAppData, 'xinzhi', 'cli'),
      binDir: join(localAppData, 'Microsoft', 'WindowsApps'),
    }
  }
  return {
    skillDir: join(userHome, '.agents', 'skills', 'xinzhi'),
    cliDir: join(userHome, '.local', 'share', 'xinzhi', 'cli'),
    binDir: join(userHome, '.local', 'bin'),
  }
}

function singleQuote(value) {
  return `'${value.replaceAll("'", "'\"'\"'")}'`
}

/**
 * Copy the bundled xinzhi-cli and xinzhi Skill to the selected scope and write a runnable CLI shim.
 * @param {object} options - isolated home, bundled tools root and explicit scope.
 * @param {string} options.home - isolated XinZhi DSH home.
 * @param {string} options.toolsRoot - directory containing cli/ and skill/.
 * @param {'client' | 'global'} [options.scope] - selected scope, defaults to the saved value.
 * @param {string} [options.userHome] - current user home.
 * @param {NodeJS.Platform} [options.platform] - current platform.
 * @param {NodeJS.ProcessEnv} [options.env] - current environment.
 * @returns {{ skillDir: string, cliDir: string, binDir: string }} install destinations.
 */
export function installXinZhiTools({ home, toolsRoot, scope = readXinZhiToolsScope(home), userHome = homedir(), platform = process.platform, env = process.env }) {
  if (!existsSync(join(toolsRoot, 'cli', 'dist', 'cli.js')) || !existsSync(join(toolsRoot, 'skill', 'SKILL.md'))) {
    throw new Error(`XinZhi tools: bundled tools are missing at ${toolsRoot}`)
  }
  const dirs = xinZhiToolsInstallDirs(home, scope, userHome, platform, env)
  mkdirSync(dirname(dirs.skillDir), { recursive: true, mode: 0o700 })
  mkdirSync(dirname(dirs.cliDir), { recursive: true, mode: 0o700 })
  mkdirSync(dirs.binDir, { recursive: true, mode: 0o700 })
  cpSync(join(toolsRoot, 'skill'), dirs.skillDir, { recursive: true, force: true })
  cpSync(join(toolsRoot, 'cli'), dirs.cliDir, { recursive: true, force: true })
  // The CLI reads its bundled Skill version from ../SKILL.md; keep that file in the installed copy.
  cpSync(join(toolsRoot, 'skill', 'SKILL.md'), join(dirs.cliDir, 'SKILL.md'), { force: true })
  const cli = join(dirs.cliDir, 'dist', 'cli.js')
  if (platform === 'win32') {
    writeFileSync(join(dirs.binDir, 'xinzhi-cli.cmd'), `@echo off\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"${process.execPath}" "${cli}" %*\r\n`)
  } else {
    writeFileSync(join(dirs.binDir, 'xinzhi-cli'), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${singleQuote(process.execPath)} ${singleQuote(cli)} "$@"\n`, { mode: 0o755 })
  }
  return dirs
}

/**
 * Install the bundled tools into the saved scope and return that scope.
 * @param {string} home - isolated XinZhi DSH home.
 * @param {string} toolsRoot - directory containing cli/ and skill/.
 * @param {object} [options] - optional user home, platform and environment overrides.
 * @returns {'client' | 'global'} the installed scope.
 */
export function ensureXinZhiTools(home, toolsRoot, options = {}) {
  const scope = readXinZhiToolsScope(home)
  installXinZhiTools({ home, toolsRoot, scope, ...options })
  return scope
}

/**
 * Move the bundled tools from the previous scope to the requested one.
 * @param {object} options - isolated home, tools root and explicit target scope.
 * @param {string} options.home - isolated XinZhi DSH home.
 * @param {string} options.toolsRoot - directory containing cli/ and skill/.
 * @param {'client' | 'global'} options.scope - target scope.
 * @param {string} [options.userHome] - current user home.
 * @param {NodeJS.Platform} [options.platform] - current platform.
 * @param {NodeJS.ProcessEnv} [options.env] - current environment.
 * @returns {{ skillDir: string, cliDir: string, binDir: string }} new install destinations.
 */
export function switchXinZhiToolsScope({ home, toolsRoot, scope, userHome = homedir(), platform = process.platform, env = process.env }) {
  const previous = readXinZhiToolsScope(home)
  if (previous !== scope) {
    const old = xinZhiToolsInstallDirs(home, previous, userHome, platform, env)
    rmSync(old.skillDir, { recursive: true, force: true })
    rmSync(old.cliDir, { recursive: true, force: true })
    for (const name of ['xinzhi-cli', 'xinzhi-cli.cmd']) {
      const shim = join(old.binDir, name)
      try {
        if (existsSync(shim) && readFileSync(shim, 'utf8').includes('ELECTRON_RUN_AS_NODE=1')) rmSync(shim)
      } catch (_error) {
        // A disappearing or unreadable old shim does not block the new scope.
      }
    }
  }
  const dirs = installXinZhiTools({ home, toolsRoot, scope, userHome, platform, env })
  writeXinZhiToolsScope(home, scope)
  return dirs
}

/** Records which template the user's global instructions last came from, so defaults can advance without losing edits. */
const GLOBAL_INSTRUCTIONS_STATE_FILE = '.xinzhi-global-instructions.json'

/** SHA-256 of templates shipped before update tracking; append each replaced default when changing the template. */
const LEGACY_GLOBAL_INSTRUCTIONS_HASHES = new Set(['953b5b0b356387c81c09517d1a162b6a84cb7db6b65e1356dc676eb47d038dea'])

/** @param {string} content */
function hashGlobalInstructions(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

/** @param {string} home */
function readInstalledTemplateHash(home) {
  try {
    const state = JSON.parse(readFileSync(join(home, GLOBAL_INSTRUCTIONS_STATE_FILE), 'utf8'))
    return state?.version === 1 && typeof state.installedHash === 'string' ? state.installedHash : undefined
  } catch (_error) {
    // A missing or unreadable state file is treated as absent; the file content still decides user edits.
    return undefined
  }
}

/** @param {string} home @param {string} installedHash */
function writeInstalledTemplateHash(home, installedHash) {
  writeFileSync(join(home, GLOBAL_INSTRUCTIONS_STATE_FILE), JSON.stringify({ version: 1, installedHash }) + '\n', { mode: 0o600 })
}

/**
 * Seed the editable global instructions, or replace an untouched shipped copy when the default template changes.
 * @param {string} home - absolute isolated DSH home.
 * @param {string} template - default template to install; the packaged template unless a caller tests another version.
 * @returns {boolean} whether the file was written from the template.
 */
export function ensureXinZhiGlobalInstructions(home, template = XINZHI_GLOBAL_INSTRUCTIONS) {
  const path = join(home, 'AGENTS.md')
  const templateHash = hashGlobalInstructions(template)
  if (!existsSync(path)) {
    writeFileSync(path, template, { mode: 0o600 })
    writeInstalledTemplateHash(home, templateHash)
    return true
  }
  const currentHash = hashGlobalInstructions(readFileSync(path, 'utf8'))
  if (currentHash === templateHash) {
    // The file already equals this release's default; record the baseline for a later default change.
    if (readInstalledTemplateHash(home) !== templateHash) writeInstalledTemplateHash(home, templateHash)
    return false
  }
  const installedHash = readInstalledTemplateHash(home)
  const unmodified = installedHash === undefined
    ? LEGACY_GLOBAL_INSTRUCTIONS_HASHES.has(currentHash)
    : currentHash === installedHash
  if (!unmodified) return false
  writeFileSync(path, template, { mode: 0o600 })
  writeInstalledTemplateHash(home, templateHash)
  return true
}

/** Profile marker for one-time default-off cleanup; later user enablement is preserved. */
const XINZHI_PROFILE_VERSION = 3

/** Preset bundles mounted by every XinZhi profile. */
export const XINZHI_BUNDLES = Object.freeze([
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
  '@deepseek-ai/dsh-aig-platform',
  '@deepseek-ai/dsh-aig-model',
  '@deepseek-ai/dsh-client-aig-office',
  'dsh-redline',
  '@xmanrui/dsh-im',
  'dsh-better-sidebar',
  'dsh-context',
  '@deepseek-ai/dsh-experimental-session-search',
  '@deepseek-ai/dsh-experimental-session-titles-bundle',
  '@deepseek-ai/dsh-experimental-auto-review',
  '@deepseek-ai/dsh-experimental-plugin-market-bundle',
  '@deepseek-ai/dsh-client-ui-connectors',
  '@deepseek-ai/dsh-experimental-voice-input-bundle',
  '@deepseek-ai/dsh-read-aloud-bundle',
])

/** Core bundles a XinZhi profile must always keep; optional preset bundles can be switched off in the plugin page. */
const XINZHI_REQUIRED_BUNDLES = Object.freeze(XINZHI_BUNDLES.slice(0, 5))

/**
 * Resolve private, stable per-user paths without reading or modifying official DSH data.
 * @param {string} appData - Electron's native, absolute per-user appData directory.
 * @returns {{ home: string, userData: string }} Separate Host and Electron roots.
 */
export function resolveXinZhiPaths(appData) {
  if (!isAbsolute(appData)) throw new Error('XinZhi Desktop: appData must be an absolute path')
  const root = join(appData, 'weixintech', 'xinzhi')
  return { home: join(root, 'dsh'), userData: join(root, 'electron') }
}

function futureRealPath(path) {
  const suffix = []
  let existing = resolve(path)
  while (!existsSync(existing)) { suffix.unshift(basename(existing)); existing = dirname(existing) }
  return resolve(realpathSync(existing), ...suffix)
}

function inside(root, path) {
  const child = relative(root, path)
  return child !== '' && child !== '..' && !child.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(child)
}

/**
 * Reject the real user home, its aliases and test-directory links into existing private data.
 * @param {string} input Explicit local-test home, possibly not yet created by the builder.
 * @param {string | undefined} appData Actual Electron appData at launch; omitted during build validation.
 * @returns {string} Canonical isolated home.
 */
export function validateXinZhiLocalTestHome(input, appData) {
  if (typeof input !== 'string' || !isAbsolute(input)) throw new Error('XinZhi local test: an absolute isolated home is required')
  const home = futureRealPath(input)
  const user = userInfo()
  const actualHome = futureRealPath(user.homedir)
  if (home === actualHome || inside(home, actualHome)) throw new Error('XinZhi local test: the real user home cannot be used')
  if (existsSync(home)) {
    const info = statSync(home)
    if (!info.isDirectory() || info.uid !== user.uid || (info.mode & 0o077) !== 0) throw new Error('XinZhi local test: home must be a private, user-owned directory')
  }
  const data = appData ?? join(home, 'Library', 'Application Support')
  const protectedRoots = [join(actualHome, '.dsh'), join(actualHome, 'Library', 'Application Support', 'weixintech', 'xinzhi')].map(futureRealPath)
  for (const path of [data, ...Object.values(resolveXinZhiPaths(data)), join(home, 'Library', 'Caches'), join(home, 'Library', 'Caches', 'xinzhi-local-updater')]) {
    const target = futureRealPath(path)
    if (!inside(home, target) || protectedRoots.some(root => root === target || inside(root, target) || inside(target, root))) {
      throw new Error('XinZhi local test: application data escapes isolation or overlaps real user data')
    }
  }
  return home
}

/**
 * Put the required bundle layers first in an existing profile and keep user-installed bundles after them.
 * Runs on every launch so an installation seeded by an older release gains newly required layers without losing
 * bundles the user added. A malformed manifest fails loudly instead of starting a partial composition.
 * @param {string} directory - profile directory holding the package manifest.
 * @returns {boolean} Whether the manifest changed.
 */
export function migrateXinZhiProfile(directory) {
  const path = join(directory, 'package.json')
  if (!existsSync(path)) return false
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  const current = manifest?.dsh?.profile?.bundles
  if (!Array.isArray(current) || current.some(bundle => typeof bundle !== 'string')) {
    throw new Error('XinZhi profile: the existing profile manifest has no string bundle list')
  }
  const profileVersion = manifest?.dsh?.xinZhi?.profileVersion
  const upgrading = typeof profileVersion !== 'number' || profileVersion < XINZHI_PROFILE_VERSION
  let desired
  if (upgrading) {
    // Upgrade seeds every preset once; retired and old default-off bundles are dropped.
    const extra = current.filter(bundle => !XINZHI_BUNDLES.includes(bundle)
      && !XINZHI_RETIRED_BUNDLES.includes(bundle)
      && !XINZHI_DEFAULT_OFF_BUNDLES.includes(bundle))
    desired = [...XINZHI_BUNDLES, ...extra]
  } else {
    // Steady state: a missing optional preset bundle was switched off by the user and stays off.
    const present = XINZHI_BUNDLES.filter(bundle => current.includes(bundle) || XINZHI_REQUIRED_BUNDLES.includes(bundle))
    const extra = current.filter(bundle => !XINZHI_BUNDLES.includes(bundle) && !XINZHI_RETIRED_BUNDLES.includes(bundle))
    desired = [...present, ...extra]
  }
  const bundlesChanged = current.length !== desired.length || current.some((bundle, index) => bundle !== desired[index])
  const markerChanged = profileVersion !== XINZHI_PROFILE_VERSION
  if (!bundlesChanged && !markerChanged) return false
  if (bundlesChanged) manifest.dsh.profile.bundles = desired
  if (markerChanged) manifest.dsh.xinZhi = { ...manifest.dsh.xinZhi, profileVersion: XINZHI_PROFILE_VERSION }
  writeFileSync(path, JSON.stringify(manifest, undefined, 2) + '\n')
  return true
}

/**
 * Preserve the selected profile while rejecting failed loads of its XinZhi bundles.
 * @param {string} directory - Native profile directory inside the isolated home.
 * @param {import('./runtime.mjs').NativeProfileApi} api - Public native profile APIs and installation anchor.
 * @returns {boolean} Whether the complete XinZhi composition is selected.
 */
export function initializeXinZhiProfile(directory, api) {
  api.initProfile(directory, XINZHI_BUNDLES)
  migrateXinZhiProfile(directory)
  const profile = api.loadProfileDirectory('dsh', directory, api.installAnchor, { userLayer: false })
  const failed = profile.skippedBundles.filter(bundle => XINZHI_REQUIRED_BUNDLES.includes(bundle.packageName))
  if (failed.length > 0) {
    throw new Error(`XinZhi profile: selected bundle failed to load: ${failed.map(bundle => bundle.packageName).join(', ')}`)
  }
  const selected = new Set(profile.layers.map(layer => layer.packageName))
  const active = XINZHI_REQUIRED_BUNDLES.slice(2).some(bundle => selected.has(bundle))
  if (active && XINZHI_REQUIRED_BUNDLES.some(bundle => !selected.has(bundle))) {
    throw new Error('XinZhi profile: all three distribution collections are required; use native disable-all recovery to leave the distribution')
  }
  return active
}

/**
 * Set process-local paths before importing any DSH module, then seed only a missing profile.
 * @param {import('./runtime.mjs').RuntimePreparation} options - Native paths, parsed deployment, and public profile initializer.
 * @returns {Promise<{ home: string, userData: string }>} Applied private paths.
 */
export async function prepareRuntime({ app, deployment, loadProfileApi, env = process.env, toolsRoot }) {
  const paths = resolveXinZhiPaths(app.getPath('appData'))
  mkdirSync(paths.home, { recursive: true, mode: 0o700 })
  mkdirSync(paths.userData, { recursive: true, mode: 0o700 })
  ensureXinZhiGlobalInstructions(paths.home)
  if (toolsRoot !== undefined) {
    const scope = ensureXinZhiTools(paths.home, toolsRoot)
    const dirs = xinZhiToolsInstallDirs(paths.home, scope)
    const pathKey = Object.keys(env).find(name => name.toLowerCase() === 'path') ?? 'PATH'
    env[pathKey] = env[pathKey] === undefined || env[pathKey] === '' ? dirs.binDir : `${dirs.binDir}${delimiter}${env[pathKey]}`
    env.XINZHI_SKILL_FILE = join(dirs.skillDir, 'SKILL.md')
  }
  env.DSH_HOME = paths.home
  env.DSH_DESKTOP_USER_DATA_DIR = paths.userData
  env.DSH_XINZHI_DESKTOP_CONFIG = JSON.stringify(deployment)
  app.setPath('userData', paths.userData)
  const profileApi = await loadProfileApi()
  const active = initializeXinZhiProfile(join(paths.home, 'profiles', 'desktop'), profileApi)
  if (active) env.DSH_LLM_REQUIRE_ROUTE_POLICY = '1'
  else delete env.DSH_LLM_REQUIRE_ROUTE_POLICY
  return paths
}
