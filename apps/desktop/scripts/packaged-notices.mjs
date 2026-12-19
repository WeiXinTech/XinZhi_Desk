import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Require every selected notice to reach the package unchanged before signing.
 * @param {string} resourcesDir - Packaged resources directory.
 * @param {{ from: string, to: string }[]} notices - Selected source and destination files.
 * @returns {Promise<void>} Resolves only when all source and packaged bytes match.
 */
export async function verifyPackagedNotices(resourcesDir, notices) {
  for (const notice of notices) {
    let source, packaged
    try {
      source = await readFile(notice.from)
      packaged = await readFile(join(resourcesDir, notice.to))
    } catch (cause) {
      throw new Error(`desktop package: notice missing: ${notice.to}`, { cause })
    }
    if (!source.equals(packaged)) throw new Error(`desktop package: notice differs: ${notice.to}`)
  }
}
