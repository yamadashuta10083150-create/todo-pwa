import { useEffect } from 'react'

const fmt = (iso) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

// 通知をタップしたときに開く操作画面(ボタン非対応の端末でも同じ操作ができる)
export default function ReminderSheet({ todo, onAction, onClose }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <h2>🔔 {todo.text}</h2>
        {todo.dueAt && <p className="hint">📅 {fmt(todo.dueAt)}</p>}
        <div className="sheetbtns">
          <button onClick={() => onAction('done')}>✓ 完了にする</button>
          <button className="sub" onClick={() => onAction('snooze5')}>5分後に再通知</button>
          <button className="sub" onClick={() => onAction('snooze60')}>1時間後に再通知</button>
          <button className="sub" onClick={() => onAction('tomorrow')}>明日の朝9時に再通知</button>
        </div>
        <div className="actions">
          <button type="button" className="ghost" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  )
}
