import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

self.skipWaiting()
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

// ブラウザが表示できる数(Notification.maxActions)を超えた分は自動で省かれる。
// iPhoneなどボタン非対応の環境では、通知をタップしてアプリ内の同じ操作画面から行う。
const ACTIONS = [
  { action: 'done', title: '✓ 完了' },
  { action: 'snooze5', title: '5分後' },
  { action: 'snooze60', title: '1時間後' },
  { action: 'tomorrow', title: '明日' },
]

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* ignore */ }
  // 割り勘の精算通知: ボタンは付けず、タップでイベントを開く
  if (data.type === 'warikan') {
    event.waitUntil(self.registration.showNotification(data.title || '割り勘', {
      body: data.body || '', icon: 'pwa-192.png', badge: 'pwa-192.png', tag: data.id, renotify: true,
      data: { eventId: data.eventId },
    }))
    return
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'リマインダー', {
      body: data.body || '',
      icon: 'pwa-192.png',
      badge: 'pwa-192.png',
      tag: data.id,
      renotify: !!data.id,
      data: { id: data.id, exp: data.exp, sigs: data.sigs },
      actions: ACTIONS,
    }),
  )
})

async function broadcast(msg) {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  list.forEach((c) => c.postMessage(msg))
  return list
}

// 通知のボタン: ログイン情報を持てないので、サーバーが発行した署名付きの許可証で操作する
async function runAction(d, action) {
  try {
    const res = await fetch(`${API}/api/notify-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ todo: d.id, action, exp: d.exp, sig: d.sigs[action] }),
    })
    if (!res.ok) throw new Error(String(res.status))
    await broadcast({ type: 'refresh' })
  } catch {
    await self.registration.showNotification('操作に失敗しました', {
      body: 'アプリを開いて操作してください',
      icon: 'pwa-192.png',
      tag: `fail-${d.id}`,
      data: { id: d.id },
    })
  }
}

async function openApp(id) {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (list.length) {
    const c = list[0]
    await c.focus()
    c.postMessage({ type: 'open-reminder', id })
    return
  }
  await self.clients.openWindow(`${self.registration.scope}?remind=${encodeURIComponent(id || '')}`)
}

async function openEvent(id) {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (list.length) {
    await list[0].focus()
    list[0].postMessage({ type: 'open-event', id })
    return
  }
  await self.clients.openWindow(`${self.registration.scope}?event=${encodeURIComponent(id)}`)
}

self.addEventListener('notificationclick', (event) => {
  const d = event.notification.data || {}
  event.notification.close()
  if (d.eventId) {
    event.waitUntil(openEvent(d.eventId))
    return
  }
  if (event.action && d.sigs && d.sigs[event.action]) {
    event.waitUntil(runAction(d, event.action))
  } else {
    event.waitUntil(openApp(d.id))
  }
})
