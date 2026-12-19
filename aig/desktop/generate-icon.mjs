/** Render the existing office SVG into the macOS icon; uses Desktop's locked sharp dependency. */
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../apps/desktop/package.json', import.meta.url))
const sharp = require('sharp')
const directory = await mkdtemp(join(tmpdir(), 'xinzhi-icon-'))
const iconset = join(directory, 'icon.iconset')
await mkdir(iconset)
try {
  const svg = fileURLToPath(new URL('../../packages/client/aig-office/icon.svg', import.meta.url))
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      await sharp(svg, { density: 72 * size * scale / 64 }).resize(size * scale, size * scale)
        .png().toFile(join(iconset, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`))
    }
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', fileURLToPath(new URL('./icon.icns', import.meta.url))])
} finally { await rm(directory, { recursive: true, force: true }) }
