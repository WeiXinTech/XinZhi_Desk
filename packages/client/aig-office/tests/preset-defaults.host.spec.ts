/** Native preset composition preserves every capability while selecting office defaults below user overrides. */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { generatedOfficePresetPatch } from '../scripts/generate-preset-defaults.ts'

const require = createRequire(import.meta.url)
const native = loadOverlayPatches('native standard preset', require.resolve('@deepseek-ai/dsh-web-app/presets/standard.patch.yml'))
const officeFile = fileURLToPath(new URL('../preset-defaults.patch.yml', import.meta.url))
const office = loadOverlayPatches('office standard preset', officeFile)

function personaConfig(preset: { config?: unknown }): { prefix: string } {
  const config = preset.config as { plugins: { id?: string; config?: { prefix?: string } }[] }
  const persona = config.plugins.find(row => row.id === 'persona')?.config
  if (typeof persona?.prefix !== 'string') throw new Error('Expected the adopted standard persona prefix')
  return persona as { prefix: string }
}

it('keeps native tools, expressions, metadata and suffix while changing only the standard introduction', () => {
  const source = composeEntries([native]).find(row => row.id === 'preset-standard')!
  const actual = composeEntries([native, office]).find(row => row.id === 'preset-standard')!
  const unchanged = structuredClone(actual)
  expect(personaConfig(actual).prefix).toContain('你是心织，一位面向普通办公人员的智能助手。')
  personaConfig(unchanged).prefix = personaConfig(source).prefix
  expect(unchanged).toEqual(source)
})

it('leaves a later user-authored standard persona and native capabilities authoritative', () => {
  const source = composeEntries([native]).find(row => row.id === 'preset-standard')!
  const user = structuredClone(source)
  personaConfig(user).prefix = 'User-selected persona'
  const actual = composeEntries([native, office, [user]])
    .find(row => row.id === 'preset-standard')!
  expect(actual.config).toEqual(user.config)
})

it('binds shipped defaults to the adopted public preset and the single office prefix source', () => {
  expect(readFileSync(officeFile, 'utf8')).toBe(generatedOfficePresetPatch())
})
