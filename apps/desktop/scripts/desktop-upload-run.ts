/** Durable, credential-free evidence for test and production Desktop uploads. */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type COS from 'cos-nodejs-sdk-v5'
import type { DesktopUploadArtifact, DesktopUploadPlan } from './desktop-upload-plan.ts'
import { DESKTOP_COS_REGION } from '@deepseek-ai/dsh-desktop-publisher/desktop-cos.ts'
import { recordPackagingEvent } from './packaging-run.mjs'

const FAILURE_CODES = new Set(['AccessDenied', 'InternalError', 'NoSuchBucket', 'BadDigest', 'SignatureDoesNotMatch',
  'RequestTimeout', 'TimeoutError', 'AbortError', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'ENOSPC', 'EACCES', 'EPERM', 'ENOENT'])

/** Object keys fingerprinted into every upload record to bind evidence to this uploader. */
const UPLOADER_SOURCES = {
  'desktop-upload-run.ts': new URL('./desktop-upload-run.ts', import.meta.url),
  'upload-target.ts': new URL('./upload-target.ts', import.meta.url),
  'desktop-upload-plan.ts': new URL('./desktop-upload-plan.ts', import.meta.url),
  'desktop-cos.ts': new URL(import.meta.resolve('@deepseek-ai/dsh-desktop-publisher/desktop-cos.ts')),
}

/** Explicit upload phases allow every platform's binaries to be staged before any feed changes. */
export type DesktopUploadPhase = 'all' | 'binaries' | 'feed'

/**
 * Verify anonymous CDN bytes and range support without forwarding storage credentials.
 * @param url - Public object URL.
 * @param size - Expected byte length.
 * @param sha512 - Expected SHA-512 in base64.
 * @returns Resolves after the public bytes and their first byte range match.
 */
export async function verifyDesktopPublicArtifact(url: string, size: number, sha512: string): Promise<void> {
  const options = { redirect: 'error' as const, credentials: 'omit' as const, signal: AbortSignal.timeout(900_000) }
  const response = await fetch(url, { ...options, headers: { 'Accept-Encoding': 'identity' } })
  if (response.status !== 200 || response.headers.get('content-length') !== String(size)
    || response.headers.get('content-encoding') !== null || response.body === null) {
    await response.body?.cancel()
    throw new Error('desktop upload: public artifact headers do not match')
  }
  const hash = createHash('sha512')
  let firstByte: number | undefined
  let count = 0
  for await (const bytes of response.body) {
    if (firstByte === undefined && bytes.byteLength > 0) firstByte = bytes[0]
    count += bytes.byteLength
    if (count > size) throw new Error('desktop upload: public artifact exceeds its declared size')
    hash.update(bytes)
  }
  if (count !== size || hash.digest('base64') !== sha512) throw new Error('desktop upload: public artifact checksum differs')
  const range = await fetch(url, { ...options, headers: { Range: 'bytes=0-0', 'Accept-Encoding': 'identity' } })
  if (range.status !== 206 || range.headers.get('content-length') !== '1'
    || range.headers.get('content-range') !== `bytes 0-0/${size}` || range.headers.get('content-encoding') !== null) {
    await range.body?.cancel()
    throw new Error('desktop upload: public artifact does not support the required byte range')
  }
  const rangeBytes = new Uint8Array(await range.arrayBuffer())
  if (rangeBytes.byteLength !== 1 || rangeBytes[0] !== firstByte) throw new Error('desktop upload: public range body differs')
}

async function fingerprint(artifact: DesktopUploadArtifact) {
  const sha512 = createHash('sha512')
  const md5 = createHash('md5')
  let size = 0
  const source = artifact.contents === undefined ? createReadStream(artifact.path) : [Buffer.from(artifact.contents)]
  for await (const bytes of source) {
    size += bytes.length
    sha512.update(bytes)
    md5.update(bytes)
  }
  return { size, sha512: sha512.digest('base64'), md5: md5.digest('base64') }
}

function receipt(value: unknown): object {
  if (typeof value !== 'object' || value === null) return {}
  const response = value as { statusCode?: unknown; RequestId?: unknown }
  return {
    ...(typeof response.statusCode === 'number' ? { httpStatus: response.statusCode } : {}),
    ...(typeof response.RequestId === 'string' && /^[\w+/=.-]{1,256}$/u.test(response.RequestId)
      ? { requestId: response.RequestId } : {}),
  }
}

function failureReceipt(error: unknown): object {
  const codes = typeof error === 'object' && error !== null
    ? ['code' in error ? error.code : undefined, 'name' in error ? error.name : undefined] : []
  const errorCode = codes.find(code => typeof code === 'string' && FAILURE_CODES.has(code)) ?? 'UNCLASSIFIED'
  return { errorCode, ...receipt(error) }
}

function streamedBody(artifact: DesktopUploadArtifact): Readable {
  return artifact.contents === undefined
    ? createReadStream(artifact.path)
    : Readable.from([Buffer.from(artifact.contents)])
}

/**
 * Upload an already validated installer or update plan, flushing intent and response evidence around every PUT.
 *
 * Each object is sent as one streamed PUT with an explicit length and Content-MD5, which is also
 * what keeps the COS SDK's internal retry path unreachable: it repeats a request only when the
 * body is not a stream. This function never retries either, so every confirmed PUT is the only
 * write for its key.
 * @param plan Validated release metadata; credential values must not be included.
 * @param cos Caller-owned client from the Desktop COS factory in `desktop-cos.ts`.
 * @param recordsRoot Local retained evidence parent, outside disposable artifact directories.
 * @param phase Upload phase; immutable distributions stage binaries before any feed object changes.
 * @returns Fresh record directory after all PUTs succeed; errors retain partial evidence and stop later PUTs.
 */
export async function uploadDesktopRelease(
  plan: DesktopUploadPlan,
  cos: COS,
  recordsRoot: string,
  phase: DesktopUploadPhase = 'all',
): Promise<string> {
  if (plan.immutableBinaries && phase === 'all') throw new Error('desktop upload: distributions require explicit binaries and feed phases')
  if (plan.distributionMode === 'manual' && (phase !== 'binaries' || plan.artifacts.some(artifact => artifact.channelMetadata))) {
    throw new Error('desktop upload: manual distribution permits binaries only, without an update feed')
  }
  await mkdir(recordsRoot, { recursive: true })
  const directory = await mkdtemp(join(recordsRoot, `${plan.environment}-${plan.target}-`))
  process.stdout.write(`desktop upload: record ${directory}\n`)
  const startedAt = new Date().toISOString()
  let stage = 'prepare'
  let key: string | undefined
  let confirmedPuts = 0
  let success = false
  let failure: object | undefined
  try {
    await writeFile(join(directory, 'events.jsonl'), '', { flag: 'wx', mode: 0o600, flush: true })
    recordPackagingEvent(directory, { type: 'upload-start', environment: plan.environment, target: plan.target, version: plan.version })
    const artifacts = []
    for (const artifact of plan.artifacts) {
      stage = 'hash-input'
      key = artifact.key
      const input = await fingerprint(artifact)
      if (artifact.expected !== undefined
        && (input.size !== artifact.expected.size || input.sha512 !== artifact.expected.sha512)) {
        throw new Error('desktop upload: input differs from the completed package')
      }
      artifacts.push({ ...artifact, ...input })
    }
    const sourceSha256: Record<string, string> = {}
    for (const [filename, source] of Object.entries(UPLOADER_SOURCES)) {
      sourceSha256[filename] = createHash('sha256').update(await readFile(source)).digest('hex')
    }
    await writeFile(join(directory, 'plan.json'), `${JSON.stringify({ schemaVersion: 1,
      environment: plan.environment, target: plan.target, version: plan.version, bucket: plan.bucket,
      publicUrl: plan.publicUrl, phase, commit: plan.commit, dirty: plan.dirty, distributionMode: plan.distributionMode,
      immutableBinaries: plan.immutableBinaries ?? false, maxAttempts: 1, sourceSha256, artifacts }, null, 2)}\n`,
    { flag: 'wx', mode: 0o600, flush: true })
    if (plan.immutableBinaries) {
      stage = 'check-bucket-versioning'
      const versioning = await cos.getBucketVersioning({ Bucket: plan.bucket, Region: DESKTOP_COS_REGION })
      if (versioning.VersioningConfiguration.Status) {
        throw new Error('desktop upload: no-overwrite requires a bucket that has never enabled versioning')
      }
      if (phase === 'feed') {
        stage = 'verify-public-binaries'
        for (const artifact of artifacts.filter(item => !item.channelMetadata)) {
          await verifyDesktopPublicArtifact(`${new URL(plan.publicUrl).origin}/${artifact.key}`, artifact.size, artifact.sha512)
        }
      }
    }
    for (const artifact of artifacts) {
      if (phase === 'binaries' && artifact.channelMetadata || phase === 'feed' && !artifact.channelMetadata) continue
      key = artifact.key
      stage = 'verify-input'
      const current = await fingerprint(artifact)
      if (current.sha512 !== artifact.sha512 || current.size !== artifact.size) throw new Error('desktop upload: input changed')
      stage = 'put'
      recordPackagingEvent(directory, { type: 'put-intent', key, size: artifact.size, sha512: artifact.sha512,
        channelMetadata: artifact.channelMetadata })
      const body = streamedBody(artifact)
      try {
        const response = await cos.putObject({ Bucket: plan.bucket, Region: DESKTOP_COS_REGION, Key: key,
          Body: body, ContentLength: artifact.size, ContentType: artifact.contentType,
          Headers: { 'Content-MD5': artifact.md5, ...(artifact.contentDisposition ? { 'Content-Disposition': artifact.contentDisposition } : {}),
            ...(plan.immutableBinaries && !artifact.channelMetadata ? { 'x-cos-forbid-overwrite': 'true' } : {}) } })
        confirmedPuts++
        stage = 'record-response'
        recordPackagingEvent(directory, { type: 'put-confirmed', key, attempts: 1, ...receipt(response) })
      } catch (error) {
        if (!plan.immutableBinaries || artifact.channelMetadata || typeof error !== 'object' || error === null
          || !('code' in error) || error.code !== 'FileAlreadyExists') throw error
        stage = 'reconcile-existing-binary'
        await verifyDesktopPublicArtifact(`${new URL(plan.publicUrl).origin}/${artifact.key}`, artifact.size, artifact.sha512)
        recordPackagingEvent(directory, { type: 'existing-binary-verified', key, sha512: artifact.sha512 })
      } finally {
        body.destroy()
      }
      process.stdout.write(`desktop upload: uploaded ${key}\n`)
    }
    stage = 'complete'
    recordPackagingEvent(directory, { type: 'upload-complete', confirmedPuts })
    success = true
    return directory
  } catch (error) {
    failure = failureReceipt(error)
    throw new Error(`desktop upload: stopped at ${stage}; inspect ${directory} before another upload`)
  } finally {
    await writeFile(join(directory, 'result.json'), `${JSON.stringify({ schemaVersion: 1, startedAt,
      finishedAt: new Date().toISOString(), environment: plan.environment, target: plan.target, version: plan.version,
      success, phase, stage, key, confirmedPuts, failure,
      publicReadback: success && plan.immutableBinaries && phase === 'feed' ? 'binaries-verified' : 'not-performed' }, null, 2)}\n`,
    { flag: 'wx', mode: 0o600, flush: true })
  }
}
