// Lets the site install to a phone's home screen and open when the connection is bad.
// It only ever caches the site's own files. Results, tables and everything from the database always come
// from the network (Supabase is a different address, which this file never touches), so scores are never stale.
const CACHE = 'overnight-v1'
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
// The host answers a missing file with the home page. That must never be saved under a script's name.
const isPage = (r) => (r.headers.get('content-type') || '').includes('text/html')

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  // (A response can only be read once, so the copy for the cache is made before it is handed on.)
  // Pages: network first, so a new deploy shows straight away; the saved page is only the offline fallback.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); return r }).catch(() => caches.match('/')))
    return
  }
  // Built files and icons have a new name whenever they change, so the saved copy is always right. Audio and
  // video are big and only needed online: leave them alone.
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest|woff2?)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok && !isPage(r)) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) } return r })))
  }
})

// Push: the server sends {title, body, url, tag}. Show it, and open that page when it is tapped.
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data && e.data.text() } }
  // One notification per kind and page: banter on two matches shows as two, while news about the same match replaces the
  // older one. renotify buzzes again for the newer one instead of swapping it in silently.
  const tag = d.tag ? `${d.tag}:${d.url || '/'}` : undefined
  e.waitUntil(self.registration.showNotification(d.title || 'Overnight League', {
    body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag, renotify: Boolean(tag), data: { url: d.url || '/' },
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin)
  if (target.origin !== self.location.origin) return
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (new URL(w.url).origin === target.origin && 'focus' in w) return w.navigate(target.href).then(() => w.focus())
    return self.clients.openWindow(target.href)
  }))
})
