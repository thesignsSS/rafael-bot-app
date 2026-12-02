import type {
  Certidao,
  CertidoesListResponse,
  RequestCertidoesPayload,
  RequestCertidoesResponse,
} from '../types/certidao'
import {
  fetchCertidoesMock,
  downloadCertidaoMock,
  requestCertidoesMock,
} from './certidoesMock'

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

/**
 * Enquanto o endpoint `/api/certidoes` não existe no servidor do bot, a tela
 * usa dados simulados. Defina `VITE_CERTIDOES_MOCK=false` para chamar o backend.
 */
export const isCertidoesMockEnabled =
  import.meta.env.VITE_CERTIDOES_MOCK !== 'false'

export type CertidaoDownload = { blob: Blob; filename: string }

function getCertidoesApiUrl() {
  if (!formSubmissionApiUrl) {
    throw new Error('URL da API do bot não configurada.')
  }

  return formSubmissionApiUrl.replace(/\/form-submissions\/?$/, '/certidoes')
}

function getRequestHeaders(): Record<string, string> {
  if (!formSubmissionApiKey) {
    throw new Error('Chave de API do bot não configurada.')
  }

  return { Authorization: `Bearer ${formSubmissionApiKey}` }
}

function getErrorMessage(status: number, data?: { error?: string } | null) {
  if (data?.error?.trim()) return data.error
  if (status === 400) return 'Dados inválidos para consultar certidões.'
  if (status === 401) return 'Não autorizado. Verifique a chave de API configurada.'
  if (status === 402) return 'Sem créditos no fornecedor de certidões.'
  if (status === 403) return 'Sem permissão para consultar certidões.'
  if (status === 404) return 'Certidão não encontrada.'
  if (status === 429) return 'Muitas consultas seguidas. Aguarde um pouco e tente de novo.'
  if (status >= 500) return 'Falha no servidor. Tente novamente em instantes.'
  return 'Não foi possível consultar as certidões.'
}

async function parseApiResponse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null

  if (!response.ok || data === null) {
    throw new Error(getErrorMessage(response.status, data))
  }

  return data as T
}

export async function fetchCertidoes({
  brokerUserId,
  document,
  proposalId,
  page = 1,
  pageSize = 50,
}: {
  brokerUserId: string
  document?: string
  proposalId?: string
  page?: number
  pageSize?: number
}): Promise<CertidoesListResponse> {
  if (isCertidoesMockEnabled) {
    return fetchCertidoesMock({ document, proposalId, page, pageSize })
  }

  const url = new URL(getCertidoesApiUrl())
  url.searchParams.set('brokerUserId', brokerUserId)
  url.searchParams.set('page', String(page))
  url.searchParams.set('pageSize', String(pageSize))
  if (document) url.searchParams.set('document', document)
  if (proposalId) url.searchParams.set('proposalId', proposalId)

  const response = await fetch(url, { headers: getRequestHeaders() })
  return parseApiResponse<CertidoesListResponse>(response)
}

export async function requestCertidoes(
  payload: RequestCertidoesPayload,
): Promise<RequestCertidoesResponse> {
  if (isCertidoesMockEnabled) {
    return requestCertidoesMock(payload)
  }

  const response = await fetch(getCertidoesApiUrl(), {
    method: 'POST',
    headers: { ...getRequestHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  return parseApiResponse<RequestCertidoesResponse>(response)
}

export async function downloadCertidao(
  certidao: Certidao,
  brokerUserId: string,
): Promise<CertidaoDownload> {
  if (isCertidoesMockEnabled) {
    return downloadCertidaoMock(certidao)
  }

  const url = new URL(`${getCertidoesApiUrl()}/${certidao.id}/download`)
  url.searchParams.set('brokerUserId', brokerUserId)
  const response = await fetch(url, { headers: getRequestHeaders() })
  if (!response.ok) throw new Error(getErrorMessage(response.status))

  const disposition = response.headers.get('Content-Disposition')
  const match = disposition?.match(/filename="?([^";]+)"?/i)
  return {
    blob: await response.blob(),
    filename: match?.[1] ?? `certidao-${certidao.type}-${certidao.id}.pdf`,
  }
}
