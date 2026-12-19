/** Non-secret deployment input for the three XinZhi profile bundles. */
import { readFileSync } from 'node:fs'

function record(value, subject) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`XinZhi deployment: ${subject} must be an object`)
  }
  return value
}

function nonempty(value, subject) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`XinZhi deployment: ${subject} must be a non-empty string`)
  }
  return value
}

function endpoint(value, subject, allowLoopbackHttp, pureOrigin = false) {
  let url
  try { url = new URL(nonempty(value, subject)) }
  catch { throw new Error(`XinZhi deployment: ${subject} must be an absolute URL`) }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(allowLoopbackHttp && loopback && url.protocol === 'http:'))
    || url.username || url.password || url.search || url.hash || pureOrigin && url.pathname !== '/') {
    throw new Error(`XinZhi deployment: ${subject} must use HTTPS without credentials, query, or fragment${pureOrigin ? ', and must be a pure origin' : ''}`)
  }
  return url
}

function rejectSecrets(value) {
  if (typeof value !== 'object' || value === null) return
  for (const [key, child] of Object.entries(value)) {
    if (['requestheaders', 'accountrequestheaders'].includes(key.toLowerCase())
      && (typeof child !== 'object' || child === null || Array.isArray(child) || Object.keys(child).length > 0)) {
      throw new Error('XinZhi deployment: credentials belong in native runtime storage; release configuration must omit secret header maps')
    }
    if (['apikey', 'token', 'grant', 'password', 'secret', 'cookie', 'authorization', 'proxy-authorization', 'x-api-key', 'x-dsh-auth-token'].includes(key.toLowerCase())) {
      throw new Error('XinZhi deployment: credentials belong in native account or user key storage, not release configuration')
    }
    rejectSecrets(child)
  }
}

/**
 * Validate release input and cross-service endpoint consistency before a profile starts.
 * Plugin schemas remain authoritative for their native request and model options.
 * @param {unknown} value - Parsed, non-secret deployment JSON.
 * @param {{ allowLoopbackHttp?: boolean }} options - Explicit permission for a local development fixture.
 * @returns {import('./deployment.mjs').XinZhiDeployment} Validated deployment input.
 */
export function parseDeployment(value, { allowLoopbackHttp = false } = {}) {
  const deployment = record(value, 'root')
  if (deployment.schemaVersion !== 1) throw new Error('XinZhi deployment: schemaVersion must be 1')
  for (const key of Object.keys(deployment)) {
    if (!['schemaVersion', 'platform', 'model', 'search', 'defaultModel'].includes(key)) {
      throw new Error(`XinZhi deployment: unknown root field ${key}`)
    }
  }
  rejectSecrets(deployment)
  const platform = record(deployment.platform, 'platform')
  const model = record(deployment.model, 'model')
  const search = record(deployment.search, 'search')
  const accountSearch = record(search.aig, 'search.aig')
  if (platform.allowLoopbackHttp === true && !allowLoopbackHttp) {
    throw new Error('XinZhi deployment: loopback HTTP is restricted to an explicit development fixture')
  }
  const permitHttp = allowLoopbackHttp && platform.allowLoopbackHttp === true
  endpoint(platform.platformOrigin, 'platform.platformOrigin', permitHttp, true)
  const inference = endpoint(platform.inferenceOrigin, 'platform.inferenceOrigin', permitHttp, true)
  for (const [value, subject] of [[model.baseURL, 'model.baseURL'], [accountSearch.baseURL, 'search.aig.baseURL']]) {
    if (endpoint(value, subject, permitHttp).origin !== inference.origin) {
      throw new Error(`XinZhi deployment: ${subject} must use platform.inferenceOrigin`)
    }
  }
  if (search.baseURL !== undefined) endpoint(search.baseURL, 'search.baseURL', permitHttp)
  if (!Array.isArray(platform.inferencePaths) || platform.inferencePaths.length === 0
    || platform.inferencePaths.some(path => typeof path !== 'string' || !path.startsWith('/'))) {
    throw new Error('XinZhi deployment: platform.inferencePaths must explicitly list allowed API paths')
  }
  if (accountSearch.api !== undefined) {
    const api = record(accountSearch.api, 'search.aig.api')
    for (const key of Object.keys(api)) {
      if (!['baseURL', 'searchEnabled', 'fetchEnabled', 'count', 'sendOriginalQuestion'].includes(key)) {
        throw new Error(`XinZhi deployment: unknown search.aig.api field ${key}`)
      }
    }
    const apiBase = endpoint(api.baseURL, 'search.aig.api.baseURL', permitHttp)
    if (apiBase.origin !== inference.origin) {
      throw new Error('XinZhi deployment: search.aig.api.baseURL must use platform.inferenceOrigin')
    }
    for (const key of ['searchEnabled', 'fetchEnabled', 'sendOriginalQuestion']) {
      if (api[key] !== undefined && typeof api[key] !== 'boolean') {
        throw new Error(`XinZhi deployment: search.aig.api.${key} must be a boolean`)
      }
    }
    if (api.count !== undefined && (!Number.isInteger(api.count) || api.count < 1 || api.count > 50)) {
      throw new Error('XinZhi deployment: search.aig.api.count must be an integer from 1 through 50')
    }
    for (const operation of ['search', 'fetch']) {
      const path = new URL(`${apiBase.href.replace(/\/+$/u, '')}/${operation}`).pathname
      if (!platform.inferencePaths.includes(path)) {
        throw new Error(`XinZhi deployment: platform.inferencePaths must explicitly include the ${operation} API path`)
      }
    }
  }
  if (!Array.isArray(model.models) || model.models.length === 0) {
    throw new Error('XinZhi deployment: model.models must contain the actual approved public catalog')
  }
  const ids = model.models.map(entry => nonempty(record(entry, 'model entry').id, 'model id'))
  if (new Set(ids).size !== ids.length) throw new Error('XinZhi deployment: model IDs must be unique')
  const defaultModel = nonempty(deployment.defaultModel, 'defaultModel')
  if (!ids.includes(defaultModel)) throw new Error('XinZhi deployment: defaultModel must occur in model.models')
  nonempty(accountSearch.model, 'search.aig.model')
  return deployment
}

/**
 * Read an explicit deployment file; absent or malformed input never selects official services.
 * @param {string | URL} path - File selected by the operator or included in the private package.
 * @param {{ allowLoopbackHttp?: boolean }} options - Local fixture permission.
 * @returns {import('./deployment.mjs').XinZhiDeployment} Validated deployment input.
 */
export function readDeployment(path, options = {}) {
  return parseDeployment(JSON.parse(readFileSync(path, 'utf8')), options)
}
