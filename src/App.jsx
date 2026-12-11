import { useEffect, useState } from 'react'

const KEY = 'todos-v1'
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
}

export default function App() {
  const [todos, setTodos] = useState(load)
  const [text, setText] = useState('')
  const [editId, setEditId] = useState(null)
  const [editText, setEditText] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(todos)) }, [todos])

  const add = (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    setTodos([{ id: crypto.randomUUID(), text: t, done: false }, ...todos])
    setText('')
  }
  const toggle = (id) => setTodos(todos.map(t => t.id === id ? { ...t, done: !t.done } : t))
  const remove = (id) => setTodos(todos.filter(t => t.id !== id))
  const startEdit = (t) => { setEditId(t.id); setEditText(t.text) }
  const saveEdit = () => {
    const v = editText.trim()
    if (v) setTodos(todos.map(t => t.id === editId ? { ...t, text: v } : t))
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
      </form>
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
              <input className="edit" autoFocus value={editText}
                onChange={e => setEditText(e.target.value)}
                onBlur={saveEdit}
                onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditId(null) }} />
            ) : (
              <span onDoubleClick={() => startEdit(t)}>{t.text}</span>
            )}
            <button className="ghost" onClick={() => startEdit(t)} aria-label="編集">✎</button>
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
