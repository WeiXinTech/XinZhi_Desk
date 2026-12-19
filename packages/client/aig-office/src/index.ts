/** Fixed system-mail action for the office account menu. */
import { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import Schema from '@deepseek-ai/schemastery'
import open from 'open'
import type {} from '@deepseek-ai/dsh-session-projection'
import { localSessionHealthProjection } from './session-health.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Fixed office mail composition action; it does not send mail. */
    officeFeedbackController: OfficeFeedbackController
  }
}

/** Public feedback recipient and accepted legacy form configuration. */
export interface Config {
  /** Legacy HTTPS form accepted for compatibility; never opened by the mail action. */
  contactFormUrl: string
  /** Validated public recipient; the renderer cannot supply a destination. */
  feedbackEmail: string
}

/** Validate the public mail recipient and retain the legacy form's configuration schema. */
export const Config = Schema.object({
  contactFormUrl: Schema.string().pattern(/^https:\/\/[^/\s]+\//).default('https://trtgsjkv6r.feishu.cn/share/base/form/shrcnlCoGElW7MQznGy9r3YYXcg?hide_uid=1&hide_device_info=1&hide_harness_version=1'),
  feedbackEmail: Schema.string().max(254).pattern(/^(?=[^@]{1,64}@)[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/u).default('operation@weixintech.com'),
})

/** Office collection loader identity. */
export const name = 'aig-office'

/** @param ctx - office bootstrap lifetime. @param config - validated public feedback configuration. */
export async function apply(ctx: Context, config: Config): Promise<void> {
  const resolved = Config(config)
  const projections = ctx.get('sessionProjections')
  if (projections !== undefined) await projections.register(localSessionHealthProjection)
  ctx.on('webserver/index-inject', (table) => {
    // The account policy layer owns the public fees page; omission keeps the native link.
    const usageUrl = (ctx.get('aigPlatform') as { personalQuotaUrl(): string } | undefined)?.personalQuotaUrl()
    table.push({ kind: 'global', name: '__XINZHI_OFFICE_LINKS__',
      value: { feedbackEmail: resolved.feedbackEmail, ...usageUrl === undefined ? {} : { usageUrl } } })
  })
  await ctx.plugin(OfficeFeedbackController, resolved)
}

/** No recipient, content, attachments, identity or executable is accepted from the Client. */
export class OfficeFeedbackController extends TypertRemoteService {
  /** @param ctx - plugin lifetime. @param config - validated public recipient. */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'officeFeedbackController', { namespace: 'aigOffice' })
  }

  /**
   * Ask the OS to compose a draft without sending mail.
   * @returns launch outcome and public recipient; never a sent-mail receipt.
   */
  @Remote
  async composeFeedback(): Promise<{ opened: boolean; email: string }> {
    const email = Config(this.config).feedbackEmail
    try {
      await open(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('心织意见反馈')}`, { wait: false })
      return { opened: true, email }
    } catch { return { opened: false, email } }
  }
}
