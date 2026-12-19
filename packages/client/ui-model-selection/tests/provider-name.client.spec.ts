import { describe, expect, it } from 'vitest'
import { displayModelProviderName } from '../src/client/provider-name.ts'

describe('provider display names', () => {
  it.each(['DeepSeek Account', 'DeepSeek 账号'])('localizes only the native default as %s', (accountLabel) => {
    expect(displayModelProviderName({ id: 'deepseek-account', name: 'DeepSeek Account' }, accountLabel)).toBe(accountLabel)
    expect(displayModelProviderName({ id: 'deepseek-account', name: '心织' }, accountLabel)).toBe('心织')
    expect(displayModelProviderName({ id: 'external', name: 'DeepSeek Account' }, accountLabel)).toBe('DeepSeek Account')
  })
})
