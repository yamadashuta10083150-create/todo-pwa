import { describe, it, expect } from 'vitest'
import { sharesOf, balances, settle, total } from '../warikan.js'

const ev = (members, expenses) => ({
  members: members.map((id) => ({ id })),
  expenses: expenses.map(([amount, payerId, participantIds]) => ({ amount, payerId, participantIds })),
})

describe('割り勘の計算', () => {
  it('均等に割り、端数はIDの小さい人から1円ずつ負担する', () => {
    expect(sharesOf({ amount: 1000, participantIds: [3, 1, 2] })).toEqual({ 1: 334, 2: 333, 3: 333 })
    expect(sharesOf({ amount: 900, participantIds: [1, 2, 3] })).toEqual({ 1: 300, 2: 300, 3: 300 })
  })

  it('収支の合計は常に0になる', () => {
    const e = ev([1, 2, 3], [[1000, 1, [1, 2, 3]], [333, 2, [2, 3]], [7, 3, [1]]])
    const sum = Object.values(balances(e)).reduce((a, b) => a + b, 0)
    expect(sum).toBe(0)
  })

  it('1人が立て替えた場合の精算', () => {
    const e = ev([1, 2, 3], [[9000, 1, [1, 2, 3]]])
    expect(balances(e)).toEqual({ 1: 6000, 2: -3000, 3: -3000 })
    expect(settle(balances(e))).toEqual([{ from: 2, to: 1, amount: 3000 }, { from: 3, to: 1, amount: 3000 }])
  })

  it('立て替えが複数でも、精算後に全員の収支が0になる', () => {
    const e = ev([1, 2, 3, 4], [[8000, 1, [1, 2, 3, 4]], [3000, 2, [2, 3]], [1200, 3, [1, 3, 4]], [500, 4, [4]]])
    const bal = balances(e)
    const after = { ...bal }
    for (const t of settle(bal)) { after[t.from] += t.amount; after[t.to] -= t.amount }
    expect(Object.values(after).every((v) => v === 0)).toBe(true)
    expect(settle(bal).length).toBeLessThanOrEqual(3) // 4人なら最大3回
  })

  it('一部の人だけが負担する支出と、精算不要のケース', () => {
    const e = ev([1, 2, 3], [[1000, 1, [1, 2]]])
    expect(settle(balances(e))).toEqual([{ from: 2, to: 1, amount: 500 }])
    expect(settle(balances(ev([1, 2], [[500, 1, [1, 2]], [500, 2, [1, 2]]])))).toEqual([])
    expect(total(e)).toBe(1000)
  })
})

describe('支払い済みの反映', () => {
  it('支払った分だけ残高が減る', () => {
    const e = ev([1, 2], [[1000, 1, [1, 2]]])
    e.payments = [{ fromId: 2, toId: 1, amount: 200 }]
    expect(settle(balances(e))).toEqual([{ from: 2, to: 1, amount: 300 }])
  })
})
