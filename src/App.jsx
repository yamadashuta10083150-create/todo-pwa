import { useCallback, useEffect, useRef, useState } from 'react'
import { firebaseReady, watchAuth, login, logout } from './firebase.js'
import * as api from './api.js'
import { pushSupported, ensureSubscription, currentSubscription } from './push.js'
import TodoModal from './TodoModal.jsx'
import ReminderSheet from './ReminderSheet.jsx'
import { normalizeReminder, offsetLabel } from './reminder.js'

const LEGACY_KEY = 'todos-v1'
const cacheKey = (uid) => `todos-cache-${uid}`

// 旧形式(端末内データ) → 現行形式
const normalize = (t) => {
  if (t.reminders) return { ...t, reminders: t.reminders.map(normalizeReminder) }
  if (t.remindAt) return { ...t, dueAt: t.remindAt, reminders: [{ id: t.id, minutes: 0 }] }
  return { ...t, dueAt: null, reminders: [] }
}
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const fmt = (iso) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function App() {
  const [user, setUser] = useState(undefined) // undefined=確認中 / null=未ログイン
  useEffect(() => watchAuth(setUser), [])

  if (user === undefined) return <main><p className="hint">読み込み中…</p></main>
  if (!user) return <Login />
  return <Todos key={user.uid} user={user} />
}

function Login() {
  const [error, setError] = useState('')
  const go = () => login().catch((e) => setError(`ログインに失敗しました: ${e.code || e.message}`))
  return (
    <main className="login">
      <h1>TODO</h1>
      <p className="hint">ログインすると、どの端末でも同じタスクとリマインドを使えます。</p>
      {firebaseReady
        ? <button onClick={go}>Googleでログイン</button>
        : <p className="error">Firebase が未設定です</p>}
      {error && <p className="error">{error}</p>}
    </main>
  )
}

function Todos({ user }) {
  const [todos, setTodos] = useState(() => (readJson(cacheKey(user.uid)) || []).map(normalize))
  const [modal, setModal] = useState(null) // null | 'new' | todo
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [notif, setNotif] = useState('off') // on | off | denied | unsupported
  const [loaded, setLoaded] = useState(false)
  const [remindId, setRemindId] = useState(() => new URLSearchParams(location.search).get('remind'))
  const [info, setInfo] = useState('')
  const busy = useRef(0)

  const fail = (e) => setError(e.message || String(e))

  const refresh = useCallback(async () => {
    if (busy.current) return // 保存中の上書きを避ける
    try { setTodos(await api.listTodos()); setLoaded(true); setError('') } catch (e) { fail(e) }
  }, [])

  // 初回: 旧データの取り込み → 取得
  useEffect(() => {
    (async () => {
      try {
        const legacy = (readJson(LEGACY_KEY) || []).map(normalize)
        if (legacy.length) {
          await api.importTodos(legacy)
          localStorage.setItem(`${LEGACY_KEY}-imported`, JSON.stringify(legacy))
          localStorage.removeItem(LEGACY_KEY)
        }
        setTodos(await api.listTodos()); setLoaded(true)
      } catch (e) { fail(e) }
    })()
  }, [])

  // 他の端末の変更を反映: 画面に戻ったとき + 60秒ごと
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVis)
    const t = setInterval(onVis, 60000)
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t) }
  }, [refresh])

  // 通知から開いたとき: URLの ?remind= を消し、SWからのメッセージ(操作画面を開く/再取得)を受ける
  useEffect(() => {
    if (location.search.includes('remind=')) history.replaceState(null, '', location.pathname)
    const onMsg = (e) => {
      if (e.data?.type === 'open-reminder') setRemindId(e.data.id)
      if (e.data?.type === 'refresh') refresh()
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg)
  }, [refresh])

  useEffect(() => { if (loaded) localStorage.setItem(cacheKey(user.uid), JSON.stringify(todos)) }, [todos, loaded, user.uid])

  // この端末を通知先として登録(許可済みなら自動)
  useEffect(() => {
    (async () => {
      if (!pushSupported()) return setNotif('unsupported')
      if (Notification.permission === 'denied') return setNotif('denied')
      const sub = await currentSubscription()
      if (sub) { try { await api.putDevice(sub); setNotif('on') } catch (e) { fail(e) } }
    })()
  }, [])

  const enableNotif = async () => {
    try {
      await api.putDevice(await ensureSubscription())
      setNotif('on'); setError('')
    } catch (e) {
      setNotif(Notification.permission === 'denied' ? 'denied' : 'off'); fail(e)
    }
  }

  const mutate = async (optimistic, call) => {
    optimistic()
    busy.current++
    try { await call() } catch (e) { fail(e); busy.current--; return refresh() }
    busy.current--
  }

  const save = (draft) => {
    setModal(null)
    if (draft.dueAt && draft.reminders.length && notif !== 'on') enableNotif() // ユーザー操作中なので許可ダイアログ可
    const exists = todos.some((t) => t.id === draft.id)
    mutate(
      () => setTodos(exists ? todos.map((t) => (t.id === draft.id ? draft : t)) : [draft, ...todos]),
      () => api.saveTodo(draft),
    )
  }
  const toggle = (t) => {
    const next = { ...t, done: !t.done }
    mutate(() => setTodos(todos.map((x) => (x.id === t.id ? next : x))), () => api.saveTodo(next))
  }
  const remove = (id) => mutate(() => setTodos(todos.filter((t) => t.id !== id)), () => api.removeTodo(id))
  const clearDone = () => {
    const done = todos.filter((t) => t.done)
    mutate(() => setTodos(todos.filter((t) => !t.done)), () => Promise.all(done.map((t) => api.removeTodo(t.id))))
  }

  const sheetAction = async (action) => {
    const id = remindId
    setRemindId(null)
    try {
      const t = await api.todoAction(id, action)
      setTodos((prev) => prev.map((x) => (x.id === t.id ? t : x)))
      setInfo({ done: '完了にしました', snooze5: '5分後に再通知します', snooze60: '1時間後に再通知します', tomorrow: '明日の朝9時に再通知します' }[action])
      setTimeout(() => setInfo(''), 3000)
    } catch (e) { fail(e) }
  }
  const remindTodo = todos.find((t) => t.id === remindId && !t.done)

  const doLogout = async () => {
    try { const sub = await currentSubscription(); if (sub) await api.deleteDevice(sub.endpoint) } catch { /* 無視 */ }
    localStorage.removeItem(cacheKey(user.uid))
    logout()
  }

  const shown = todos.filter((t) => filter === 'all' || (filter === 'done') === t.done)
  const left = todos.filter((t) => !t.done).length
  const now = Date.now()

  return (
    <main>
      <header className="top">
        <h1>TODO</h1>
        <div className="who">
          <span>{user.displayName || 'ログイン中'}</span>
          <button className="ghost" onClick={doLogout}>ログアウト</button>
        </div>
      </header>
      <div className="notif">
        {notif === 'on' && <span>🔔 この端末に通知します</span>}
        {notif === 'off' && <button className="sub" onClick={enableNotif}>🔔 この端末の通知をオンにする</button>}
        {notif === 'denied' && <span className="error">通知がブロックされています。端末の設定から許可してください</span>}
        {notif === 'unsupported' && <span className="hint">この環境は通知に未対応です（iPhoneはホーム画面に追加して開いてください）</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {info && <p className="info">{info}</p>}
      <nav className="filters">
        {[['all', 'すべて'], ['active', '未完了'], ['done', '完了']].map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </nav>
      <ul>
        {shown.map((t) => (
          <li key={t.id} className={t.done ? 'done' : ''}>
            <input type="checkbox" checked={t.done} onChange={() => toggle(t)} aria-label="完了" />
            <span onClick={() => setModal(t)}>
              {t.text}
              {t.dueAt && (
                <small className={`due ${!t.done && new Date(t.dueAt) < now ? 'over' : ''}`}>📅 {fmt(t.dueAt)}</small>
              )}
              {t.dueAt && t.reminders.length > 0 && (
                <small className="bell">🔔 {[...t.reminders].sort((a, b) => a.minutes - b.minutes).map((r) => offsetLabel(r.minutes)).join(' / ')}</small>
              )}
            </span>
            <button className="ghost" onClick={() => setModal(t)} aria-label="編集">✎</button>
            <button className="ghost del" onClick={() => remove(t.id)} aria-label="削除">✕</button>
          </li>
        ))}
        {shown.length === 0 && <li className="empty">{loaded ? 'TODOはありません' : '読み込み中…'}</li>}
      </ul>
      <footer>
        <span>残り {left} 件</span>
        {todos.some((t) => t.done) && <button className="ghost" onClick={clearDone}>完了を削除</button>}
      </footer>
      <button className="fab" onClick={() => setModal('new')} aria-label="新規作成">＋</button>
      {remindTodo && !modal && (
        <ReminderSheet todo={remindTodo} onAction={sheetAction} onClose={() => setRemindId(null)} />
      )}
      {modal && (
        <TodoModal todo={modal === 'new' ? null : modal} pushOk={pushSupported()} onSave={save} onClose={() => setModal(null)} />
      )}
    </main>
  )
}
