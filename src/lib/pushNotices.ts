import { isAndroid, isInstalled, isTouchDevice } from './device'

/**
 * Avisos na tela do celular. O aparelho dá um endereço (inscrição) e o servidor manda os
 * avisos para ele; quem mostra é o public/sw.js, mesmo com o site fechado.
 */

export type PushState =
  /** Computador, ou navegador sem esse recurso: não mostra nada. */
  | 'unsupported'
  /** No iPhone só funciona com o site na Tela de Início. */
  | 'needs-install'
  /** A pessoa recusou: só dá para liberar nos ajustes do celular. */
  | 'blocked'
  | 'off'
  | 'on'

const apiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const apiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

async function callPushApi(action: 'key' | 'subscribe' | 'unsubscribe', body?: object): Promise<{ publicKey?: string }> {
  if (!apiUrl || !apiKey) throw new Error('Servidor não configurado.')
  const response = await fetch(apiUrl.replace(/\/form-submissions\/?$/, `/push/${action}`), {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${apiKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = (await response.json().catch(() => null)) as { publicKey?: string; error?: string } | null
  if (!response.ok || !data) throw new Error(data?.error ?? 'Não consegui falar com o servidor. Tente de novo.')
  return data
}

const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** O service worker só é ligado no celular e na versão publicada; sem ele não há o que esperar. */
async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

export async function readPushState(): Promise<PushState> {
  if (!isTouchDevice()) return 'unsupported'
  if (!isSupported()) return !isAndroid() && !isInstalled() ? 'needs-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off'
}

function deviceOf(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  return { endpoint, p256dh: keys?.p256dh, auth: keys?.auth }
}

export function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

/** Chamar direto do toque: o iPhone só mostra o pedido de permissão assim. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  const { publicKey } = await callPushApi('key')
  if (!publicKey) throw new Error('Não consegui ativar os avisos agora. Tente de novo em instantes.')
  // Sem o registro, a espera do "ready" não terminaria nunca.
  if (!(await navigator.serviceWorker.getRegistration())) {
    throw new Error('Feche e abra o Effectus de novo e tente ativar outra vez.')
  }
  const registration = await navigator.serviceWorker.ready
  // Começa do zero: uma inscrição feita com outra chave não serve.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyToBytes(publicKey),
  })
  try {
    await callPushApi('subscribe', { ...deviceOf(subscription), confirm: true })
  } catch (error) {
    // Sem o servidor saber, a tela diria "ativado" e nunca chegaria aviso.
    await subscription.unsubscribe().catch(() => undefined)
    throw error
  }
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const subscription = await currentSubscription()
  if (subscription) {
    const { endpoint } = subscription
    await subscription.unsubscribe()
    // O aparelho já não recebe; se o servidor não souber agora, descobre no próximo envio.
    await callPushApi('unsubscribe', { endpoint }).catch(() => undefined)
  }
  return 'off'
}

/** Ao abrir o site: o aparelho passa a ser de quem está logado agora. */
export async function refreshPush(): Promise<void> {
  if ((await readPushState()) !== 'on') return
  const subscription = await currentSubscription()
  if (subscription) await callPushApi('subscribe', deviceOf(subscription))
}

/** Ao sair da conta. Sem internet não pode prender a pessoa: espera no máximo 3 segundos. */
export async function stopPushOnSignOut(): Promise<void> {
  if (!isTouchDevice() || !isSupported()) return
  await Promise.race([disablePush(), new Promise((resolve) => setTimeout(resolve, 3000))]).catch(() => undefined)
}
