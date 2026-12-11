import { useEffect, useRef } from 'react'

export function DeleteSheet(props: { port: number; masterEnabled: boolean; onCancel: () => void; onConfirm: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  const { onCancel } = props
  useEffect(() => {
    cancel.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onCancel() }}>
      <div className="sheet" role="alertdialog" aria-labelledby="delete-title">
        <b id="delete-title">删除端口 {props.port} 的映射？</b>
        <p>{props.masterEnabled ? '该端口的监听会立即移除。' : '映射会从列表中移除。'}</p>
        <div className="acts">
          <button ref={cancel} className="btn" onClick={onCancel}>取消</button>
          <button className="btn destructive" onClick={props.onConfirm}>删除</button>
        </div>
      </div>
    </div>
  )
}
