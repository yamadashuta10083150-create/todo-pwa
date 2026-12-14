import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../api.js', () => ({
  listEvents: vi.fn(), saveEvent: vi.fn(), removeEvent: vi.fn(), addGuest: vi.fn(), removeMember: vi.fn(),
  saveExpense: vi.fn(), removeExpense: vi.fn(), saveRecurring: vi.fn(), savePayment: vi.fn(), removePayment: vi.fn(), saveSettleDate: vi.fn(), remindEvent: vi.fn(), removeRecurring: vi.fn(), joinEvent: vi.fn(), eventInvite: vi.fn(),
}))

import * as api from '../api.js'
import Warikan from '../Warikan.jsx'

const event = (expenses = []) => ({
  id: 'e1', name: '箱根旅行', inviteCode: 'abc', isOwner: true,
  members: [{ id: 1, name: 'Alice', isMe: true, guest: false }, { id: 2, name: 'Bob', isMe: false, guest: false }],
  expenses, recurring: [], payments: [], settleOn: null, settleDay: null,
})
const dinner = { id: 'x1', title: '夕食', amount: 3000, payerId: 1, participantIds: [1, 2], paidOn: '2026-12-13' }

function setup(props = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><Warikan user={{ uid: 'u1' }} {...props} /></QueryClientProvider>)
}

describe('Warikan', () => {
  beforeEach(() => vi.clearAllMocks())

  it('イベント一覧 → 詳細で、合計と「誰が誰にいくら」を表示する', async () => {
    api.listEvents.mockResolvedValue([event([dinner])])
    setup()
    await userEvent.click(await screen.findByRole('button', { name: /箱根旅行/ }))
    expect(screen.getAllByText('¥3,000').length).toBeGreaterThan(0)
    // Bob が Alice(あなた) に 1,500円
    const row = screen.getAllByRole('listitem').find((li) => li.textContent.includes('あなた'))
    expect(row).toHaveTextContent('Bob')
    expect(row).toHaveTextContent('あなた')
    expect(row).toHaveTextContent('¥1,500')
  })

  it('支出を追加すると、払った人と負担する人を送る', async () => {
    api.listEvents.mockResolvedValue([event()])
    api.saveExpense.mockResolvedValue(event([dinner]))
    setup({ openId: 'e1', onOpened: () => {} })
    await userEvent.click(await screen.findByRole('button', { name: '支出を追加' }))
    await userEvent.type(screen.getByLabelText('内容'), '夕食')
    await userEvent.type(screen.getByLabelText('金額（円）'), '3000')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.saveExpense).toHaveBeenCalled())
    expect(api.saveExpense).toHaveBeenCalledWith('e1', expect.objectContaining({ title: '夕食', amount: 3000, payerId: 1, participantIds: [1, 2] }))
  })

  it('定期支出を毎月25日で登録できる', async () => {
    api.listEvents.mockResolvedValue([event()])
    api.saveRecurring.mockResolvedValue({ ...event(), recurring: [{ id: 'r1', title: 'Netflix', amount: 1200, payerId: 1, participantIds: [1, 2], day: 25, nextOn: '2026-12-25' }] })
    setup({ openId: 'e1', onOpened: () => {} })
    await screen.findByText('定期支出（毎月自動で追加）')
    await userEvent.click(screen.getAllByRole('button', { name: '追加' })[0])
    await userEvent.type(screen.getByLabelText('内容'), 'Netflix')
    await userEvent.type(screen.getByLabelText('金額（円）'), '1200')
    await userEvent.selectOptions(screen.getByLabelText('毎月の支払日'), '25')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.saveRecurring).toHaveBeenCalled())
    expect(api.saveRecurring).toHaveBeenCalledWith('e1', expect.objectContaining({ title: 'Netflix', amount: 1200, payerId: 1, day: 25 }))
    expect(await screen.findByText(/毎月25日/)).toBeInTheDocument()
  })
})

describe('招待リンクで参加', () => {
  beforeEach(() => vi.clearAllMocks())

  it('共有文ごと貼り付けても、招待コードを取り出して参加確認へ進む', async () => {
    api.listEvents.mockResolvedValue([])
    const onJoinCode = vi.fn()
    setup({ onJoinCode })
    await userEvent.click(await screen.findByRole('button', { name: '招待リンクで参加' }))
    await userEvent.type(screen.getByLabelText('招待リンク'), '参加してね https://example.com/todo-pwa/?join=abc123def456&openExternalBrowser=1')
    await userEvent.click(screen.getByRole('button', { name: '参加' }))
    expect(onJoinCode).toHaveBeenCalledWith('abc123def456')
  })

  it('招待コードが無い文字列はエラーにする', async () => {
    api.listEvents.mockResolvedValue([])
    const onJoinCode = vi.fn()
    setup({ onJoinCode })
    await userEvent.click(await screen.findByRole('button', { name: '招待リンクで参加' }))
    await userEvent.type(screen.getByLabelText('招待リンク'), 'こんにちは')
    await userEvent.click(screen.getByRole('button', { name: '参加' }))
    expect(screen.getByText(/招待リンクが見つかりません/)).toBeInTheDocument()
    expect(onJoinCode).not.toHaveBeenCalled()
  })
})

describe('精算', () => {
  beforeEach(() => vi.clearAllMocks())

  it('支払い済みにすると記録を送り、精算済みになる', async () => {
    vi.stubGlobal('confirm', () => true)
    api.listEvents.mockResolvedValue([event([dinner])])
    api.savePayment.mockResolvedValue({ ...event([dinner]), payments: [{ id: 'p1', fromId: 2, toId: 1, amount: 1500, paidAt: '2026-12-14T00:00:00Z' }] })
    setup({ openId: 'e1', onOpened: () => {} })
    await userEvent.click(await screen.findByRole('button', { name: '支払い済みにする' }))
    expect(api.savePayment).toHaveBeenCalledWith('e1', expect.objectContaining({ fromId: 2, toId: 1, amount: 1500 }))
    expect(await screen.findByText('すべて精算済みです')).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('精算日を毎月で保存する', async () => {
    api.listEvents.mockResolvedValue([event()])
    api.saveSettleDate.mockResolvedValue({ ...event(), settleOn: '2026-12-25', settleDay: 25 })
    setup({ openId: 'e1', onOpened: () => {} })
    await userEvent.click(await screen.findByRole('button', { name: /精算日/ }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(api.saveSettleDate).toHaveBeenCalledWith('e1', { type: 'monthly', day: 25 })
    expect(await screen.findByText(/毎月25日/)).toBeInTheDocument()
  })
})

describe('再読み込み', () => {
  beforeEach(() => vi.clearAllMocks())

  it('開いていたイベントに戻り、一覧へ戻れば忘れる', async () => {
    api.listEvents.mockResolvedValue([event()])
    setup()
    await userEvent.click(await screen.findByRole('button', { name: /箱根旅行/ }))
    cleanup()
    setup() // 画面を作り直す
    await userEvent.click(await screen.findByRole('button', { name: 'イベント一覧へ戻る' }))
    cleanup()
    setup()
    expect(await screen.findByRole('button', { name: /箱根旅行/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'イベント一覧へ戻る' })).not.toBeInTheDocument()
  })
})
