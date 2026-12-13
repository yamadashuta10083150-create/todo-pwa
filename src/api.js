import { getToken } from './firebase.js'

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

async function req(method, path, body) {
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
  done: t.done,
  due_at: t.dueAt,
  reminders: t.dueAt ? t.reminders.map((r) => r.minutes) : [],
})
const fromServer = (s) => ({
  id: s.id,
  text: s.text,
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
