import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { MAX_REMINDERS as MAX, PRESETS, UNITS, offsetLabel, fireTime } from './reminder.js'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'
import { cn } from '@/lib/utils'

const p2 = (n) => String(n).padStart(2, '0')
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}
const fmt = (d) => d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const selectClass = 'h-9 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 md:text-sm'

export default function TodoModal({ todo, parents = [], pushOk, onSave, onClose }) {
  const [text, setText] = useState(todo?.text || '')
  const [parentId, setParentId] = useState(todo?.parentId ?? '')
  const [due, setDue] = useState(toLocalInput(todo?.dueAt))
  const [reminders, setReminders] = useState(todo?.reminders || [])
  const [customOpen, setCustomOpen] = useState(false)
  const [num, setNum] = useState('10')
  const [unit, setUnit] = useState('min')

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
      parentId: parentId || null,
      done: todo?.done || false,
      dueAt,
      reminders: dueAt ? reminders : [],
    })
  }

  const customs = reminders.filter((r) => !PRESETS.some((p) => p.minutes === r.minutes))
  const sorted = [...reminders].sort((a, b) => a.minutes - b.minutes)
  const chip = (on) => cn('rounded-full', on && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground')

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{todo ? 'TODOを編集' : 'TODOを作成'}</DialogTitle>
            <DialogDescription className="sr-only">内容・期日・リマインドを設定します</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="todo-text">内容</Label>
            <Input id="todo-text" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="やることを入力" maxLength={200} />
          </div>

          {parents.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor="todo-parent">親タスク</Label>
              <select id="todo-parent" className={selectClass} value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">なし（単独のタスク）</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{p.text}</option>)}
              </select>
            </div>
          )}

          <div className="grid gap-2">
            <Label htmlFor="todo-due">期日</Label>
            <Input id="todo-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>

          <fieldset disabled={!dueAt} className="grid gap-3 rounded-lg border p-3 disabled:opacity-55">
            <legend className="px-1.5 text-sm text-muted-foreground">リマインド（{reminders.length}/{MAX}）</legend>
            {!dueAt && <p className="text-xs text-muted-foreground">期日を設定するとリマインドを選べます</p>}
            {dueAt && !pushOk && <p className="text-sm text-destructive">この環境では通知を使えません（iPhoneはホーム画面に追加して開いてください）</p>}

            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <Button type="button" key={p.minutes} variant="outline" size="sm" className={chip(has(p.minutes))}
                  disabled={!has(p.minutes) && full} onClick={() => toggle(p.minutes)}>{p.label}</Button>
              ))}
              {customs.map((r) => (
                <Button type="button" key={r.id} size="sm" className={chip(true)} onClick={() => toggle(r.minutes)}>
                  {offsetLabel(r.minutes)}<X className="size-3.5" />
                </Button>
              ))}
              <Button type="button" variant="outline" size="sm" className="rounded-full border-dashed text-primary" disabled={full} onClick={() => setCustomOpen(!customOpen)}>
                <Plus />カスタム
              </Button>
            </div>

            {customOpen && (
              <div className="flex items-center gap-2">
                <Input type="number" inputMode="numeric" min="1" className="w-20 text-center" value={num} onChange={(e) => setNum(e.target.value)} aria-label="数値" />
                <select className={cn(selectClass, 'w-24')} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="単位">
                  {UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
                </select>
                <span className="text-sm">前</span>
                <Button type="button" size="sm" onClick={addCustom}>追加</Button>
              </div>
            )}

            {dueAt && sorted.length > 0 && (
              <ul className="grid gap-1 text-[13px]">
                {sorted.map((r) => {
                  const at = fireTime({ dueAt }, r)
                  const past = at <= new Date()
                  return (
                    <li key={r.id} className={past ? 'text-destructive' : 'text-primary'}>
                      🔔 {fmt(at)}（{offsetLabel(r.minutes)}）{past && ' ― 過ぎているため通知されません'}
                    </li>
                  )
                })}
              </ul>
            )}
          </fieldset>

          <DialogFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>キャンセル</Button>
            <Button type="submit" disabled={!text.trim()}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
