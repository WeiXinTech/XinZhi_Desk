/** Render the existing XinZhi vector into transparent Windows and installer artwork. */
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'

const require = createRequire(new URL('../../apps/desktop/package.json', import.meta.url))
const sharp = require('sharp')
const assets = fileURLToPath(new URL('./assets/', import.meta.url))
const output = process.argv[2] === undefined
  ? fileURLToPath(new URL('../../apps/desktop/.desktop-build/targets/win-x64/xinzhi-brand/', import.meta.url))
  : resolve(process.argv[2])
const windows = join(output, 'windows')
await mkdir(windows, { recursive: true })
const marks = {}
for (const [suffix, text] of [['', '#0f1115'], ['-dark', '#f9fafb']]) {
  const svg = await readFile(join(assets, `xinzhi-mark${suffix}.svg`))
  marks[suffix] = svg
  await sharp(svg).resize(512, 512).png().toFile(join(output, `xinzhi-mark${suffix}.png`))
  for (const scale of [1, 2]) {
    const art = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="196"><image x="204" y="-20" width="192" height="192" href="data:image/svg+xml;base64,${svg.toString('base64')}"/><text x="300" y="190" text-anchor="middle" font-family="Microsoft YaHei UI, Microsoft YaHei, sans-serif" font-size="44" font-weight="500" fill="${text}">心织</text></svg>`
    await sharp(Buffer.from(art), { density: 72 * scale }).png()
      .toFile(join(windows, `brand${suffix}${scale === 2 ? '-2x' : ''}.png`))
  }
}
const sidebar = `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314"><image x="10" y="36" width="144" height="144" href="data:image/svg+xml;base64,${marks[''].toString('base64')}"/><text x="82" y="210" text-anchor="middle" font-family="Microsoft YaHei UI, Microsoft YaHei, sans-serif" font-size="32" fill="#0f1115">心织</text></svg>`
await sharp(Buffer.from(sidebar)).png().toFile(join(windows, 'uninstaller-sidebar.png'))

// ICO permits PNG payloads; retain native small sizes instead of stretching a single bitmap.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const images = await Promise.all(sizes.map(size => sharp(marks['']).resize(size, size).png().toBuffer()))
const header = Buffer.alloc(6 + 16 * images.length)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = header.length
for (let index = 0; index < images.length; index++) {
  const entry = 6 + 16 * index
  header[entry] = sizes[index] === 256 ? 0 : sizes[index]
  header[entry + 1] = header[entry]
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(images[index].length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += images[index].length
}
await writeFile(join(output, 'xinzhi.ico'), Buffer.concat([header, ...images]))
process.stdout.write('Generated transparent XinZhi Windows icons and light/dark installer artwork.\n')
