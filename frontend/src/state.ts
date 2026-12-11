import type { PublicMapping, PublicState } from './api'

export type Tone = '' | 'green' | 'orange' | 'red' | 'hollow'
export type Kind = 'loading' | 'applied' | 'disabled' | 'pending' | 'degraded' | 'unavailable' | 'recovery' | 'conflict' | 'unknown'

export function statusKind(state: PublicState): Kind {
  if (state.recoveryRequired || state.status === 'recovery-required') return 'recovery'
  switch (state.status) {
    case 'loading': case 'applied': case 'disabled': case 'degraded': case 'unavailable': case 'conflict': return state.status
    case 'saved-pending-apply': return 'pending'
    default: return 'unknown'
  }
}

export const isPending = (state: PublicState) =>
  state.status === 'saved-pending-apply' || state.appliedRevision !== state.revision

export function rowState(m: PublicMapping, state: PublicState): [Tone, string] {
  const kind = statusKind(state)
  if (!m.enabled) return ['hollow', '已停用']
  if (!state.enabled) return ['', '总开关已关闭']
  if (kind === 'unavailable') return ['red', 'Clash 未连接']
  if (kind === 'conflict') return ['red', '全局脚本存在冲突']
  if (isPending(state)) return ['orange', '待应用']
  if (kind === 'degraded') return ['orange', '需检查']
  if (kind === 'recovery') return ['orange', '需要恢复']
  return ['green', '已应用']
}

export const nodeLabel = (m: PublicMapping) =>
  m.source === 'manual-uri' ? '分享链接节点' : (m.target || '未选择节点')

export const byPort = (mappings: PublicMapping[] | null) => [...(mappings ?? [])].sort((a, b) => a.port - b.port)
