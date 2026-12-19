/** Authorization fails before reading a grant and covers every native request resource. */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { allowsInferenceDestination, resolveAigOrigin, resolveInferencePolicy } from '../src/policy.ts'
import { AigPlatform, Config } from '../src/index.ts'

const origin = 'https://gateway.example.test'
const paths = ['/v1/messages', '/v1/files', '/v1/files/*', '/gateway/search/v1/messages']
const policy = resolveInferencePolicy(origin, paths, false)

describe('explicit XinZhi deployment policy', () => {
  it('requires both origins and paths and defaults only presentation inputs', () => {
    expect(() => Config({})).toThrow()
    expect(() => Config({ platformOrigin: origin, inferenceOrigin: origin })).toThrow()
    expect(() => Config({ platformOrigin: origin, inferencePaths: paths })).toThrow()
    expect(() => Config({ inferenceOrigin: origin, inferencePaths: paths })).toThrow()
    expect(Config({ platformOrigin: origin, inferenceOrigin: origin, inferencePaths: paths })).toMatchObject({
      platformOrigin: origin, inferenceOrigin: origin, inferencePaths: paths, usageUrl: '/credits',
      allowLoopbackHttp: false, requestTimeoutMs: 10_000,
    })
  })

  it.each([
    ['/v1/messages', true], ['/v1/files', true], ['/v1/files?', true], ['/v1/files?after_id=file-a&limit=20', true],
    ['/v1/files/file-a', true], ['/gateway/search/v1/messages', true], ['/v1/models', false], ['/v1', false],
    ['/v1/files/..', false], ['/v1/files/%2e%2e', false], ['/v1/files%2fsecret', false],
    ['/v1/files/%252e%252e', false], ['/v1/files/file-a%5csecret', false], ['/v1/files/secret#token', false],
    ['/v1/files-other', false], ['/v1/messages/child', false],
  ])('authorizes normalized resource %s: %s', (path, allowed) => {
    expect(allowsInferenceDestination({ url: `${origin}${path}` }, policy)).toBe(allowed)
  })

  it.each(['not a URL', 'https://other.example.test/v1/messages', 'http://gateway.example.test/v1/messages',
    'https://user:password@gateway.example.test/v1/messages'])('rejects foreign or malformed destination %s', (url) => {
    expect(allowsInferenceDestination({ url }, policy)).toBe(false)
  })

  it('requires both the Files collection and its complete child subtree', () => {
    expect(allowsInferenceDestination({ url: `${origin}/v1/files`, descendants: true }, policy)).toBe(true)
    const collectionOnly = resolveInferencePolicy(origin, ['/v1/files'], false)
    expect(allowsInferenceDestination({ url: `${origin}/v1/files`, descendants: true }, collectionOnly)).toBe(false)
    const childrenOnly = resolveInferencePolicy(origin, ['/v1/files/*'], false)
    expect(allowsInferenceDestination({ url: `${origin}/v1/files`, descendants: true }, childrenOnly)).toBe(false)
  })

  it.each([
    { paths: [] }, { paths: ['/*'] }, { paths: ['/'] }, { paths: ['/v1/../messages'] }, { paths: ['/v1/%2e%2e'] },
    { paths: ['/v1/messages?x=1'] }, { paths: ['/v1/*/messages'] }, { paths: ['//other.example.test/v1/messages'] },
    { paths: ['/v1/messages', '/v1/messages'] },
  ])('rejects invalid configured paths $paths', ({ paths }) => {
    expect(() => resolveInferencePolicy(origin, paths, false)).toThrow()
  })

  it('requires HTTPS except explicitly opted-in loopback HTTP', () => {
    expect(() => resolveInferencePolicy('http://127.0.0.1:1234', paths, false)).toThrow()
    expect(() => resolveInferencePolicy('http://127.0.0.1:1234', paths, true)).not.toThrow()
    expect(() => resolveInferencePolicy('http://example.test', paths, true)).toThrow()
    expect(() => resolveInferencePolicy(`${origin}/path`, paths, false)).toThrow()
  })

  it.each([
    'https://deepseek.com', 'https://api.deepseek.com', 'https://platform.deepseek.com',
    'https://API.DEEPSEEK.COM.', 'https://nested.api.deepseek.com',
  ])('refuses official origin %s at configuration and request boundaries', (official) => {
    expect(() => resolveAigOrigin(official, false)).toThrow('DeepSeek origins')
    expect(() => resolveInferencePolicy(official, paths, false)).toThrow('DeepSeek origins')
    expect(allowsInferenceDestination({ url: `${official}/v1/messages` }, { origin: new URL(official).origin, paths })).toBe(false)
  })

  it.each(['https://foreign.example.test/credits', '/credits?token=secret', '/credits#secret', 'https://user:pass@gateway.example.test/credits'])('rejects unsafe Web fees destination %s before account services mount', async (usageUrl) => {
    const ctx = new Context()
    try {
      expect(() => new AigPlatform(ctx, { platformOrigin: origin, inferenceOrigin: origin, inferencePaths: paths, usageUrl })).toThrow('usageUrl')
      expect(ctx.get('deepseekAccount')).toBeUndefined()
    } finally { await ctx.fiber.dispose() }
  })

  it('blocks the native official-origin exception even when the XinZhi issuer is HTTPS', async () => {
    const inference = new Context()
    const platform = new Context()
    try {
      expect(() => new AigPlatform(inference, { platformOrigin: 'https://xinzhi.example.test',
        inferenceOrigin: 'https://api.deepseek.com', inferencePaths: ['/v1/messages'] })).toThrow('DeepSeek origins')
      expect(inference.get('deepseekAccount')).toBeUndefined()
      expect(() => new AigPlatform(platform, { platformOrigin: 'https://platform.deepseek.com',
        inferenceOrigin: origin, inferencePaths: paths })).toThrow('DeepSeek origins')
      expect(platform.get('deepseekAccount')).toBeUndefined()
    } finally { await Promise.all([inference.fiber.dispose(), platform.fiber.dispose()]) }
  })
})
