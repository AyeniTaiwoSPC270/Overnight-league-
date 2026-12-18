// Web push, browser side: ask permission, register this device, and hand its address to the database.
// The public key below is meant to be public (it only lets the server prove who is sending). The private half
// lives in the Supabase edge function's secrets and is never in this repository.
export const VAPID_PUBLIC_KEY = 'BHzZQdX7GlFSZuJhMNXURR5-OFYNg8RW-H_ZXv3wpMLy7yKc21tFEPTlZKRVm5GTKAJj9lZDnPFdLCdYCEyjIEY'

export const PUSH_KINDS = [
  ['slot', 'A slot starts', 'Which game you play when a new slot is up'],
  ['deadline', 'Deadline reminders', 'A nudge a day and a few hours before the deadline, only if you still owe a game'],
  ['challenge', 'Challenges', 'Someone challenges you, or accepts your challenge'],
  ['banter', 'Banter on your games', 'Someone comments on a match you play in'],
]

/** Can this browser do push at all? (An iPhone only can once the site is added to the home screen.) */
export const pushSupported = (env = globalThis) => Boolean(env.navigator && 'serviceWorker' in env.navigator && env.PushManager && env.Notification)

/** True on an iPhone or iPad in Safari with the site not installed: push is unavailable until it is added to the home screen. */
export function needsInstall(env = globalThis) {
  const ua = env.navigator?.userAgent || ''
  const ios = /iPad|iPhone|iPod/.test(ua) || (env.navigator?.platform === 'MacIntel' && env.navigator?.maxTouchPoints > 1)
  const standalone = env.navigator?.standalone === true || env.matchMedia?.('(display-mode: standalone)').matches
  return Boolean(ios && !standalone)
}

/** The key as the bytes the browser wants. */
export function keyBytes(b64url) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** A browser subscription as the three strings the database stores. */
export function subscriptionFields(sub) {
  const j = typeof sub.toJSON === 'function' ? sub.toJSON() : sub
  const keys = j.keys || { p256dh: toB64url(sub.getKey('p256dh')), auth: toB64url(sub.getKey('auth')) }
  return { endpoint: j.endpoint, p256dh: keys.p256dh, auth: keys.auth }
}

export async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/** Asks permission (if not already given) and registers this device with the browser's push service. */
export async function subscribeDevice() {
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your browser settings, then try again.')
  const reg = await navigator.serviceWorker.ready
  return (await reg.pushManager.getSubscription()) || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) })
}

export async function showTest() {
  const reg = await navigator.serviceWorker.ready
  await reg.showNotification('Overnight League', { body: 'Notifications work on this device.', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: '/' }, tag: 'test' })
}
