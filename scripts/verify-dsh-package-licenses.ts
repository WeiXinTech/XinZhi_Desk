/**
 * Enforce upstream MIT declarations and XinZhi's exact Apache-2.0 package license declarations.
 * @module scripts/verify-dsh-package-licenses
 */

import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const DSH_PACKAGE_NAME = /^@deepseek-ai\/dsh(?:-|$)/
const PRIVATE_PACKAGES = new Map([
  ['packages/credentials/aig-platform/package.json', '@deepseek-ai/dsh-aig-platform'],
  ['packages/llm/aig-model/package.json', '@deepseek-ai/dsh-aig-model'],
  ['packages/client/aig-office/package.json', '@deepseek-ai/dsh-client-aig-office'],
])
const PRIVATE_NAMES = new Set(PRIVATE_PACKAGES.values())

/** Result of checking every DSH package reachable through the root workspace list. */
export interface DshPackageLicenseReport {
  /** Number of DSH package manifests checked. */
  packageCount: number
  /** Repository-relative diagnostics for declarations that conflict with their package owner. */
  failures: string[]
}

function readManifest(root: string, file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(resolve(root, file), 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`verify-dsh-package-licenses: ${file} must contain a JSON object.`)
  }
  return parsed as Record<string, unknown>
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry: unknown) => typeof entry === 'string')
}

function workspaceManifestPaths(root: string): string[] {
  const rootManifest = readManifest(root, 'package.json')
  const workspaces = rootManifest.workspaces
  if (!isStringArray(workspaces)) {
    throw new Error('verify-dsh-package-licenses: package.json workspaces must be a string array.')
  }

  const files = new Set(['package.json'])
  for (const pattern of workspaces) {
    for (const file of globSync(`${pattern}/package.json`, { cwd: root })) {
      files.add(file)
    }
  }
  return [...files].sort()
}

function printable(value: unknown): string {
  return value === undefined ? 'undefined' : JSON.stringify(value)
}

/**
 * Check every DSH npm package declared by the repository workspace.
 * @param root - absolute repository root containing the workspace package.json.
 * @returns the checked package count and every license or private-owner mismatch.
 */
export function inspectDshPackageLicenses(root: string): DshPackageLicenseReport {
  let packageCount = 0
  const failures: string[] = []

  for (const file of workspaceManifestPaths(root)) {
    const manifest = readManifest(root, file)
    const name = manifest.name
    if (typeof name !== 'string' || !DSH_PACKAGE_NAME.test(name)) continue

    packageCount++
    const normalizedFile = file.split(sep).join('/')
    const privateName = PRIVATE_PACKAGES.get(normalizedFile)
    if (privateName !== undefined) {
      if (name !== privateName || manifest.private !== true || manifest.publishConfig !== undefined) {
        failures.push(`${normalizedFile}: private license classification requires ${privateName}, private:true and no publishConfig.`)
      }
      if (manifest.license !== 'Apache-2.0') {
        failures.push(`${normalizedFile}: ${name} must declare "license": "Apache-2.0"; found ${printable(manifest.license)}.`)
      }
      const license = resolve(root, dirname(file), 'LICENSE')
      const licenseText = existsSync(license) ? readFileSync(license, 'utf8') : ''
      if (!/^\s*Apache License\s*\n\s*Version 2\.0/m.test(licenseText)) {
        failures.push(`${normalizedFile}: XinZhi package must include the Apache License 2.0 text in its LICENSE.`)
      }
    } else if (PRIVATE_NAMES.has(name)) {
      failures.push(`${normalizedFile}: ${name} must use its exact private package directory.`)
    } else if (manifest.license !== 'MIT') {
      failures.push(
        `${normalizedFile}: ${name} must declare "license": "MIT"; found ${printable(manifest.license)}.`,
      )
    }
  }

  return { packageCount, failures }
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const report = inspectDshPackageLicenses(ROOT)
  if (report.failures.length > 0) {
    process.stderr.write('verify-dsh-package-licenses: invalid DSH package license declarations found:\n')
    for (const failure of report.failures) process.stderr.write(`  ${failure}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(
      `verify-dsh-package-licenses: ${String(report.packageCount)} DSH package(s) checked; all licenses match their package ownership.\n`,
    )
  }
}
