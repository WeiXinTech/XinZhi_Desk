/** Session health projection merged into the XinZhi interface plugin. */
import { z } from 'zod'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-llm-retry/types'

/** Turn-end outcomes that remain visible as a fault until the Session is read again. */
export type LocalSessionFault = 'error' | 'blocked' | 'max-tokens'

/** Persisted and client-visible health of the overview list row. */
export interface LocalSessionHealth {
  /** Latest fault outcome, or null when the latest turn is not a fault. */
  readonly outcome: LocalSessionFault | null
  /** Whether a provider retry is waiting. */
  readonly retrying: boolean
}

const FAULT_OUTCOMES: ReadonlySet<string> = new Set(['error', 'blocked', 'max-tokens'])
const INITIAL: LocalSessionHealth = Object.freeze({ outcome: null, retrying: false })

const localSessionHealthSchema = z.object({
  outcome: z.enum(['error', 'blocked', 'max-tokens']).nullable(),
  retrying: z.boolean(),
})

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Latest turn outcome and provider retry wait for the XinZhi interface row. */
    localSessionHealth: LocalSessionHealth
  }
}

/**
 * Fold one committed event into the Session health state.
 * @param state - health before the event.
 * @param event - committed Session event.
 * @returns the next state, or the same reference when the event is irrelevant.
 */
export function applyLocalSessionHealth(state: LocalSessionHealth, event: SessionEvent): LocalSessionHealth {
  switch (event.type) {
    case 'turn/start':
      if (state.outcome === null && !state.retrying) return state
      return { outcome: null, retrying: false }
    case 'turn/end': {
      const kind = event.data.reason.kind
      const outcome: LocalSessionFault | null = FAULT_OUTCOMES.has(kind) ? kind as LocalSessionFault : null
      if (state.outcome === outcome && !state.retrying) return state
      return { outcome, retrying: false }
    }
    case 'llm/retry':
      if (state.retrying) return state
      return { outcome: state.outcome, retrying: true }
    case 'llm/retry-started':
      if (!state.retrying) return state
      return { outcome: state.outcome, retrying: false }
    default:
      return state
  }
}

/** Projection definition registered by the XinZhi interface Host half. */
export const localSessionHealthProjection = {
  key: 'localSessionHealth',
  stateVersion: 1,
  stateSchema: localSessionHealthSchema,
  init: () => ({ ...INITIAL }),
  apply: applyLocalSessionHealth,
  wire: {
    viewSchema: localSessionHealthSchema,
    view: state => state,
  },
} satisfies ProjectionDefinition<'localSessionHealth', LocalSessionHealth>
