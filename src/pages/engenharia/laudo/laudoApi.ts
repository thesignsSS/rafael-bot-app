/**
 * Consulta de laudo no SIOPI (Engenharia → Consulta de laudo). O robô do
 * escritório faz a consulta; contrato no README do effectus-backend.
 */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type LaudoStatus = 'queued' | 'running' | 'completed' | 'not_found' | 'needs_review' | 'failed'

export type LaudoResult = {
  ordemServico: string | null
  situacaoLaudo: string | null
  dataPecaTecnica: string | null
  dataValidade: string | null
  prazoValidade: string | null
  valorAtribuido: string | null
  valorCompraVenda: string | null
  cidadeUf: string | null
}

export type LaudoComment = {
  id: string
  authorName: string
  authorRole: 'admin' | 'broker' | 'robot'
  message: string
  createdAt: string
}

export type LaudoAttachment = {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
  uploadedBy: string
  source: 'robot' | 'user'
  uploadedAt: string
}

export type LaudoConsultation = {
  id: string
  matricula: string
  cartorio: string
  uf: string | null
  municipio: string | null
  cartorioNome: string | null
  referencia: string | null
  status: LaudoStatus
  statusLabel: string
  resultMessage: string | null
  result: LaudoResult | null
  comments: LaudoComment[]
  attachments: LaudoAttachment[]
  attempts: number
  requestedByName: string | null
  finishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type SiopiStatus = {
  state: 'ready' | 'logged_out' | 'offline'
  message: string | null
  lastSeenAt: string | null
}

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
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor da consulta de laudo.')
  }

  return data
}

export async function listLaudoConsultations(userId: string) {
  const url = new URL(apiUrl('/laudo-consultations'))
  url.searchParams.set('userId', userId)
  // Corretor recebe só as consultas dele; admin recebe todas (isAdmin: mostra o filtro).
  return parse<{ items: LaudoConsultation[]; siopi: SiopiStatus; isAdmin?: boolean }>(await fetch(url, { headers: headers() }))
}

export async function createLaudoConsultation(
  userId: string,
  input: { matricula: string; cartorio: string; uf: string; municipio: string; cartorioNome: string },
) {
  const data = await parse<{ item: LaudoConsultation }>(
    await fetch(apiUrl('/laudo-consultations'), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ userId, ...input }),
    }),
  )
  return data.item
}

async function postAction(id: string, action: 'comments' | 'attachments' | 'retry', body: Record<string, unknown>) {
  const data = await parse<{ item: LaudoConsultation }>(
    await fetch(apiUrl(`/laudo-consultations/${id}/${action}`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify(body),
    }),
  )
  return data.item
}

export function addLaudoComment(userId: string, id: string, message: string) {
  return postAction(id, 'comments', { userId, message })
}

export function retryLaudoConsultation(userId: string, id: string) {
  return postAction(id, 'retry', { userId })
}

export async function addLaudoAttachment(userId: string, id: string, file: File) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;base64,/, ''))
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
    reader.readAsDataURL(file)
  })
  return postAction(id, 'attachments', {
    userId,
    filename: file.name,
    contentType: file.type || 'application/octet-stream',
    base64,
  })
}

/** Baixa o anexo e devolve um endereço local (blob:) para ver ou salvar. */
export async function fetchLaudoAttachmentUrl(userId: string, id: string, attachmentId: string) {
  const url = new URL(apiUrl(`/laudo-consultations/${id}/attachments/${attachmentId}`))
  url.searchParams.set('userId', userId)
  const response = await fetch(url, { headers: headers() })

  if (!response.ok) {
    throw new Error('Anexo não encontrado.')
  }

  return URL.createObjectURL(await response.blob())
}

export type SiopiCartorio = { codigo: string; nome: string }

export type CartorioLookup = {
  status: 'pending' | 'running' | 'done' | 'failed'
  cartorios: SiopiCartorio[]
  message: string | null
  siopi: SiopiStatus
}

/** Cartórios do município, da busca de cartório (lupa) do SIOPI. */
export async function fetchCartorios(userId: string, uf: string, municipio: string) {
  const url = new URL(apiUrl('/laudo-consultations/cartorios'))
  url.searchParams.set('userId', userId)
  url.searchParams.set('uf', uf)
  url.searchParams.set('municipio', municipio)
  return parse<CartorioLookup>(await fetch(url, { headers: headers() }))
}

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]

/** Municípios da UF (IBGE), em maiúsculas e sem acento, como o SIOPI pesquisa. */
export async function fetchMunicipios(uf: string): Promise<string[]> {
  const response = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`)

  if (!response.ok) {
    throw new Error('Não foi possível carregar os municípios.')
  }

  const data = (await response.json()) as Array<{ nome: string }>
  return data
    .map((item) =>
      item.nome
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase(),
    )
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
}
