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
  if (Notification.permission === 'denied') throw new Error('通知がブロックされています。端末の設定から許可してください')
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

// 許可済みで購読があれば返す(ダイアログは出さない)
export async function currentSubscription() {
  if (!pushSupported() || Notification.permission !== 'granted') return null
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  return sub ? sub.toJSON() : null
}
