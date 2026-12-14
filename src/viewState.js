import { useEffect, useState } from 'react'

// 「今どの画面を開いているか」を覚えておき、再読み込みしても同じ画面に戻る。
// sessionStorage なので、アプリを閉じれば忘れる。ログアウト時にも消す。
const PREFIX = 'view:'
const read = (key, initial) => {
  try { return JSON.parse(sessionStorage.getItem(PREFIX + key)) ?? initial } catch { return initial }
}

export function useViewState(key, initial = null) {
  const [value, setValue] = useState(() => read(key, initial))
  useEffect(() => {
    if (value === null || value === false) sessionStorage.removeItem(PREFIX + key)
    else sessionStorage.setItem(PREFIX + key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue]
}

// スクロール位置の復元。データが届いて画面が十分な高さになるのを待ってから戻す
export function useScrollRestore() {
  useEffect(() => {
    const target = read('scroll', 0)
    let frame = 0
    const until = Date.now() + 5000
    const cancel = () => cancelAnimationFrame(frame)
    const tryScroll = () => {
      if (document.documentElement.scrollHeight - window.innerHeight >= target) window.scrollTo(0, target)
      else if (Date.now() < until) frame = requestAnimationFrame(tryScroll)
    }
    if (target > 0) {
      frame = requestAnimationFrame(tryScroll)
      // 待っている間に利用者が操作したら、勝手に動かさない
      window.addEventListener('touchstart', cancel, { once: true, passive: true })
      window.addEventListener('wheel', cancel, { once: true, passive: true })
    }
    const save = () => sessionStorage.setItem(PREFIX + 'scroll', String(Math.round(window.scrollY)))
    window.addEventListener('pagehide', save)
    return () => {
      cancel()
      window.removeEventListener('pagehide', save)
      window.removeEventListener('touchstart', cancel)
      window.removeEventListener('wheel', cancel)
    }
  }, [])
}
