/** Native Files upload/cache/cleanup with policy checked at the final dispatch URL. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttachmentId, ImageVariantId } from '@deepseek-ai/dsh-attachment'
import type { ImageAttachmentRef, RequestImageAttachment } from '@deepseek-ai/dsh-attachment'
import { createAigFileStore } from '../src/index.ts'
import { accountAuth, cleanFixtures, composition, ORIGIN, PATHS, requestUrl } from './harness.ts'

afterEach(cleanFixtures)

const attachment: ImageAttachmentRef = {
  attachmentId: AttachmentId(`sha256:${'a'.repeat(64)}`), width: 1, height: 1, mediaType: 'image/png', bytes: 3,
}
const version: RequestImageAttachment = {
  attachment, variantId: ImageVariantId(`sha256:${'b'.repeat(64)}`),
  data: Uint8Array.of(1, 2, 3), bytes: 3, mediaType: 'image/png', width: 1, height: 1,
  depth: 'uchar', space: 'srgb', hasAlpha: false,
}
const policy = {
  expiresAfterSeconds: 604_800, refreshMarginSeconds: 3600, quotaCleanupBatch: 100,
  uploadConcurrency: 4, uploadTimeoutMs: 60_000, uploadMaxRetries: 2, uploadRetryDelayMs: 250,
}

function file(id = 'file-one') {
  const created = Date.now()
  return { type: 'file', id, filename: 'dsh-request.png', mime_type: 'image/png', size_bytes: 3,
    created_at: new Date(created).toISOString(), expires_at: new Date(created + 604_800_000).toISOString(),
  }
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
}

describe('XinZhi native Files store', () => {
  it('uploads and reuses one native file, then lists and removes only harness-owned files', async () => {
    const http = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'POST') return json(file())
      if (init?.method === 'DELETE') return json({ id: 'file-one', type: 'file_deleted' })
      return json({ data: [file(), { ...file('user-owned'), filename: 'my-photo.png' }], has_more: false, first_id: 'file-one', last_id: 'user-owned' })
    })
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const auth = await accountAuth(ctx)
    const connection = { baseURL: ORIGIN, headers: auth.headers }
    const files = createAigFileStore(ctx)
    const first = await files.ensureUploaded(version, connection, policy)
    const second = await files.ensureUploaded(version, connection, policy)
    expect(first.record.fileId).toBe('file-one')
    expect(first.uploaded).toBe(true)
    expect(second.uploaded).toBe(false)
    expect(http).toHaveBeenCalledTimes(1)
    expect(await files.reclaimOldestOwned(connection, 2)).toBe(1)
    expect(http).toHaveBeenCalledTimes(3)
    expect(http.mock.calls.map(([url]) => new URL(requestUrl(url)).pathname)).toEqual([
      '/v1/files', '/v1/files', '/v1/files/file-one',
    ])
    for (const [, init] of http.mock.calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get('x-dsh-auth-token')).toBe('synthetic-account-grant')
      expect(headers.get('anthropic-beta')).toBe('files-api-2025-04-14')
      expect(headers.has('authorization')).toBe(false)
      expect(headers.has('x-api-key')).toBe(false)
      expect(init?.redirect).toBe('error')
    }
    const form = http.mock.calls[0]?.[1]?.body
    if (!(form instanceof FormData)) throw new Error('native upload did not use multipart form data')
    const bytes = form.get('file')
    expect(bytes).toBeInstanceOf(Blob)
    if (!(bytes instanceof Blob)) throw new Error('native multipart upload lacked bytes')
    expect(await bytes.arrayBuffer()).toEqual(Uint8Array.of(1, 2, 3).buffer)
    expect(form.get('expires_after[seconds]')).toBe('604800')
    expect(new URL(requestUrl(http.mock.calls[1]![0])).searchParams.get('limit')).toBe('1000')
  })

  it.each([
    '..', '../messages', 'a/b', 'a\\b', '%2fmessages', '%2e%2e',
  ])('does not dispatch a normalized or encoded Files subresource escape %j', async (id) => {
    const http = vi.fn<typeof fetch>(async () => json({ data: [file(id)], has_more: false }))
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const auth = await accountAuth(ctx)
    const files = createAigFileStore(ctx)
    await expect(files.reclaimOldestOwned({ baseURL: ORIGIN, headers: auth.headers }, 1)).rejects.toMatchObject({
      code: 'TRANSPORT', cause: { code: 'AUTH' },
    })
    expect(http).toHaveBeenCalledTimes(1)
    expect(new URL(requestUrl(http.mock.calls[0]![0])).pathname).toBe('/v1/files')
  })

  it('does not dispatch Files credentials to another origin even for an explicitly constructed connection', async () => {
    const http = vi.fn<typeof fetch>(async () => json({ data: [], has_more: false }))
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const files = createAigFileStore(ctx)
    await expect(files.reclaimOldestOwned({ baseURL: 'https://foreign.test', headers: { 'x-dsh-auth-token': 'synthetic-account-grant' } }, 1))
      .rejects.toMatchObject({ code: 'TRANSPORT', cause: { code: 'AUTH' } })
    expect(http).not.toHaveBeenCalled()
  })

  it('rejects a Files traversal even when its normalized destination is globally authorized for another purpose', async () => {
    const http = vi.fn<typeof fetch>(async () => json({ data: [file('..')], has_more: false }))
    vi.stubGlobal('fetch', http)
    const ctx = await composition({ paths: [...PATHS, '/v1/*'] })
    expect(ctx.aigPlatform.isInferenceDestinationAllowed(`${ORIGIN}/v1/`)).toBe(true)
    const files = createAigFileStore(ctx)
    await expect(files.reclaimOldestOwned({ baseURL: ORIGIN, headers: { 'x-dsh-auth-token': 'synthetic-account-grant' } }, 1))
      .rejects.toMatchObject({ code: 'TRANSPORT', cause: { code: 'AUTH' } })
    expect(http).toHaveBeenCalledTimes(1)
    expect(new URL(requestUrl(http.mock.calls[0]![0])).pathname).toBe('/v1/files')
  })

  it('keeps concurrent connection roots and native upload caches separate', async () => {
    const firstReply = Promise.withResolvers<Response>()
    const http = vi.fn<typeof fetch>(async (url) => {
      return new URL(requestUrl(url)).pathname === '/one/v1/files' ? firstReply.promise : json(file('file-two'))
    })
    vi.stubGlobal('fetch', http)
    const ctx = await composition({ paths: [...PATHS,
      '/one/v1/files', '/one/v1/files/*', '/two/v1/files', '/two/v1/files/*',
    ] })
    const files = createAigFileStore(ctx)
    const first = { baseURL: `${ORIGIN}/one`, headers: { 'x-dsh-auth-token': 'synthetic-account-grant' } }
    const second = { baseURL: `${ORIGIN}/two`, headers: { 'x-dsh-auth-token': 'synthetic-account-grant' } }
    const pending = files.ensureUploaded(version, first, policy)
    await vi.waitFor(() => { expect(http).toHaveBeenCalledTimes(1) })
    expect((await files.ensureUploaded(version, second, policy)).record.fileId).toBe('file-two')
    firstReply.resolve(json(file('file-one')))
    expect((await pending).record.fileId).toBe('file-one')
    expect((await files.ensureUploaded(version, first, policy)).uploaded).toBe(false)
    expect((await files.ensureUploaded(version, second, policy)).uploaded).toBe(false)
    expect(http.mock.calls.map(([url]) => new URL(requestUrl(url)).pathname)).toEqual(['/one/v1/files', '/two/v1/files'])
  })

  it('cancels the actual native upload transport when its last waiter cancels', async () => {
    const dispatched = Promise.withResolvers<AbortSignal>()
    const http = vi.fn<typeof fetch>(async (_url, init) => {
      const signal = init?.signal
      if (!signal) throw new Error('native upload did not forward cancellation')
      dispatched.resolve(signal)
      signal.throwIfAborted()
      return await new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const reason: unknown = signal.reason
          reject(reason instanceof Error ? reason : new Error('native upload cancellation lost its Error reason', { cause: reason }))
        }, { once: true })
      })
    })
    vi.stubGlobal('fetch', http)
    const ctx = await composition()
    const auth = await accountAuth(ctx)
    const files = createAigFileStore(ctx)
    const controller = new AbortController()
    const cancelled = new Error('image upload cancelled')
    const upload = files.ensureUploaded(version, { baseURL: ORIGIN, headers: auth.headers }, policy, controller.signal)
    const settled = expect(upload).rejects.toBe(cancelled)
    const signal = await dispatched.promise
    controller.abort(cancelled)
    await settled
    expect(signal.aborted).toBe(true)
    expect(signal.reason).toBe(cancelled)
    expect(http).toHaveBeenCalledTimes(1)
  })
})
