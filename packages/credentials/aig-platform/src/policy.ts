/** Exact origins and explicit resource paths allowed to receive the desktop grant. */
import type { AigInferenceDestination } from './types.ts'

/** Parsed deployment policy, detached from mutable plugin configuration. */
export interface InferencePolicy {
  readonly origin: string
  readonly paths: readonly string[]
}

function isOfficialOrigin(url: URL): boolean {
  const hostname = url.hostname.replace(/\.+$/u, '')
  return hostname === 'deepseek.com' || hostname.endsWith('.deepseek.com')
}

/**
 * Validate a XinZhi platform or inference origin before the native provider is constructed.
 * @param origin - explicit deployment origin, without user information or a path.
 * @param allowLoopbackHttp - whether this deployment permits development loopback HTTP.
 * @returns the canonical origin; official DeepSeek domains are always rejected.
 */
export function resolveAigOrigin(origin: string, allowLoopbackHttp: boolean): string {
  const url = new URL(origin)
  if (isOfficialOrigin(url)) throw /* plain-error: Deployment origin policy validation fails at load. */ new Error('aig-platform: DeepSeek origins cannot receive XinZhi account credentials')
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || !(url.protocol === 'https:' || (allowLoopbackHttp && loopback && url.protocol === 'http:'))) {
    throw /* plain-error: Deployment origin policy validation fails at load. */ new Error('aig-platform: origins must be HTTPS or opted-in loopback HTTP without a path')
  }
  return url.origin
}

/**
 * Validate an inference origin and its explicit exact or descendant path entries.
 * @param origin - HTTPS origin, or opted-in loopback HTTP for development.
 * @param paths - exact paths; a terminal slash-star includes descendants only.
 * @param allowLoopbackHttp - whether loopback HTTP is available to this deployment.
 * @returns a detached policy; invalid or origin-wide paths throw at load.
 */
export function resolveInferencePolicy(origin: string, paths: readonly string[], allowLoopbackHttp: boolean): InferencePolicy {
  const url = new URL(resolveAigOrigin(origin, allowLoopbackHttp))
  if (paths.length === 0) throw /* plain-error: Deployment inference-path validation fails at load. */ new Error('aig-platform: inferencePaths must not be empty')
  const unique = new Set<string>()
  for (const path of paths) {
    const exact = path.endsWith('/*') ? path.slice(0, -2) : path
    if (!exact.startsWith('/') || exact === '/' || exact.endsWith('/') || /[\s%\\?#*]/u.test(exact)
      || new URL(exact, url).origin !== url.origin || new URL(exact, url).pathname !== exact) {
      throw /* plain-error: Deployment inference-path validation fails at load. */ new Error('aig-platform: inferencePaths requires canonical resource paths, optionally ending in /*')
    }
    if (unique.has(path)) throw /* plain-error: Deployment inference-path validation fails at load. */ new Error('aig-platform: inferencePaths contains a duplicate path')
    unique.add(path)
  }
  return { origin: url.origin, paths: [...unique] }
}

function covers(path: string, rule: string): boolean {
  return rule.endsWith('/*') ? path.startsWith(`${rule.slice(0, -2)}/`) : path === rule
}

/**
 * Authorize the normalized HTTP destination and any complete resource subtree it requires.
 * @param destination - exact URL; query parameters do not change its resource path.
 * @param policy - validated deployment policy.
 * @returns false before credential resolution for any unapproved destination.
 */
export function allowsInferenceDestination(destination: AigInferenceDestination, policy: InferencePolicy): boolean {
  let url: URL
  try { url = new URL(destination.url) } catch { return false }
  if (isOfficialOrigin(url) || url.origin !== policy.origin || url.username || url.password || url.hash
    || /%(?:2f|5c|2e|25)/iu.test(url.pathname) || url.pathname.includes('\\')) return false
  if (!policy.paths.some(path => covers(url.pathname, path))) return false
  if (!destination.descendants) return true
  return policy.paths.some(path => path.endsWith('/*')
    && (url.pathname === path.slice(0, -2) || covers(url.pathname, path)))
}
