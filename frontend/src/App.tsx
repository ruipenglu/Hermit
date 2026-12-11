import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { MappingDraft, NodeInfo, PublicMapping, PublicState, SaveResult } from './api'
import { Banner } from './components/Banner'
import { DeleteSheet } from './components/DeleteSheet'
import { MappingDetail, type Draft } from './components/MappingDetail'
import { Sidebar } from './components/Sidebar'
import { byPort, statusKind } from './state'

const emptyState: PublicState = {
  enabled: false, revision: 0, appliedRevision: null,
  mappings: [], history: [], recoveryRequired: false, status: 'loading', errors: [],
}

const draftFrom = (m: PublicMapping): Draft => ({
  id: m.id, port: String(m.port), source: m.source === 'manual-uri' ? 'manual-uri' : 'active-profile',
  target: m.target ?? '', uri: '', enabled: m.enabled,
})

function App() {
  const [state, setState] = useState<PublicState>(emptyState)
  const [nodes, setNodes] = useState<NodeInfo[]>([])
  const [nodesError, setNodesError] = useState('')
  const [nodesLoading, setNodesLoading] = useState(true)
  const refreshingNodes = useRef(false)
  const [busy, setBusy] = useState(false)
  const [activity, setActivity] = useState('')
  const [testingId, setTestingId] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [toastItem, setToastItem] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>()
  const busyRef = useRef(false)
  const dirtyRef = useRef(false)
  const initialized = useRef(false)

  const mappings = byPort(state.mappings)
  const selected = mappings.find((m) => m.id === selectedId) ?? null
  const isNew = selectedId === 'new'
  const current = isNew ? draft : selected ? draft ?? draftFrom(selected) : null
  const dirty = isNew || (!!draft && !!selected && (
    draft.port !== String(selected.port) || draft.source !== selected.source || draft.enabled !== selected.enabled
    || (draft.source === 'active-profile' && draft.target !== (selected.target ?? '')) || draft.uri !== ''))
  dirtyRef.current = dirty

  const port = Number(current?.port)
  const portError = !current ? ''
    : !current.port || !Number.isInteger(port) || port < 1024 || port > 65535 ? '端口范围为 1024–65535'
    : mappings.some((m) => m.id !== current.id && m.port === port) ? '这个端口已被其他映射使用'
    : ''
  const canSave = !!current && dirty && !busy && !portError
    && (current.source === 'active-profile' ? current.target !== '' : current.uri !== '' || !!selected?.hasCredential)

  const toast = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    setToastItem({ text, kind })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastItem(null), kind === 'error' ? 6500 : 2600)
  }, [])

  const refresh = useCallback(async (all = true, force = false) => {
    if (busyRef.current || (!force && dirtyRef.current)) return
    try {
      setState(await api.status())
    } catch (error) {
      setState((s) => ({ ...s, status: 'unavailable', errors: [String(error)] }))
    }
    if (!all || refreshingNodes.current) return
    refreshingNodes.current = true
    setNodesLoading(true)
    try {
      setNodes(await api.nodes())
      setNodesError('')
    } catch (error) {
      setNodes([])
      setNodesError(String(error))
    } finally {
      refreshingNodes.current = false
      setNodesLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(false), 10000)
    const focus = () => void refresh()
    window.addEventListener('focus', focus)
    return () => { clearInterval(timer); window.removeEventListener('focus', focus) }
  }, [refresh])

  useEffect(() => {
    if (initialized.current || mappings.length === 0) return
    initialized.current = true
    if (selectedId === null) setSelectedId(mappings[0].id)
  }, [mappings, selectedId])

  // 串行执行后端操作；返回结果中带 state 的（保存/删除）即时回填
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const perform = useCallback(async (activityText: string, action: () => Promise<any>, done?: (result: any) => void): Promise<any> => {
    if (busyRef.current) return null
    busyRef.current = true
    setBusy(true)
    setActivity(activityText)
    try {
      const result = await action()
      if (result && typeof result === 'object') {
        if ('state' in result && result.state) setState(result.state)
        else if ('mappings' in result) setState(result)
      }
      if (done) done(result)
      return result
    } catch (error) {
      toast(String(error), 'error')
      return null
    } finally {
      try {
        setState(await api.status())
      } catch (error) {
        setState((s) => ({ ...s, status: 'unavailable', errors: [String(error)] }))
      }
      busyRef.current = false
      setBusy(false)
      setActivity('')
    }
  }, [toast])

  const select = (id: string | null) => {
    setSelectedId(id)
    setDraft(null)
    setConfirmDelete(false)
  }

  const add = () => {
    const used = new Set(mappings.map((m) => m.port))
    let next = 18080
    while (used.has(next)) next++
    setSelectedId('new')
    setDraft({ id: '', port: String(next), source: 'active-profile', target: '', uri: '', enabled: true })
  }

  const save = () => {
    if (!current || !canSave) return
    const payload: MappingDraft = {
      id: current.id, port: Number(current.port), source: current.source,
      target: current.source === 'active-profile' ? current.target : '',
      uri: current.source === 'manual-uri' ? current.uri : '',
      enabled: current.enabled,
    }
    void perform(state.enabled ? '正在保存并应用…' : '正在保存…', () => api.saveMapping(payload), (result: SaveResult) => {
      select(result.mapping.id)
      toast(state.enabled ? '已保存并应用' : '已保存，开启总开关后生效')
    })
  }
  const saveRef = useRef(save)
  saveRef.current = save

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 's' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const setEnabled = (enabled: boolean) => {
    void perform(enabled ? '正在启用…' : '正在关闭并恢复原脚本…', () => api.setEnabled(enabled),
      () => toast(enabled ? '端口映射已启用' : '端口映射已关闭'))
  }

  const test = async (id: string) => {
    setTestingId(id)
    await perform('正在测试出口…', () => api.testMapping(id))
    setTestingId('')
  }

  const copy = async (text: string) => {
    try {
      await api.copyText(text)
      return true
    } catch (error) {
      toast(String(error), 'error')
      return false
    }
  }

  const remove = () => {
    if (!selected) return
    const id = selected.id
    setConfirmDelete(false)
    void perform('正在删除并自动应用…', () => api.deleteMapping(id), (result: PublicState) => {
      select(byPort(result.mappings)[0]?.id ?? null)
      toast('映射已删除')
    })
  }
  const cancelDelete = useCallback(() => setConfirmDelete(false), [])

  const kind = statusKind(state)

  return (
    <div className="window">
      <Sidebar state={state} busy={busy} activity={activity} selectedId={selectedId} newPort={isNew ? current?.port ?? '' : ''}
        onSelect={select} onAdd={add} onAskDelete={() => setConfirmDelete(true)} onSetEnabled={setEnabled} />
      <main className="detail">
        <div className="titlebar"><h1>{current ? (isNew ? '新增映射' : '映射详情') : ''}</h1></div>
        <Banner state={state} busy={busy}
          onApply={() => void perform(kind === 'degraded' ? '正在重新应用…' : '正在应用更改…', () => api.setEnabled(true))}
          onRetry={() => void refresh(true, true)}
          onRecover={() => void perform('正在恢复变更前状态…', () => api.recover(), () => toast('已恢复到变更前的状态'))} />
        {current ? (
          <MappingDetail key={selectedId} state={state} mapping={isNew ? null : selected} draft={current} dirty={dirty}
            portError={portError} canSave={canSave} busy={busy} testing={!!selected && testingId === selected.id}
            nodes={nodes} nodesLoading={nodesLoading} nodesError={nodesError}
            onChange={(patch) => setDraft({ ...current, ...patch })} onSave={save}
            onRevert={() => isNew ? select(mappings[0]?.id ?? null) : setDraft(null)}
            onTest={() => selected && void test(selected.id)} onCopy={copy} onAskDelete={() => setConfirmDelete(true)} />
        ) : kind === 'loading' ? (
          <div className="empty"><span className="spinner" /></div>
        ) : mappings.length === 0 ? (
          <div className="empty">
            <b>还没有端口映射</b><span>为本地端口指定一个固定节点，Clash 的其他分流保持不变。</span>
            <button className="btn primary" disabled={busy || kind === 'recovery'} onClick={add}>新增映射</button>
          </div>
        ) : (
          <div className="empty"><b>选择一个映射</b><span>在左侧选择要查看或编辑的端口。</span></div>
        )}
      </main>
      {confirmDelete && selected && (
        <DeleteSheet port={selected.port} masterEnabled={state.enabled} onCancel={cancelDelete} onConfirm={remove} />
      )}
      {toastItem && <div className={`toast ${toastItem.kind}`} role="status">{toastItem.text}</div>}
    </div>
  )
}

export default App
