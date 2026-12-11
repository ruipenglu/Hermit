import type { PublicState } from '../api'
import { statusKind } from '../state'

export function Banner(props: {
  state: PublicState
  busy: boolean
  onApply: () => void
  onRetry: () => void
  onRecover: () => void
}) {
  const { state } = props
  const errors = (state.errors ?? []).join('；')
  let banner: [string, string, string?, (() => void)?] | null
  switch (statusKind(state)) {
    case 'pending': banner = ['orange', '更改已保存，应用后端口才会更新。', '应用更改', props.onApply]; break
    case 'degraded': banner = ['orange', errors || '部分端口或节点与预期不一致。', '重新应用', props.onApply]; break
    case 'unavailable': banner = ['red', '无法连接 Clash Verge Rev，请确认它正在运行。', '重试', props.onRetry]; break
    case 'recovery': banner = ['orange', '上次操作在中途退出，恢复到变更前的状态后才能继续。', '恢复', props.onRecover]; break
    case 'conflict': banner = ['red', '全局脚本存在冲突，请使用原数据目录恢复。']; break
    default: banner = errors ? ['red', errors] : null
  }
  if (!banner) return null
  const [tone, text, action, onClick] = banner
  return (
    <div className={`banner ${tone}`} role="alert">
      <span>{text}</span>
      {action && <button className="btn small" disabled={props.busy} onClick={onClick}>{action}</button>}
    </div>
  )
}
