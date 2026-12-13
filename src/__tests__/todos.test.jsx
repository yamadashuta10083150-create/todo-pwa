import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../api.js', () => ({
  listTodos: vi.fn(), saveTodo: vi.fn(), removeTodo: vi.fn(), todoAction: vi.fn(),
  importTodos: vi.fn(), putDevice: vi.fn(), deleteDevice: vi.fn(),
}))
vi.mock('../firebase.js', () => ({ firebaseReady: true, watchAuth: vi.fn(), login: vi.fn(), logout: vi.fn() }))
vi.mock('../push.js', () => ({
  pushSupported: () => false, ensureSubscription: vi.fn(), currentSubscription: vi.fn(async () => null),
}))

import * as api from '../api.js'
import { Todos } from '../App.jsx'

const todo = (id, text, done = false) => ({ id, text, done, dueAt: null, reminders: [] })
const user = { uid: 'u1', displayName: 'Alice' }

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><Todos user={user} /></QueryClientProvider>)
  return qc
}

describe('Todos (TanStack Query)', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('サーバーの一覧を表示する', async () => {
    api.listTodos.mockResolvedValue([todo('a', '牛乳'), todo('b', 'パン', true)])
    setup()
    expect(await screen.findByText('牛乳')).toBeInTheDocument()
    expect(screen.getByText('パン')).toBeInTheDocument()
    expect(screen.getByText('残り 1 件')).toBeInTheDocument()
  })

  it('完了の切り替えは即時に反映され、保存後にサーバーの状態で確定する', async () => {
    api.listTodos.mockResolvedValueOnce([todo('a', '牛乳')]).mockResolvedValue([todo('a', '牛乳', true)])
    let resolveSave
    api.saveTodo.mockImplementation(() => new Promise((r) => { resolveSave = r }))
    setup()
    await screen.findByText('牛乳')
    await userEvent.click(screen.getByRole('checkbox', { name: '完了' }))

    expect(screen.getByRole('checkbox')).toBeChecked() // 保存の完了を待たず反映(楽観的更新)
    expect(screen.getByText('残り 0 件')).toBeInTheDocument()
    expect(api.saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', done: true }))

    resolveSave(todo('a', '牛乳', true))
    await waitFor(() => expect(api.listTodos).toHaveBeenCalledTimes(2)) // 最後の1件が終わったら再取得
  })

  it('削除に失敗したら元に戻してエラーを出す', async () => {
    api.listTodos.mockResolvedValue([todo('a', '牛乳')])
    api.removeTodo.mockRejectedValue(new Error('サーバーエラー (500)'))
    setup()
    await screen.findByText('牛乳')
    await userEvent.click(screen.getByRole('button', { name: '削除' }))

    expect(await screen.findByText('サーバーエラー (500)')).toBeInTheDocument()
    expect(screen.getByText('牛乳')).toBeInTheDocument() // 巻き戻し
  })

  it('完了済みを一括削除する', async () => {
    api.listTodos.mockResolvedValueOnce([todo('a', '牛乳'), todo('b', 'パン', true), todo('c', '卵', true)]).mockResolvedValue([todo('a', '牛乳')])
    api.removeTodo.mockResolvedValue({ ok: true })
    setup()
    await screen.findByText('パン')
    await userEvent.click(screen.getByRole('button', { name: '完了を削除' }))

    expect(screen.queryByText('パン')).not.toBeInTheDocument()
    await waitFor(() => expect(api.removeTodo).toHaveBeenCalledTimes(2))
    expect(screen.getByText('牛乳')).toBeInTheDocument()
  })

  it('端末内の旧データは初回にサーバーへ取り込む', async () => {
    localStorage.setItem('todos-v1', JSON.stringify([{ id: 'old', text: '旧', done: false, remindAt: null }]))
    api.importTodos.mockResolvedValue({ imported: 1 })
    api.listTodos.mockResolvedValue([todo('old', '旧')])
    setup()
    expect(await screen.findByText('旧')).toBeInTheDocument()
    expect(api.importTodos).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('todos-v1')).toBeNull()
    expect(localStorage.getItem('todos-v1-imported')).not.toBeNull()
  })
})
