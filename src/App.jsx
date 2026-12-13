import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { firebaseReady, watchAuth, login, logout } from './firebase.js'
import * as api from './api.js'
import { pushSupported, ensureSubscription, currentSubscription } from './push.js'
import TodoModal from './TodoModal.jsx'
import ReminderSheet from './ReminderSheet.jsx'
import { normalizeReminder, offsetLabel } from './reminder.js'
import { PERSIST_KEY } from './queryClient.js'

const LEGACY_KEY = 'todos-v1'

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

// 端末内に残っていた旧データがあればサーバーへ取り込んでから一覧を返す
async function fetchTodos() {
  const legacy = (readJson(LEGACY_KEY) || []).map(normalize)
  if (legacy.length) {
    await api.importTodos(legacy)
    localStorage.setItem(`${LEGACY_KEY}-imported`, JSON.stringify(legacy))
    localStorage.removeItem(LEGACY_KEY)
  }
  return api.listTodos()
}

export function Todos({ user }) {
  const qc = useQueryClient()
  const key = ['todos', user.uid]
  const [modal, setModal] = useState(null) // null | 'new' | todo
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [notif, setNotif] = useState('off') // on | off | denied | unsupported
  const [remindId, setRemindId] = useState(() => new URLSearchParams(location.search).get('remind'))

  // 一覧: 画面に戻ったとき + 60秒ごとに他の端末の変更を取り込む
  const query = useQuery({
    queryKey: key,
    queryFn: fetchTodos,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
  const todos = query.data ?? []

  // 楽観的更新 + 失敗時は巻き戻し + 最後の1件が終わったらサーバーの状態で確定
  const optimistic = (update) => ({
    mutationKey: ['todos'],
    onMutate: async (arg) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old = []) => update(old, arg))
      return { prev }
    },
    onError: (e, _arg, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev)
      setError(e.message || String(e))
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['todos'] }) === 1) qc.invalidateQueries({ queryKey: key })
    },
  })

  const saveM = useMutation({
    mutationFn: (t) => api.saveTodo(t),
    ...optimistic((old, d) => (old.some((t) => t.id === d.id) ? old.map((t) => (t.id === d.id ? d : t)) : [d, ...old])),
  })
  const removeM = useMutation({
    mutationFn: (id) => api.removeTodo(id),
    ...optimistic((old, id) => old.filter((t) => t.id !== id)),
  })
  const clearDoneM = useMutation({
    mutationFn: (ids) => Promise.all(ids.map((id) => api.removeTodo(id))),
    ...optimistic((old, ids) => old.filter((t) => !ids.includes(t.id))),
  })
  const actionM = useMutation({
    mutationFn: ({ id, action }) => api.todoAction(id, action),
    onSuccess: (t, { action }) => {
      qc.setQueryData(key, (old = []) => old.map((x) => (x.id === t.id ? t : x)))
      setInfo({ done: '完了にしました', snooze5: '5分後に再通知します', snooze60: '1時間後に再通知します', tomorrow: '明日の朝9時に再通知します' }[action])
      setTimeout(() => setInfo(''), 3000)
    },
    onError: (e) => setError(e.message || String(e)),
  })

  // 通知から開いたとき: URLの ?remind= を消し、SWからのメッセージ(操作画面を開く/再取得)を受ける
  useEffect(() => {
    if (location.search.includes('remind=')) history.replaceState(null, '', location.pathname)
    const onMsg = (e) => {
      if (e.data?.type === 'open-reminder') setRemindId(e.data.id)
      if (e.data?.type === 'refresh') qc.invalidateQueries({ queryKey: ['todos', user.uid] })
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg)
  }, [qc, user.uid])

  // この端末を通知先として登録(許可済みなら自動)
  useEffect(() => {
    (async () => {
      if (!pushSupported()) return setNotif('unsupported')
      if (Notification.permission === 'denied') return setNotif('denied')
      const sub = await currentSubscription()
      if (sub) { try { await api.putDevice(sub); setNotif('on') } catch (e) { setError(e.message) } }
    })()
  }, [])

  const enableNotif = async () => {
    try {
      await api.putDevice(await ensureSubscription())
      setNotif('on'); setError('')
    } catch (e) {
      setNotif(Notification.permission === 'denied' ? 'denied' : 'off'); setError(e.message)
    }
  }

  const save = (draft) => {
    setModal(null)
    if (draft.dueAt && draft.reminders.length && notif !== 'on') enableNotif() // ユーザー操作中なので許可ダイアログ可
    saveM.mutate(draft)
  }
  const toggle = (t) => saveM.mutate({ ...t, done: !t.done })
  const remove = (id) => removeM.mutate(id)
  const clearDone = () => clearDoneM.mutate(todos.filter((t) => t.done).map((t) => t.id))
  const sheetAction = (action) => { actionM.mutate({ id: remindId, action }); setRemindId(null) }
  const remindTodo = todos.find((t) => t.id === remindId && !t.done)

  const doLogout = async () => {
    try { const sub = await currentSubscription(); if (sub) await api.deleteDevice(sub.endpoint) } catch { /* 無視 */ }
    qc.clear()
    localStorage.removeItem(PERSIST_KEY)
    logout()
  }

  const shown = todos.filter((t) => filter === 'all' || (filter === 'done') === t.done)
  const left = todos.filter((t) => !t.done).length
  const now = Date.now()
  const shownError = error || (query.error && !query.data ? query.error.message : '')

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
      {shownError && <p className="error">{shownError}</p>}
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
        {shown.length === 0 && <li className="empty">{query.isPending ? '読み込み中…' : 'TODOはありません'}</li>}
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
