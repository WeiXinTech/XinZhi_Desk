import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { composeEntries, initProfile, loadProfileDirectory } from '@deepseek-ai/dsh-app-boot'
import { parseDeployment } from '../../../aig/desktop/deployment.mjs'
import { createXinZhiBuilderConfig } from '../../../aig/desktop/electron-builder.config.mjs'
import { initializeXinZhiProfile, migrateXinZhiProfile, prepareRuntime, resolveXinZhiPaths, validateXinZhiLocalTestHome, XINZHI_BUNDLES, XINZHI_DEFAULT_OFF_BUNDLES, XINZHI_GLOBAL_INSTRUCTIONS, XINZHI_RETIRED_BUNDLES, ensureXinZhiGlobalInstructions } from '../../../aig/desktop/runtime.mjs'
import { mergeLoginShellEnvironment } from '../src/login-shell-environment.ts'

function deployment() {
  return {
    schemaVersion: 1,
    platform: {
      platformOrigin: 'https://accounts.example.invalid',
      inferenceOrigin: 'https://inference.example.invalid',
      inferencePaths: ['/v1/messages', '/v1/files', '/v1/files/*', '/gateway/search/v1/messages'],
    },
    model: { baseURL: 'https://inference.example.invalid', models: [{ id: 'fixture-chat' }] },
    search: { aig: { baseURL: 'https://inference.example.invalid/gateway/search/v1', model: 'fixture-search' } },
    defaultModel: 'fixture-chat',
  }
}

function apiDeployment(api: Readonly<Record<string, unknown>> = {
  baseURL: 'https://inference.example.invalid/v1/tools', searchEnabled: false, fetchEnabled: false,
}) {
  const input = deployment()
  return {
    ...input,
    platform: { ...input.platform, inferencePaths: [...input.platform.inferencePaths, '/v1/tools/search', '/v1/tools/fetch'] },
    search: { aig: { ...input.search.aig, api } },
  }
}

const temporary: string[] = []
const profileApi = { initProfile, loadProfileDirectory, installAnchor: fileURLToPath(new URL('../package.json', import.meta.url)) }
function directory(): string {
  const path = mkdtempSync(join(tmpdir(), 'xinzhi-profile-'))
  temporary.push(path)
  return path
}
afterEach(() => { for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true }) })

it.skipIf(process.platform === 'win32')('admits only private local-test homes and rejects the real home and its aliases', () => {
  const root = directory()
  expect(validateXinZhiLocalTestHome(root)).toBe(realpathSync(root))
  expect(validateXinZhiLocalTestHome(join(root, 'new-home'))).toBe(join(realpathSync(root), 'new-home'))
  expect(() => validateXinZhiLocalTestHome(userInfo().homedir)).toThrow('real user home')
  const alias = join(root, 'real-home-alias'); symlinkSync(userInfo().homedir, alias, 'dir')
  expect(() => validateXinZhiLocalTestHome(alias)).toThrow('real user home')
})

it.skipIf(process.platform === 'win32')('rejects test application-data links escaping into real user directories', () => {
  const root = directory()
  mkdirSync(join(root, 'Library'))
  symlinkSync(join(userInfo().homedir, 'Library', 'Application Support'), join(root, 'Library', 'Application Support'), 'dir')
  expect(() => validateXinZhiLocalTestHome(root)).toThrow('escapes isolation')
  expect(() => validateXinZhiLocalTestHome(directory(), join(userInfo().homedir, 'Library', 'Application Support'))).toThrow('escapes isolation')
  const cacheRoot = directory(); mkdirSync(join(cacheRoot, 'Library'))
  symlinkSync(join(userInfo().homedir, 'Library', 'Caches'), join(cacheRoot, 'Library', 'Caches'), 'dir')
  expect(() => validateXinZhiLocalTestHome(cacheRoot)).toThrow('escapes isolation')
})

describe('XinZhi release input', () => {
  it('requires a private installation identity before native packaging can begin', () => {
    expect(() => createXinZhiBuilderConfig({})).toThrow('DSH_DESKTOP_APP_ID')
    expect(() => createXinZhiBuilderConfig({ DSH_DESKTOP_APP_ID: 'com.deepseek.harness' })).toThrow('private application identity')
    expect(() => createXinZhiBuilderConfig({ DSH_DESKTOP_APP_ID: 'COM.DEEPSEEK.HARNESS' })).toThrow('private application identity')
  })

  it('requires a real catalog, a member default, and one account inference origin', () => {
    expect(parseDeployment(deployment()).defaultModel).toBe('fixture-chat')
    expect(() => parseDeployment({ ...deployment(), model: { ...deployment().model, models: [] } })).toThrow('actual approved public catalog')
    expect(() => parseDeployment({ ...deployment(), defaultModel: 'unknown' })).toThrow('must occur')
    expect(() => parseDeployment({ ...deployment(), search: { aig: { baseURL: 'https://other.example.invalid/v1', model: 'search' } } })).toThrow('platform.inferenceOrigin')
  })

  it('refuses credentials and does not turn absent input into official defaults', () => {
    expect(() => parseDeployment({})).toThrow('schemaVersion')
    expect(() => parseDeployment({ ...deployment(), model: { ...deployment().model, apiKey: 'fixture-key' } })).toThrow('credentials belong')
    expect(() => parseDeployment({ ...deployment(), platform: { ...deployment().platform, requestHeaders: { Cookie: 'fixture-session' } } })).toThrow('credentials belong')
    expect(() => parseDeployment({ ...deployment(), platform: { ...deployment().platform, accountRequestHeaders: { 'X-Private-Token': 'fixture-value' } } })).toThrow('secret header maps')
    expect(() => parseDeployment({ ...deployment(), extra: true })).toThrow('unknown root field')
    expect(() => parseDeployment({ ...deployment(), platform: { ...deployment().platform, platformOrigin: 'https://accounts.example.invalid/path' } })).toThrow('pure origin')
  })

  it('permits loopback HTTP only with both explicit development opt-ins', () => {
    const local = {
      ...deployment(),
      platform: { ...deployment().platform, platformOrigin: 'http://127.0.0.1:9001', inferenceOrigin: 'http://127.0.0.1:9002', allowLoopbackHttp: true },
      model: { ...deployment().model, baseURL: 'http://127.0.0.1:9002' },
      search: { aig: { baseURL: 'http://127.0.0.1:9002/gateway/search/v1', model: 'fixture-search' } },
    }
    expect(() => parseDeployment(local)).toThrow('explicit development fixture')
    expect(parseDeployment(local, { allowLoopbackHttp: true }).platform.inferenceOrigin).toBe('http://127.0.0.1:9002')
    expect(() => parseDeployment({ ...local, platform: { ...local.platform, platformOrigin: 'http://remote.example.invalid' } }, { allowLoopbackHttp: true })).toThrow('HTTPS')
  })

  it('allows a separate BYO search origin but rejects URL credentials in release input', () => {
    const base = deployment()
    const input = (baseURL: string) => ({ ...base, search: { ...base.search, baseURL } })
    const safe = 'https://byo.example.invalid/v1'
    expect(parseDeployment(input(safe)).search.baseURL).toBe(safe)
    for (const url of [
      'https://synthetic-user:synthetic-password@byo.example.invalid/v1',
      'https://byo.example.invalid/v1?api_key=synthetic-only',
      'https://byo.example.invalid/v1#synthetic-only',
    ]) {
      expect(() => parseDeployment(input(url))).toThrow('search.baseURL must use HTTPS without credentials')
    }
  })

  it('preserves legacy deployment input without adding independent API settings', () => {
    const input = deployment()
    expect(parseDeployment(input)).toBe(input)
    expect(parseDeployment(input).search.aig.api).toBeUndefined()
    const configured = apiDeployment({ baseURL: 'https://inference.example.invalid/v1/tools' })
    expect(parseDeployment(configured)).toBe(configured)
    expect(parseDeployment(configured).search.aig.api).toEqual({ baseURL: 'https://inference.example.invalid/v1/tools' })
  })

  it.each([
    { searchEnabled: false, fetchEnabled: false },
    { searchEnabled: true, fetchEnabled: false },
    { searchEnabled: false, fetchEnabled: true },
    { searchEnabled: true, fetchEnabled: true },
  ])('preserves explicit API availability without selecting providers: %j', (flags) => {
    const input = apiDeployment({ baseURL: 'https://inference.example.invalid/v1/tools', ...flags })
    expect(parseDeployment(input)).toBe(input)
    expect(parseDeployment(input).search.aig.api).toEqual(input.search.aig.api)
    expect(parseDeployment(input)).not.toHaveProperty('web')
  })

  it.each(['search', 'fetch'])('requires the exact %s API path even when both capabilities are closed', (operation) => {
    const input = apiDeployment()
    input.platform.inferencePaths = input.platform.inferencePaths.filter(path => path !== `/v1/tools/${operation}`)
    expect(() => parseDeployment(input)).toThrow(`must explicitly include the ${operation} API path`)
  })

  it('does not let a subtree rule replace the two explicit API destinations', () => {
    const input = apiDeployment()
    input.platform.inferencePaths = [...deployment().platform.inferencePaths, '/v1/tools/*']
    expect(() => parseDeployment(input)).toThrow('must explicitly include the search API path')
  })

  it.each([
    { api: {}, message: 'search.aig.api.baseURL must be an absolute URL' },
    { api: { baseURL: 'https://api.deepseek.com/v1/tools' }, message: 'search.aig.api.baseURL must use platform.inferenceOrigin' },
    { api: { baseURL: 'https://other.example.invalid/v1/tools' }, message: 'search.aig.api.baseURL must use platform.inferenceOrigin' },
    { api: { baseURL: 'https://inference.example.invalid/v1/tools?key=synthetic-only' }, message: 'must use HTTPS without credentials' },
    { api: { baseURL: 'https://inference.example.invalid/v1/tools#fragment' }, message: 'must use HTTPS without credentials' },
    { api: { baseURL: 'https://user:synthetic@inference.example.invalid/v1/tools' }, message: 'must use HTTPS without credentials' },
    { api: { baseURL: 'https://inference.example.invalid/v1/tools', apiKey: 'synthetic-only' }, message: 'credentials belong' },
    { api: { baseURL: 'https://inference.example.invalid/v1/tools', fallback: 'official' }, message: 'unknown search.aig.api field fallback' },
  ])('rejects an unsafe or incomplete API destination %#', ({ api, message }) => {
    expect(() => parseDeployment(apiDeployment(api))).toThrow(message)
  })

  it.each([0, 51, 1.5])('rejects an invalid independent Search count: %s', (count) => {
    expect(() => parseDeployment(apiDeployment({ baseURL: 'https://inference.example.invalid/v1/tools', count })))
      .toThrow('count must be an integer from 1 through 50')
  })

  it.each(['searchEnabled', 'fetchEnabled', 'sendOriginalQuestion'])('rejects a string in the %s boolean field', (field) => {
    expect(() => parseDeployment(apiDeployment({ baseURL: 'https://inference.example.invalid/v1/tools', [field]: 'true' })))
      .toThrow(`search.aig.api.${field} must be a boolean`)
  })

  it('keeps the independent APIs on the inference origin in an explicit loopback fixture', () => {
    const input = apiDeployment({ baseURL: 'http://127.0.0.1:9002/v1/tools' })
    const local = {
      ...input,
      platform: { ...input.platform, platformOrigin: 'http://127.0.0.1:9001', inferenceOrigin: 'http://127.0.0.1:9002', allowLoopbackHttp: true },
      model: { ...input.model, baseURL: 'http://127.0.0.1:9002' },
      search: { aig: { ...input.search.aig, baseURL: 'http://127.0.0.1:9002/gateway/search/v1' } },
    }
    expect(() => parseDeployment(local)).toThrow('explicit development fixture')
    expect(parseDeployment(local, { allowLoopbackHttp: true }).search.aig.api?.baseURL).toBe('http://127.0.0.1:9002/v1/tools')
    const wrongPort = { ...local, search: { aig: { ...local.search.aig, api: { baseURL: 'http://127.0.0.1:9003/v1/tools' } } } }
    expect(() => parseDeployment(wrongPort, { allowLoopbackHttp: true })).toThrow('search.aig.api.baseURL must use platform.inferenceOrigin')
  })
})

describe('XinZhi native profile and EX01 paths', () => {
  it('injects separate process-local paths before importing native profile code', async () => {
    const appData = directory()
    const officialHome = join(appData, 'official-dsh')
    const env: NodeJS.ProcessEnv = { DSH_HOME: officialHome }
    const expected = resolveXinZhiPaths(appData)
    const events: string[] = []
    const actual = await prepareRuntime({
      app: {
        getPath: () => appData,
        setPath: (key, path) => { expect(key).toBe('userData'); expect(path).toBe(expected.userData); events.push('electron-path') },
      },
      deployment: parseDeployment(deployment()), env,
      loadProfileApi: async () => {
        expect(env.DSH_HOME).toBe(expected.home)
        expect(env.DSH_DESKTOP_USER_DATA_DIR).toBe(expected.userData)
        expect(parseDeployment(JSON.parse(env.DSH_XINZHI_DESKTOP_CONFIG!)).defaultModel).toBe('fixture-chat')
        events.push('native-import')
        return profileApi
      },
    })
    expect(events).toEqual(['electron-path', 'native-import'])
    expect(actual).toEqual(expected)
    expect(actual.home).not.toBe(officialHome)
    expect(actual.home).not.toBe(actual.userData)
    expect(mergeLoginShellEnvironment(env, {
      DSH_HOME: officialHome,
      DSH_XINZHI_DESKTOP_CONFIG: '{"unvalidated":true}',
    }).DSH_XINZHI_DESKTOP_CONFIG).toBe(env.DSH_XINZHI_DESKTOP_CONFIG)
    expect(JSON.parse(readFileSync(join(actual.home, 'profiles/desktop/package.json'), 'utf8'))).toMatchObject({
      dsh: { profile: { bundles: XINZHI_BUNDLES } },
    })
  })

  it('preserves an existing profile manifest, user model, persona suffix, and plugin preferences', async () => {
    const appData = directory()
    const home = resolveXinZhiPaths(appData).home
    const profileDir = join(home, 'profiles/desktop')
    initProfile(profileDir, XINZHI_BUNDLES)
    const manifestPath = join(profileDir, 'package.json')
    const patch = '- id: agent-default-model\n  config:\n    provider: user-provider\n    model: user-model\n- id: system-prompt\n  config:\n    personaPrefix: user prefix\n    personaSuffix: user safety suffix\n- id: aig-office\n  disabled: true\n'
    writeFileSync(join(profileDir, 'cordis.patch.yml'), patch)
    const environment: NodeJS.ProcessEnv = {}
    await prepareRuntime({
      app: { getPath: () => appData, setPath: () => {} }, env: environment,
      deployment: parseDeployment(deployment()), loadProfileApi: async () => profileApi,
    })
    const migrated = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh: { profile: { bundles: readonly string[] }; xinZhi?: { profileVersion?: number } } }
    expect(migrated.dsh.profile.bundles).toEqual([...XINZHI_BUNDLES])
    expect(migrated.dsh.xinZhi?.profileVersion).toBe(3)
    expect(readFileSync(join(home, 'AGENTS.md'), 'utf8')).toContain('不要使用过于细节的技术术语')
    expect(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')).toBe(patch)
    const profile = loadProfileDirectory('dsh', profileDir, fileURLToPath(new URL('../package.json', import.meta.url)))
    expect(profile.skippedBundles).toEqual([])
    const warnings: string[] = []
    const entries = composeEntries([...profile.layers.map(layer => layer.patches), profile.patches], message => warnings.push(message))
    expect(warnings).toEqual([])
    expect(entries.find(entry => entry.id === 'agent-default-model')?.config).toEqual({ provider: 'user-provider', model: 'user-model' })
    expect(entries.find(entry => entry.id === 'system-prompt')?.config).toEqual({ personaPrefix: 'user prefix', personaSuffix: 'user safety suffix' })
    expect(entries.find(entry => entry.id === 'aig-office')?.disabled).toBe(true)
  })

  it('composes the three collections with official plugin management and dormant BYO while retaining office tools', () => {
    const profileDir = directory()
    initProfile(profileDir, XINZHI_BUNDLES)
    const profile = loadProfileDirectory('dsh', profileDir, fileURLToPath(new URL('../package.json', import.meta.url)))
    expect(profile.skippedBundles).toEqual([])
    expect(profile.layers.map(layer => layer.packageName)).toEqual(XINZHI_BUNDLES)
    const warnings: string[] = []
    const entries = composeEntries(profile.layers.map(layer => layer.patches), message => warnings.push(message))
    expect(warnings).toEqual([])
    for (const id of ['llm-deepseek-account', 'web-search-deepseek', 'web-deepseek-api', 'ui-brand-official', 'ui-settings-account']) {
      expect(entries.find(entry => entry.id === id)?.disabled, id).toBe(true)
    }
    for (const [id, name] of [
      ['aig-platform', '@deepseek-ai/dsh-aig-platform'],
      ['aig-account-controller', '@deepseek-ai/dsh-aig-platform/account-controller'],
      ['aig-model', '@deepseek-ai/dsh-aig-model'],
      ['aig-search', '@deepseek-ai/dsh-aig-model/search'],
      ['aig-office', '@deepseek-ai/dsh-client-aig-office'],
    ]) {
      const matching = entries.filter(entry => entry.id === id && entry.name === name)
      expect(matching, id).toHaveLength(1)
      expect(matching[0]!.disabled, id).not.toBe(true)
    }
    // The native account provider stays mounted so XinZhi login and account/* Remotes keep working.
    expect(entries.find(entry => entry.id === 'deepseek-account')?.disabled).not.toBe(true)
    for (const id of ['llm-deepseek-account', 'tool-plugin-manager']) {
      expect(entries.find(entry => entry.id === id)?.disabled, id).toBe(true)
    }
    for (const id of ['llm-deepseek', 'llm-pi-ai', 'ui-settings-models', 'ui-plugin-manager']) {
      expect(entries.find(entry => entry.id === id)?.disabled, id).not.toBe(true)
    }
    expect(entries.find(entry => entry.id === 'ui-settings-models')?.config).toEqual({ credentialOnboarding: false })
    expect(entries.find(entry => entry.id === 'ui-cua')?.config).toEqual({ enabled: true })
    expect(entries.find(entry => entry.id === 'plugin-market')?.config).toEqual({ indexes: [
      'https://cdn.dsh.so/market/index.json', 'https://cdn.dsh.so/market/top-rank.json',
    ] })
    expect(entries.find(entry => entry.id === 'account-controller')?.disabled).not.toBe(true)
    const nativeWeb = composeEntries(profile.layers.slice(0, 2).map(layer => layer.patches))
    for (const id of ['ui-agent-preset', 'ui-cordis']) {
      const native = nativeWeb.find(entry => entry.id === id)
      expect(native, id).toBeDefined()
      expect(entries.find(entry => entry.id === id), id).toEqual(native)
    }
    const nativeTools = nativeWeb.filter(entry => entry.name?.includes('/dsh-tool-'))
    expect(nativeTools.length).toBeGreaterThan(0)
    for (const native of nativeTools.filter(entry => entry.id !== 'tool-plugin-manager')) {
      expect(entries.find(entry => entry.id === native.id)).toEqual(native)
    }
  })

  it('rejects selected XinZhi bundle failures while respecting an explicit native-only profile', () => {
    const profileDir = directory()
    const installation = directory()
    const installAnchor = join(installation, 'package.json')
    writeFileSync(installAnchor, '{"name":"empty-installation","version":"1.0.0"}\n')
    // A broken installation-local bundle wins over any ambient NODE_PATH. The
    // public loader must report this real patch-read failure without rewriting
    // the manifest; an empty anchor alone can still resolve installed packages.
    const brokenBundle = join(installation, 'node_modules', XINZHI_BUNDLES[2]!)
    mkdirSync(brokenBundle, { recursive: true })
    writeFileSync(join(brokenBundle, 'package.json'), JSON.stringify({
      name: XINZHI_BUNDLES[2], version: '0.2.1-alpha.2',
      dsh: { bundle: { patch: './missing.patch.yml' } },
    }))
    const api = { initProfile, loadProfileDirectory, installAnchor }
    expect(() => { initializeXinZhiProfile(profileDir, api) }).toThrow('selected bundle failed to load')
    const manifestPath = join(profileDir, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh: { profile: { bundles: readonly string[] } } }
    expect(manifest.dsh.profile.bundles).toEqual([...XINZHI_BUNDLES])
  })

  it('restores the required bundles in an older profile and keeps bundles the user added', () => {
    const profileDir = directory()
    mkdirSync(profileDir, { recursive: true })
    const manifestPath = join(profileDir, 'package.json')
    writeFileSync(manifestPath, JSON.stringify({
      name: 'dsh-profile-desktop', private: true, dependencies: {},
      dsh: { profile: { bundles: [XINZHI_BUNDLES[0]!, XINZHI_BUNDLES[1]!, ...XINZHI_RETIRED_BUNDLES, 'dsh-user-bundle'] } },
    }))
    const api = { initProfile, loadProfileDirectory, installAnchor: fileURLToPath(new URL('../package.json', import.meta.url)) }
    expect(initializeXinZhiProfile(profileDir, api)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh: { profile: { bundles: readonly string[] } } }
    expect(manifest.dsh.profile.bundles).toEqual([...XINZHI_BUNDLES, 'dsh-user-bundle'])
    expect(manifest.dsh.profile.bundles).not.toContain('dsh-cost-meter')
    // A canonical manifest stays byte-identical on the next launch.
    const settled = readFileSync(manifestPath, 'utf8')
    initializeXinZhiProfile(profileDir, api)
    expect(readFileSync(manifestPath, 'utf8')).toBe(settled)
    expect(migrateXinZhiProfile(profileDir)).toBe(false)
  })

  it('removes old default-off bundles once and preserves a later user enablement', () => {
    const profileDir = directory()
    mkdirSync(profileDir, { recursive: true })
    const manifestPath = join(profileDir, 'package.json')
    const disabled = XINZHI_DEFAULT_OFF_BUNDLES[0]!
    writeFileSync(manifestPath, JSON.stringify({
      name: 'dsh-profile-desktop', private: true, dependencies: {},
      dsh: { profile: { bundles: [...XINZHI_BUNDLES, disabled, 'dsh-user-bundle'] } },
    }))
    expect(migrateXinZhiProfile(profileDir)).toBe(true)
    let manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh: { profile: { bundles: readonly string[] }; xinZhi?: { profileVersion?: number } } }
    expect(manifest.dsh.profile.bundles).toEqual([...XINZHI_BUNDLES, 'dsh-user-bundle'])
    expect(manifest.dsh.xinZhi?.profileVersion).toBe(3)
    // After the one-time cleanup, a user switching an experimental bundle on keeps it.
    manifest.dsh.profile.bundles = [...XINZHI_BUNDLES, disabled, 'dsh-user-bundle']
    writeFileSync(manifestPath, JSON.stringify(manifest))
    expect(migrateXinZhiProfile(profileDir)).toBe(false)
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as typeof manifest
    expect(manifest.dsh.profile.bundles).toContain(disabled)
  })

  it('seeds the global AGENTS.md once and preserves user edits', () => {
    const home = directory()
    expect(ensureXinZhiGlobalInstructions(home)).toBe(true)
    const path = join(home, 'AGENTS.md')
    expect(readFileSync(path, 'utf8')).toContain('不要使用过于细节的技术术语')
    writeFileSync(path, '用户自己的全局说明')
    expect(ensureXinZhiGlobalInstructions(home)).toBe(false)
    expect(readFileSync(path, 'utf8')).toBe('用户自己的全局说明')
  })

  it('updates an untouched global AGENTS.md when the default template changes', () => {
    const home = directory()
    expect(ensureXinZhiGlobalInstructions(home)).toBe(true)
    const path = join(home, 'AGENTS.md')
    expect(readFileSync(path, 'utf8')).toBe(XINZHI_GLOBAL_INSTRUCTIONS)
    expect(ensureXinZhiGlobalInstructions(home, '新版默认说明\n')).toBe(true)
    expect(readFileSync(path, 'utf8')).toBe('新版默认说明\n')
    expect(ensureXinZhiGlobalInstructions(home, '新版默认说明\n')).toBe(false)
    expect(ensureXinZhiGlobalInstructions(home, '再下一版默认说明\n')).toBe(true)
    expect(readFileSync(path, 'utf8')).toBe('再下一版默认说明\n')
    writeFileSync(path, '用户自己的全局说明')
    expect(ensureXinZhiGlobalInstructions(home, '未来默认说明\n')).toBe(false)
    expect(readFileSync(path, 'utf8')).toBe('用户自己的全局说明')
  })

  it('updates an unmodified legacy global AGENTS.md created before template tracking', () => {
    const home = directory()
    const path = join(home, 'AGENTS.md')
    writeFileSync(path, XINZHI_GLOBAL_INSTRUCTIONS)
    expect(ensureXinZhiGlobalInstructions(home, '新版默认说明\n')).toBe(true)
    expect(readFileSync(path, 'utf8')).toBe('新版默认说明\n')
  })

  it('keeps a preset bundle switched off after the v3 migration', () => {
    const profileDir = directory()
    initProfile(profileDir, XINZHI_BUNDLES)
    migrateXinZhiProfile(profileDir)
    const manifestPath = join(profileDir, 'package.json')
    let manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh: { profile: { bundles: string[] } } }
    manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter(bundle => bundle !== 'dsh-context')
    writeFileSync(manifestPath, JSON.stringify(manifest))
    expect(migrateXinZhiProfile(profileDir)).toBe(false)
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as typeof manifest
    expect(manifest.dsh.profile.bundles).not.toContain('dsh-context')
    // Core required layers cannot be left missing.
    manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter(bundle => bundle !== '@deepseek-ai/dsh-aig-model')
    writeFileSync(manifestPath, JSON.stringify(manifest))
    expect(migrateXinZhiProfile(profileDir)).toBe(true)
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as typeof manifest
    expect(manifest.dsh.profile.bundles).toContain('@deepseek-ai/dsh-aig-model')
    expect(manifest.dsh.profile.bundles).not.toContain('dsh-context')
  })

  it('fails loudly on a profile manifest without a string bundle list', () => {
    const profileDir = directory()
    mkdirSync(profileDir, { recursive: true })
    writeFileSync(join(profileDir, 'package.json'), JSON.stringify({ name: 'dsh-profile-desktop', dsh: { profile: { bundles: [1, 2] } } }))
    expect(() => { migrateXinZhiProfile(profileDir) }).toThrow('no string bundle list')
  })

  it('never preinstalls the community plugin-market bundle or the removed cost meter', () => {
    expect(XINZHI_BUNDLES).not.toContain('dsh-plugin')
    expect(XINZHI_BUNDLES).not.toContain('dsh-cost-meter')
    for (const off of ['@deepseek-ai/dsh-experimental-forge-bundle', '@deepseek-ai/dsh-experimental-terminal-bundle', '@deepseek-ai/dsh-feishu']) expect(XINZHI_BUNDLES).not.toContain(off)
    expect(XINZHI_RETIRED_BUNDLES).toContain('@magonglei/session-status-colors')
    expect(XINZHI_BUNDLES).not.toContain('@magonglei/session-status-colors')
    expect(XINZHI_BUNDLES).toEqual(expect.arrayContaining([
      'dsh-redline', '@xmanrui/dsh-im', 'dsh-better-sidebar',
      '@deepseek-ai/dsh-experimental-plugin-market-bundle', '@deepseek-ai/dsh-client-ui-connectors',
      '@deepseek-ai/dsh-experimental-voice-input-bundle', '@deepseek-ai/dsh-read-aloud-bundle',
      'dsh-context',
    ]))
  })
})
