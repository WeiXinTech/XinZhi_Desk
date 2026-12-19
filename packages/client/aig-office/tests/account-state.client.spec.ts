/** Identity publication is fenced by native account generations and the plugin lifetime. */
import { describe, expect, it, vi } from 'vitest'
import type { AigProfileResult } from '@deepseek-ai/dsh-aig-platform/types'
import { OfficeAccountState } from '../src/client/account-state.ts'
import { profile, signedOut, stored } from './fixtures.client.ts'

describe('office account projection', () => {
  it('keeps snapshot identity stable and performs no detail query while signed out', async () => {
    const read = vi.fn<() => Promise<AigProfileResult>>()
    const state = new OfficeAccountState(read)
    const first = state.observable.getSnapshot()
    expect(state.observable.getSnapshot()).toBe(first)
    const listener = vi.fn()
    const unsubscribe = state.observable.subscribe(listener)
    state.receive(signedOut)
    await state.refresh()
    expect(read).not.toHaveBeenCalled()
    expect(listener).toHaveBeenCalledOnce()
    unsubscribe()
    state.update({ loginVisible: true })
    expect(listener).toHaveBeenCalledOnce()
    state.dispose()
  })

  it('shares one concurrent profile read and publishes only the safe projection', async () => {
    const deferred = Promise.withResolvers<AigProfileResult>()
    const read = vi.fn(() => deferred.promise)
    const state = new OfficeAccountState(read)
    state.receive(stored)
    const first = state.refresh()
    expect(state.refresh()).toBe(first)
    expect(read).toHaveBeenCalledOnce()
    deferred.resolve(profile)
    await first
    expect(state.observable.getSnapshot().profile).toEqual(profile)
    expect(state.observable.getSnapshot().view).toBe(stored)
    state.dispose()
  })

  it('drops a pending previous-account response after logout, without recreating its UI state', async () => {
    const deferred = Promise.withResolvers<AigProfileResult>()
    const state = new OfficeAccountState(() => deferred.promise)
    state.receive(stored)
    const reading = state.refresh()
    state.receive(signedOut)
    const signedOutSnapshot = state.observable.getSnapshot()
    deferred.resolve(profile)
    await reading
    expect(state.observable.getSnapshot()).toBe(signedOutSnapshot)
    expect(state.observable.getSnapshot().profile).toBeUndefined()
    state.dispose()
  })

  it('does not let an old generation overwrite a newer account response', async () => {
    const old = Promise.withResolvers<AigProfileResult>()
    const fresh = Promise.withResolvers<AigProfileResult>()
    const read = vi.fn<() => Promise<AigProfileResult>>().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const state = new OfficeAccountState(read)
    state.receive(stored)
    const first = state.refresh()
    state.receive(stored)
    const second = state.refresh()
    fresh.resolve(profile)
    await second
    const current = state.observable.getSnapshot()
    old.resolve({ status: 'failed' })
    await first
    expect(state.observable.getSnapshot()).toBe(current)
    state.dispose()
  })

  it('keeps the native credential state on a profile network failure and permits retry', async () => {
    const read = vi.fn<() => Promise<AigProfileResult>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(profile)
    const state = new OfficeAccountState(read)
    state.receive(stored)
    await state.refresh()
    expect(state.observable.getSnapshot()).toMatchObject({ view: stored, profile: { status: 'failed' } })
    await state.refresh()
    expect(state.observable.getSnapshot().profile).toEqual(profile)
    state.dispose()
  })

  it('releases listeners and suppresses every late publish and future read after disposal', async () => {
    const deferred = Promise.withResolvers<AigProfileResult>()
    const read = vi.fn(() => deferred.promise)
    const state = new OfficeAccountState(read)
    state.receive(stored)
    const listener = vi.fn()
    state.observable.subscribe(listener)
    const reading = state.refresh()
    const beforeDispose = state.observable.getSnapshot()
    state.dispose()
    deferred.resolve(profile)
    await reading
    state.update({ loginFailed: true })
    state.receive(signedOut)
    await state.refresh()
    state.dispose()
    expect(read).toHaveBeenCalledOnce()
    expect(listener).not.toHaveBeenCalled()
    expect(state.observable.getSnapshot()).toBe(beforeDispose)
  })
})
