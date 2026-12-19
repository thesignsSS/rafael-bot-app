import { lazy, type ComponentType } from 'react'

const RELOAD_MARK = 'effectus:recarregou-tela'

/**
 * Tela baixada só quando é aberta. Se a versão do site mudou (deploy) e o
 * arquivo antigo da tela sumiu, recarrega a página uma vez para pegar a nova.
 */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(async () => {
    try {
      const page = await load()
      sessionStorage.removeItem(RELOAD_MARK)
      return page
    } catch (error) {
      if (!sessionStorage.getItem(RELOAD_MARK)) {
        sessionStorage.setItem(RELOAD_MARK, '1')
        window.location.reload()
        return new Promise<never>(() => undefined)
      }
      throw error
    }
  })
}
