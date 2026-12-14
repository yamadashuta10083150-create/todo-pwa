// openExternalBrowser=1: LINEで送ったリンクを、アプリ内ブラウザではなく Safari/Chrome で開かせる
export const inviteUrl = (code) => `${location.origin}${location.pathname}?join=${code}&openExternalBrowser=1`

// 貼り付けた文章やQRの中身から招待コードを取り出す(リンク単体・共有文ごと・コードだけ、のどれでも可)
export function parseInvite(text) {
  const s = String(text || '').trim()
  return s.match(/[?&]join=([A-Za-z0-9]{1,32})(?![A-Za-z0-9])/)?.[1] ?? (/^[A-Za-z0-9]{6,32}$/.test(s) ? s : null)
}
