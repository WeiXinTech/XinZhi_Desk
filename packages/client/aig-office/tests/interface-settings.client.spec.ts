import { describe, expect, it } from 'vitest'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import { defaultInterfaceSettings, normalizeInterfaceSettings } from '../src/client/interface-settings.ts'
import { deriveAutoStatus, displayCategory } from '../src/client/session-status.tsx'

const idle: SessionStatusSnapshot = new Map()
const sessionId = SessionId('session-1')
const list = (): SessionListState => ({
  ids: [sessionId],
  byId: { [sessionId]: { id: sessionId, displayTitle: 'Work', running: false, retainedBy: {}, blank: false, updatedAt: 1 } },
  phase: 'ready',
  projectionsBySession: {},
})

describe('XinZhi interface settings', () => {
  it('normalizes invalid stored colors and removes duplicate todo ids', () => {
    const settings = normalizeInterfaceSettings({
      colors: { light: { waiting: '#123456', fault: 'not-a-color' }, dark: { todo: '#abcdef' } },
      showTodoAction: false,
      todoSessionIds: ['a', 'a', 12],
    })
    expect(settings.colors.light.waiting).toBe('#123456')
    expect(settings.colors.light.fault).toBe(defaultInterfaceSettings().colors.light.fault)
    expect(settings.colors.dark.todo).toBe('#abcdef')
    expect(settings.showTodoAction).toBe(false)
    expect(settings.todoSessionIds).toEqual(['a'])
  })

  it('treats todo as an idle-only mutually exclusive state', () => {
    const automatic = deriveAutoStatus(list(), idle, sessionId)
    expect(automatic.category).toBe('idle')
    expect(displayCategory(automatic, { ...defaultInterfaceSettings(), todoSessionIds: [sessionId] }, sessionId)).toBe('todo')
    expect(displayCategory({ ...automatic, category: 'running' }, { ...defaultInterfaceSettings(), todoSessionIds: [sessionId] }, sessionId)).toBe('running')
  })
})
