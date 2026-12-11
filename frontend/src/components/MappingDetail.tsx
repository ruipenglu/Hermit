import { Fragment, useEffect, useRef, useState } from 'react'
import type { NodeInfo, PublicMapping, PublicState, TestRecord } from '../api'
import { isPending, rowState, statusKind, type Tone } from '../state'

export interface Draft {
  id: string
  port: string
  source: 'active-profile' | 'manual-uri'
  target: string
  uri: string
  enabled: boolean
}

const VERDICT: Record<string, [Tone, string, string]> = {
  verified: ['green', '✓', '出口已验证'],
  mismatch: ['red', '✕', '出口节点不符'],
  unconfirmed: ['orange', '?', '节点未确认'],
  failed: ['red', '✕', '连接失败'],
}

function relativeTime(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  return minutes < 1 ? '刚刚' : minutes < 60 ? `${minutes} 分钟前` : `${Math.round(minutes / 60)} 小时前`
}

function testReason(state: PublicState, mapping: PublicMapping, dirty: boolean, busy: boolean) {
  const kind = statusKind(state)
  if (dirty) return '保存后才能测试'
  if (!mapping.enabled) return '映射已停用'
  if (!state.enabled) return '总开关已关闭'
  if (isPending(state)) return '应用更改后才能测试'
  if (kind === 'unavailable') return 'Clash 未连接'
  if (kind === 'recovery') return '请先恢复'
  if (busy) return '请等待当前操作完成'
  return ''
}

function TestResult({ record }: { record: TestRecord }) {
  const [tone, mark, text] = VERDICT[record.status] ?? ['orange', '?', record.status]
  const chain = record.actualChain ?? []
  return (
    <>
      <div className="group-row test-head"><span className={`verdict ${tone}`}>{mark} {text}</span><span className="hint">{relativeTime(record.time)}</span></div>
      <div className="group-row"><div className="facts">
        <div className="fact"><div className="k">出口 IP</div><div className="v">{record.exitIp ?? '—'}</div></div>
        <div className="fact"><div className="k">耗时</div><div className="v">{record.latencyMs != null ? `${record.latencyMs} ms` : '—'}</div></div>
        <div className="fact"><div className="k">预期节点</div><div className="v">{record.expectedProxy}</div></div>
      </div></div>
      <div className="group-row"><div className="chain">
        {chain.length ? chain.map((hop, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="arrow">→</span>}
            <span className={`hop ${hop === record.expectedProxy ? 'target' : ''}`}>{hop}</span>
          </Fragment>
        )) : <span className="hop">未捕获本次连接的代理链</span>}
      </div></div>
      {(record.status !== 'verified' || !record.identityConfirmed) && record.message && (
        <div className="group-row"><span className="msg">{record.message}</span></div>
      )}
    </>
  )
}

export function MappingDetail(props: {
  state: PublicState
  mapping: PublicMapping | null
  draft: Draft
  dirty: boolean
  portError: string
  canSave: boolean
  busy: boolean
  testing: boolean
  nodes: NodeInfo[]
  nodesLoading: boolean
  nodesError: string
  onChange: (patch: Partial<Draft>) => void
  onSave: () => void
  onRevert: () => void
  onTest: () => void
  onCopy: (text: string) => Promise<boolean>
  onAskDelete: () => void
}) {
  const { state, mapping, draft, busy } = props
  const [query, setQuery] = useState('')
  const [showURI, setShowURI] = useState(false)
  const [copied, setCopied] = useState('')
  const copyTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(copyTimer.current), [])

  const copy = async (protocol: string, port: number) => {
    if (!(await props.onCopy(`${protocol}://127.0.0.1:${port}`))) return
    setCopied(protocol)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setCopied(''), 1500)
  }

  const q = query.trim().toLowerCase()
  const nodes = props.nodes.filter((n) => n.name.toLowerCase().includes(q))
  const nodesMessage = statusKind(state) === 'unavailable' ? 'Clash 未连接，无法读取节点。可以改用分享链接。'
    : props.nodesError ? props.nodesError
    : props.nodesLoading && props.nodes.length === 0 ? '正在读取节点…'
    : props.nodes.length === 0 ? '活动配置中没有可用节点'
    : nodes.length === 0 ? `没有匹配“${query}”的节点`
    : ''

  const reason = mapping ? testReason(state, mapping, props.dirty, busy) : ''
  const kind = statusKind(state)
  const canTest = !!mapping && !props.dirty && state.enabled && mapping.enabled && (kind === 'applied' || kind === 'degraded')
    && state.appliedRevision === state.revision && !state.recoveryRequired && !busy
  const saveHint = !draft.enabled ? '此映射保存后保持停用。' : !state.enabled ? '总开关关闭，保存后在开启时生效。' : '保存后立即应用。'
  const [metaTone, metaText] = mapping ? rowState(mapping, state) : ['', '']

  return (
    <>
      <div className="scroll"><div className="inner">
        <div className="hero">
          <div>
            <div className="hero-port"><span className="host">127.0.0.1:</span><input className="mono" aria-label="本地端口" inputMode="numeric" maxLength={5}
              value={draft.port} disabled={busy} onChange={(e) => props.onChange({ port: e.target.value.replace(/\D/g, '') })} /></div>
            <div className={`hero-meta ${props.portError ? 'error' : ''}`}>
              {props.portError ? props.portError : mapping ? <><span className={`dot ${metaTone}`} />{metaText}</> : '新端口，保存后创建'}
            </div>
          </div>
          <span className="spacer" />
          <span className="hero-switch">启用<button className={`switch ${draft.enabled ? 'on' : ''}`} role="switch" aria-checked={draft.enabled}
            aria-label="启用此映射" disabled={busy} onClick={() => props.onChange({ enabled: !draft.enabled })} /></span>
        </div>

        {mapping && (
          <div className="copy-row">
            {['socks5', 'http'].map((p) => (
              <button key={p} className={`copy ${copied === p ? 'done' : ''}`} onClick={() => void copy(p, mapping.port)}>
                <span className="proto">{p.toUpperCase()}</span><span className="addr">{p}://127.0.0.1:{mapping.port}</span>
                <span className="act">{copied === p ? '已复制' : '复制'}</span>
              </button>
            ))}
          </div>
        )}

        <section className="section">
          <h2>出口节点<span className="aside" />
            <span className="segmented">
              {([['active-profile', '活动配置'], ['manual-uri', '分享链接']] as const).map(([source, label]) => (
                <button key={source} className={draft.source === source ? 'on' : ''} aria-pressed={draft.source === source}
                  disabled={busy} onClick={() => props.onChange({ source })}>{label}</button>
              ))}
            </span>
          </h2>
          {draft.source === 'active-profile' ? (
            <div className="group">
              <div className="group-row"><label className="search">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" /></svg>
                <input placeholder={`搜索 ${props.nodes.length} 个节点`} value={query} onChange={(e) => setQuery(e.target.value)} />
              </label></div>
              <div className="nodes">
                {nodesMessage ? <div className="nodes-msg">{nodesMessage}</div> : nodes.map((n) => (
                  <button key={n.name} className={`node-row ${draft.target === n.name ? 'on' : ''}`} disabled={busy}
                    onClick={() => props.onChange({ target: n.name })}>
                    <span className="check">{draft.target === n.name ? '✓' : ''}</span><span className="name">{n.name}</span><span className="type">{n.type}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="group"><div className="group-row stack">
              <textarea className={showURI ? '' : 'masked'} aria-label="分享链接" spellCheck={false} disabled={busy} value={draft.uri}
                placeholder={mapping?.hasCredential ? '留空则保留已保存的链接' : 'vless://、hy2://、ss://、trojan://'}
                onChange={(e) => props.onChange({ uri: e.target.value })} />
              <div className="uri-foot"><span className="hint">链接只保存在本机钥匙串，界面不会回显。</span>
                <button className="link" onClick={() => setShowURI(!showURI)}>{showURI ? '隐藏' : '显示'}</button></div>
            </div></div>
          )}
        </section>

        {mapping && (
          <section className="section">
            <h2>出口测试<span className="aside">{props.testing ? '' : reason}</span>
              <button className="btn small" disabled={!canTest} onClick={props.onTest}>
                {props.testing ? '测试中…' : mapping.lastTest ? '重新测试' : '测试'}
              </button>
            </h2>
            <div className="group">
              {props.testing ? (
                <div className="group-row"><span className="spinner" /><span className="msg">正在通过 127.0.0.1:{mapping.port} 请求出口 IP 并核对代理链…</span></div>
              ) : mapping.lastTest ? <TestResult record={mapping.lastTest} /> : (
                <div className="group-row"><span className="msg">还没有测试过。测试会经由此端口请求出口 IP，并确认实际使用的节点。</span></div>
              )}
            </div>
          </section>
        )}

        {mapping && <button className="danger-link" disabled={busy} onClick={props.onAskDelete}>删除映射…</button>}
      </div></div>

      {props.dirty && (
        <div className="savebar">
          <span className="hint">{saveHint}</span>
          <button className="btn" disabled={busy} onClick={props.onRevert}>{mapping ? '还原' : '取消'}</button>
          <button className="btn primary" disabled={!props.canSave} onClick={props.onSave}>{mapping ? '保存' : '创建'}</button>
        </div>
      )}
    </>
  )
}
