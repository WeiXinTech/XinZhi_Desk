import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectDshPackageLicenses } from './verify-dsh-package-licenses.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function writeManifest(root: string, file: string, manifest: Record<string, unknown>): void {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
}

function createWorkspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'dsh-package-licenses-'))
  roots.push(root)
  writeManifest(root, 'package.json', {
    name: '@deepseek-ai/dsh-root',
    license: 'MIT',
    workspaces: ['apps/*', 'packages/*/*', 'vendor/*'],
  })
  return root
}

describe('DSH package license gate', () => {
  it('checks root, unhyphenated CLI, and dsh-prefixed package names while ignoring other families', () => {
    const root = createWorkspace()
    writeManifest(root, 'apps/cli/package.json', { name: '@deepseek-ai/dsh', license: 'MIT' })
    writeManifest(root, 'packages/core/agent/package.json', {
      name: '@deepseek-ai/dsh-agent',
      license: 'BSD-3-Clause',
    })
    writeManifest(root, 'vendor/cordis/package.json', {
      name: '@deepseek-ai/cordis',
      license: 'BSD-3-Clause',
    })

    expect(inspectDshPackageLicenses(root)).toEqual({
      packageCount: 3,
      failures: [
        'packages/core/agent/package.json: @deepseek-ai/dsh-agent must declare "license": "MIT"; found "BSD-3-Clause".',
      ],
    })
  })

  it('rejects a missing license declaration', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/core/agent/package.json', { name: '@deepseek-ai/dsh-agent' })

    expect(inspectDshPackageLicenses(root).failures).toEqual([
      'packages/core/agent/package.json: @deepseek-ai/dsh-agent must declare "license": "MIT"; found undefined.',
    ])
  })

  it('accepts only the three exact XinZhi packages with their own Apache-2.0 LICENSE files', () => {
    const root = createWorkspace()
    for (const [directory, name] of [
      ['packages/credentials/aig-platform', '@deepseek-ai/dsh-aig-platform'],
      ['packages/llm/aig-model', '@deepseek-ai/dsh-aig-model'],
      ['packages/client/aig-office', '@deepseek-ai/dsh-client-aig-office'],
    ] as const) {
      writeManifest(root, `${directory}/package.json`, { name, private: true, license: 'Apache-2.0' })
      writeFileSync(join(root, directory, 'LICENSE'), 'Apache License\nVersion 2.0\n')
    }
    expect(inspectDshPackageLicenses(root)).toEqual({ packageCount: 4, failures: [] })
  })

  it('rejects MIT in an exact XinZhi package', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/credentials/aig-platform/package.json', {
      name: '@deepseek-ai/dsh-aig-platform', private: true, license: 'MIT',
    })
    writeFileSync(join(root, 'packages/credentials/aig-platform/LICENSE'), 'MIT License\n')
    expect(inspectDshPackageLicenses(root).failures).toHaveLength(2)
  })

  it('rejects private-name relocation, public classification and missing package-local license', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/other/aig-model/package.json', {
      name: '@deepseek-ai/dsh-aig-model', private: true, license: 'Apache-2.0',
    })
    writeManifest(root, 'packages/credentials/aig-platform/package.json', {
      name: '@deepseek-ai/dsh-aig-platform', private: false, license: 'Apache-2.0', publishConfig: { access: 'public' },
    })
    expect(inspectDshPackageLicenses(root).failures).toHaveLength(3)
  })

  it('keeps MIT mandatory for similarly named and unrelated private DSH packages', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/credentials/aig-platform-extra/package.json', {
      name: '@deepseek-ai/dsh-aig-platform-extra', private: true, license: 'Apache-2.0',
    })
    expect(inspectDshPackageLicenses(root).failures[0]).toContain('must declare "license": "MIT"')
  })
})
