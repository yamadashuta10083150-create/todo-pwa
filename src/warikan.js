// 割り勘の計算(円・均等割り)。サーバーは記録だけを持ち、集計は画面側で行う。

export const yen = (n) => `¥${Math.round(n).toLocaleString('ja-JP')}`

// 1件の支出の負担額 { memberId: 円 }。割り切れない端数は、IDの小さい人から1円ずつ多く負担する
export function sharesOf(expense) {
  const ids = [...expense.participantIds].sort((a, b) => a - b)
  const base = Math.floor(expense.amount / ids.length)
  const extra = expense.amount - base * ids.length
  return Object.fromEntries(ids.map((id, i) => [id, base + (i < extra ? 1 : 0)]))
}

// 各人の収支 { memberId: 円 }。プラス=受け取る側 / マイナス=払う側
export function balances(event) {
  const bal = Object.fromEntries(event.members.map((m) => [m.id, 0]))
  for (const x of event.expenses) {
    bal[x.payerId] += x.amount
    for (const [id, s] of Object.entries(sharesOf(x))) bal[id] -= s
  }
  // 支払い済みの分を差し引く
  for (const p of event.payments || []) {
    bal[p.fromId] += p.amount
    bal[p.toId] -= p.amount
  }
  return bal
}

// 精算: 払う人 → 受け取る人 の送金リスト。最大の債務者と最大の債権者から順に相殺し、送金回数を少なくする
export function settle(bal) {
  const debtors = [], creditors = []
  for (const [id, v] of Object.entries(bal)) {
    if (v < 0) debtors.push({ id: Number(id), v: -v })
    else if (v > 0) creditors.push({ id: Number(id), v })
  }
  const byDesc = (a, b) => b.v - a.v || a.id - b.id
  debtors.sort(byDesc); creditors.sort(byDesc)
  const out = []
  let i = 0, j = 0
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].v, creditors[j].v)
    out.push({ from: debtors[i].id, to: creditors[j].id, amount })
    debtors[i].v -= amount; creditors[j].v -= amount
    if (debtors[i].v === 0) i++
    if (creditors[j].v === 0) j++
    if (i < debtors.length && j < creditors.length) { debtors.sort(byDesc); creditors.sort(byDesc); i = 0; j = 0 }
  }
  return out
}

export const total = (event) => event.expenses.reduce((s, x) => s + x.amount, 0)
