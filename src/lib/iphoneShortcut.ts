/** Atalho do iPhone ("Compartilhar → Enviar para Effectus"): lá um site não pode aparecer no Compartilhar. */

import { nameWithExtension } from './deviceFiles'

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

/**
 * Link do iCloud para instalar o atalho. Enquanto estiver vazio, o atalho está em
 * teste e os corretores não veem o convite para instalar.
 */
export const IPHONE_SHORTCUT_URL: string = ''

type InboxFile = { id: string; name: string; type: string; receivedAt: number; contentBase64: string }

async function call<T>(path: string, method = 'GET'): Promise<T> {
  if (!formSubmissionApiUrl || !formSubmissionApiKey) throw new Error('Endereço do servidor não configurado.')
  const response = await fetch(formSubmissionApiUrl.replace(/\/form-submissions\/?$/, `/atalho${path}`), {
    method,
    headers: { Authorization: `Bearer ${formSubmissionApiKey}` },
  })
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null
  if (!response.ok || !data?.ok) throw new Error(data?.error ?? 'Não foi possível falar com o servidor.')
  return data
}

/** Chave do corretor logado: só serve para o atalho entregar documentos para ele mesmo. */
export async function fetchShortcutKey(): Promise<string> {
  return (await call<{ key: string }>('/chave')).key
}

export function inboxToFile({ name, type, receivedAt, contentBase64 }: InboxFile): File {
  const bytes = Uint8Array.from(atob(contentBase64), (char) => char.charCodeAt(0))
  return new File([bytes], nameWithExtension(name, type), { type, lastModified: receivedAt })
}

/** Documentos que o atalho entregou, com os ids para confirmar que já estão neste celular. */
export async function fetchShortcutFiles(): Promise<{ ids: string[]; files: File[] }> {
  const { files } = await call<{ files: InboxFile[] }>('/documentos')
  return { ids: files.map((file) => file.id), files: files.map(inboxToFile) }
}

export async function confirmShortcutFiles(ids: string[]): Promise<void> {
  await call(`/documentos?ids=${ids.join(',')}`, 'DELETE')
}
