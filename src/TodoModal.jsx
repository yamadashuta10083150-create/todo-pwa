import { useEffect, useState } from 'react'
import { MAX_REMINDERS as MAX, PRESETS, UNITS, offsetLabel, fireTime } from './reminder.js'

const p2 = (n) => String(n).padStart(2, '0')
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}
const fmt = (d) => d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function TodoModal({ todo, pushOk, onSave, onClose }) {
  const [text, setText] = useState(todo?.text || '')
  const [due, setDue] = useState(toLocalInput(todo?.dueAt))
  const [reminders, setReminders] = useState(todo?.reminders || [])
  const [customOpen, setCustomOpen] = useState(false)
  const [num, setNum] = useState('10')
  const [unit, setUnit] = useState('min')

  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  const dueAt = due ? new Date(due).toISOString() : null
  const has = (m) => reminders.some((r) => r.minutes === m)
  const full = reminders.length >= MAX

  const toggle = (m) => {
    if (has(m)) setReminders(reminders.filter((r) => r.minutes !== m))
    else if (!full) setReminders([...reminders, { id: crypto.randomUUID(), minutes: m }])
  }
  const addCustom = () => {
    const n = Math.floor(Number(num))
    const m = n * UNITS.find((u) => u.key === unit).mult
    if (!(n > 0) || m > 60 * 24 * 365 || has(m) || full) return
    setReminders([...reminders, { id: crypto.randomUUID(), minutes: m }])
    setCustomOpen(false)
  }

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

  const customs = reminders.filter((r) => !PRESETS.some((p) => p.minutes === r.minutes))
  const sorted = [...reminders].sort((a, b) => a.minutes - b.minutes)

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
          {!dueAt && <p className="hint">期日を設定するとリマインドを選べます</p>}
          {dueAt && !pushOk && <p className="error">この環境では通知を使えません（iPhoneはホーム画面に追加して開いてください）</p>}

          <div className="chips">
            {PRESETS.map((p) => (
              <button type="button" key={p.minutes} className={`chip ${has(p.minutes) ? 'on' : ''}`}
                disabled={!has(p.minutes) && full} onClick={() => toggle(p.minutes)}>{p.label}</button>
            ))}
            {customs.map((r) => (
              <button type="button" key={r.id} className="chip on" onClick={() => toggle(r.minutes)}>{offsetLabel(r.minutes)} ✕</button>
            ))}
            <button type="button" className="chip dashed" disabled={full} onClick={() => setCustomOpen(!customOpen)}>＋ カスタム</button>
          </div>

          {customOpen && (
            <div className="custom">
              <input type="number" inputMode="numeric" min="1" value={num} onChange={(e) => setNum(e.target.value)} aria-label="数値" />
              <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="単位">
                {UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
              </select>
              <span>前</span>
              <button type="button" onClick={addCustom}>追加</button>
            </div>
          )}

          {dueAt && sorted.length > 0 && (
            <ul className="fires">
              {sorted.map((r) => {
                const at = fireTime({ dueAt }, r)
                const past = at <= new Date()
                return (
                  <li key={r.id} className={past ? 'past' : ''}>
                    🔔 {fmt(at)}（{offsetLabel(r.minutes)}）{past && ' ― 過ぎているため通知されません'}
                  </li>
                )
              })}
            </ul>
          )}
        </fieldset>

        <div className="actions">
          <button type="button" className="sub" onClick={onClose}>キャンセル</button>
          <button type="submit" disabled={!text.trim()}>保存</button>
        </div>
      </form>
    </div>
  )
}
