import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { firebaseReady, watchAuth, login, logout } from './firebase.js'
import * as api from './api.js'
import { PREVIEW } from './api.js'
import { pushSupported, ensureSubscription, currentSubscription } from './push.js'
import TodoModal from './TodoModal.jsx'
import ReminderSheet from './ReminderSheet.jsx'
import { normalizeReminder, offsetLabel } from './reminder.js'
import { PERSIST_KEY } from './queryClient.js'
import Loading from '@/components/Loading'
import { useViewState, useScrollRestore } from './viewState.js'
import { Bell, BellOff, CalendarDays, ListTodo, LogOut, Pencil, Plus, Wallet, X } from 'lucide-react'
import Warikan from './Warikan.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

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
  useEffect(() => {
    if (PREVIEW) { setUser({ uid: 'preview', displayName: 'プレビュー' }); return }
    return watchAuth(setUser)
  }, [])

  if (user === undefined) return <main className="min-h-screen content-center"><Loading /></main>
  if (!user) return <Login />
  return <Shell key={user.uid} user={user} />
}

const JOIN_KEY = 'join-code'

// ログイン後の本体: 下のナビで TODO / 割り勘 を切り替える。招待リンク(?join=)で開いたら参加確認を出す
function Shell({ user }) {
  const qc = useQueryClient()
  const [joinCode, setJoinCode] = useState(() => {
    const c = new URLSearchParams(location.search).get('join')
    if (c) { sessionStorage.setItem(JOIN_KEY, c); history.replaceState(null, '', location.pathname) }
    return c || sessionStorage.getItem(JOIN_KEY)
  })
  const [tab, setTab] = useViewState('tab', 'todo')
  useEffect(() => { if (joinCode) setTab('warikan') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useScrollRestore()
  // 精算の通知から開いたとき(?event=ID)
  const [openId, setOpenId] = useState(() => {
    const id = new URLSearchParams(location.search).get('event')
    if (id) history.replaceState(null, '', location.pathname)
    return id
  })
  useEffect(() => { if (openId) setTab('warikan') }, [openId])
  useEffect(() => {
    const onMsg = (e) => {
      if (e.data?.type !== 'open-event') return
      qc.invalidateQueries({ queryKey: ['events', user.uid] })
      setOpenId(e.data.id)
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg)
  }, [qc, user.uid])
  const closeJoin = () => { sessionStorage.removeItem(JOIN_KEY); setJoinCode(null) }

  const doLogout = async () => {
    try { const sub = await currentSubscription(); if (sub) await api.deleteDevice(sub.endpoint) } catch { /* 無視 */ }
    qc.clear()
    localStorage.removeItem(PERSIST_KEY)
    sessionStorage.clear()
    logout()
  }

  const tabs = [['todo', 'TODO', ListTodo], ['warikan', '割り勘', Wallet]]
  return (
    <>
      <div hidden={tab !== 'todo'}><Todos user={user} onLogout={doLogout} /></div>
      <main className="mx-auto max-w-xl px-4 pt-5 pb-40" hidden={tab !== 'warikan'}>
        <Warikan user={user} openId={openId} onOpened={() => setOpenId(null)} onJoinCode={setJoinCode} />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 border-t bg-card pb-[env(safe-area-inset-bottom)]" aria-label="画面の切り替え">
        {tabs.map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? 'page' : undefined}
            className={cn('flex flex-col items-center gap-0.5 py-2 text-xs', tab === k ? 'font-semibold text-primary' : 'text-muted-foreground')}>
            <Icon className="size-6" />{label}
          </button>
        ))}
      </nav>
      {joinCode && <JoinDialog code={joinCode} user={user} onClose={closeJoin} onJoined={(id) => { closeJoin(); setOpenId(id); setTab('warikan') }} />}
    </>
  )
}

function JoinDialog({ code, user, onClose, onJoined }) {
  const qc = useQueryClient()
  const info = useQuery({ queryKey: ['invite', code], queryFn: () => api.eventInvite(code), retry: false })
  const join = useMutation({
    mutationFn: () => api.joinEvent(code),
    onSuccess: (e) => {
      qc.setQueryData(['events', user.uid], (old = []) => (old.some((x) => x.id === e.id) ? old.map((x) => (x.id === e.id ? e : x)) : [e, ...old]))
      onJoined(e.id)
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>割り勘に招待されています</DialogTitle>
          <DialogDescription>
            {info.isPending ? '確認中…' : info.error ? '招待リンクが無効です。送ってくれた人に確認してください。' : `「${info.data.name}」(${info.data.members}人) に参加しますか？`}
          </DialogDescription>
        </DialogHeader>
        {join.error && <p className="text-sm text-destructive">参加できませんでした。もう一度お試しください。</p>}
        <DialogFooter className="flex-row justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>キャンセル</Button>
          <Button disabled={!info.data || join.isPending} onClick={() => join.mutate()}>参加する</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Login() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false) // 認証が終わって画面が切り替わるまで表示し続ける
  const go = () => {
    setBusy(true); setError('')
    login()
      .then((ok) => { if (!ok) setBusy(false) })
      .catch((e) => { setBusy(false); setError(`ログインに失敗しました: ${e.code || e.message}`) })
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold text-primary">ワリマ</h1>
      <p className="text-sm text-muted-foreground">ログインすると、どの端末でも同じタスクとリマインドを使えます。</p>
      {firebaseReady
        ? (busy ? <Loading label="ログインしています…" /> : <Button size="lg" onClick={go}>Googleでログイン</Button>)
        : <p className="text-sm text-destructive">Firebase が未設定です</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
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

export function Todos({ user, onLogout }) {
  const qc = useQueryClient()
  const key = ['todos', user.uid]
  const [modalId, setModalId] = useViewState('todo-modal') // null | 'new' | 編集中のID
  const setModal = (t) => setModalId(t === null || t === 'new' ? t : t.id)
  const [filter, setFilter] = useViewState('todo-filter', 'all')
  const [adding, setAdding] = useViewState('todo-adding') // 子を追加中の親ID
  const [childText, setChildText] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [notif, setNotif] = useState('off') // on | off | denied | unsupported
  const [remindId, setRemindId] = useViewState('todo-remind')
  useEffect(() => { const id = new URLSearchParams(location.search).get('remind'); if (id) setRemindId(id) }, [setRemindId])

  // 一覧: 画面に戻ったとき + 60秒ごとに他の端末の変更を取り込む
  const query = useQuery({
    queryKey: key,
    queryFn: fetchTodos,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
  const todos = query.data ?? []
  const modal = modalId === 'new' ? 'new' : todos.find((t) => t.id === modalId) ?? null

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
    ...optimistic((old, id) => old.filter((t) => t.id !== id && t.parentId !== id)),
  })
  const clearDoneM = useMutation({
    mutationFn: (ids) => Promise.all(ids.map((id) => api.removeTodo(id))),
    ...optimistic((old, ids) => old.filter((t) => !ids.includes(t.id) && !ids.includes(t.parentId))),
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
  const addChild = (e, parentId) => {
    e.preventDefault()
    const text = childText.trim()
    if (!text) return
    saveM.mutate({ id: crypto.randomUUID(), text, parentId, done: false, dueAt: null, reminders: [] })
    setChildText('') // 続けて入力できるよう開いたままにする
  }
  // 子の完了に親を連動: 子が全部完了→親も完了 / 完了済みの親の子を外す→親も未完了に戻す
  const toggle = (t) => {
    const done = !t.done
    saveM.mutate({ ...t, done })
    const parent = t.parentId && todos.find((p) => p.id === t.parentId)
    if (!parent) return
    const allDone = todos.filter((c) => c.parentId === parent.id).every((c) => (c.id === t.id ? done : c.done))
    if (allDone !== parent.done) saveM.mutate({ ...parent, done: allDone })
  }
  const remove = (id) => removeM.mutate(id)
  const clearDone = () => clearDoneM.mutate(todos.filter((t) => t.done).map((t) => t.id))
  const sheetAction = (action) => { actionM.mutate({ id: remindId, action }); setRemindId(null) }
  const remindTodo = todos.find((t) => t.id === remindId && !t.done)

  // 親子ツリー: 最上位(親が無い/見つからない)を新しい順、子は作成順に並べる
  const ids = new Set(todos.map((t) => t.id))
  const kids = (id) => todos.filter((t) => t.parentId === id).reverse()
  const matches = (t) => filter === 'all' || (filter === 'done') === t.done
  const rows = []
  for (const t of todos) {
    if (t.parentId && ids.has(t.parentId)) continue
    const ch = kids(t.id)
    const shownKids = ch.filter(matches)
    if (!matches(t) && shownKids.length === 0) continue
    rows.push({ t, child: false, ch })
    shownKids.forEach((c) => rows.push({ t: c, child: true }))
    if (filter !== 'done') rows.push({ add: t.id })
  }
  const left = todos.filter((t) => !t.done).length
  const parents = todos.filter((t) => !t.parentId && (modal === 'new' || !modal?.id || !todos.some((x) => x.parentId === modal.id)))
    .filter((t) => t.id !== modal?.id)
  const now = Date.now()
  const shownError = error || (query.error && !query.data ? query.error.message : '')

  return (
    <main className="mx-auto max-w-xl px-4 pt-5 pb-40">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-primary">TODO</h1>
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <span>{user.displayName || 'ログイン中'}</span>
          <Button variant="ghost" size="sm" onClick={onLogout}><LogOut />ログアウト</Button>
        </div>
      </header>
      <div className="my-2 text-sm">
        {notif === 'on' && <span className="flex items-center gap-1 text-primary"><Bell className="size-4" />この端末に通知します</span>}
        {notif === 'off' && <Button variant="outline" size="sm" onClick={enableNotif}><Bell />この端末の通知をオンにする</Button>}
        {notif === 'denied' && <span className="flex items-center gap-1 text-destructive"><BellOff className="size-4" />通知がブロックされています。端末の設定から許可してください</span>}
        {notif === 'unsupported' && <span className="text-xs text-muted-foreground">この環境は通知に未対応です（iPhoneはホーム画面に追加して開いてください）</span>}
      </div>
      {shownError && <p className="my-2 text-sm text-destructive">{shownError}</p>}
      {info && <p className="my-2 text-sm text-success">{info}</p>}
      <nav className="my-3 flex gap-1.5">
        {[['all', 'すべて'], ['active', '未完了'], ['done', '完了']].map(([k, l]) => (
          <Button key={k} size="sm" variant={filter === k ? 'default' : 'secondary'} className="rounded-full" onClick={() => setFilter(k)}>{l}</Button>
        ))}
      </nav>
      <ul className="grid gap-2">
        {rows.map(({ t, child, ch, add }) => add ? (
          <li key={`add-${add}`} className="ml-6 flex items-center">
            {adding === add ? (
              <form className="flex flex-1 gap-1.5" onSubmit={(e) => addChild(e, add)}>
                <Input autoFocus value={childText} maxLength={200} placeholder="子タスク名" aria-label="子タスク名"
                  onChange={(e) => setChildText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setAdding(null)} />
                <Button type="submit" disabled={!childText.trim()}>追加</Button>
                <Button type="button" variant="ghost" onClick={() => setAdding(null)}>閉じる</Button>
              </form>
            ) : (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { setAdding(add); setChildText('') }}>
                <Plus />子タスクを追加
              </Button>
            )}
          </li>
        ) : (
          <li key={t.id} data-child={child ? "true" : undefined} className={cn(
            'flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 shadow-xs',
            child && 'ml-6 border-l-4 border-l-primary/30 bg-muted/50',
            t.done && 'text-muted-foreground',
          )}>
            <Checkbox checked={t.done} onCheckedChange={() => toggle(t)} aria-label="完了"
              className="size-[22px] border-success data-[state=checked]:border-success data-[state=checked]:bg-success data-[state=checked]:text-white" />
            <div className="min-w-0 flex-1 cursor-pointer break-all" onClick={() => setModal(t)}>
              <span className={cn(t.done && 'line-through')}>{t.text}</span>
              {ch && ch.length > 0 && (
                <Badge variant="secondary" className="ml-2 align-middle">{ch.filter((c) => c.done).length}/{ch.length} 完了</Badge>
              )}
              {t.dueAt && (
                <small className={cn('mt-0.5 flex items-center gap-1 text-xs text-muted-foreground', !t.done && new Date(t.dueAt) < now && 'text-destructive')}>
                  <CalendarDays className="size-3.5" />{fmt(t.dueAt)}
                </small>
              )}
              {t.dueAt && t.reminders.length > 0 && (
                <small className="mt-0.5 flex items-center gap-1 text-xs text-primary">
                  <Bell className="size-3.5" />{[...t.reminders].sort((a, b) => a.minutes - b.minutes).map((r) => offsetLabel(r.minutes)).join(' / ')}
                </small>
              )}
            </div>
            <Button variant="ghost" size="icon" className="text-blue-600 hover:bg-blue-50 hover:text-blue-700" onClick={() => setModal(t)} aria-label="編集"><Pencil /></Button>
            <Button variant="ghost" size="icon" className="text-red-500 hover:bg-red-50 hover:text-red-600" onClick={() => remove(t.id)} aria-label="削除"><X /></Button>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
            {query.isPending ? <Loading /> : 'TODOはありません'}
          </li>
        )}
      </ul>
      <footer className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span>残り {left} 件</span>
        {todos.some((t) => t.done) && <Button variant="ghost" size="sm" onClick={clearDone}>完了を削除</Button>}
      </footer>
      <Button size="icon" className="fixed right-5 bottom-24 size-14 rounded-full shadow-lg [&_svg]:size-7" onClick={() => setModal('new')} aria-label="新規作成"><Plus /></Button>
      {remindTodo && !modal && (
        <ReminderSheet todo={remindTodo} onAction={sheetAction} onClose={() => setRemindId(null)} />
      )}
      {modal && (
        <TodoModal todo={modal === 'new' ? null : modal} parents={parents} pushOk={pushSupported()} onSave={save} onClose={() => setModal(null)} />
      )}
    </main>
  )
}
