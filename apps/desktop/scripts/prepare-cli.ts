/** Package terminal launch scripts that reuse the installed Electron runtime. */

import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DEFAULT_EXECUTABLE_NAME = 'DeepSeek Harness'

/**
 * Validate the builder product filename used by both platform launchers and packaged-runtime checks.
 * @param value - Actual builder filename before the platform adds `.app` or `.exe`; omitted for the ordinary release.
 * @returns The unchanged portable ASCII name, with room for the four-byte platform suffix.
 */
export function resolveDesktopExecutableName(value: string = DEFAULT_EXECUTABLE_NAME): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9 .()_-]*$/u.test(value) || value.length > 251 || /[ .]$/u.test(value)
    || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?: *\.| *$)/iu.test(value)) {
    throw new Error('desktop package: --executable-name must be a portable ASCII filename without shell syntax or a reserved device name')
  }
  return value
}

/**
 * Copy the platform launcher into the application's public command directory.
 * @param destination - Physical runtime/cli directory prepared for the application.
 * @param platform - Target Desktop operating system.
 * @param executableName - Actual builder product filename; the ordinary name preserves the source launcher bytes.
 */
export function prepareDesktopCli(
  destination: string,
  platform: 'darwin' | 'win32' | 'linux',
  executableName: string = DEFAULT_EXECUTABLE_NAME,
): void {
  const executable = resolveDesktopExecutableName(executableName)
  const name = platform === 'win32' ? 'dsh.cmd' : 'dsh'
  const command = join(destination, 'bin', name)
  const source = join(import.meta.dirname, '..', 'cli', name)
  mkdirSync(join(destination, 'bin'), { recursive: true })
  if (executable === DEFAULT_EXECUTABLE_NAME) copyFileSync(source, command)
  else {
    // The Linux AppImage keeps the fixed builder executable name, so a renamed launch would not resolve.
    if (platform === 'linux') throw new Error('desktop package: --executable-name is supported on macOS and Windows only')
    const launcher = readFileSync(source, 'utf8')
    const separator = platform === 'win32' ? '\\' : '/'
    const suffix = platform === 'win32' ? '.exe"' : '"'
    const original = `${separator}${DEFAULT_EXECUTABLE_NAME}${suffix}`
    if (launcher.split(original).length !== 2) {
      throw new Error('desktop runtime: source CLI launcher must contain exactly one executable path')
    }
    writeFileSync(command, launcher.replace(original, () => `${separator}${executable}${suffix}`))
  }
  if (platform !== 'win32') chmodSync(command, 0o755)
}
