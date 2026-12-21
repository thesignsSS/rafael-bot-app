import { supabase } from './supabase'

/**
 * Segurança (fase B): toda chamada ao servidor da Effectus leva o token da
 * sessão do Supabase no cabeçalho `x-user-token`. O servidor confere o token e
 * descobre sozinho quem está logado, em vez de acreditar no `userId` do pedido.
 *
 * Fica num ponto só (um "embrulho" do fetch) para valer em todas as telas,
 * inclusive as que ainda vão ser criadas.
 *
 * Fase C: o servidor recusa (401 "Sessão expirada") pedido do site sem token ou
 * com token vencido. Antes de desistir, o site renova a sessão uma vez e repete
 * o pedido; se ainda assim não der, sai da conta e volta para o login com o
 * aviso "Sessão expirada".
 */

export const USER_TOKEN_HEADER = 'x-user-token'

/** Origens (protocolo + domínio + porta) do servidor da Effectus. */
export function apiOrigins(urls: Array<string | undefined>, base = window.location.origin): string[] {
  const origins = new Set<string>()
  for (const url of urls) {
    if (!url) continue
    try {
      origins.add(new URL(url, base).origin)
    } catch {
      // URL mal configurada: ignora.
    }
  }
  return [...origins]
}

/** O pedido vai para o servidor da Effectus (e não para o Supabase, CEP etc.)? */
export function isApiRequest(url: string, origins: string[], base = window.location.origin): boolean {
  try {
    const parsed = new URL(url, base)
    return origins.includes(parsed.origin) && parsed.pathname.startsWith('/api/')
  } catch {
    return false
  }
}

/** Token da sessão atual (o Supabase renova sozinho quando vence). */
export async function currentAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? null
  } catch {
    return null
  }
}

/** Pede ao Supabase um token novo (quando o atual venceu ou sumiu). */
async function refreshedAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.refreshSession()
    return data.session?.access_token ?? null
  } catch {
    return null
  }
}

/** Marca lida pela tela de login para mostrar o aviso uma vez. */
export const SESSION_EXPIRED_MARK = 'effectus:sessao-expirada'

/** A resposta é o 401 de sessão expirada do servidor (e não outro 401)? */
export async function isSessionExpiredResponse(response: Response): Promise<boolean> {
  if (response.status !== 401) return false
  try {
    const body = (await response.clone().json()) as { error?: unknown }
    return typeof body?.error === 'string' && body.error.startsWith('Sessão expirada')
  } catch {
    return false
  }
}

let endingSession = false
/** Esta aba já teve sessão? Sem isso, quem nunca entrou não vê "Sessão expirada". */
let hadSession = false

/** Sai da conta: a rota protegida leva para o login, que mostra o aviso. */
async function endExpiredSession() {
  if (endingSession || !hadSession) return
  endingSession = true
  try {
    window.sessionStorage.setItem(SESSION_EXPIRED_MARK, '1')
  } catch {
    // sessionStorage indisponível: só não mostra o aviso.
  }
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } catch {
    // Mesmo sem conseguir avisar o Supabase, a sessão local é apagada.
  } finally {
    endingSession = false
    hadSession = false
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

let installed = false

/** Embrulha o fetch do navegador. Chamar uma vez, antes de renderizar o app. */
export function installApiAuth(
  urls: Array<string | undefined> = [
    import.meta.env.VITE_FORM_SUBMISSION_API_URL,
    import.meta.env.VITE_ASSISTANT_API_URL,
  ],
) {
  if (installed || typeof window === 'undefined') return
  installed = true

  const origins = apiOrigins(urls)
  if (!origins.length) return

  const originalFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isApiRequest(requestUrl(input), origins)) {
      return originalFetch(input, init)
    }

    const send = (token: string | null) => {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      if (token) headers.set(USER_TOKEN_HEADER, token)
      return originalFetch(input, { ...init, headers })
    }

    // Sem sessão no navegador (login vencido com a aba aberta): tenta renovar.
    const token = (await currentAccessToken()) ?? (await refreshedAccessToken())
    if (!token) {
      const response = await send(null)
      if (await isSessionExpiredResponse(response)) void endExpiredSession()
      return response
    }

    hadSession = true
    const response = await send(token)
    if (!(await isSessionExpiredResponse(response))) return response

    // O servidor disse que o token venceu: renova uma vez e repete o pedido.
    const renewed = await refreshedAccessToken()
    if (renewed && renewed !== token) {
      const retried = await send(renewed)
      if (!(await isSessionExpiredResponse(retried))) return retried
      void endExpiredSession()
      return retried
    }

    void endExpiredSession()
    return response
  }
}
