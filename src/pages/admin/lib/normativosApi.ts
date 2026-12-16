/**
 * Normativos da Caixa (somente admin): base que o assistente consulta para
 * responder dúvidas de renda, documentos e ocupação, sempre com a referência.
 */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type Normativo = {
  id: string
  nome: string
  arquivo: string
  ativo: boolean
  trechos: number
  enviadoPorNome: string
  criadoEm: string
}

export type TrechoEncontrado = {
  id: string
  documento: string
  item: string
  titulo: string
  texto: string
  similaridade: number
  referencia: string
}

export const NORMATIVO_EXTENSIONS = '.docx,.dotx,.doc,.dot,.pdf,.txt'

function apiUrl(path: string) {
  if (!formSubmissionApiUrl) {
    throw new Error('URL de envio do formulário não configurada.')
  }

  return formSubmissionApiUrl.replace(/\/form-submissions\/?$/, path)
}

function headers(json = false): Record<string, string> {
  if (!formSubmissionApiKey) {
    throw new Error('Chave de API de envio do formulário não configurada.')
  }

  return {
    Authorization: `Bearer ${formSubmissionApiKey}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null

  if (!response.ok || !data || data.ok === false) {
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor dos normativos.')
  }

  return data
}

export async function listNormativos(userId: string) {
  const url = new URL(apiUrl('/normativos'))
  url.searchParams.set('userId', userId)
  return (await parse<{ items: Normativo[] }>(await fetch(url, { headers: headers() }))).items
}

export async function uploadNormativo(userId: string, nome: string, file: File) {
  const contentBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;base64,/, ''))
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
    reader.readAsDataURL(file)
  })
  const response = await fetch(apiUrl('/normativos'), {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ userId, nome, filename: file.name, contentBase64 }),
  })
  return (await parse<{ item: Normativo }>(response)).item
}

export async function deleteNormativo(userId: string, id: string) {
  await parse(
    await fetch(apiUrl(`/normativos/${id}/delete`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ userId }),
    }),
  )
}

export async function searchNormativos(userId: string, question: string) {
  const url = new URL(apiUrl('/normativos/busca'))
  url.searchParams.set('userId', userId)
  url.searchParams.set('q', question)
  return (await parse<{ items: TrechoEncontrado[] }>(await fetch(url, { headers: headers() }))).items
}

/** "Anexo II - FAQ.dot" → "Anexo II - FAQ" (nome sugerido; o admin pode trocar). */
export function suggestedName(filename: string) {
  return filename.replace(/\.[^.]+$/, '').replace(/\s+/g, ' ').trim()
}
