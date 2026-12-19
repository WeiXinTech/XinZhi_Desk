/** The maintained Beta input inherits the adopted native protocol tunables. */
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { Config as ModelConfig, resolveConnection } from '../../../packages/llm/aig-model/src/config.ts'
import { Config as SearchConfig } from '../../../packages/llm/aig-model/src/search.ts'
import { resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { DEEPSEEK_DEFAULT_COUNT } from '@deepseek-ai/dsh-web-deepseek-api'
import { readDeployment } from '../../../aig/desktop/deployment.mjs'

it('keeps native model and Search defaults out of historical metering-test overrides', () => {
  const deployment = readDeployment(fileURLToPath(new URL('../../../aig/desktop/deployment.beta.json', import.meta.url)))
  expect(deployment.model).not.toHaveProperty('maxTokens')
  expect(deployment.model).not.toHaveProperty('retryPolicy')
  expect(deployment.search.aig.api).not.toHaveProperty('count')
  const models = deployment.model.models.map(model => ({ ...model }))
  const actual = resolveConnection(new ModelConfig({ ...deployment.model, models, defaultModel: deployment.defaultModel }))
  expect(actual).toEqual(resolveAdapterOptions({ baseURL: deployment.model.baseURL, models }))
  const search = new SearchConfig(deployment.search)
  expect(search.aig.api?.count.get()).toBe(DEEPSEEK_DEFAULT_COUNT)
})
