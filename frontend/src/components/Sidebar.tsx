import type { PublicState } from '../api'
import { byPort, nodeLabel, rowState, statusKind, type Kind, type Tone } from '../state'

const MASTER: Record<Kind, [Tone, (live: number) => string]> = {
  applied: ['green', (n) => n ? `${n} 个端口在监听` : '没有启用的映射'],
  disabled: ['', () => '已关闭，映射保留'],
  pending: ['orange', () => '有更改尚未应用'],
  degraded: ['orange', () => '部分端口与预期不一致'],
  unavailable: ['red', () => '无法连接 Clash'],
  recovery: ['orange', () => '上次操作未完成'],
  conflict: ['red', () => '全局脚本存在冲突'],
  loading: ['', () => '正在读取运行状态'],
  unknown: ['', () => '状态未知'],
}

export function Sidebar(props: {
  state: PublicState
  busy: boolean
  activity: string
  selectedId: string | null
  newPort: string
  onSelect: (id: string) => void
  onAdd: () => void
  onAskDelete: () => void
  onSetEnabled: (enabled: boolean) => void
}) {
  const { state, busy } = props
  const kind = statusKind(state)
  const mappings = byPort(state.mappings)
  const [tone, describe] = MASTER[kind]
  const live = mappings.filter((m) => m.enabled).length
  const locked = busy || ['loading', 'conflict', 'unavailable', 'recovery'].includes(kind)
  const hasSelection = mappings.some((m) => m.id === props.selectedId)

  return (
    <aside className="sidebar">
      <div className="sidebar-top" />
      <div className="master">
        <span className="master-title">端口映射</span>
        <button className={`switch big ${state.enabled ? 'on' : ''}`} role="switch" aria-checked={state.enabled}
          aria-label="端口映射总开关" disabled={locked} onClick={() => props.onSetEnabled(!state.enabled)} />
        <span className="master-sub">
          {busy ? <><span className="spinner" />{props.activity}</> : <><span className={`dot ${tone}`} />{describe(live)}</>}
        </span>
      </div>
      <div className="list-label">映射</div>
      <div className="list">
        {mappings.map((m) => (
          <button key={m.id} className={`item ${m.id === props.selectedId ? 'selected' : ''} ${m.enabled ? '' : 'disabled'}`}
            disabled={busy} onClick={() => props.onSelect(m.id)}>
            <span className={`dot ${rowState(m, state)[0]}`} /><span className="port">{m.port}</span>
            <span className="node">{nodeLabel(m)}</span>
          </button>
        ))}
        {props.selectedId === 'new' && (
          <button className="item selected"><span className="dot hollow" /><span className="port">{props.newPort || '—'}</span><span className="node">新映射</span></button>
        )}
        {mappings.length === 0 && props.selectedId !== 'new' && <div className="list-empty">还没有映射</div>}
      </div>
      <div className="sidebar-foot">
        <button title="新增映射" aria-label="新增映射" disabled={busy || kind === 'recovery' || kind === 'loading'} onClick={props.onAdd}>+</button>
        <button title="删除映射" aria-label="删除映射" disabled={busy || !hasSelection} onClick={props.onAskDelete}>−</button>
        <span className="clash">
          <span className={`dot ${kind === 'unavailable' ? 'red' : 'green'}`} />{kind === 'unavailable' ? 'Clash 未连接' : 'Clash Verge Rev'}
        </span>
      </div>
    </aside>
  )
}
