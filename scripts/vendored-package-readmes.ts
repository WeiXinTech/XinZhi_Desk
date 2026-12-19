/**
 * Vendored third-party distribution plugins keep their upstream READMEs verbatim.
 * The repository README standards (kind frontmatter, Summary, Model Experience, and the
 * summary budget) describe our own packages, so these copies are excluded here; upstream
 * projects own their documentation.
 */
export const VENDORED_PACKAGE_DIRECTORIES: readonly string[] = [
  'packages/community/dsh-redline',
  'packages/community/dsh-im',
  'packages/community/dsh-better-sidebar',
  'packages/community/dsh-cost-meter',
] as const

/**
 * @param file - Repository-relative README path.
 * @returns Whether the file belongs to a vendored third-party plugin copy.
 */
export function isVendoredPackageReadme(file: string): boolean {
  const normalized = file.replaceAll('\\', '/')
  return VENDORED_PACKAGE_DIRECTORIES.some(directory => normalized.startsWith(`${directory}/`))
}
