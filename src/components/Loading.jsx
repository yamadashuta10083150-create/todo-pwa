import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export default function Loading({ label = '読み込み中…', className }) {
  return (
    <div role="status" className={cn('flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground', className)}>
      <LoaderCircle className="size-8 animate-spin text-primary" />
      {label}
    </div>
  )
}
