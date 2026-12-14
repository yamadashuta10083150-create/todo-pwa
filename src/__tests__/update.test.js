import { describe, it, expect, vi, afterEach } from 'vitest'
import { watchForUpdate } from '../update.js'

function setup(controller) {
  const sw = new EventTarget()
  sw.controller = controller
  sw.ready = new Promise(() => {})
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  watchForUpdate()
  return { sw, reload, change: () => sw.dispatchEvent(new Event('controllerchange')) }
}

describe('PWAの自動更新', () => {
  afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; delete navigator.serviceWorker })

  it('新しい版に切り替わったら読み込み直す', () => {
    const t = setup({})
    t.change()
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('初回インストールでは読み込み直さない', () => {
    const t = setup(null)
    t.change()
    expect(t.reload).not.toHaveBeenCalled()
  })

  it('ダイアログを開いている間は読み込み直さない', () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    const t = setup({})
    t.change()
    expect(t.reload).not.toHaveBeenCalled()
  })
})
