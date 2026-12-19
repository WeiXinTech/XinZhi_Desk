import { expect, it } from 'vitest'
import { desktopApplicationArgument, parseDesktopApplicationMetadata } from '../src/application-metadata.ts'

it('carries the exact installed version and product name into the first render', () => {
  const metadata = { version: '0.1.0-local.20261023.2', productTitle: '心织（本地测试）' }
  expect(parseDesktopApplicationMetadata(['unrelated', desktopApplicationArgument(metadata)])).toEqual(metadata)
  expect(parseDesktopApplicationMetadata([])).toBeUndefined()
  expect(() => parseDesktopApplicationMetadata([desktopApplicationArgument(metadata), desktopApplicationArgument(metadata)])).toThrow()
})

it.each([null, [], {}, { version: '1.0.0', productTitle: '' }, { version: '', productTitle: 'App' },
  { version: '1.0.0', productTitle: 'App', token: 'unwanted' }, { version: 'x'.repeat(129), productTitle: 'App' },
  { version: '1.0.0', productTitle: 'x'.repeat(257) }])('rejects incomplete or oversized metadata %j', (value) => {
  expect(() => parseDesktopApplicationMetadata(['--dsh-desktop-application=' + encodeURIComponent(JSON.stringify(value))])).toThrow()
})

it.each(['%', '%7B', 'x'.repeat(8193)])('rejects malformed renderer arguments', (value) => {
  expect(() => parseDesktopApplicationMetadata(['--dsh-desktop-application=' + value])).toThrow()
})
