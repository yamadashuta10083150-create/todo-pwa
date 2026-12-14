// PWAの自動更新。新しい版のService Workerに切り替わったら画面を読み込み直す。
// ホーム画面のアプリは裏から復帰しても再読み込みされないので、表に出るたびに更新を確認する。
export function watchForUpdate() {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  let installed = !!sw.controller // 初回インストール時は読み込み直さない
  let pending = false

  // 入力の途中で消えないよう、ダイアログや入力欄を使っている間は、アプリが裏に回るまで待つ
  const busy = () => document.querySelector('[role="dialog"]') || document.activeElement?.matches('input, textarea, select')
  const apply = () => {
    if (pending && (document.visibilityState === 'hidden' || !busy())) { pending = false; location.reload() }
  }
  sw.addEventListener('controllerchange', () => {
    if (installed) { pending = true; apply() }
    installed = true
  })

  sw.ready.then((reg) => {
    const check = () => {
      apply()
      if (document.visibilityState === 'visible') reg.update().catch(() => {}) // オフラインなら次回
    }
    document.addEventListener('visibilitychange', check)
    setInterval(check, 60 * 60 * 1000)
    check()
  })
}
