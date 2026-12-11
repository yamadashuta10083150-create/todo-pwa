const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export const pushSupported = () =>
  !!API && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const b64ToU8 = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

// 通知許可を取って購読を返す(ユーザー操作の中で呼ぶこと)
export async function ensureSubscription() {
  if (!pushSupported()) throw new Error('この端末/ブラウザは通知に対応していません(iPhoneはホーム画面に追加してください)')
  if (Notification.permission === 'denied') throw new Error('通知がブロックされています。設定から許可してください')
  if (Notification.permission !== 'granted') {
    const p = await Notification.requestPermission()
    if (p !== 'granted') throw new Error('通知が許可されませんでした')
  }
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { key } = await (await fetch(`${API}/api/vapid-key`)).json()
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) })
  }
  return sub.toJSON()
}

async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  return sub ? sub.toJSON() : null
}

export const fireTime = (todo, r) =>
  new Date(new Date(todo.dueAt).getTime() - (r.days * 24 + r.hours) * 3600e3)

// 有効なリマインド = 未完了 + 期日あり + 発火時刻が未来
const activeReminders = (todo) =>
  todo && !todo.done && todo.dueAt ? todo.reminders.filter((r) => fireTime(todo, r) > new Date()) : []

// prev → next の差分をサーバーに反映する (登録/更新と削除)
export async function syncTodo(prev, next, { allowPrompt = false } = {}) {
  if (!API) return
  const put = activeReminders(next)
  const keep = new Set(put.map((r) => r.id))
  const del = (prev?.reminders || []).filter((r) => !keep.has(r.id))

  if (put.length) {
    const subscription = allowPrompt ? await ensureSubscription() : await currentSubscription()
    if (!subscription) throw new Error('通知が未設定です')
    for (const r of put) {
      const res = await fetch(`${API}/api/reminders/${r.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          subscription,
          title: next.text.slice(0, 200),
          remind_at: fireTime(next, r).toISOString(),
        }),
      })
      if (!res.ok) throw new Error(`サーバーエラー (${res.status})`)
    }
  }
  if (del.length) {
    const subscription = await currentSubscription()
    if (!subscription) return
    const ep = encodeURIComponent(subscription.endpoint)
    await Promise.all(del.map((r) => fetch(`${API}/api/reminders/${r.id}?endpoint=${ep}`, { method: 'DELETE' })))
  }
}
