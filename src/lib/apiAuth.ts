import { supabase } from './supabase'

/**
 * Segurança (fase B): toda chamada ao servidor da Effectus leva o token da
 * sessão do Supabase no cabeçalho `x-user-token`. O servidor confere o token e
 * descobre sozinho quem está logado, em vez de acreditar no `userId` do pedido.
 *
 * Fica num ponto só (um "embrulho" do fetch) para valer em todas as telas,
 * inclusive as que ainda vão ser criadas.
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

    const token = await currentAccessToken()
    if (!token) {
      return originalFetch(input, init)
    }

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!headers.has(USER_TOKEN_HEADER)) {
      headers.set(USER_TOKEN_HEADER, token)
    }

    return originalFetch(input, { ...init, headers })
  }
}
