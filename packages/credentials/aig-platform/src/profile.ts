/** Bounded decoding of the authenticated desktop user and organization response. */
import { z } from 'zod'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { AccountUserId } from '@deepseek-ai/dsh-deepseek-account/types'
import type { AigOrganizationId, AigProfile } from './types.ts'

const profile = z.object({
  user: z.object({
    id: z.string().min(1),
    email: z.string(),
    mobile: z.string(),
    id_profile: z.object({ name: z.string(), picture: z.string().nullable() }),
  }),
  organization: z.object({
    organizationId: z.string().min(1),
    organizationName: z.string(),
    role: z.enum(['OWNER', 'ADMIN', 'MEMBER']),
  }).nullable(),
})

/** Wire failures carry no server payload or credential values. */
export class AigProfileError extends HarnessError {
  /** Construct a decoding failure without including response or credential values. */
  constructor() { super('aig-platform: invalid desktop profile response', 'AIG_PROFILE_INVALID') }
}

/**
 * Decode a bounded response and retain only the fields the account UI displays.
 * @param response - successful response from the exact desktop profile endpoint.
 * @returns the safe account projection, without authorization or unneeded server fields.
 */
export async function readAigProfile(response: Response): Promise<AigProfile> {
  if (response.body === null) throw new AigProfileError()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (true) {
      const item = await reader.read()
      if (item.done) break
      bytes += item.value.byteLength
      if (bytes > 65_536) throw new AigProfileError()
      chunks.push(item.value)
    }
    let value: unknown
    try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    catch { throw new AigProfileError() }
    const parsed = profile.safeParse(value)
    if (!parsed.success) throw new AigProfileError()
    const { user, organization } = parsed.data
    return {
      user: {
        id: brandString<AccountUserId>(user.id),
        name: user.id_profile.name || null,
        contact: user.mobile || user.email || null,
        avatarUrl: user.id_profile.picture || null,
      },
      organization: organization === null ? null : {
        id: brandString<AigOrganizationId>(organization.organizationId),
        name: organization.organizationName,
      },
    }
  } finally {
    try { await reader.cancel() }
    catch (_readerAlreadyFailed) { /* Cancellation cannot replace a settled response failure. */ }
    reader.releaseLock()
  }
}
