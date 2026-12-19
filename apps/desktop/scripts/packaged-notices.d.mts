/** Require every selected notice to reach the package unchanged before signing. */
export function verifyPackagedNotices(resourcesDir: string, notices: readonly { from: string, to: string }[]): Promise<void>
