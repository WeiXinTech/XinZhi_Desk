/** Persisted preferences for the XinZhi interface's status colors, todo state, and menu item. */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** Colors shown by the session-status interface. */
export const INTERFACE_STATUSES = ['waiting', 'fault', 'running', 'completed', 'idle', 'todo'] as const
/** One configurable interface state. */
export type InterfaceStatus = typeof INTERFACE_STATUSES[number]
/** Theme palettes configured separately. */
export const INTERFACE_THEMES = ['light', 'dark'] as const
/** One theme palette. */
export type InterfaceTheme = typeof INTERFACE_THEMES[number]

/** All colors for one active color scheme. */
export type InterfacePalette = Record<InterfaceStatus, string>

/** User-editable XinZhi interface preferences stored in this browser. */
export interface InterfaceSettings {
  /** Colors used for each state under the active light or dark theme. */
  colors: Record<InterfaceTheme, InterfacePalette>
  /** Whether the session context menu includes the todo action. */
  showTodoAction: boolean
  /** Sessions manually marked as the mutually exclusive todo state. */
  todoSessionIds: string[]
}

const STORAGE_KEY = 'xinzhi.interface.settings.v1'
const COLOR = /^#[0-9a-fA-F]{6}$/u

/** Defaults preserve the existing theme-aware palette with explicit light/dark values. */
export const DEFAULT_INTERFACE_SETTINGS: InterfaceSettings = {
  colors: {
    light: {
      waiting: '#f59e0b',
      fault: '#ec1313',
      running: '#4176e6',
      completed: '#22c55e',
      idle: '#0f1115',
      todo: '#7c3aed',
    },
    dark: {
      waiting: '#f59e0b',
      fault: '#f25a5a',
      running: '#7aaaff',
      completed: '#22c55e',
      idle: '#f9fafb',
      todo: '#a78bfa',
    },
  },
  showTodoAction: true,
  todoSessionIds: [],
}

/** Clone defaults so callers cannot mutate the shared constant. */
export function defaultInterfaceSettings(): InterfaceSettings {
  return {
    colors: {
      light: { ...DEFAULT_INTERFACE_SETTINGS.colors.light },
      dark: { ...DEFAULT_INTERFACE_SETTINGS.colors.dark },
    },
    showTodoAction: DEFAULT_INTERFACE_SETTINGS.showTodoAction,
    todoSessionIds: [],
  }
}

/**
 * Validate one persisted or submitted settings value and fill omitted fields with defaults.
 * @param value - untrusted parsed JSON value.
 * @returns complete settings with only valid colors and unique session ids.
 */
export function normalizeInterfaceSettings(value: unknown): InterfaceSettings {
  const base = defaultInterfaceSettings()
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return base
  const record = value as Record<string, unknown>
  const colors = record.colors
  if (typeof colors === 'object' && colors !== null && !Array.isArray(colors)) {
    for (const theme of INTERFACE_THEMES) {
      const palette = (colors as Record<string, unknown>)[theme]
      if (typeof palette !== 'object' || palette === null || Array.isArray(palette)) continue
      for (const status of INTERFACE_STATUSES) {
        const color = (palette as Record<string, unknown>)[status]
        if (typeof color === 'string' && COLOR.test(color)) base.colors[theme][status] = color
      }
    }
  }
  if (typeof record.showTodoAction === 'boolean') base.showTodoAction = record.showTodoAction
  if (Array.isArray(record.todoSessionIds)) {
    base.todoSessionIds = [...new Set(record.todoSessionIds.filter((id): id is string => typeof id === 'string'))]
  }
  return base
}

/** Read the browser-local preference; absent or invalid storage returns the defaults. */
function loadInterfaceSettings(): InterfaceSettings {
  if (typeof localStorage === 'undefined') return defaultInterfaceSettings()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === null ? defaultInterfaceSettings() : normalizeInterfaceSettings(JSON.parse(raw))
  } catch (_error) {
    // Damaged or unavailable browser storage must not prevent the interface from loading.
    return defaultInterfaceSettings()
  }
}

/** Public face injected into the XinZhi interface settings and row components. */
export interface InterfaceUiFace {
  /** Selector hook source for the single persisted preference. */
  hooks: { interfaceSettings: SnapshotStore<InterfaceSettings> }
  /** Change one state color for the selected theme. */
  setColor(theme: InterfaceTheme, status: InterfaceStatus, color: string): void
  /** Restore all default colors for both themes. */
  resetColors(): void
  /** Show or hide the plugin's own todo context-menu action. */
  setTodoActionVisible(visible: boolean): void
  /** Set or clear the manual todo state of one Session. */
  setTodo(sessionId: string, todo: boolean): void
}

/** Create the browser-owned settings store and the face passed into slot occupants. */
export function createInterfaceUi(): InterfaceUiFace {
  const store = createSnapshotStore<InterfaceSettings>(loadInterfaceSettings())
  if (typeof localStorage !== 'undefined') {
    store.subscribe(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store.getSnapshot())) }
      catch (_error) { /* Storage may be unavailable or full; the in-memory preference still applies. */ }
    })
  }
  return {
    hooks: { interfaceSettings: store },
    setColor(theme, status, color) {
      if (!COLOR.test(color)) return
      store.update((draft) => { draft.colors[theme][status] = color })
    },
    resetColors() {
      const colors = defaultInterfaceSettings().colors
      store.update((draft) => { draft.colors = colors })
    },
    setTodoActionVisible(visible) {
      store.update((draft) => { draft.showTodoAction = visible })
    },
    setTodo(sessionId, todo) {
      store.update((draft) => {
        draft.todoSessionIds = todo
          ? [...new Set([...draft.todoSessionIds, sessionId])]
          : draft.todoSessionIds.filter(id => id !== sessionId)
      })
    },
  }
}
