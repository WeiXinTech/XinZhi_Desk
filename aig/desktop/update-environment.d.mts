/** Reject unsafe private production destinations before native signing preparation. */
export function validateXinZhiUpdateEnvironment(
  env: NodeJS.ProcessEnv,
  hostPlatform: NodeJS.Platform,
  hostArch: string,
): void
