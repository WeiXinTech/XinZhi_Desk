import { createHash } from 'node:crypto'
import { basename, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { beforeEach, expect, it, vi } from 'vitest'
import { createDesktopUploadPlan } from '../scripts/desktop-upload-plan.ts'

const memory = vi.hoisted(() => ({ files: new Map<string, Buffer>(), replaceFeed: false }))
vi.mock('node:fs', async original => ({
  ...await original<typeof import('node:fs')>(),
  createReadStream: (path: string) => Readable.from([memory.files.get(path)!]),
}))
vi.mock('node:fs/promises', async original => ({
  ...await original<typeof import('node:fs/promises')>(),
  stat: async (path: string) => ({ isFile: () => memory.files.has(path), size: memory.files.get(path)?.length }),
  readFile: async (path: string, encoding?: string) => {
    let bytes = memory.files.get(path)
    if (!bytes) throw Error('missing fixture')
    if (memory.replaceFeed && path === join(options.artifactsRoot, 'nightly.yml')) {
      const feed: unknown = JSON.parse(bytes.toString())
      if (feed === null || typeof feed !== 'object' || Array.isArray(feed)) throw Error('invalid feed fixture')
      Object.assign(feed, { releaseNotes: 'replaced after completion checksum verification', stagingPercentage: 1 })
      bytes = Buffer.from(JSON.stringify(feed))
    }
    return encoding === 'utf8' ? bytes.toString() : bytes
  },
}))

const hash = (bytes: Buffer) => createHash('sha512').update(bytes).digest('base64')
const environment = { DSH_DESKTOP_APP_ID: 'com.example.desktop', DSH_DESKTOP_AUTO_UPDATE_ENV: 'test', DSH_DESKTOP_UPDATE_CHANNEL: 'nightly',
  DOWNLOAD_TEST_ORIGIN: 'https://updates.example.com', DOWNLOAD_TEST_RELEASE_ID: 'a'.repeat(32), DOWNLOAD_TEST_COS_BUCKET: 'fixture-1250000000' }
const repositoryRoot = resolve('repo')
const options = { environment, repositoryRoot, appRoot: join(repositoryRoot, 'apps', 'desktop'), artifactsRoot: resolve('artifacts') }

beforeEach(() => {
  memory.files.clear(); memory.replaceFeed = false
  const name = 'deepseek-harness-1.2.3-win-x64.exe'
  const binary = Buffer.from('signed installer fixture')
  memory.files.set(join(options.artifactsRoot, name), binary)
  memory.files.set(join(options.artifactsRoot, `${name}.blockmap`), Buffer.from('blockmap'))
  memory.files.set(join(options.artifactsRoot, 'nightly.yml'), Buffer.from(JSON.stringify({ version: '1.2.3',
    files: [{ url: name, size: binary.length, sha512: hash(binary) }], releaseNotes: 'completed release' })))
  const artifacts = [...memory.files].map(([path, bytes]) => ({ filename: basename(path), size: bytes.length, sha512: hash(bytes) }))
  const record = { schemaVersion: 1, target: 'win-x64', version: '1.2.3', channel: 'nightly', environment: 'test',
    appId: environment.DSH_DESKTOP_APP_ID, publicUrl: `https://updates.example.com/dsh-desk/${'a'.repeat(32)}/feeds/win-x64/`, artifacts }
  memory.files.set(join(options.artifactsRoot, 'win-x64-release.json'), Buffer.from(JSON.stringify(record)))
  for (const root of [options.repositoryRoot, options.appRoot]) memory.files.set(join(root, 'package.json'), Buffer.from('{"version":"1.2.3"}'))
})

it('normalizes only the completed feed bytes and carries the resulting upload digest', async () => {
  const plan = await createDesktopUploadPlan('win-x64', options)
  const feed = plan.artifacts.find(artifact => artifact.channelMetadata)!
  expect(feed.contents).toContain('completed release')
  expect(feed.expected!.sha512).toBe(hash(Buffer.from(feed.contents!)))
})

it('rejects replacement between completion hashing and the feed read used for parsing', async () => {
  memory.replaceFeed = true
  await expect(createDesktopUploadPlan('win-x64', options)).rejects.toThrow('completed feed bytes differ')
})
