// __BUILD__ est remplacé à chaque construction : le téléphone voit alors une nouvelle version.
const CACHE_NAME = 'asknget-shell-myapgssj'
const SHELL = ['/manifest.webmanifest', '/icon-192.svg', '/icon-512.svg', '/icon-192.png', '/icon-512.png']

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME)
  await Promise.allSettled(SHELL.map(path => cache.add(path)))
  const response = await fetch('/index.html')
  if (!response.ok) return
  await cache.put('/', response.clone())
  const html = await response.text()
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(match => match[1])
  await Promise.allSettled(assets.map(async path => {
    const asset = await fetch(path)
    if (asset.ok) await cache.put(path, asset)
  }))
}

self.addEventListener('install', event => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('asknget-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/auth/') || url.pathname.startsWith('/rest/') || url.pathname.startsWith('/storage/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      // Sans passer par la mémoire du navigateur : sinon l'ancienne page reste affichée dix minutes après une mise en ligne.
      fetch(request.url, { cache: 'no-store' }).then(response => {
        if (!response.ok) return response
        return caches.open(CACHE_NAME).then(cache => cache.put('/', response.clone())).then(() => response)
      }).catch(async () => (await caches.match('/')) || new Response('ASKnGET est hors connexion. Ouvrez à nouveau cette page lorsque vous aurez accès à Internet.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })),
    )
    return
  }

  if (!url.pathname.startsWith('/assets/') && !SHELL.includes(url.pathname)) return
  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (!response.ok) return response
      return caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).then(() => response)
    })),
  )
})

// Alerte envoyée par le serveur (push-send) : affichée même quand ASKnGET est fermé.
self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() } }
  event.waitUntil(self.registration.showNotification(data.title || 'ASKnGET', {
    body: data.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: data.id ? `asknget-${data.id}` : undefined,
  }))
})

// Toucher une alerte ramène sur l'application (ou l'ouvre).
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(client => client.url.startsWith(self.location.origin))
    return open ? open.focus() : self.clients.openWindow('/#dashboard')
  }))
})
