/** XinZhi brand occupants and account presentation over the native account lifecycle. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import aigAccountRemote from '@deepseek-ai/dsh-aig-platform/remote'
import officeRemote from '@deepseek-ai/dsh-client-aig-office/remote'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type { AccountUpdate } from '@deepseek-ai/dsh-deepseek-account/types'
import { OfficeBrandMark, OfficeBrandName, OfficeHeroMark } from './Brand.tsx'
import { OfficeAccountMenu } from './AccountMenu.tsx'
import { OfficeAccountSection } from './AccountSection.tsx'
import { PlatformQuotaNotice } from './PlatformQuotaNotice.tsx'
import { OfficeModelRetry, OfficeTurnError } from './RequestFailure.tsx'
import { OfficeAccountState } from './account-state.ts'
import { accountClientMetadata } from './client-metadata.ts'
import { de, en, es, fr, ja, pt, ru, zh, type OfficeKey } from './locales.ts'
import { en as interfaceEn, zh as interfaceZh } from './interface-locales.ts'
import { createInterfaceUi } from './interface-settings.ts'
import { InterfaceSettingsSection } from './InterfaceSettings.tsx'
import { SessionStatusHover, SessionStatusMarker, TodoMenuItem } from './session-status.tsx'
import type { OfficeAccountInjected } from './types.ts'

export type { OfficeKey } from './locales.ts'
export type { OfficeAccountSnapshot } from './types.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap { 'aig.office': OfficeKey }
}

/** Brand registration remains available when optional account services are absent. */
export const inject = ['slots', 'locale']

/** @param ctx - office plugin scope. Register every occupant against its declaring slot's lifetime. */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('aig.office', { en, zh, ja, es, fr, de, ru, pt }), 'aig-office: dictionaries')
  const interfaceUi = createInterfaceUi()
  ctx.effect(() => {
    const disposeEn = ctx.locale.register('xinzhi.interface', 'en', interfaceEn)
    const disposeZh = ctx.locale.register('xinzhi.interface', 'zh', interfaceZh)
    return () => { disposeEn(); disposeZh() }
  }, 'aig-office: interface dictionaries')
  ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
    name: 'sidebar.session.row.trailing', id: 'aig-office.session-status', order: 5,
    locale: 'xinzhi.interface', inject: () => interfaceUi,
  }, SessionStatusMarker))
  ctx.slots.inject('sidebar.session.row.hover', () => ctx.slots.register({
    name: 'sidebar.session.row.hover', id: 'aig-office.session-fault', order: 5,
    locale: 'xinzhi.interface', inject: () => interfaceUi,
  }, SessionStatusHover))
  ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
    name: 'sidebar.workspaces.session.menu.item', id: 'aig-office.todo', order: 500,
    locale: 'xinzhi.interface', inject: () => interfaceUi,
  }, TodoMenuItem))
  const interfaceT = ctx.locale.bind('xinzhi.interface')
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'xinzhi-interface', order: 20, label: () => interfaceT('sectionTitle'),
    locale: 'xinzhi.interface', inject: () => interfaceUi,
  }, InterfaceSettingsSection))
  ctx.slots.inject('conversation.chat.node', function* () {
    yield ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-error', priority: -100, locale: 'aig.office' }, OfficeTurnError)
    yield ctx.slots.register({ name: 'conversation.chat.node', key: 'model-retry', priority: -100, locale: 'aig.office' }, OfficeModelRetry)
  })
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark', locale: 'aig.office' }, OfficeBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name', locale: 'aig.office' }, OfficeBrandName)
    }))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
    name: 'conversation.hero.brand.mark', locale: 'aig.office',
  }, OfficeHeroMark))
  if (!('dshDesktop' in globalThis)) return
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock', id: 'platform-quota-notice', locale: 'aig.office',
  }, PlatformQuotaNotice))
  ctx.slots.inject('settings.action', () => ctx.slots.register({
    name: 'settings.action', id: 'open-document', priority: -100,
  }, () => null))
  ctx.inject(['remote'], async (accountCtx) => {
    const dispose = await accountCtx.remote.$mount(aigAccountRemote)
    try {
      const disposeOffice = await accountCtx.remote.$mount(officeRemote)
      accountCtx.inject(['remote.account', 'remote.aigAccount', 'remote.aigOffice', 'remote.models', 'theme'], registerAccount)
      return () => { void disposeOffice(); void dispose() }
    } catch (error) { void dispose(); throw error }
  })
}

/** @param ctx - dependency-scoped account lifetime, independently released if an injected Remote disappears. */
function registerAccount(ctx: Context): void {
  const links = (globalThis as typeof globalThis & {
    __XINZHI_OFFICE_LINKS__?: { feedbackEmail: string; usageUrl?: string }
  }).__XINZHI_OFFICE_LINKS__
  if (links === undefined) throw /* plain-error: Deployment feedback configuration is validated at client boot. */ new Error('aig-office: public feedback configuration is missing')
  const t = ctx.locale.bind('aig.office')
  const desktop = (globalThis as typeof globalThis & { dshDesktop?: { application?: { version: string } } }).dshDesktop
  const client = () => accountClientMetadata(ctx.locale.getSnapshot().active,
    desktop?.application?.version ?? process.env.DSH_CLIENT_VERSION)
  const state = new OfficeAccountState(async () => {
    const result = await ctx.remote.aigAccount.getProfile(client())
    if (!result.ok) throw /* plain-error: Account profile RPC is a client-boundary failure. */ new Error('aig-office: account profile failed')
    return result.value
  })
  ctx.effect(() => () => { state.dispose() }, 'aig-office: identity lifetime')
  const operations: OfficeAccountInjected = {
    hooks: {
      account: state.observable,
      theme: {
        getSnapshot: () => ctx.theme.getTheme(),
        subscribe: listener => ctx.on('theme/change', listener),
      },
    },
    refreshProfile: state.refresh,
    openFeedback: async () => {
      let composed: Awaited<ReturnType<typeof ctx.remote.aigOffice.composeFeedback>> | undefined
      try {
        composed = await ctx.remote.aigOffice.composeFeedback()
      } catch (_error) { /* A disconnected Host still leaves the public recipient available for copying. */ }
      if (composed?.ok === true) return composed.value
      return { opened: false, email: links.feedbackEmail }
    },
    openUsage: () => {
      const url = links.usageUrl ?? state.observable.getSnapshot().view?.links.usageUrl
      if (url !== undefined) window.open(url, '_blank', 'noopener,noreferrer')
    },
    showLogin: (visible) => { state.update({ loginVisible: visible }) },
    setOnboarding: (active) => { state.update({ onboarding: active }) },
    subscribeSessionExpired: listener => ctx.remote.$on('deepseek-account/session-expired', listener),
    subscribeModelSignInRequired: listener => ctx.remote.$on('deepseek-account/model-sign-in-required', listener),
    async start() {
      state.update({ loginVisible: true, loginFailed: false })
      const transport = (globalThis as typeof globalThis & {
        __DSH_TRANSPORT__?: { streamBaseUrl?: string }
      }).__DSH_TRANSPORT__
      try {
        const result = await ctx.remote.account.startSignIn(client(),
          transport?.streamBaseUrl !== undefined ? new URL(transport.streamBaseUrl).origin : window.location.origin,
          'desktop')
        if (!result.ok) throw /* plain-error: Account sign-in RPC is a client-boundary failure. */ new Error('aig-office: account start failed')
      } catch (error) {
        state.update({ loginFailed: true })
        throw error
      }
    },
    async cancel(id) {
      const result = await ctx.remote.account.cancelSignIn(id)
      if (!result.ok) throw result.error
    },
    async hasRunningAccountTasks() {
      const result = await ctx.remote.account.hasRunningAccountTasks()
      if (!result.ok) throw result.error
      return result.value
    },
    async signOut() {
      const result = await ctx.remote.account.signOut(client())
      if (!result.ok) throw result.error
    },
  }
  const stream = ctx.remote.$stream<AccountUpdate>({
    name: 'account', open: signal => ctx.remote.account.watch(signal), ended: () => /* plain-error: Account stream termination is a client-boundary signal. */ new Error('account stream ended'),
  })
  let disposed = false
  const isDisposed = (): boolean => disposed
  ctx.effect(() => () => { disposed = true; return stream.dispose() }, 'aig-office: account watch')
  void (async () => {
    for await (const frame of stream) {
      if (isDisposed()) break
      state.receive(frame.value.state)
      frame.accept()
      void state.refresh()
    }
  })().catch(() => { if (!isDisposed()) state.update({ failed: true }) })
  ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', locale: 'aig.office', inject: () => operations,
  }, OfficeAccountMenu))
  ctx.slots.inject('settings.section', () => {
    let unregister: (() => void) | undefined
    const update = () => {
      if (state.observable.getSnapshot().view?.status === 'credential-stored') {
        unregister ??= ctx.slots.register({
          name: 'settings.section', id: 'account', order: -10, label: () => t('account'),
          locale: 'aig.office', inject: () => operations,
        }, OfficeAccountSection)
      } else {
        unregister?.()
        unregister = undefined
      }
    }
    const unsubscribe = state.observable.subscribe(update)
    update()
    return () => { unsubscribe(); unregister?.() }
  })
}
