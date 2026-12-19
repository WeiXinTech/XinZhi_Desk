import { expect, it } from 'vitest'
import { findPublicContentFindings } from './verify-public-content.ts'

it('reports newly added internal references without flagging removed lines', () => {
  const cnb = ['cnb', 'cool/example/XinZhi_Desk'].join('.')
  const task = ['WXT', 'UNCL', '20261217', '3'].join('-')
  const email = ['mail', 'weixintech.com'].join('@')
  const findings = findPublicContentFindings([
    '+++ b/docs/new.md',
    '@@ -1,2 +1,3 @@',
    `-${cnb} old is removed`,
    `+See https://${cnb}`,
    `+${task} was here`,
    ` unchanged ${email}`,
  ].join('\n'))
  expect(findings).toEqual([
    { file: 'docs/new.md', line: 1, label: 'internal CNB link' },
    { file: 'docs/new.md', line: 2, label: 'internal task code' },
  ])
})

it('reports credential-like additions', () => {
  const key = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('')
  const findings = findPublicContentFindings(`+++ b/x\n@@ -0,0 +1 @@\n+prefix ${key}\n`)
  expect(findings).toEqual([{ file: 'x', line: 1, label: 'AWS access key' }])
})
