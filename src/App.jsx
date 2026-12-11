import { useEffect, useState } from 'react'
import { pushSupported, syncReminder } from './push.js'

const KEY = 'todos-v1'
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
}
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null)
const fmt = (iso) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function App() {
  const [todos, setTodos] = useState(load)
  const [text, setText] = useState('')
  const [when, setWhen] = useState('')
  const [editId, setEditId] = useState(null)
  const [editText, setEditText] = useState('')
  const [editWhen, setEditWhen] = useState('')
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(todos)) }, [todos])

  const sync = (todo, opts) =>
    syncReminder(todo, opts).then(() => setError('')).catch((e) => setError(`リマインダー: ${e.message}`))

  const add = (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    const todo = { id: crypto.randomUUID(), text: t, done: false, remindAt: fromLocalInput(when) }
    setTodos([todo, ...todos])
    setText(''); setWhen('')
    if (todo.remindAt) sync(todo, { allowPrompt: true }) // submitはユーザー操作なので許可ダイアログOK
  }
  const toggle = (id) => {
    const todo = todos.find(t => t.id === id)
    const next = { ...todo, done: !todo.done }
    setTodos(todos.map(t => t.id === id ? next : t))
    if (next.remindAt) sync(next)
  }
  const remove = (id) => {
    const todo = todos.find(t => t.id === id)
    setTodos(todos.filter(t => t.id !== id))
    if (todo.remindAt) sync({ ...todo, done: true })
  }
  const startEdit = (t) => { setEditId(t.id); setEditText(t.text); setEditWhen(toLocalInput(t.remindAt)) }
  const saveEdit = () => {
    const v = editText.trim()
    const old = todos.find(t => t.id === editId)
    if (v && old) {
      const next = { ...old, text: v, remindAt: fromLocalInput(editWhen) }
      setTodos(todos.map(t => t.id === editId ? next : t))
      if (next.remindAt || old.remindAt) sync(next, { allowPrompt: true })
    }
    setEditId(null)
  }
  const clearDone = () => setTodos(todos.filter(t => !t.done))

  const shown = todos.filter(t => filter === 'all' || (filter === 'done') === t.done)
  const left = todos.filter(t => !t.done).length

  return (
    <main>
      <h1>TODO</h1>
      <form onSubmit={add} className="add">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="やることを入力" aria-label="新しいTODO" />
        <button type="submit">追加</button>
        <label className="when">🔔 通知日時
          <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} />
        </label>
      </form>
      {when && !pushSupported() && <p className="error">この環境では通知を使えません(iPhoneはホーム画面に追加して開いてください)</p>}
      {error && <p className="error">{error}</p>}
      <nav className="filters">
        {[['all', 'すべて'], ['active', '未完了'], ['done', '完了']].map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </nav>
      <ul>
        {shown.map(t => (
          <li key={t.id} className={t.done ? 'done' : ''}>
            <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} aria-label="完了" />
            {editId === t.id ? (
              <div className="editbox">
                <input className="edit" autoFocus value={editText}
                  onChange={e => setEditText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditId(null) }} />
                <input type="datetime-local" className="edit" value={editWhen} onChange={e => setEditWhen(e.target.value)} />
                <button onClick={saveEdit}>保存</button>
              </div>
            ) : (
              <span onDoubleClick={() => startEdit(t)}>
                {t.text}
                {t.remindAt && <small className="bell">🔔 {fmt(t.remindAt)}</small>}
              </span>
            )}
            {editId !== t.id && <button className="ghost" onClick={() => startEdit(t)} aria-label="編集">✎</button>}
            <button className="ghost del" onClick={() => remove(t.id)} aria-label="削除">✕</button>
          </li>
        ))}
        {shown.length === 0 && <li className="empty">TODOはありません</li>}
      </ul>
      <footer>
        <span>残り {left} 件</span>
        {todos.some(t => t.done) && <button className="ghost" onClick={clearDone}>完了を削除</button>}
      </footer>
    </main>
  )
}
