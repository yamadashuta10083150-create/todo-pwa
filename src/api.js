import { getToken } from './firebase.js'

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

// デザイン確認用(開発時のみ): ?preview を付けると、ログインもサーバーも無しで画面を試せる
export const PREVIEW = import.meta.env.DEV && new URLSearchParams(location.search).has('preview')
const h = (m) => new Date(Date.now() + m * 60000).toISOString()
const mock = PREVIEW ? [
  { id: 'm0', text: '買い物', done: false, due_at: h(300), reminders: [60] },
  { id: 'm1', text: '牛乳', parent_id: 'm0', done: false, due_at: h(180), reminders: [0, 30] },
  { id: 'm5', text: 'トマト', parent_id: 'm0', done: true, due_at: null, reminders: [] },
  { id: 'm2', text: '企画書を提出', done: false, due_at: h(-120), reminders: [60, 1440] },
  { id: 'm3', text: '歯医者の予約', done: false, due_at: null, reminders: [] },
  { id: 'm4', text: '資料を読む', done: true, due_at: h(-1000), reminders: [] },
] : []

// --- 割り勘のダミー ---
let mid = 100
const evs = PREVIEW ? [{
  id: 'ev1', name: '箱根旅行', invite_code: 'preview', is_owner: true,
  members: [{ id: 1, name: 'プレビュー', is_me: true, guest: false }, { id: 2, name: '花子', is_me: false, guest: false }, { id: 3, name: '太郎(名前のみ)', is_me: false, guest: true }],
  expenses: [
    { id: 'x1', title: '宿泊費', amount: 36000, payer_id: 1, participant_ids: [1, 2, 3], paid_on: '2026-12-13' },
    { id: 'x2', title: '昼ごはん', amount: 4500, payer_id: 2, participant_ids: [1, 2], paid_on: '2026-12-13' },
  ],
  recurring: [{ id: 'r1', title: 'Netflix', amount: 1200, payer_id: 1, participant_ids: [1, 2], day: 25, next_on: '2026-12-25' }],
}] : []

function previewEvents(method, path, body) {
  const parts = path.split('/') // ['', 'events', id, ...]
  const ev = evs.find((e) => e.id === parts[2])
  if (method === 'GET' && path === '/events') return evs.map((e) => structuredClone(e))
  if (method === 'GET' && parts[2] === 'invite') return { id: 'ev1', name: '箱根旅行', members: 3 }
  if (method === 'POST' && path === '/events/join') return structuredClone(evs[0])
  if (method === 'PUT' && parts.length === 3) {
    if (ev) { ev.name = body.name; return structuredClone(ev) }
    const e = { id: parts[2], name: body.name, invite_code: 'code' + parts[2].slice(0, 6), is_owner: true,
      members: [{ id: ++mid, name: 'プレビュー', is_me: true, guest: false }], expenses: [], recurring: [] }
    evs.unshift(e)
    return structuredClone(e)
  }
  if (method === 'DELETE' && parts.length === 3) { evs.splice(evs.indexOf(ev), 1); return { ok: true } }
  if (parts[3] === 'members' && method === 'POST') ev.members.push({ id: ++mid, name: body.name, is_me: false, guest: true })
  if (parts[3] === 'members' && method === 'DELETE') ev.members = ev.members.filter((m) => m.id !== Number(parts[4]))
  if (parts[3] === 'expenses' && method === 'PUT') {
    const x = { id: parts[4], title: body.title, amount: body.amount, payer_id: body.payer_id, participant_ids: [...body.participant_ids].sort((a, b) => a - b), paid_on: body.paid_on || '2026-12-14' }
    const i = ev.expenses.findIndex((e) => e.id === x.id)
    if (i >= 0) ev.expenses[i] = x; else ev.expenses.unshift(x)
  }
  if (parts[3] === 'payments' && method === 'PUT') ev.payments = [{ id: parts[4], from_id: body.from_id, to_id: body.to_id, amount: body.amount, paid_at: new Date().toISOString() }, ...(ev.payments || [])]
  if (parts[3] === 'payments' && method === 'DELETE') ev.payments = ev.payments.filter((p) => p.id !== parts[4])
  if (parts[3] === 'settlement-date') {
    ev.settle_day = body.type === 'monthly' ? body.day : null
    ev.settle_on = body.type === 'once' ? body.date : body.type === 'monthly' ? '2026-12-' + String(body.day).padStart(2, '0') : null
  }
  if (parts[3] === 'remind') return { sent: 1 }
  if (parts[3] === 'recurring' && method === 'PUT') {
    const r = { id: parts[4], title: body.title, amount: body.amount, payer_id: body.payer_id, participant_ids: [...body.participant_ids].sort((a, b) => a - b), day: body.day, next_on: '2026-12-' + String(body.day).padStart(2, '0') }
    const i = ev.recurring.findIndex((x) => x.id === r.id)
    if (i >= 0) ev.recurring[i] = r; else ev.recurring.push(r)
  }
  if (parts[3] === 'recurring' && method === 'DELETE') ev.recurring = ev.recurring.filter((x) => x.id !== parts[4])
  if (parts[3] === 'expenses' && method === 'DELETE') ev.expenses = ev.expenses.filter((e) => e.id !== parts[4])
  return structuredClone(ev)
}

async function previewReq(method, path, body) {
  if (path.startsWith('/events')) return previewEvents(method, path, body)
  const id = path.split('/')[2]
  if (method === 'GET' && path === '/todos') return mock.map((t) => ({ ...t }))
  if (method === 'PUT' && path.startsWith('/todos/')) {
    const t = { id, ...body, parent_id: body.parent_id ?? null }
    const i = mock.findIndex((x) => x.id === id)
    if (i >= 0) mock[i] = t; else mock.unshift(t)
    return t
  }
  if (method === 'POST' && path.endsWith('/action')) {
    const t = mock.find((x) => x.id === id)
    if (body.action === 'done') t.done = true
    return { ...t }
  }
  if (method === 'DELETE' && path.startsWith('/todos/')) {
    const i = mock.findIndex((x) => x.id === id)
    if (i >= 0) mock.splice(i, 1)
  }
  return {}
}

async function req(method, path, body) {
  if (PREVIEW) return previewReq(method, path, body)
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await getToken()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(`サーバーエラー (${res.status})`)
  return res.json()
}

const toServer = (t) => ({
  text: t.text,
  parent_id: t.parentId ?? null,
  done: t.done,
  due_at: t.dueAt,
  reminders: t.dueAt ? t.reminders.map((r) => r.minutes) : [],
})
const fromServer = (s) => ({
  id: s.id,
  text: s.text,
  parentId: s.parent_id ?? null,
  done: s.done,
  dueAt: s.due_at,
  reminders: s.reminders.map((m) => ({ id: `${s.id}-${m}`, minutes: m })),
})

export const listTodos = async () => (await req('GET', '/todos')).map(fromServer)
export const saveTodo = async (t) => fromServer(await req('PUT', `/todos/${t.id}`, toServer(t)))
export const todoAction = async (id, action) => fromServer(await req('POST', `/todos/${id}/action`, { action }))
export const removeTodo =(id) => req('DELETE', `/todos/${id}`)
export const importTodos = (todos) => req('POST', '/todos/import', { todos: todos.map((t) => ({ id: t.id, ...toServer(t) })) })
export const putDevice = (subscription) => req('PUT', '/devices', { subscription })
export const deleteDevice = (endpoint) => req('DELETE', `/devices?endpoint=${encodeURIComponent(endpoint)}`)

// --- 割り勘 ---
const eventFromServer = (e) => ({
  id: e.id,
  name: e.name,
  inviteCode: e.invite_code,
  isOwner: e.is_owner,
  members: e.members.map((m) => ({ id: m.id, name: m.name, isMe: m.is_me, guest: m.guest })),
  expenses: e.expenses.map((x) => ({
    id: x.id, title: x.title, amount: x.amount, payerId: x.payer_id, participantIds: x.participant_ids, paidOn: x.paid_on,
  })),
  settleOn: e.settle_on ?? null,
  settleDay: e.settle_day ?? null,
  payments: (e.payments || []).map((p) => ({ id: p.id, fromId: p.from_id, toId: p.to_id, amount: p.amount, paidAt: p.paid_at })),
  recurring: (e.recurring || []).map((r) => ({
    id: r.id, title: r.title, amount: r.amount, payerId: r.payer_id, participantIds: r.participant_ids, day: r.day, nextOn: r.next_on,
  })),
})
export const listEvents = async () => (await req('GET', '/events')).map(eventFromServer)
export const saveEvent = async (id, name) => eventFromServer(await req('PUT', `/events/${id}`, { name }))
export const removeEvent = (id) => req('DELETE', `/events/${id}`)
export const eventInvite = (code) => req('GET', `/events/invite/${encodeURIComponent(code)}`)
export const joinEvent = async (code) => eventFromServer(await req('POST', '/events/join', { code }))
export const addGuest = async (id, name) => eventFromServer(await req('POST', `/events/${id}/members`, { name }))
export const removeMember = async (id, memberId) => eventFromServer(await req('DELETE', `/events/${id}/members/${memberId}`))
export const saveExpense = async (id, x) => eventFromServer(await req('PUT', `/events/${id}/expenses/${x.id}`, {
  title: x.title, amount: x.amount, payer_id: x.payerId, participant_ids: x.participantIds, paid_on: x.paidOn,
}))
export const saveRecurring = async (id, r) => eventFromServer(await req('PUT', `/events/${id}/recurring/${r.id}`, {
  title: r.title, amount: r.amount, payer_id: r.payerId, participant_ids: r.participantIds, day: r.day,
}))
export const removeRecurring = async (id, rid) => eventFromServer(await req('DELETE', `/events/${id}/recurring/${rid}`))
export const savePayment = async (id, p) => eventFromServer(await req('PUT', `/events/${id}/payments/${p.id}`, { from_id: p.fromId, to_id: p.toId, amount: p.amount }))
export const removePayment = async (id, pid) => eventFromServer(await req('DELETE', `/events/${id}/payments/${pid}`))
export const saveSettleDate = async (id, v) => eventFromServer(await req('PUT', `/events/${id}/settlement-date`, v))
export const remindEvent = (id) => req('POST', `/events/${id}/remind`)
export const removeExpense = async (id, expenseId) => eventFromServer(await req('DELETE', `/events/${id}/expenses/${expenseId}`))
