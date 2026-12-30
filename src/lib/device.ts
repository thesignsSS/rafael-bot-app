import { useSyncExternalStore } from 'react'

/** Celular ou tablet: o dedo é o jeito principal de apontar. Notebook com tela de toque não entra. */
export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches

const smallTouchScreen = '(pointer: coarse) and (max-width: 1023px)'

/** Celular ou tablet em pé; acompanha quando a pessoa vira o aparelho. */
export function useIsSmallTouchScreen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(smallTouchScreen)
      media.addEventListener('change', listener)
      return () => media.removeEventListener('change', listener)
    },
    () => window.matchMedia(smallTouchScreen).matches,
  )
}

export const isAndroid = () => /android/i.test(navigator.userAgent)

/** O site já foi aberto pelo ícone instalado no celular. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches

type InstallPromptEvent = Event & { prompt: () => Promise<unknown> }

let installPrompt: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function setInstallPrompt(next: InstallPromptEvent | null) {
  installPrompt = next
  listeners.forEach((listener) => listener())
}

/** Só no celular: guarda o convite de instalar e liga o recebimento pelo "Compartilhar". */
export function setUpMobileApp() {
  if (!isTouchDevice()) return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    setInstallPrompt(event as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => setInstallPrompt(null))
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.error('Não foi possível ligar o recebimento de documentos:', error)
    })
  }
}

/** Função que abre o convite de instalar, ou null quando o navegador ainda não oferece. */
export function useInstallPrompt(): (() => void) | null {
  const event = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => installPrompt,
  )
  if (!event) return null
  return () => {
    // O navegador só deixa usar cada convite uma vez.
    setInstallPrompt(null)
    void event.prompt()
  }
}
