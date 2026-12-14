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
  return parse<{ items: LaudoConsultation[]; siopi: SiopiStatus }>(await fetch(url, { headers: headers() }))
}

export async function createLaudoConsultation(
  userId: string,
  input: { matricula: string; cartorio: string; referencia: string },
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
