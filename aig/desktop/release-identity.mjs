/** XinZhi distribution names and identities; persistent user data remains owned by the native profile. */
const editions = {
  local: { name: '心织（本地测试）', executable: 'XinzhiLocal', appId: 'com.weixintech.xinzhi.desktop.local', channel: 'nightly' },
  beta: { name: '心织 Beta', executable: 'XinzhiBeta', appId: 'com.weixintech.xinzhi.desktop.beta', channel: 'nightly' },
  prod: { name: '心织', executable: 'Xinzhi', appId: 'com.weixintech.xinzhi.desktop', channel: 'stable' },
}

/** Resolve an explicit edition; omission preserves existing candidates. */
export function xinZhiReleaseIdentity(edition) {
  if (edition === undefined) return undefined
  if (typeof edition !== 'string' || !Object.hasOwn(editions, edition)) throw new Error('XinZhi release: channel must be local, beta or prod')
  return { ...editions[edition], edition, packageName: `weixintech-xinzhi-desktop-${edition}`, downloadPrefix: `xinzhi/${edition}` }
}
