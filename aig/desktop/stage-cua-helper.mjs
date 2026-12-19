/** Stage the upstream signed macOS Computer Use helper into the packaged plugin tree. */
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const target = join(root, 'packages/computer-use/cua-macos/native/bin/darwin-arm64')
const source = process.env.DSH_CUA_HELPER_SOURCE
  ?? '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64'

if (existsSync(join(target, 'current.json'))) process.exit(0)
if (!existsSync(join(source, 'current.json'))) {
  throw new Error(`CUA helper is missing at ${source}; set DSH_CUA_HELPER_SOURCE to the signed darwin-arm64 helper directory`)
}
cpSync(source, target, { recursive: true, force: true })
