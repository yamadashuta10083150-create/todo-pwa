import { useEffect, useState } from 'react'
import { pushSupported, syncTodo } from './push.js'
import TodoModal from './TodoModal.jsx'

const KEY = 'todos-v1'

// 旧形式 {remindAt} → 新形式 {dueAt, reminders[]} に変換
const normalize = (t) => {
  if (t.reminders) return t
  if (t.remindAt) return { ...t, dueAt: t.remindAt, reminders: [{ id: t.id, days: 0, hours: 0 }] }
  return { ...t, dueAt: null, reminders: [] }
}
const load = () => {
  try { return (JSON.parse(localStorage.getItem(KEY)) || []).map(normalize) } catch { return [] }
}
const fmt = (iso) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
export const offsetLabel = (r) => {
  const p = []
  if (r.days) p.push(`${r.days}日`)
  if (r.hours) p.push(`${r.hours}時間`)
  return p.length ? `${p.join('')}前` : '期日ちょうど'
}

export default function App() {
  const [todos, setTodos] = useState(load)
  const [modal, setModal] = useState(null) // null | 'new' | todo
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(todos)) }, [todos])

  const sync = (prev, next, opts) =>
    syncTodo(prev, next, opts).then(() => setError('')).catch((e) => setError(`リマインダー: ${e.message}`))

  // モーダルの「保存」はユーザー操作なので通知許可ダイアログを出せる
  const save = (draft) => {
    const prev = todos.find((t) => t.id === draft.id) || null
    setTodos(prev ? todos.map((t) => (t.id === draft.id ? draft : t)) : [draft, ...todos])
    setModal(null)
    sync(prev, draft, { allowPrompt: true })
  }
  const toggle = (id) => {
    const prev = todos.find((t) => t.id === id)
    const next = { ...prev, done: !prev.done }
    setTodos(todos.map((t) => (t.id === id ? next : t)))
    if (prev.reminders.length) sync(prev, next)
  }
  const remove = (id) => {
    const prev = todos.find((t) => t.id === id)
    setTodos(todos.filter((t) => t.id !== id))
    if (prev.reminders.length) sync(prev, null)
  }
  const clearDone = () => {
    todos.filter((t) => t.done && t.reminders.length).forEach((t) => sync(t, null))
    setTodos(todos.filter((t) => !t.done))
  }

  const shown = todos.filter((t) => filter === 'all' || (filter === 'done') === t.done)
  const left = todos.filter((t) => !t.done).length
  const now = Date.now()

  return (
    <main>
      <h1>TODO</h1>
      {error && <p className="error">{error}</p>}
      <nav className="filters">
        {[['all', 'すべて'], ['active', '未完了'], ['done', '完了']].map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </nav>
      <ul>
        {shown.map((t) => (
          <li key={t.id} className={t.done ? 'done' : ''}>
            <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} aria-label="完了" />
            <span onClick={() => setModal(t)}>
              {t.text}
              {t.dueAt && (
                <small className={`due ${!t.done && new Date(t.dueAt) < now ? 'over' : ''}`}>📅 {fmt(t.dueAt)}</small>
              )}
              {t.dueAt && t.reminders.length > 0 && (
                <small className="bell">🔔 {t.reminders.map((r) => offsetLabel(r)).join(' / ')}</small>
              )}
            </span>
            <button className="ghost" onClick={() => setModal(t)} aria-label="編集">✎</button>
            <button className="ghost del" onClick={() => remove(t.id)} aria-label="削除">✕</button>
          </li>
        ))}
        {shown.length === 0 && <li className="empty">TODOはありません</li>}
      </ul>
      <footer>
        <span>残り {left} 件</span>
        {todos.some((t) => t.done) && <button className="ghost" onClick={clearDone}>完了を削除</button>}
      </footer>
      <button className="fab" onClick={() => setModal('new')} aria-label="新規作成">＋</button>
      {modal && (
        <TodoModal
          todo={modal === 'new' ? null : modal}
          pushOk={pushSupported()}
          onSave={save}
          onClose={() => setModal(null)}
        />
      )}
    </main>
  )
}
