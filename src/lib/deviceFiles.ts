/**
 * Arquivos guardados no próprio celular, para não se perderem quando o corretor sai
 * para o WhatsApp e volta (o site recarrega):
 * - recebidos: chegaram pelo "Compartilhar" e ainda não têm proposta (gravados em public/sw.js);
 * - rascunho: já anexados na Nova Proposta que não foi enviada.
 */
const CACHE = 'effectus-documentos'
export const DEVICE_FILES_MAX_AGE_MS = 24 * 60 * 60 * 1000

export type DeviceFilesBucket = 'recebidos' | 'rascunho'

const prefix = (bucket: DeviceFilesBucket) => `/guardados/${bucket}/`
const pathOf = (request: Request) => new URL(request.url).pathname
const draftPath = (file: File) =>
  `${prefix('rascunho')}${encodeURIComponent(`${file.name}-${file.size}-${file.lastModified}`)}`

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

/** Alguns aplicativos compartilham sem a extensão no nome, e o sistema precisa dela. */
export function nameWithExtension(name: string, type: string): string {
  const extension = EXTENSIONS[type]
  const base = name.trim() || 'documento'
  return !extension || /\.(?=[a-z0-9]*[a-z])[a-z0-9]{2,5}$/i.test(base) ? base : `${base}.${extension}`
}

async function openCache(): Promise<Cache | null> {
  // Sem isso (navegador antigo ou janela anônima), só não guarda: anexar continua funcionando.
  return 'caches' in window ? caches.open(CACHE).catch(() => null) : null
}

export async function readDeviceFiles(bucket: DeviceFilesBucket): Promise<File[]> {
  const cache = await openCache()
  if (!cache) return []
  const files: File[] = []
  for (const request of await cache.keys()) {
    if (!pathOf(request).startsWith(prefix(bucket))) continue
    const response = await cache.match(request)
    if (!response) continue
    if (Date.now() - Number(response.headers.get('x-guardado')) > DEVICE_FILES_MAX_AGE_MS) {
      await cache.delete(request)
      continue
    }
    const type = response.headers.get('content-type') ?? ''
    files.push(
      new File([await response.blob()], nameWithExtension(decodeURIComponent(response.headers.get('x-nome') ?? ''), type), {
        type,
        lastModified: Number(response.headers.get('x-modificado')) || 0,
      }),
    )
  }
  return files
}

// Uma gravação de cada vez, na ordem em que foram pedidas.
let queue: Promise<unknown> = Promise.resolve()
function inOrder(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task)
  queue = run.catch(() => undefined)
  return run
}

export function clearDeviceFiles(bucket?: DeviceFilesBucket): Promise<void> {
  return inOrder(async () => {
    const cache = await openCache()
    if (!cache) return
    for (const request of await cache.keys()) {
      if (!bucket || pathOf(request).startsWith(prefix(bucket))) await cache.delete(request)
    }
  })
}

/** Deixa guardados exatamente estes arquivos no rascunho da Nova Proposta. */
export function saveDraftFiles(files: File[]): Promise<void> {
  return inOrder(async () => {
    const cache = await openCache()
    if (!cache) return
    const wanted = new Map(files.map((file) => [draftPath(file), file]))
    for (const request of await cache.keys()) {
      const path = pathOf(request)
      if (!path.startsWith(prefix('rascunho'))) continue
      if (wanted.has(path)) wanted.delete(path)
      else await cache.delete(request)
    }
    for (const [path, file] of wanted) {
      await cache.put(
        path,
        new Response(file, {
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'x-nome': encodeURIComponent(file.name),
            'x-modificado': String(file.lastModified),
            'x-guardado': String(Date.now()),
          },
        }),
      )
    }
  })
}
