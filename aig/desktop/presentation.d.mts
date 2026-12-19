import type { DesktopPresentation } from '../../apps/desktop/src/presentation.ts'
/** Public shell presentation copied by the private packaged entry. */
export const presentation: DesktopPresentation & { welcome: NonNullable<DesktopPresentation['welcome']> & { readonly logoDark: string } }

/** Resolve shell and welcome copy for the packaged release channel. */
export function xinZhiReleasePresentation(edition: string | undefined): typeof presentation
