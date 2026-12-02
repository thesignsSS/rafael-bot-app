import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../../lib/supabase'
import type {
  Certidao,
  CertidoesListResponse,
  RequestCertidoesPayload,
  RequestCertidoesResponse,
} from '../types/certidao'
import {
  downloadCertidaoMock,
  fetchCertidoesMock,
  requestCertidoesMock,
} from './certidoesMock'

/**
 * A consulta real roda na Edge Function `certidoes` do Supabase
 * (`supabase/functions/certidoes`), que guarda o token da Infosimples.
 * Enquanto `VITE_CERTIDOES_MOCK` não for `false`, a tela usa dados simulados.
 */
export const isCertidoesMockEnabled =
  import.meta.env.VITE_CERTIDOES_MOCK !== 'false'

export type CertidaoDownload = { blob: Blob; filename: string }

const FUNCTION_NAME = 'certidoes'

type DownloadResponse =
  | { filename: string; contentType: string; base64: string }
  | { filename: string; url: string }

function toPublicSupabaseUrl(url: string) {
  const signed = new URL(url)
  return new URL(`${signed.pathname}${signed.search}`, import.meta.env.VITE_SUPABASE_URL).toString()
}

function getErrorMessage(status: number | null, fallback?: string) {
  if (fallback?.trim()) return fallback
  if (status === 400) return 'Dados inválidos para consultar certidões.'
  if (status === 401) return 'Sessão expirada. Faça login novamente.'
  if (status === 403) return 'Sem permissão para consultar certidões.'
  if (status === 404) return 'Certidão não encontrada.'
  if (status !== null && status >= 500) return 'Falha no servidor. Tente novamente em instantes.'
  return 'Não foi possível consultar as certidões.'
}

async function invokeCertidoes<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(FUNCTION_NAME, { body })

  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response
      const payload = (await response.json().catch(() => null)) as { error?: string } | null
      throw new Error(getErrorMessage(response.status, payload?.error))
    }
    throw new Error(
      'Não foi possível falar com o serviço de certidões. Confira se a função "certidoes" foi publicada no Supabase.',
    )
  }

  if (data === null) throw new Error(getErrorMessage(null))
  return data
}

export async function fetchCertidoes({
  document,
  proposalId,
  page = 1,
  pageSize = 50,
}: {
  document?: string
  proposalId?: string
  page?: number
  pageSize?: number
}): Promise<CertidoesListResponse> {
  if (isCertidoesMockEnabled) {
    return fetchCertidoesMock({ document, proposalId, page, pageSize })
  }

  return invokeCertidoes<CertidoesListResponse>({
    action: 'list',
    document,
    proposalId,
    page,
    pageSize,
  })
}

export async function requestCertidoes(
  payload: RequestCertidoesPayload,
): Promise<RequestCertidoesResponse> {
  if (isCertidoesMockEnabled) {
    return requestCertidoesMock(payload)
  }

  return invokeCertidoes<RequestCertidoesResponse>({ action: 'request', ...payload })
}

export async function downloadCertidao(certidao: Certidao): Promise<CertidaoDownload> {
  if (isCertidoesMockEnabled) {
    return downloadCertidaoMock(certidao)
  }

  const result = await invokeCertidoes<DownloadResponse>({
    action: 'download',
    id: certidao.id,
  })

  // Versão atual da função: arquivo em base64.
  if ('base64' in result) {
    const bytes = Uint8Array.from(atob(result.base64), (char) => char.charCodeAt(0))
    return { blob: new Blob([bytes], { type: result.contentType }), filename: result.filename }
  }

  // Versão antiga da função: URL assinada. No Supabase self-hosted ela sai com o
  // endereço interno (ex.: http://kong:8000); troca pela URL pública do Supabase.
  const response = await fetch(toPublicSupabaseUrl(result.url))
  if (!response.ok) throw new Error('Não foi possível baixar o arquivo da certidão.')
  return { blob: await response.blob(), filename: result.filename }
}
