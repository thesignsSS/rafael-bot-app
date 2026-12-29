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
