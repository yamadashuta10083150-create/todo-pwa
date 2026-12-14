import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'

const selectClass = 'h-9 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 md:text-sm'

// 精算日の設定。当日の朝9時に、払う人と受け取る人へ通知する
export default function SettleDateDialog({ event, onSave, onClose }) {
  const [type, setType] = useState(event.settleDay ? 'monthly' : event.settleOn ? 'once' : 'monthly')
  const [date, setDate] = useState(event.settleOn || '')
  const [day, setDay] = useState(event.settleDay || 25)

  const submit = (e) => {
    e.preventDefault()
    if (type === 'once' && !date) return
    onSave(type === 'once' ? { type, date } : type === 'monthly' ? { type, day: Number(day) } : { type })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>精算日</DialogTitle>
            <DialogDescription>当日の朝9時に、支払う人と受け取る人へ通知します（通知をオンにしている端末のみ）</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="s-type">繰り返し</Label>
            <select id="s-type" className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="monthly">毎月</option>
              <option value="once">1回だけ</option>
              <option value="none">設定しない</option>
            </select>
          </div>
          {type === 'monthly' && (
            <div className="grid gap-2">
              <Label htmlFor="s-day">日にち</Label>
              <select id="s-day" className={selectClass} value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>毎月 {d} 日</option>)}
              </select>
              {day > 28 && <p className="text-xs text-muted-foreground">その月に {day} 日が無いときは、月末になります</p>}
            </div>
          )}
          {type === 'once' && (
            <div className="grid gap-2">
              <Label htmlFor="s-date">日付</Label>
              <Input id="s-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}
          <DialogFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>キャンセル</Button>
            <Button type="submit" disabled={type === 'once' && !date}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
