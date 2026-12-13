export const MAX_REMINDERS = 5

export const PRESETS = [
  { minutes: 0, label: '期日ちょうど' },
  { minutes: 5, label: '5分前' },
  { minutes: 30, label: '30分前' },
  { minutes: 60, label: '1時間前' },
  { minutes: 1440, label: '1日前' },
  { minutes: 2880, label: '2日前' },
  { minutes: 10080, label: '1週間前' },
]

export const UNITS = [
  { key: 'min', label: '分', mult: 1 },
  { key: 'hour', label: '時間', mult: 60 },
  { key: 'day', label: '日', mult: 1440 },
]

export const offsetLabel = (minutes) => {
  const p = PRESETS.find((x) => x.minutes === minutes)
  if (p) return p.label
  if (minutes % 1440 === 0) return `${minutes / 1440}日前`
  if (minutes % 60 === 0) return `${minutes / 60}時間前`
  return `${minutes}分前`
}

export const fireTime = (todo, r) => new Date(new Date(todo.dueAt).getTime() - r.minutes * 60e3)

// 旧形式({days,hours}) → {minutes}
export const normalizeReminder = (r) =>
  r.minutes != null ? r : { id: r.id, minutes: ((r.days || 0) * 24 + (r.hours || 0)) * 60 }
