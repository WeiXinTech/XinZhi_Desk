/** Refuse a prepared route after its request header is durably published. */

export const name = 'route-policy-driver'
export const inject = ['llm']

/** @param {import('@deepseek-ai/cordis').Context} ctx - The real headless composition. */
export function apply(ctx) {
  ctx.llm.registerRoutePolicy(() => true)
  let refused = false
  ctx.on('session/event', (_session, event) => {
    if (refused || event.type !== 'request/header') return
    refused = true
    ctx.llm.registerRoutePolicy(() => false)
  })
}
