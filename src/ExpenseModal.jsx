import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'
import { sharesOf, yen } from './warikan.js'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const selectClass = 'h-9 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 md:text-sm'

// 支出の追加・編集。立て替えた人と、均等に負担する人を選ぶ
export default function ExpenseModal({ event, expense, recurring = false, onSave, onClose }) {
  const me = event.members.find((m) => m.isMe)
  const [title, setTitle] = useState(expense?.title || '')
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '')
  const [payerId, setPayerId] = useState(expense?.payerId ?? me?.id ?? event.members[0].id)
  const [ids, setIds] = useState(expense?.participantIds ?? event.members.map((m) => m.id))
  const [paidOn, setPaidOn] = useState(expense?.paidOn || today())
  const [day, setDay] = useState(expense?.day ?? Number(today().slice(8)))

  const n = Math.floor(Number(amount))
  const valid = title.trim() && n >= 1 && n <= 100000000 && ids.length > 0
  const toggle = (id) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  const preview = valid ? sharesOf({ amount: n, participantIds: ids }) : null

  const submit = (e) => {
    e.preventDefault()
    if (!valid) return
    const base = { id: expense?.id || crypto.randomUUID(), title: title.trim(), amount: n, payerId: Number(payerId), participantIds: ids }
    onSave(recurring ? { ...base, day: Number(day) } : { ...base, paidOn })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{recurring ? (expense ? '定期支出を編集' : '定期支出を追加') : expense ? '支出を編集' : '支出を追加'}</DialogTitle>
            <DialogDescription className="sr-only">立て替えた金額と負担する人を入力します</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="x-title">内容</Label>
            <Input id="x-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例: 夕食" maxLength={100} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="x-amount">金額（円）</Label>
            <Input id="x-amount" type="number" inputMode="numeric" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="x-payer">払った人</Label>
            <select id="x-payer" className={selectClass} value={payerId} onChange={(e) => setPayerId(Number(e.target.value))}>
              {event.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.isMe ? '（自分）' : ''}</option>)}
            </select>
          </div>
          {recurring ? (
            <div className="grid gap-2">
              <Label htmlFor="x-day">毎月の支払日</Label>
              <select id="x-day" className={selectClass} value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>毎月 {d} 日</option>)}
              </select>
              {day > 28 && <p className="text-xs text-muted-foreground">その月に {day} 日が無いときは、月末に追加されます</p>}
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="x-date">日付</Label>
              <Input id="x-date" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
          )}

          <fieldset className="grid gap-2 rounded-lg border p-3">
            <legend className="px-1.5 text-sm text-muted-foreground">負担する人（均等に割る）</legend>
            {event.members.map((m) => (
              <label key={m.id} className="flex items-center gap-3 py-1 text-sm">
                <Checkbox checked={ids.includes(m.id)} onCheckedChange={() => toggle(m.id)} aria-label={`${m.name}が負担`} />
                <span className="flex-1">{m.name}{m.isMe && '（自分）'}</span>
                {preview && preview[m.id] != null && <span className="text-muted-foreground">{yen(preview[m.id])}</span>}
              </label>
            ))}
            {ids.length === 0 && <p className="text-xs text-destructive">1人以上選んでください</p>}
          </fieldset>

          <DialogFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>キャンセル</Button>
            <Button type="submit" disabled={!valid}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
