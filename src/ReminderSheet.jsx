import { Bell, CalendarDays, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'

const fmt = (iso) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

// 通知をタップしたときに開く操作画面(ボタン非対応の端末でも同じ操作ができる)
export default function ReminderSheet({ todo, onAction, onClose }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Bell className="size-5 text-primary" />{todo.text}</DialogTitle>
          <DialogDescription className="flex items-center gap-1">
            {todo.dueAt ? <><CalendarDays className="size-4" />{fmt(todo.dueAt)}</> : 'リマインダー'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button size="lg" onClick={() => onAction('done')}><Check />完了にする</Button>
          <Button size="lg" variant="secondary" onClick={() => onAction('snooze5')}>5分後に再通知</Button>
          <Button size="lg" variant="secondary" onClick={() => onAction('snooze60')}>1時間後に再通知</Button>
          <Button size="lg" variant="secondary" onClick={() => onAction('tomorrow')}>明日の朝9時に再通知</Button>
        </div>
        <Button variant="ghost" onClick={onClose}>閉じる</Button>
      </DialogContent>
    </Dialog>
  )
}
