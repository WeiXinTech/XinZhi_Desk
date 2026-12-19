/** Verify the shipped transparent artwork and native icon payloads. */
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'
import sharp from 'sharp'

let assets = ''
beforeAll(async () => {
  assets = mkdtempSync(join(tmpdir(), 'xinzhi-brand-')) + sep
  await promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('../../../aig/desktop/generate-windows-brand.mjs', import.meta.url)), assets,
  ], { windowsHide: true })
})
afterAll(() => { if (assets !== '') rmSync(assets, { recursive: true, force: true }) })

it.each(['', '-dark'])('keeps the %s mark background and weave separation transparent', async (suffix) => {
  const image = sharp(`${assets}xinzhi-mark${suffix}.png`)
  const metadata = await image.metadata()
  expect(metadata).toMatchObject({ width: 512, height: 512, hasAlpha: true })
  const pixels = await image.ensureAlpha().raw().toBuffer()
  expect(pixels[3]).toBe(0)
  // The crossing gap was formerly an opaque cream stroke, visible on dark surfaces.
  expect(pixels[(26 * 8 * 512 + 33 * 8) * 4 + 3]).toBe(0)
})

it.each(['', '-dark'])('ships matching %s installer raster dimensions at both DPI scales', async (suffix) => {
  for (const scale of [1, 2]) {
    expect(await sharp(`${assets}windows/brand${suffix}${scale === 2 ? '-2x' : ''}.png`).metadata())
      .toMatchObject({ width: 600 * scale, height: 196 * scale, hasAlpha: true })
  }
})

it('embeds readable PNGs at native small and large Windows icon sizes', async () => {
  const ico = readFileSync(`${assets}xinzhi.ico`)
  expect(ico.readUInt16LE(0)).toBe(0)
  expect(ico.readUInt16LE(2)).toBe(1)
  const count = ico.readUInt16LE(4)
  expect(count).toBe(9)
  for (let index = 0; index < count; index++) {
    const entry = 6 + index * 16
    const size = ico[entry] || 256
    const length = ico.readUInt32LE(entry + 8)
    const offset = ico.readUInt32LE(entry + 12)
    expect(offset + length).toBeLessThanOrEqual(ico.length)
    expect(await sharp(ico.subarray(offset, offset + length)).metadata())
      .toMatchObject({ width: size, height: size, hasAlpha: true })
  }
})
