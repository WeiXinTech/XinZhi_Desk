/** Settings page for the XinZhi interface's status colors and todo context-menu option. */
/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Settings rows rebuild handlers from current state as one unit. */
import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { INTERFACE_STATUSES, INTERFACE_THEMES, type InterfaceUiFace } from './interface-settings.ts'
import { STATUS_LABEL } from './session-status.tsx'
import css from './InterfaceSettings.module.css'


type ToolScope = 'client' | 'global'
interface XinZhiToolsBridge {
  getScope(): Promise<ToolScope>
  setScope(scope: ToolScope): Promise<ToolScope>
}

function getToolsBridge(): XinZhiToolsBridge | undefined {
  return (globalThis as typeof globalThis & { dshXinZhiTools?: XinZhiToolsBridge }).dshXinZhiTools
}

/** Props of the XinZhi interface settings section. */
export type InterfaceSettingsProps = PropsRuntime<'settings.section'>
  & PropsLocale<'xinzhi.interface'> & InjectFace<InterfaceUiFace>

/**
 * Render per-theme status colors and the plugin-owned todo menu switch.
 * @param props - settings section state and the interface preference actions.
 * @returns the settings section.
 */
export function InterfaceSettingsSection(props: InterfaceSettingsProps) {
  const { t, useInterfaceSettings, setColor, resetColors, setTodoActionVisible } = props
  const settings = useInterfaceSettings(snapshot => snapshot)
  const [bridge] = useState(() => getToolsBridge())
  const [toolsScope, setToolsScope] = useState<ToolScope | null>(null)
  const [toolsBusy, setToolsBusy] = useState(false)
  const [toolsFailed, setToolsFailed] = useState(false)
  useEffect(() => {
    if (bridge === undefined) return
    let live = true
    void bridge.getScope().then((scope) => { if (live) setToolsScope(scope) }, () => { if (live) setToolsFailed(true) })
    return () => { live = false }
  }, [bridge])
  const changeToolsScope = (scope: ToolScope): void => {
    if (bridge === undefined || toolsBusy || scope === toolsScope) return
    setToolsBusy(true)
    setToolsFailed(false)
    void bridge.setScope(scope).then((next) => { setToolsScope(next) }, () => { setToolsFailed(true) })
      .finally(() => { setToolsBusy(false) })
  }
  return <section className={css.section} aria-label={t('sectionTitle')}>
    <div className={css.title}>{t('colorsTitle')}</div>
    <p className={css.hint}>{t('colorsHint')}</p>
    <div className={css.themes}>
      {INTERFACE_THEMES.map(theme => <fieldset key={theme} className={css.theme}>
        <legend className={css.legend}>{t(theme)}</legend>
        <div className={css.grid}>
          {INTERFACE_STATUSES.map(status => <label key={status} className={css.field}>
            <span>{t(STATUS_LABEL[status])}</span>
            <input
              className={css.swatch}
              type="color"
              aria-label={`${t(theme)} ${t(STATUS_LABEL[status])}`}
              value={settings.colors[theme][status]}
              onChange={(event) => { setColor(theme, status, event.currentTarget.value) }}
            />
          </label>)}
        </div>
      </fieldset>)}
    </div>
    <div>
      <Button variant="outline" onClick={() => { resetColors() }}>{t('resetColors')}</Button>
    </div>
    <div className={css.menu}>
      <div className={css.title}>{t('menuTitle')}</div>
      <label className={css.check}>
        <input
          type="checkbox"
          checked={settings.showTodoAction}
          onChange={(event) => { setTodoActionVisible(event.currentTarget.checked) }}
        />
        <span>{t('showTodoAction')}</span>
      </label>
    </div>
    {bridge !== undefined && <div className={css.menu}>
      <div className={css.title}>{t('toolsTitle')}</div>
      <p className={css.hint}>{t('toolsHint')}</p>
      <div className={css.choices} aria-busy={toolsBusy}>
        <button
          type="button"
          className={`${css.choice}${toolsScope === 'client' ? ` ${css.choiceActive}` : ''}`}
          aria-pressed={toolsScope === 'client'}
          disabled={toolsBusy}
          onClick={() => { changeToolsScope('client') }}
        >{t('toolsClient')}</button>
        <button
          type="button"
          className={`${css.choice}${toolsScope === 'global' ? ` ${css.choiceActive}` : ''}`}
          aria-pressed={toolsScope === 'global'}
          disabled={toolsBusy}
          onClick={() => { changeToolsScope('global') }}
        >{t('toolsGlobal')}</button>
      </div>
      {toolsFailed && <p className={css.hint} role="status">{t('toolsFailed')}</p>}
      <p className={css.hint}>{t('toolsRestart')}</p>
    </div>}
  </section>
}
