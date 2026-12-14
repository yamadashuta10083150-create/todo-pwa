import { initializeApp } from 'firebase/app'
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, onAuthStateChanged,
} from 'firebase/auth'

const env = import.meta.env
const cfg = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}

export const firebaseReady = !!(cfg.apiKey && cfg.projectId)
const auth = firebaseReady ? getAuth(initializeApp(cfg)) : null

export const watchAuth = (cb) => (auth ? onAuthStateChanged(auth, cb) : (cb(null), () => {}))

// 戻り値: true=ログインが進んでいる(画面遷移を待つ) / false=ユーザーが閉じた
export async function login() {
  const provider = new GoogleAuthProvider()
  try {
    await signInWithPopup(auth, provider)
  } catch (e) {
    // ポップアップが使えない環境(一部のPWA/モバイル)ではリダイレクト方式に切り替える
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
    } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      throw e
    }
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return false
  }
  return true
}

export const logout = () => signOut(auth)

export async function getToken() {
  const u = auth?.currentUser
  if (!u) throw new Error('ログインしていません')
  return u.getIdToken()
}
