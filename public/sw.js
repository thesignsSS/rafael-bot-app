/*
 * Recebe os documentos do "Compartilhar → Effectus" do Android e guarda no próprio
 * celular até o corretor dizer para qual proposta vão. Não guarda páginas do site:
 * tudo o mais passa direto, então a versão nova do site aparece como sempre.
 * O formato guardado é o mesmo de src/lib/deviceFiles.ts.
 */
const CACHE = 'effectus-documentos'
const PREFIX = '/guardados/recebidos/'
// Compartilhou em duas vezes seguidas: junta. Depois disso é outro envio, talvez de outro cliente.
const SAME_SHARE_MS = 10 * 60 * 1000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

async function receive(request) {
  try {
    const form = await request.formData()
    const files = form.getAll('documentos').filter((item) => item instanceof File && item.size > 0)
    const cache = await caches.open(CACHE)
    const now = Date.now()

    for (const stored of await cache.keys()) {
      if (!new URL(stored.url).pathname.startsWith(PREFIX)) continue
      const response = await cache.match(stored)
      if (now - Number(response?.headers.get('x-guardado')) > SAME_SHARE_MS) await cache.delete(stored)
    }

    for (const [index, file] of files.entries()) {
      await cache.put(
        `${PREFIX}${now}-${index}`,
        new Response(file, {
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'x-nome': encodeURIComponent(file.name),
            'x-modificado': String(file.lastModified),
            'x-guardado': String(now),
          },
        }),
      )
    }
    return Response.redirect('/receber-documentos', 303)
  } catch {
    return Response.redirect('/receber-documentos?erro=1', 303)
  }
}

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  if (method === 'POST' && new URL(url).pathname === '/receber-documentos') {
    event.respondWith(receive(event.request))
  }
})

/* Avisos na tela do celular (src/lib/pushNotices.ts liga e desliga). */
self.addEventListener('push', (event) => {
  let notice = {}
  try {
    notice = event.data?.json() ?? {}
  } catch {
    // Sem conteúdo legível, mostra o aviso genérico: o navegador exige mostrar algum.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || 'Effectus', {
      body: notice.body || 'Você tem um aviso novo.',
      icon: '/icone-192.png',
      // Aviso novo da mesma proposta fica no lugar do anterior, e toca de novo.
      tag: notice.tag || 'effectus',
      renotify: true,
      data: { url: notice.url || '/propostas' },
    }),
  )
})

async function openNotice(path) {
  const url = new URL(path, self.location.origin)
  const target = url.origin === self.location.origin ? url.href : self.location.origin
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (open) {
    try {
      await open.focus()
      await open.navigate(target)
      return
    } catch {
      // Janela que não deixa trocar de página: abre outra.
    }
  }
  await self.clients.openWindow(target)
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openNotice(event.notification.data?.url || '/propostas'))
})
