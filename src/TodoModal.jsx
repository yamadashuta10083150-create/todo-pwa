import { useEffect, useState } from 'react'
import { fireTime } from './push.js'

const MAX = 5
const p2 = (n) => String(n).padStart(2, '0')
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}
const clamp = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)))
const fmt = (d) => d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function TodoModal({ todo, pushOk, onSave, onClose }) {
  const [text, setText] = useState(todo?.text || '')
  const [due, setDue] = useState(toLocalInput(todo?.dueAt))
  const [reminders, setReminders] = useState(todo?.reminders || [])

  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  const dueAt = due ? new Date(due).toISOString() : null
  const setR = (id, patch) => setReminders(reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const addR = () => setReminders([...reminders, { id: crypto.randomUUID(), days: 0, hours: 1 }])

  const submit = (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    onSave({
      id: todo?.id || crypto.randomUUID(),
      text: t,
      done: todo?.done || false,
      dueAt,
      reminders: dueAt ? reminders : [],
    })
  }

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" onSubmit={submit}>
        <h2>{todo ? 'TODOを編集' : 'TODOを作成'}</h2>

        <label>内容
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="やることを入力" maxLength={200} />
        </label>

        <label>期日
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>

        <fieldset disabled={!dueAt}>
          <legend>リマインド（{reminders.length}/{MAX}）</legend>
          {!dueAt && <p className="hint">期日を設定するとリマインドを追加できます</p>}
          {dueAt && !pushOk && <p className="error">この環境では通知を使えません（iPhoneはホーム画面に追加して開いてください）</p>}
          {reminders.map((r) => {
            const at = dueAt ? fireTime({ dueAt }, r) : null
            const past = at && at <= new Date()
            return (
              <div className="rrow" key={r.id}>
                <div className="rfields">
                  <input type="number" inputMode="numeric" min="0" max="365" value={r.days}
                    onChange={(e) => setR(r.id, { days: clamp(e.target.value, 365) })} aria-label="日" /> 日
                  <input type="number" inputMode="numeric" min="0" max="23" value={r.hours}
                    onChange={(e) => setR(r.id, { hours: clamp(e.target.value, 23) })} aria-label="時間" /> 時間前
                  <button type="button" className="ghost del" onClick={() => setReminders(reminders.filter((x) => x.id !== r.id))} aria-label="削除">✕</button>
                </div>
                {at && <small className={past ? 'error' : 'hint'}>{past ? '過ぎているため通知されません' : `🔔 ${fmt(at)} に通知`}</small>}
              </div>
            )
          })}
          <button type="button" className="sub" onClick={addR} disabled={reminders.length >= MAX}>＋ リマインドを追加</button>
        </fieldset>

        <div className="actions">
          <button type="button" className="sub" onClick={onClose}>キャンセル</button>
          <button type="submit" disabled={!text.trim()}>保存</button>
        </div>
      </form>
    </div>
  )
}
