import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import PullToRefresh from '../components/PullToRefresh.jsx'

const standalone = (matches) => vi.stubGlobal('matchMedia', () => ({ matches }))
const swipe = (dy, dx = 0) => {
  fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: 100 }] })
  fireEvent.touchMove(window, { touches: [{ clientX: 100 + dx, clientY: 100 + dy }] })
  fireEvent.touchEnd(window, { touches: [] })
}

describe('引っ張って更新', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('十分に下へ引いて離すと更新する', () => {
    standalone(true)
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh} />)
    swipe(200)
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('引きが足りない・横や上への操作では更新しない', () => {
    standalone(true)
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh} />)
    swipe(60); swipe(200, 300); swipe(-200)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('通常のブラウザでは何もしない', () => {
    standalone(false)
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh} />)
    swipe(200)
    expect(onRefresh).not.toHaveBeenCalled()
  })
})
