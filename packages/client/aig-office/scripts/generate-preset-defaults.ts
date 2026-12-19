/** Derive XinZhi's standard persona from the adopted public preset without changing its capabilities. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { stringifyEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'

const require = createRequire(import.meta.url)
const output = fileURLToPath(new URL('../preset-defaults.patch.yml', import.meta.url))
const upstreamIntroduction = 'You are a coding agent powered by the {{model}} model.'

/**
 * Keep the adopted standard declaration intact except for its initial persona introduction.
 * @returns The native preset override encoded with the Loader's expression-preserving YAML schema.
 */
export function generatedOfficePresetPatch(): string {
  const source = require.resolve('@deepseek-ai/dsh-web-app/presets/standard.patch.yml')
  const native = composeEntries([loadOverlayPatches('XinZhi standard preset', source)])
    .find(row => row.id === 'preset-standard')
  if (native === undefined) throw new Error('XinZhi standard preset: adopted declaration is missing')
  const defaults = loadOverlayPatches('XinZhi office defaults', fileURLToPath(new URL('../cordis.patch.yml', import.meta.url)))
  const prefix = defaults.find(row => row.id === 'system-prompt')?.config?.personaPrefix
  if (typeof prefix !== 'string' || prefix.trim() === '') throw new Error('XinZhi standard preset: office prefix is missing')
  const config = structuredClone(native.config)
  const persona = config.plugins.find((row: { id?: string }) => row.id === 'persona')
  if (typeof persona?.config?.prefix !== 'string' || !persona.config.prefix.startsWith(upstreamIntroduction)) {
    throw new Error('XinZhi standard preset: adopted persona changed; review its introduction before regenerating')
  }
  persona.config.prefix = prefix.trim() + persona.config.prefix.slice(upstreamIntroduction.length)
  return '# Generated from the adopted public standard preset; regenerate with the office package script.\n'
    + stringifyEntryYaml([{ id: native.id, name: native.name, config }], { lineWidth: -1 })
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } })
  const contents = generatedOfficePresetPatch()
  if (values.check) {
    if (readFileSync(output, 'utf8') !== contents) {
      throw new Error('XinZhi standard preset: generated defaults differ; regenerate and review the adopted preset')
    }
  } else writeFileSync(output, contents)
}
