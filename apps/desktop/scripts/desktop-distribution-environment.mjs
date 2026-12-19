/** Optional distribution identifiers, separate from the bundled upstream runtime version. */
import { valid } from 'semver'

/** Resolve the distribution base version; omitted input retains the upstream release family. */
export function desktopDistributionVersion(env, productVersion) {
  const value = env.DSH_DESKTOP_DISTRIBUTION_VERSION
  if (value === undefined) return productVersion
  if (valid(value) !== value || value.includes('+')) throw new Error('desktop distribution: invalid version')
  return value
}

/** Resolve a portable artifact prefix without accepting paths or filename expansion. */
export function desktopArtifactPrefix(env) {
  const value = env.DSH_DESKTOP_ARTIFACT_PREFIX ?? 'deepseek-harness'
  if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/u.test(value)) throw new Error('desktop distribution: invalid artifact prefix')
  return value
}

/** Resolve the object namespace; each segment is explicit and contains no traversal. */
export function desktopDownloadPrefix(env) {
  const value = env.DSH_DESKTOP_DOWNLOAD_PREFIX ?? 'dsh-desk'
  if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/u.test(value) || value.length > 160) {
    throw new Error('desktop distribution: invalid download prefix')
  }
  return value
}

/** Resolve explicit unsigned manual Beta distribution; absence preserves native release qualification. */
export function desktopManualDistribution(env) {
  const mode = env.DSH_DESKTOP_DISTRIBUTION_MODE
  if (mode === undefined) return false
  const version = desktopDistributionVersion(env, '')
  if (mode !== 'manual' || !/^\d+\.\d+\.\d+-beta$/u.test(version)
    || (env.DSH_DESKTOP_UPDATE_CHANNEL ?? 'nightly') !== 'nightly') {
    throw new Error('desktop distribution: manual mode requires an explicit Beta version and nightly channel')
  }
  return true
}
