import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { installXinZhiTools, readXinZhiToolsScope, switchXinZhiToolsScope, writeXinZhiToolsScope, xinZhiToolsInstallDirs } from '../../../aig/desktop/runtime.mjs'

const dirs: string[] = []
const realToolsRoot = fileURLToPath(new URL('../../../aig/xinzhi-tools', import.meta.url))
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'xinzhi-tools-'))
  dirs.push(dir)
  return dir
}

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function toolsRoot(): string {
  const root = temp()
  mkdirSync(join(root, 'cli', 'dist'), { recursive: true })
  mkdirSync(join(root, 'skill', 'references'), { recursive: true })
  writeFileSync(join(root, 'cli', 'dist', 'cli.js'), '#!/usr/bin/env node\n')
  writeFileSync(join(root, 'skill', 'SKILL.md'), '# skill\n')
  return root
}

describe('bundled XinZhi tools', () => {
  it('defaults to the client scope and installs the Skill and executable there', () => {
    const home = temp()
    expect(readXinZhiToolsScope(home)).toBe('client')
    const dirs = installXinZhiTools({ home, toolsRoot: toolsRoot(), scope: 'client' })
    expect(existsSync(join(dirs.skillDir, 'SKILL.md'))).toBe(true)
    expect(existsSync(join(dirs.binDir, 'xinzhi-cli'))).toBe(true)
    expect(existsSync(join(dirs.cliDir, 'SKILL.md'))).toBe(true)
    expect(readFileSync(join(dirs.binDir, 'xinzhi-cli'), 'utf8')).toContain('ELECTRON_RUN_AS_NODE=1')
    expect(dirs.skillDir.startsWith(home)).toBe(true)
  })

  it('installs to current-user global locations when selected', () => {
    const home = temp()
    const userHome = temp()
    writeXinZhiToolsScope(home, 'global')
    expect(readXinZhiToolsScope(home)).toBe('global')
    const dirs = installXinZhiTools({ home, toolsRoot: toolsRoot(), scope: 'global', userHome, platform: 'darwin' })
    expect(dirs.skillDir).toBe(join(userHome, '.agents', 'skills', 'xinzhi'))
    expect(dirs.binDir).toBe(join(userHome, '.local', 'bin'))
    expect(xinZhiToolsInstallDirs(home, 'client').skillDir).toBe(join(home, 'skills', 'xinzhi'))
    expect(existsSync(join(dirs.skillDir, 'SKILL.md'))).toBe(true)
  })

  it('is reported by the bundled CLI doctor in client-only scope', () => {
    const home = temp()
    const configHome = temp()
    const dirs = installXinZhiTools({ home, toolsRoot: realToolsRoot, scope: 'client' })
    const result = spawnSync(process.execPath, [join(dirs.cliDir, 'dist', 'cli.js'), 'doctor', '--json', '--offline'], {
      encoding: 'utf8', timeout: 30000, env: { ...process.env, XINZHI_CLI_HOME: configHome },
    })
    expect(result.status).toBe(0)
    const doctor = JSON.parse(result.stdout) as { products: { skill: { current: string } } }
    expect(doctor.products.skill.current).toBe('0.1.2')
  })

  it('switches scopes and removes the old scope copies', () => {
    const home = temp()
    const userHome = temp()
    const root = toolsRoot()
    const client = xinZhiToolsInstallDirs(home, 'client')
    installXinZhiTools({ home, toolsRoot: root, scope: 'client' })
    switchXinZhiToolsScope({ home, toolsRoot: root, scope: 'global', userHome, platform: 'darwin' })
    expect(readXinZhiToolsScope(home)).toBe('global')
    expect(existsSync(join(client.skillDir, 'SKILL.md'))).toBe(false)
    expect(existsSync(join(client.cliDir, 'dist', 'cli.js'))).toBe(false)
    expect(existsSync(join(client.binDir, 'xinzhi-cli'))).toBe(false)
    const global = xinZhiToolsInstallDirs(home, 'global', userHome, 'darwin')
    expect(existsSync(join(global.skillDir, 'SKILL.md'))).toBe(true)
    switchXinZhiToolsScope({ home, toolsRoot: root, scope: 'client', userHome, platform: 'darwin' })
    expect(readXinZhiToolsScope(home)).toBe('client')
    expect(existsSync(join(global.skillDir, 'SKILL.md'))).toBe(false)
  })
})
