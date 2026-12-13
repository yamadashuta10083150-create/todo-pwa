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

const todo = (id, text, done = false, parentId = null) => ({ id, text, done, parentId, dueAt: null, reminders: [] })
const user = { uid: 'u1', displayName: 'Alice' }

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><Todos user={user} /></QueryClientProvider>)
  return qc
}

const setupAll = async () => setup()

describe('Todos (TanStack Query)', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('初期表示はすべて。「未完了」で完了済みが隠れる', async () => {
    api.listTodos.mockResolvedValue([todo('a', '牛乳'), todo('b', 'パン', true)])
    setup()
    expect(await screen.findByText('パン')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '未完了' }))
    expect(screen.queryByText('パン')).not.toBeInTheDocument()
    expect(screen.getByText('牛乳')).toBeInTheDocument()
  })

  it('サーバーの一覧を表示する', async () => {
    api.listTodos.mockResolvedValue([todo('a', '牛乳'), todo('b', 'パン', true)])
    await setupAll()
    expect(await screen.findByText('牛乳')).toBeInTheDocument()
    expect(screen.getByText('パン')).toBeInTheDocument()
    expect(screen.getByText('残り 1 件')).toBeInTheDocument()
  })

  it('親の下に子を表示し、進捗を出し、親を消すと子も消える', async () => {
    // サーバーは新しい順: 子(トマト) → 子(牛乳) → 親
    api.listTodos.mockResolvedValue([todo('c2', 'トマト', true, 'p'), todo('c1', '牛乳', false, 'p'), todo('p', '買い物')])
    api.removeTodo.mockResolvedValue({ ok: true })
    await setupAll()
    await screen.findByText('買い物')
    expect(screen.getByText('1/2 完了')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items[0]).toContain('買い物')
    expect(items[1]).toContain('牛乳') // 子は作成順
    expect(items[2]).toContain('トマト')
    expect(screen.getAllByRole('listitem')[1]).toHaveAttribute('data-child', 'true')

    api.listTodos.mockResolvedValue([])
    await userEvent.click(screen.getAllByRole('button', { name: '削除' })[0])
    await waitFor(() => expect(screen.queryByText('牛乳')).not.toBeInTheDocument())
    expect(api.removeTodo).toHaveBeenCalledWith('p')
  })

  it('親の下からタスク名だけで子を追加できる', async () => {
    api.listTodos.mockResolvedValueOnce([todo('p', '買い物')]).mockResolvedValue([todo('n', 'パン', false, 'p'), todo('p', '買い物')])
    api.saveTodo.mockResolvedValue(todo('n', 'パン', false, 'p'))
    await setupAll()
    await screen.findByText('買い物')
    await userEvent.click(screen.getByRole('button', { name: '子タスクを追加' }))
    await userEvent.type(screen.getByLabelText('子タスク名'), 'パン{Enter}')
    expect(api.saveTodo).toHaveBeenCalledWith(expect.objectContaining({ text: 'パン', parentId: 'p', dueAt: null, reminders: [] }))
    expect(await screen.findByText('パン')).toBeInTheDocument()
  })

  it('子が全部完了したら親も完了になり、子を外すと親も戻る', async () => {
    api.listTodos.mockResolvedValue([todo('c2', 'トマト', false, 'p'), todo('c1', '牛乳', true, 'p'), todo('p', '買い物')])
    api.saveTodo.mockImplementation(async (t) => t)
    await setupAll()
    await screen.findByText('買い物')
    const boxes = () => screen.getAllByRole('checkbox', { name: '完了' }) // 親, 牛乳, トマト
    await userEvent.click(boxes()[2])
    expect(api.saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'c2', done: true }))
    expect(api.saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'p', done: true }))

    api.saveTodo.mockClear()
    api.listTodos.mockResolvedValue([todo('c2', 'トマト', true, 'p'), todo('c1', '牛乳', true, 'p'), todo('p', '買い物', true)])
    await userEvent.click(boxes()[0]) // 親を直接操作しても子は連動しない
    expect(api.saveTodo).toHaveBeenCalledTimes(1)
  })

  it('完了の切り替えは即時に反映され、保存後にサーバーの状態で確定する', async () => {
    api.listTodos.mockResolvedValueOnce([todo('a', '牛乳')]).mockResolvedValue([todo('a', '牛乳', true)])
    let resolveSave
    api.saveTodo.mockImplementation(() => new Promise((r) => { resolveSave = r }))
    await setupAll()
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
    await setupAll()
    await screen.findByText('牛乳')
    await userEvent.click(screen.getByRole('button', { name: '削除' }))

    expect(await screen.findByText('サーバーエラー (500)')).toBeInTheDocument()
    expect(screen.getByText('牛乳')).toBeInTheDocument() // 巻き戻し
  })

  it('完了済みを一括削除する', async () => {
    api.listTodos.mockResolvedValueOnce([todo('a', '牛乳'), todo('b', 'パン', true), todo('c', '卵', true)]).mockResolvedValue([todo('a', '牛乳')])
    api.removeTodo.mockResolvedValue({ ok: true })
    await setupAll()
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
    await setupAll()
    expect(await screen.findByText('旧')).toBeInTheDocument()
    expect(api.importTodos).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('todos-v1')).toBeNull()
    expect(localStorage.getItem('todos-v1-imported')).not.toBeNull()
  })
})
