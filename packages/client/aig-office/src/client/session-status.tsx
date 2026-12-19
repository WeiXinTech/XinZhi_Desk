/** Status colors and the manual todo action owned by the XinZhi interface plugin. */
/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Row and menu hooks rebuild handlers from current state as one unit. */
import { useEffect, useMemo } from 'react'
import type { PropsLocale, PropsRuntime, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MenuItemButton } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type { InterfaceLocaleKey } from './interface-locales.ts'
import type { InterfaceSettings, InterfaceUiFace, InterfaceStatus } from './interface-settings.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'xinzhi.interface': InterfaceLocaleKey
  }
}

type AutoCategory = Exclude<InterfaceStatus, 'todo'>
type FaultKind = 'error' | 'blocked' | 'max-tokens' | 'goal' | 'migration'

/** The derived automatic state and fault of one Session row. */
export interface SessionAutoStatus {
  category: AutoCategory
  fault: FaultKind | ''
}

/**
 * Derive the automatic status of one Session row without reading the todo preference.
 * @param list - Session list snapshot.
 * @param statuses - Session UI status snapshot.
 * @param sessionId - Session row identity.
 * @returns the automatic category and the fault that explains it.
 */
export function deriveAutoStatus(list: SessionListState, statuses: SessionStatusSnapshot, sessionId: SessionId): SessionAutoStatus {
  const status = statuses.get(sessionId)
  const row = list.byId[sessionId]
  const values = list.projectionsBySession[sessionId]?.values
  const pending = typeof status?.pendingInteraction?.kind === 'string' ? status.pendingInteraction.kind : ''
  const inMainView = (row?.retainedBy.mainView ?? 0) > 0
  const outcome = values?.localSessionHealth?.outcome
  let fault: FaultKind | '' = ''
  if (!inMainView && outcome !== null && outcome !== undefined) fault = outcome
  if (fault === '' && values?.goal?.goal.phase === 'blocked') fault = 'goal'
  if (fault === '' && row?.formatStatus === 'migration-required') fault = 'migration'
  const catalog = values?.subagentCatalog
  const childRunning = Array.isArray(catalog) && catalog.some((child) => {
    const id = child.id
    if (typeof id !== 'string') return false
    return (statuses.get(id)?.running ?? list.byId[id]?.running) === true
  })
  const running = (status?.running ?? row?.running) === true
    || childRunning
    || values?.localSessionHealth?.retrying === true
  const category: AutoCategory = pending !== ''
    ? 'waiting'
    : fault !== ''
      ? 'fault'
      : running
        ? 'running'
        : status?.completionUnread === true
          ? 'completed'
          : 'idle'
  return { category, fault }
}

/**
 * Derive the displayed status, with manual todo taking the idle state only.
 * @param automatic - automatic category and fault facts.
 * @param settings - current interface preferences.
 * @param sessionId - Session being displayed.
 * @returns the displayed category and its fault.
 */
export function displayCategory(
  automatic: SessionAutoStatus,
  settings: InterfaceSettings,
  sessionId: SessionId,
): InterfaceStatus {
  return automatic.category === 'idle' && settings.todoSessionIds.includes(sessionId) ? 'todo' : automatic.category
}

function faultText(t: PropsLocale<'xinzhi.interface'>['t'], fault: FaultKind | ''): string {
  switch (fault) {
    case 'error': return t('faultError')
    case 'blocked': return t('faultBlocked')
    case 'max-tokens': return t('faultMaxTokens')
    case 'goal': return t('faultGoal')
    case 'migration': return t('faultMigration')
    default: return ''
  }
}

function useFacts(props: PropsRuntime<'sidebar.session.row.trailing'>) {
  const { sessionId, useSessionStatus, useSessions } = props
  const statuses = useSessionStatus(snapshot => snapshot)
  const list = useSessions(state => state)
  return useMemo(() => deriveAutoStatus(list, statuses, sessionId), [list, statuses, sessionId])
}

function rowRule(sessionId: string, color: string): string {
  const value = `session:${sessionId}`.replace(/["\\]/g, '\\$&').replace(/[\n\r\f]/g, ' ')
  return `[data-row-key="${value}"][data-row-key]{color:${color}}`
}

const DOT_STYLE = {
  flex: 'none',
  display: 'inline-block',
  width: '6px',
  height: '6px',
  borderRadius: '50%',
  backgroundColor: 'currentColor',
} as const

const HOVER_STYLE = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontSize: '12px',
  lineHeight: '20px',
  color: 'var(--dsw-alias-hovercard-label-tertiary, var(--dsw-alias-label-secondary))',
} as const

type RowProps = PropsRuntime<'sidebar.session.row.trailing'> & PropsLocale<'xinzhi.interface'> & InjectFace<InterfaceUiFace>

/** Trailing row marker: configured title color and the existing fault dot. */
export function SessionStatusMarker(props: RowProps) {
  const { sessionId, useWorkspaces, useInterfaceSettings, setTodo, useTheme, t } = props
  const facts = useFacts(props)
  const settings = useInterfaceSettings(snapshot => snapshot)
  const scheme = useTheme(snapshot => snapshot.active.colorScheme)
  const archived = useWorkspaces(snapshot => snapshot.archivedSessionIds.includes(sessionId))
  const category = displayCategory(facts, settings, sessionId)
  useEffect(() => {
    if (facts.category !== 'idle' && settings.todoSessionIds.includes(sessionId)) setTodo(sessionId, false)
  }, [facts.category, sessionId, settings.todoSessionIds, setTodo])
  if (archived) return null
  const color = settings.colors[scheme][category]
  const rule = <style dangerouslySetInnerHTML={{ __html: rowRule(sessionId, color) }} />
  if (facts.fault === '') return rule
  return <>
    {rule}
    <span
      data-session-status="fault"
      role="img"
      aria-label={faultText(t, facts.fault)}
      style={{ ...DOT_STYLE, color: settings.colors[scheme].fault }}
    />
  </>
}

type HoverProps = PropsRuntime<'sidebar.session.row.hover'> & PropsLocale<'xinzhi.interface'> & InjectFace<InterfaceUiFace>

/** Hover-card line naming the concrete fault, even when another state colors the title. */
export function SessionStatusHover(props: HoverProps) {
  const { sessionId, useSessionStatus, useSessions, useInterfaceSettings, useTheme, t } = props
  const statuses = useSessionStatus(snapshot => snapshot)
  const list = useSessions(state => state)
  const settings = useInterfaceSettings(snapshot => snapshot)
  const scheme = useTheme(snapshot => snapshot.active.colorScheme)
  const facts = useMemo(() => deriveAutoStatus(list, statuses, sessionId), [list, statuses, sessionId])
  if (facts.fault === '') return null
  return <div style={HOVER_STYLE} data-session-status="fault">
    <span style={{ ...DOT_STYLE, color: settings.colors[scheme].fault }} aria-hidden="true" />
    <span>{faultText(t, facts.fault)}</span>
  </div>
}

type MenuProps = PropsRuntime<'sidebar.workspaces.session.menu.item'> & PropsLocale<'xinzhi.interface'> & InjectFace<InterfaceUiFace>

/** The single plugin-owned Session context-menu item; DSH's native items stay untouched. */
export function TodoMenuItem(props: MenuProps) {
  const { sessionId, useSessionStatus, useSessions, useInterfaceSettings, setTodo, useMenuOpenState, t } = props
  const statuses = useSessionStatus(snapshot => snapshot)
  const list = useSessions(state => state)
  const settings = useInterfaceSettings(snapshot => snapshot)
  const [, setMenuOpen] = useMenuOpenState()
  const facts = useMemo(() => deriveAutoStatus(list, statuses, sessionId), [list, statuses, sessionId])
  if (!settings.showTodoAction) return null
  const isTodo = settings.todoSessionIds.includes(sessionId)
  const available = isTodo || facts.category === 'idle'
  return <MenuItemButton
    separatorBefore
    disabled={!available}
    disabledReason={available ? undefined : t('todoUnavailable')}
    onSelect={() => {
      if (!available) return
      setMenuOpen(false)
      setTodo(sessionId, !isTodo)
    }}
  >
    {t(isTodo ? 'todoRemoveAction' : 'todoAction')}
  </MenuItemButton>
}

export const STATUS_LABEL: Record<InterfaceStatus, InterfaceLocaleKey> = {
  waiting: 'waiting',
  fault: 'fault',
  running: 'running',
  completed: 'completed',
  idle: 'idle',
  todo: 'todo',
}
