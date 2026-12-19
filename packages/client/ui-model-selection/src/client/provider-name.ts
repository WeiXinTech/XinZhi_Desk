/** Provider display names shared by the composer and command model pickers. */
import type { ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'

/**
 * Localize the native account default while preserving adapter-supplied names.
 * @param provider - Catalog provider identity and display name.
 * @param accountLabel - Current locale's native account label.
 * @returns localized native default or the supplied provider name.
 */
export function displayModelProviderName(
  provider: Pick<ModelProviderGroup, 'id' | 'name'>, accountLabel: string,
): string {
  return provider.id === 'deepseek-account' && provider.name === 'DeepSeek Account'
    ? accountLabel : provider.name
}
