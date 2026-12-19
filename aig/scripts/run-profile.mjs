/** Start the native web profile with explicit XinZhi deployment input and an isolated home. */
import { createRequire } from 'node:module'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { readDeployment } from '../desktop/deployment.mjs'
import { initializeXinZhiProfile } from '../desktop/runtime.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  config: { type: 'string' },
  home: { type: 'string' },
  'allow-loopback-http': { type: 'boolean', default: false },
} })
if (values.config === undefined || values.home === undefined || !isAbsolute(values.home)) {
  throw new Error('XinZhi profile: --config <deployment.json> and --home <absolute isolated directory> are required')
}
const deployment = readDeployment(resolve(values.config), { allowLoopbackHttp: values['allow-loopback-http'] })
process.env.DSH_HOME = values.home
process.env.DSH_XINZHI_DESKTOP_CONFIG = JSON.stringify(deployment)
const repository = fileURLToPath(new URL('../..', import.meta.url))
const installAnchor = join(repository, 'apps', 'cli', 'package.json')
const runtimeRequire = createRequire(installAnchor)
const { initProfile, loadProfileDirectory } = await import(pathToFileURL(runtimeRequire.resolve('@deepseek-ai/dsh-app-boot')).href)
initializeXinZhiProfile(join(values.home, 'profiles', 'xinzhi'), { initProfile, loadProfileDirectory, installAnchor })
const entry = join(repository, 'apps', 'cli', 'src', 'bin.ts')
process.argv = [process.execPath, entry, '--profile', 'xinzhi', ...positionals]
const { runCli } = await import(pathToFileURL(entry).href)
await runCli()
