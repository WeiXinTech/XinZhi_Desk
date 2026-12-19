/** Distribution release family; upstream runtime version remains independently validated. */
export function desktopDistributionVersion(env: NodeJS.ProcessEnv, productVersion: string): string
/** Portable installer filename prefix, defaulting to the upstream name. */
export function desktopArtifactPrefix(env: NodeJS.ProcessEnv): string
/** Relative update object namespace, defaulting to the upstream path. */
export function desktopDownloadPrefix(env: NodeJS.ProcessEnv): string
/** Explicit manual Beta distribution, with no automatic-update qualification. */
export function desktopManualDistribution(env: NodeJS.ProcessEnv): boolean
