/** One generation-fenced, React-free view over native account state and safe AIG identity. */
import type { AigProfileResult } from '@deepseek-ai/dsh-aig-platform/types'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AccountView } from '@deepseek-ai/dsh-deepseek-account/types'
import type { OfficeAccountSnapshot } from './types.ts'

/** Keeps view subscriptions stable, coalesces profile reads, and drops stale results after logout or disposal. */
export class OfficeAccountState {
  private snapshot: OfficeAccountSnapshot = {
    view: undefined, profile: undefined, failed: false,
    loginVisible: false, loginFailed: false, onboarding: false,
  }
  private readonly listeners = new Set<() => void>()
  private revision = 0
  private disposed = false
  private refreshing: Promise<void> | undefined

  /** Stable renderer source, with no credentials or independently persisted settings. */
  readonly observable: HostObservable<OfficeAccountSnapshot> = {
    getSnapshot: () => this.snapshot,
    subscribe: (listener) => {
      if (this.disposed) return () => undefined
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /**
   * Create an account view whose identity queries share the native account lifetime.
   * @param readProfile - the sole detail query, returning a sanitized user/organization projection.
   */
  constructor(private readonly readProfile: () => Promise<AigProfileResult>) {}

  /**
   * Merge a presentation update and notify the current view subscribers.
   * @param patch - local presentation flags or the native projection to publish.
   */
  update(patch: Partial<OfficeAccountSnapshot>): void {
    if (this.disposed) return
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener()
  }

  /**
   * Begin a new account generation and discard the previously displayed identity.
   * @param view - next native watch frame; it invalidates all previous identity reads.
   */
  receive(view: AccountView): void {
    if (this.disposed) return
    this.revision++
    this.refreshing = undefined
    this.update({ view, profile: undefined, failed: false })
  }

  /**
   * Refresh the safe identity projection for the current stored credential generation.
   * @returns the current identity read, shared by simultaneous Settings and stream requests.
   */
  refresh = (): Promise<void> => {
    if (this.disposed || this.snapshot.view?.status !== 'credential-stored') return Promise.resolve()
    if (this.refreshing !== undefined) return this.refreshing
    const generation = this.revision
    const request = (async () => {
      let profile: AigProfileResult
      try { profile = await this.readProfile() }
      catch { profile = { status: 'failed' } }
      if (!this.disposed && generation === this.revision) this.update({ profile })
    })()
    this.refreshing = request
    void request.finally(() => { if (this.refreshing === request) this.refreshing = undefined })
    return request
  }

  /** End the view lifetime; late requests can neither publish nor trigger another read. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.revision++
    this.listeners.clear()
  }
}
