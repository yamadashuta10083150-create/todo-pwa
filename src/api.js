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

async function previewReq(method, path, body) {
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
