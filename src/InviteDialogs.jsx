import { useEffect, useRef, useState } from 'react'
import { Camera, Copy, ImageUp, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sheetClass } from '@/lib/sheet'
import { inviteUrl, parseInvite } from './invite.js'

// 招待する側: QRコードを見せる / リンクを送る
export function InviteDialog({ event, onClose }) {
  const url = inviteUrl(event.inviteCode)
  const [qr, setQr] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let alive = true
    import('qrcode').then((m) => m.default.toDataURL(url, { width: 480, margin: 2 })).then((d) => alive && setQr(d)).catch(() => {})
    return () => { alive = false }
  }, [url])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setMsg('招待リンクをコピーしました') } catch { setMsg('コピーできませんでした') }
  }
  const share = async () => {
    try {
      await navigator.share({
        title: event.name,
        text: `「${event.name}」の割り勘に参加してください。ワリマを使っている方は、リンクをコピーして「割り勘」→「招待リンクで参加」に貼り付けてください。`,
        url,
      })
    } catch (e) { if (e?.name !== 'AbortError') copy() }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>「{event.name}」に招待</DialogTitle>
          <DialogDescription>相手のワリマの「割り勘」→「招待リンクで参加」で、このQRを読み取ってもらいます</DialogDescription>
        </DialogHeader>
        {qr ? <img src={qr} alt="招待用QRコード" className="mx-auto size-60 rounded-lg border" /> : <div className="mx-auto size-60" />}
        <div className="grid gap-2">
          {navigator.share && <Button onClick={share}><Share2 />リンクを送る</Button>}
          <Button variant="secondary" onClick={copy}><Copy />リンクをコピー</Button>
        </div>
        {msg && <p className="text-center text-sm text-success">{msg}</p>}
        <Button variant="ghost" onClick={onClose}>閉じる</Button>
      </DialogContent>
    </Dialog>
  )
}

// 画像データからQRを読む。招待コードが入っていれば返す
async function decode(source, width, height, canvas) {
  const { default: jsQR } = await import('jsqr')
  const scale = Math.min(1, 800 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return parseInvite(jsQR(img.data, img.width, img.height)?.data)
}

function QrScanner({ onCode, onError }) {
  const videoRef = useRef(null)
  const cb = useRef({ onCode, onError })
  cb.current = { onCode, onError }

  useEffect(() => {
    let stream, timer, stopped = false
    const stop = () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
    const canvas = document.createElement('canvas')
    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      if (stopped) return stop() // 許可を待つ間に閉じられた
      const video = videoRef.current
      video.srcObject = stream
      await video.play()
      const tick = async () => {
        if (stopped) return
        const code = video.videoWidth ? await decode(video, video.videoWidth, video.videoHeight, canvas) : null
        if (stopped) return
        if (code) { stop(); cb.current.onCode(code) } else timer = setTimeout(tick, 200)
      }
      await tick()
    }
    start().catch((e) => { if (!stopped) cb.current.onError(e) })
    return stop
  }, [])

  return <video ref={videoRef} playsInline muted className="aspect-square w-full rounded-lg bg-black object-cover" />
}

// 参加する側: リンクを貼り付ける / QRを読み取る
export function JoinByInviteDialog({ onCode, onClose }) {
  const [text, setText] = useState('')
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    const code = parseInvite(text)
    if (code) onCode(code)
    else setError('招待リンクが見つかりません。コピーした内容を確認してください')
  }
  const fromImage = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const bmp = await createImageBitmap(file)
      const code = await decode(bmp, bmp.width, bmp.height, document.createElement('canvas'))
      if (code) onCode(code)
      else setError('画像から招待用のQRコードを読み取れませんでした')
    } catch { setError('画像を読み込めませんでした') }
  }
  const cameraFailed = () => { setScanning(false); setError('カメラを使えませんでした。カメラの許可を確認するか、画像から読み取ってください') }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={sheetClass} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>招待リンクで参加</DialogTitle>
          <DialogDescription>送られたリンクを貼り付けるか、相手のQRコードを読み取ります</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex gap-2">
          <Input value={text} onChange={(e) => { setText(e.target.value); setError('') }} placeholder="招待リンクを貼り付け" aria-label="招待リンク" />
          <Button type="submit" disabled={!text.trim()}>参加</Button>
        </form>
        {scanning ? (
          <>
            <QrScanner onCode={onCode} onError={cameraFailed} />
            <Button variant="secondary" onClick={() => setScanning(false)}>読み取りをやめる</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => { setError(''); setScanning(true) }}><Camera />QRコードを読み取る</Button>
        )}
        <label className="flex cursor-pointer items-center justify-center gap-2 text-sm text-primary">
          <ImageUp className="size-4" />画像のQRコードから読み取る
          <input type="file" accept="image/*" className="sr-only" onChange={fromImage} />
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button variant="ghost" onClick={onClose}>閉じる</Button>
      </DialogContent>
    </Dialog>
  )
}
