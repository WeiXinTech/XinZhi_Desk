/**
 * Guard new public history against accidental credentials and internal references.
 * The full-history/public-tree audit is a separate release gate; this hook checks staged additions.
 */
import { execFileSync } from 'node:child_process'

/** One forbidden pattern reported by its human-readable label. */
export interface PublicContentFinding {
  file: string
  line: number
  label: string
}

const RULES: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'GitHub token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/u },
  { label: 'private key', pattern: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/u },
  { label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/u },
  { label: 'API secret', pattern: /\bsk-[A-Za-z0-9]{20,}\b/u },
  { label: 'internal CNB link', pattern: /cnb\.cool\//iu },
  { label: 'internal task code', pattern: /\bWXT(?:-[A-Z0-9]+){2,}\b/u },
  { label: 'internal email', pattern: /@weixintech\.com\b/iu },
]

/**
 * Find added staged lines that contain internal references or recognisable credential patterns.
 * @param diff - unified git diff text.
 * @returns matched file, line number and matched label.
 */
export function findPublicContentFindings(diff: string): PublicContentFinding[] {
  const findings: PublicContentFinding[] = []
  let file = ''
  let line = 0
  for (const row of diff.split('\n')) {
    if (row.startsWith('+++ b/')) {
      file = row.slice(6)
      continue
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(row)
    if (hunk !== null) {
      line = Number(hunk[1])
      continue
    }
    if (row.startsWith('+') && !row.startsWith('+++')) {
      for (const rule of RULES) if (rule.pattern.test(row)) findings.push({ file, line, label: rule.label })
      line += 1
    } else if (!row.startsWith('-')) {
      line += 1
    }
  }
  return findings
}

function stagedDiff(): string {
  return execFileSync('git', ['diff', '--cached', '--unified=0', '--no-color', '--diff-filter=ACMR'], { encoding: 'utf8' })
}

if (import.meta.main) {
  const findings = findPublicContentFindings(stagedDiff())
  if (findings.length > 0) {
    process.stderr.write('verify-public-content: staged additions contain public-content violations:\n')
    for (const finding of findings) process.stderr.write(`  ${finding.file}:${String(finding.line)} ${finding.label}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write('verify-public-content: staged additions are public-content clean.\n')
  }
}
