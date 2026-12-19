/** Non-secret installed identity carried by the primary window's sandboxed preload. */
import type { DesktopApplicationMetadata } from './ipc.ts'

const PREFIX = '--dsh-desktop-application='

/** @param metadata - shell-owned installed identity. @returns one native renderer argument. */
export function desktopApplicationArgument(metadata: DesktopApplicationMetadata): string {
  return PREFIX + encodeURIComponent(JSON.stringify(metadata))
}

/**
 * Parse the optional primary-window identity without accepting a partial or ambiguous value.
 * @param argv - native renderer arguments, excluding any remote document content.
 * @returns validated installed identity, or undefined for an older carrier.
 */
export function parseDesktopApplicationMetadata(argv: readonly string[]): DesktopApplicationMetadata | undefined {
  const values = argv.filter(value => value.startsWith(PREFIX))
  if (values.length === 0) return undefined
  const [argument] = values
  if (values.length !== 1 || argument === undefined || argument.length > 8192) throw /* plain-error: Desktop startup validates the packaged application metadata. */ new Error('desktop: invalid application metadata')
  const value: unknown = JSON.parse(decodeURIComponent(argument.slice(PREFIX.length)))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw /* plain-error: Desktop startup validates the packaged application metadata. */ new Error('desktop: invalid application metadata')
  const input = value as Record<string, unknown>
  if (Object.keys(input).some(key => !['version', 'productTitle'].includes(key))
    || typeof input.version !== 'string' || input.version.trim() === '' || input.version.length > 128
    || typeof input.productTitle !== 'string' || input.productTitle.trim() === '' || input.productTitle.length > 256) {
    throw /* plain-error: Desktop startup validates the packaged application metadata. */ new Error('desktop: invalid application metadata')
  }
  return { version: input.version, productTitle: input.productTitle }
}
