import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown) => void

/** Roda o public/sw.js de verdade, com o navegador de mentira. */
function loadWorker(windows: object[] = []) {
  const handlers: Record<string, Handler> = {}
  const showNotification = vi.fn(async () => undefined)
  const openWindow = vi.fn(async () => undefined)
  const self = {
    location: { origin: 'https://site.exemplo' },
    registration: { showNotification },
    clients: { matchAll: async () => windows, openWindow },
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler },
  }
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL, Response, File, caches: {} })
  const fire = async (name: string, event: object) => {
    let done: unknown
    handlers[name]({ ...event, waitUntil: (work: unknown) => { done = work } })
    await done
  }
  return { fire, showNotification, openWindow }
}

const click = (url: string) => ({ notification: { close: vi.fn(), data: { url } } })

describe('aviso na tela do celular', () => {
  it('mostra o título e o texto que o servidor mandou', async () => {
    const { fire, showNotification } = loadWorker()
    await fire('push', { data: { json: () => ({ title: 'PROP-1: Pendente', body: 'Toque para abrir a proposta.', url: '/propostas/p1', tag: 't' }) } })
    expect(showNotification).toHaveBeenCalledWith('PROP-1: Pendente', expect.objectContaining({ body: 'Toque para abrir a proposta.', tag: 't', data: { url: '/propostas/p1' } }))
  })

  it('conteúdo ilegível ainda mostra um aviso', async () => {
    const { fire, showNotification } = loadWorker()
    await fire('push', { data: { json: () => { throw new Error('x') } } })
    await fire('push', { data: null })
    expect(showNotification).toHaveBeenCalledTimes(2)
    expect(showNotification).toHaveBeenCalledWith('Effectus', expect.anything())
  })

  it('tocar abre a proposta: na janela aberta ou em uma nova', async () => {
    const closed = loadWorker()
    await closed.fire('notificationclick', click('/propostas/p1'))
    expect(closed.openWindow).toHaveBeenCalledWith('https://site.exemplo/propostas/p1')

    const window = { focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) }
    const open = loadWorker([window])
    await open.fire('notificationclick', click('/propostas/p1'))
    expect(window.navigate).toHaveBeenCalledWith('https://site.exemplo/propostas/p1')
    expect(open.openWindow).not.toHaveBeenCalled()
  })

  it('nunca abre outro site', async () => {
    const { fire, openWindow } = loadWorker()
    await fire('notificationclick', click('https://outro.exemplo/x'))
    expect(openWindow).toHaveBeenCalledWith('https://site.exemplo')
  })
})
