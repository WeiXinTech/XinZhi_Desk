/** Safe display image with a native icon fallback. */
import { useState } from 'react'
import { IconUserOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './Office.module.css'

/** @param props - optional server-supplied avatar. @returns a decorative avatar beside the textual identity. */
export function AccountAvatar({ url }: { url: string | null | undefined }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  if (!url || url === failedUrl) return <IconUserOutlineMedium size={18} />
  return <img className={css.avatarImage} src={url} alt="" referrerPolicy="no-referrer"
    onError={() => { setFailedUrl(url) }} />
}
