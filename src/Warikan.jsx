import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BellRing, CalendarClock, Check, Plus, QrCode, Repeat, Share2, Trash2, Users, X } from 'lucide-react'
import * as api from './api.js'
import ExpenseModal from './ExpenseModal.jsx'
import SettleDateDialog from './SettleDateDialog.jsx'
import Loading from '@/components/Loading'
import { useViewState } from './viewState.js'
import { InviteDialog, JoinByInviteDialog } from './InviteDialogs.jsx'
import { balances, settle, total, yen } from './warikan.js'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'
import { cn } from '@/lib/utils'

const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })

export default function Warikan({ user, openId, onOpened, onJoinCode }) {
  const qc = useQueryClient()
  const key = ['events', user.uid]
  const [selId, setSelId] = useViewState('warikan-event')
  const [error, setError] = useState('')
  const [inviting, setInviting] = useViewState('warikan-inviting', false)
  const [joining, setJoining] = useViewState('warikan-joining', false)
  const [dating, setDating] = useViewState('warikan-dating', false)
  const [info, setInfo] = useState('')
  const [creating, setCreating] = useViewState('warikan-creating', false)
  const [expenseId, setExpenseId] = useViewState('warikan-expense') // null | 'new' | 編集中のID
  const [ruleId, setRuleId] = useViewState('warikan-rule') // 定期支出: null | 'new' | 編集中のID
  const setExpense = (x) => setExpenseId(x === null || x === 'new' ? x : x.id)
  const setRule = (r) => setRuleId(r === null || r === 'new' ? r : r.id)

  const query = useQuery({ queryKey: key, queryFn: api.listEvents, refetchInterval: 60_000, refetchOnWindowFocus: true })
  const events = query.data ?? []
  const ev = events.find((e) => e.id === selId)
  const expense = expenseId === 'new' ? 'new' : ev?.expenses.find((x) => x.id === expenseId) ?? null
  const rule = ruleId === 'new' ? 'new' : ev?.recurring.find((r) => r.id === ruleId) ?? null

  // 招待リンクで参加した直後は、そのイベントを開く
  useEffect(() => { if (openId) { setSelId(openId); onOpened?.() } }, [openId, onOpened])

  const apply = (e) => qc.setQueryData(key, (old = []) => (old.some((x) => x.id === e.id) ? old.map((x) => (x.id === e.id ? e : x)) : [e, ...old]))
  const opts = (fn, after) => ({ mutationFn: fn, onSuccess: (e) => { apply(e); setError(''); after?.(e) }, onError: (e) => setError(e.message || String(e)) })

  const createM = useMutation(opts(({ id, name }) => api.saveEvent(id, name), (e) => { setCreating(false); setSelId(e.id) }))
  const renameM = useMutation(opts(({ id, name }) => api.saveEvent(id, name)))
  const guestM = useMutation(opts(({ id, name }) => api.addGuest(id, name)))
  const memberDelM = useMutation(opts(({ id, memberId }) => api.removeMember(id, memberId)))
  const expenseM = useMutation(opts(({ id, x }) => api.saveExpense(id, x), () => setExpense(null)))
  const ruleM = useMutation(opts(({ id, r }) => api.saveRecurring(id, r), () => setRule(null)))
  const ruleDelM = useMutation(opts(({ id, rid }) => api.removeRecurring(id, rid)))
  const payM = useMutation(opts(({ id, p }) => api.savePayment(id, p)))
  const unpayM = useMutation(opts(({ id, pid }) => api.removePayment(id, pid)))
  const dateM = useMutation(opts(({ id, v }) => api.saveSettleDate(id, v), () => setDating(false)))
  const remindM = useMutation({
    mutationFn: (id) => api.remindEvent(id),
    onSuccess: ({ sent }) => {
      setError('')
      setInfo(sent ? `${sent}人に通知を送りました` : '通知を受け取れる人がいません。相手に通知をオンにしてもらってください')
      setTimeout(() => setInfo(''), 5000)
    },
    onError: (e) => setError(e.message?.includes('429') ? '催促の通知は1時間に1回までです' : e.message || String(e)),
  })
  const expenseDelM = useMutation(opts(({ id, xid }) => api.removeExpense(id, xid)))
  const eventDelM = useMutation({
    mutationFn: (id) => api.removeEvent(id),
    onSuccess: (_r, id) => { qc.setQueryData(key, (old = []) => old.filter((e) => e.id !== id)); setSelId(null) },
    onError: (e) => setError(e.message || String(e)),
  })

  const shownError = error || (query.error && !query.data ? query.error.message : '')

  // 開いていたイベントを読み込み中は、一覧を一瞬見せない
  if (selId && query.isPending) return <Loading className="py-20" />

  // ---- イベント一覧
  if (!ev) {
    return (
      <section>
        <h1 className="text-2xl font-bold text-primary">割り勘</h1>
        {shownError && <p className="my-2 text-sm text-destructive">{shownError}</p>}
        <Button variant="outline" className="mt-3 w-full" onClick={() => setJoining(true)}><QrCode />招待リンクで参加</Button>
        {joining && <JoinByInviteDialog onClose={() => setJoining(false)} onCode={(code) => { setJoining(false); onJoinCode(code) }} />}
        <ul className="mt-4 grid gap-2">
          {events.map((e) => (
            <li key={e.id}>
              <button className="flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left shadow-xs" onClick={() => setSelId(e.id)}>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{e.name}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Users className="size-3.5" />{e.members.length}人</div>
                </div>
                <div className="text-right"><div className="font-semibold">{yen(total(e))}</div><div className="text-xs text-muted-foreground">合計</div></div>
              </button>
            </li>
          ))}
          {events.length === 0 && (
            <li className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
              {query.isPending ? <Loading /> : 'イベントはありません。＋から作成するか、「招待リンクで参加」から参加してください'}
            </li>
          )}
        </ul>
        <Button size="icon" className="fixed right-5 bottom-24 size-14 rounded-full shadow-lg [&_svg]:size-7" onClick={() => setCreating(true)} aria-label="イベントを作成"><Plus /></Button>
        {creating && <NameDialog title="イベントを作成" label="イベント名" placeholder="例: 箱根旅行" onClose={() => setCreating(false)}
          onSubmit={(name) => createM.mutate({ id: crypto.randomUUID(), name })} />}
      </section>
    )
  }

  // ---- イベント詳細
  const nameOf = (id) => ev.members.find((m) => m.id === id)?.name ?? '?'
  const meId = ev.members.find((m) => m.isMe)?.id
  const bal = balances(ev)
  const transfers = settle(bal)
  const label = (id) => (id === meId ? 'あなた' : nameOf(id))

  return (
    <section>
      <header className="flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={() => setSelId(null)} aria-label="イベント一覧へ戻る"><ArrowLeft /></Button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold">{ev.name}</h1>
        <Button variant="outline" size="sm" onClick={() => setInviting(true)}><Share2 />招待</Button>
      </header>
      {shownError && <p className="my-2 text-sm text-destructive">{shownError}</p>}
      {info && <p role="status" className="my-2 text-sm text-success">{info}</p>}

      <div className="mt-3 rounded-xl border bg-card p-4 shadow-xs">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">合計</span>
          <span className="text-2xl font-bold">{yen(total(ev))}</span>
        </div>
        <h2 className="mt-4 mb-2 text-sm font-semibold">精算</h2>
        {transfers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ev.payments.length ? 'すべて精算済みです' : ev.expenses.length ? '精算は不要です' : '支出を追加すると、精算が表示されます'}</p>
        ) : (
          <ul className="grid gap-2">
            {transfers.map((t, i) => (
              <li key={i} className={cn('flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm', (t.from === meId || t.to === meId) && 'bg-accent font-medium')}>
                <span>{label(t.from)}</span><ArrowRight className="size-4 text-muted-foreground" /><span className="flex-1">{label(t.to)}</span>
                <span className="font-semibold">{yen(t.amount)}</span>
                <Button size="sm" className="ml-auto" disabled={payM.isPending}
                  onClick={() => confirm(`${label(t.from)} → ${label(t.to)} ${yen(t.amount)} を支払い済みにしますか？`) && payM.mutate({ id: ev.id, p: { id: crypto.randomUUID(), fromId: t.from, toId: t.to, amount: t.amount } })}>
                  <Check />支払い済みにする
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <button className="flex items-center gap-1.5 text-left" onClick={() => setDating(true)}>
            <CalendarClock className="size-4 text-primary" />
            精算日: {ev.settleDay ? `毎月${ev.settleDay}日（次回 ${fmtDate(ev.settleOn)}）` : ev.settleOn ? fmtDate(ev.settleOn) : '未設定'}
            <span className="text-primary underline">変更</span>
          </button>
          {transfers.length > 0 && (
            <Button variant="ghost" size="sm" disabled={remindM.isPending} onClick={() => confirm('支払う人と受け取る人に、通知を送りますか？') && remindM.mutate(ev.id)}>
              <BellRing />催促を送る
            </Button>
          )}
        </div>
      </div>

      {ev.payments.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 text-sm font-semibold">支払い済み</h2>
          <ul className="grid gap-1.5">
            {ev.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-1.5 text-sm text-muted-foreground">
                <Check className="size-4 text-success" />
                <span className="flex-1">{label(p.fromId)} → {label(p.toId)} {yen(p.amount)}</span>
                <Button variant="ghost" size="sm" onClick={() => confirm('この支払いの記録を取り消しますか？') && unpayM.mutate({ id: ev.id, pid: p.id })}>取り消す</Button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-5 mb-2 text-sm font-semibold">支出（{ev.expenses.length}件）</h2>
      <ul className="grid gap-2">
        {ev.expenses.map((x) => (
          <li key={x.id} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 shadow-xs">
            <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setExpense(x)}>
              <div className="truncate">{x.title}</div>
              <div className="text-xs text-muted-foreground">{fmtDate(x.paidOn)} · {label(x.payerId)}が支払い · {x.participantIds.length}人で割り勘</div>
            </div>
            <span className="font-semibold">{yen(x.amount)}</span>
            <Button variant="ghost" size="icon" className="text-red-500 hover:bg-red-50 hover:text-red-600" aria-label="支出を削除"
              onClick={() => expenseDelM.mutate({ id: ev.id, xid: x.id })}><X /></Button>
          </li>
        ))}
        {ev.expenses.length === 0 && <li className="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">まだ支出がありません</li>}
      </ul>

      <div className="mt-5 mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">定期支出（毎月自動で追加）</h2>
        <Button variant="ghost" size="sm" onClick={() => setRule('new')}><Plus />追加</Button>
      </div>
      <ul className="grid gap-2">
        {ev.recurring.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 shadow-xs">
            <Repeat className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setRule(r)}>
              <div className="truncate">{r.title}</div>
              <div className="text-xs text-muted-foreground">毎月{r.day}日 · {label(r.payerId)}が支払い · {r.participantIds.length}人で割り勘 · 次回 {fmtDate(r.nextOn)}</div>
            </div>
            <span className="font-semibold">{yen(r.amount)}</span>
            <Button variant="ghost" size="icon" className="text-red-500 hover:bg-red-50 hover:text-red-600" aria-label="定期支出を削除"
              onClick={() => confirm(`「${r.title}」の定期支出をやめますか？追加済みの支出は残ります。`) && ruleDelM.mutate({ id: ev.id, rid: r.id })}><X /></Button>
          </li>
        ))}
        {ev.recurring.length === 0 && <li className="rounded-xl border border-dashed py-4 text-center text-xs text-muted-foreground">Netflix など、毎月決まって払うものを登録できます</li>}
      </ul>

      <h2 className="mt-5 mb-2 text-sm font-semibold">参加者（{ev.members.length}人）</h2>
      <div className="flex flex-wrap gap-2">
        {ev.members.map((m) => (
          <Badge key={m.id} variant={m.isMe ? 'default' : 'secondary'} className="gap-1 px-3 py-1 text-sm">
            {m.name}{m.isMe && '（自分）'}
            {m.guest && (
              <button aria-label={`${m.name}を削除`} onClick={() => memberDelM.mutate({ id: ev.id, memberId: m.id })}><X className="size-3.5" /></button>
            )}
          </Badge>
        ))}
      </div>
      <GuestForm onAdd={(name) => guestM.mutate({ id: ev.id, name })} />
      <p className="mt-1 text-xs text-muted-foreground">アプリを使う人は「招待」のリンクで参加できます。使わない人は名前だけで追加できます。</p>

      <div className="mt-6 flex justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => { const name = prompt('イベント名を変更', ev.name)?.trim(); if (name) renameM.mutate({ id: ev.id, name }) }}>名前を変更</Button>
        {ev.isOwner && (
          <Button variant="ghost" size="sm" className="text-red-500 hover:bg-red-50 hover:text-red-600"
            onClick={() => confirm(`「${ev.name}」を削除しますか？支出の記録もすべて消えます。`) && eventDelM.mutate(ev.id)}><Trash2 />イベントを削除</Button>
        )}
      </div>

      <Button size="icon" className="fixed right-5 bottom-24 size-14 rounded-full shadow-lg [&_svg]:size-7" onClick={() => setExpense('new')} aria-label="支出を追加"><Plus /></Button>
      {dating && <SettleDateDialog event={ev} onClose={() => setDating(false)} onSave={(v) => dateM.mutate({ id: ev.id, v })} />}
      {inviting && <InviteDialog event={ev} onClose={() => setInviting(false)} />}
      {rule && (
        <ExpenseModal recurring event={ev} expense={rule === 'new' ? null : rule} onClose={() => setRule(null)}
          onSave={(r) => ruleM.mutate({ id: ev.id, r })} />
      )}
      {expense && (
        <ExpenseModal event={ev} expense={expense === 'new' ? null : expense} onClose={() => setExpense(null)}
          onSave={(x) => expenseM.mutate({ id: ev.id, x })} />
      )}
    </section>
  )
}

function GuestForm({ onAdd }) {
  const [name, setName] = useState('')
  const submit = (e) => { e.preventDefault(); const n = name.trim(); if (n) { onAdd(n); setName('') } }
  return (
    <form onSubmit={submit} className="mt-3 flex gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="名前だけで追加" maxLength={50} aria-label="名前だけで追加" />
      <Button type="submit" variant="secondary" disabled={!name.trim()}>追加</Button>
    </form>
  )
}

function NameDialog({ title, label, placeholder, onSubmit, onClose }) {
  const [name, setName] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSubmit(name.trim()) }}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only">{label}を入力します</DialogDescription>
          </DialogHeader>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} maxLength={100} aria-label={label} />
          <DialogFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>キャンセル</Button>
            <Button type="submit" disabled={!name.trim()}>作成</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
