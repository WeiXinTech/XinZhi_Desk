/** Require explicit private production destinations without replacing native release resolution. */
import { isIP } from 'node:net'
import { resolveDesktopAutoUpdateConfig, resolveDesktopAutoUpdateEnvironment } from '../../apps/desktop/scripts/desktop-auto-update-environment.mjs'
import { resolveDesktopPolicyEnvironment } from '../../apps/desktop/scripts/desktop-policy-environment.mjs'

function privateOrigin(value) {
  const url = new URL(value)
  const host = url.hostname
  return !url.port && !isIP(host) && host.includes('.') && !host.endsWith('.')
    && !/(?:^|\.)(?:deepseek\.com|localhost|local|internal|invalid|test|example)$/u.test(host)
}

/**
 * Reject absent, official or placeholder production destinations before signing preparation.
 * Unsigned packages have no feed; native test deployment and its release-ID/auth rules are unchanged.
 * @param {NodeJS.ProcessEnv} env - Selected platform release settings, not inherited global configuration.
 * @param {NodeJS.Platform} hostPlatform - Build-host platform when no target override is present.
 * @param {string} hostArch - Build-host architecture when no target override is present.
 * @returns {void} Production settings are safe to pass to the native builder.
 */
export function validateXinZhiUpdateEnvironment(env, hostPlatform, hostArch) {
  if (env.DSH_DESKTOP_LOCAL_TEST === '1') {
    const update = resolveDesktopAutoUpdateConfig(env, env.DSH_DESKTOP_TARGET_PLATFORM ?? hostPlatform, env.DSH_DESKTOP_TARGET_ARCH ?? hostArch)
    const policy = resolveDesktopPolicyEnvironment(env)
    const loopback = value => { const url = new URL(value); return url.protocol === 'http:' && url.hostname === '127.0.0.1' }
    if (env.XINZHI_RELEASE_CHANNEL !== 'beta' || env.DSH_DESKTOP_MACOS_SIGNING_MODE !== 'self-signed'
      || env.DSH_DESKTOP_UNSIGNED === '1' || update.target !== 'mac-arm64' || update.environment !== 'production'
      || ![update.origin, policy.origin, ...policy.allowedPageOrigins].every(loopback)) {
      throw new Error('XinZhi Desktop: local tests require self-signed Beta mac-arm64 and explicit HTTP 127.0.0.1 endpoints')
    }
    return
  }
  if (env.DSH_DESKTOP_UNSIGNED === '1' || resolveDesktopAutoUpdateEnvironment(env) !== 'production') return
  const update = resolveDesktopAutoUpdateConfig(env, env.DSH_DESKTOP_TARGET_PLATFORM ?? hostPlatform, env.DSH_DESKTOP_TARGET_ARCH ?? hostArch)
  const policy = resolveDesktopPolicyEnvironment(env)
  if (env.DOWNLOAD_PROD_ORIGIN === undefined || !privateOrigin(update.origin)) {
    throw new Error('XinZhi Desktop: DOWNLOAD_PROD_ORIGIN must select the actual private production HTTPS origin')
  }
  if (!privateOrigin(policy.origin) || !policy.allowedPageOrigins.every(privateOrigin)) {
    throw new Error('XinZhi Desktop: production policy and allowedPageOrigins must select actual private HTTPS origins')
  }
}
