import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

const THRESHOLD = 70 // これ以上引いて指を離すと更新する

// ホーム画面のアプリ(standalone)にはブラウザの「引っ張って更新」が無いので自前で用意する。
// 通常のブラウザでは標準の機能があるため何もしない。
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

export default function PullToRefresh({ onRefresh = () => location.reload() }) {
  const [pull, setPull] = useState(0)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!isStandalone()) return
    document.body.style.overscrollBehaviorY = 'contain' // Android標準の更新と二重にならないようにする
    let start = null, dist = 0

    const down = (e) => {
      const t = e.touches[0]
      // 画面の一番上からの1本指だけ。ダイアログを開いている間は無効
      start = e.touches.length === 1 && window.scrollY <= 0 && !document.querySelector('[role="dialog"]')
        ? { x: t.clientX, y: t.clientY } : null
      dist = 0
    }
    const move = (e) => {
      if (!start) return
      const t = e.touches[0]
      const dx = t.clientX - start.x, dy = t.clientY - start.y
      dist = dy > 0 && dy > Math.abs(dx) && window.scrollY <= 0 ? Math.min(dy * 0.5, THRESHOLD * 1.5) : 0
      setPull(dist)
    }
    const up = () => {
      if (start && dist >= THRESHOLD) { setLoading(true); onRefresh() } else setPull(0)
      start = null
    }

    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    return () => {
      window.removeEventListener('touchstart', down)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', up)
      window.removeEventListener('touchcancel', up)
    }
  }, [onRefresh])

  if (!pull && !loading) return null
  return (
    <div role="status" aria-label={loading ? '更新中' : '引っ張って更新'}
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-50 flex justify-center"
      style={{ transform: `translateY(${loading ? THRESHOLD / 2 : pull - 30}px)` }}>
      <span className="rounded-full border bg-card p-2 shadow-md">
        <LoaderCircle className={cn('size-6', loading && 'animate-spin', loading || pull >= THRESHOLD ? 'text-primary' : 'text-muted-foreground')}
          style={loading ? undefined : { transform: `rotate(${pull * 4}deg)` }} />
      </span>
    </div>
  )
}
