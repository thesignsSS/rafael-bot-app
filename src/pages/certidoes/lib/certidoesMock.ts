/**
 * Dados simulados da consulta de certidões, usados até o endpoint
 * `/api/certidoes` existir no servidor do bot (ver `VITE_CERTIDOES_MOCK`).
 *
 * A situação devolvida depende do último dígito do documento, para dar para
 * testar todos os estados na tela:
 *   9 → positiva · 8 → positiva com efeito de negativa · 7 → erro · demais → negativa
 */
import type {
  Certidao,
  CertidaoSituacao,
  CertidaoTipo,
  CertidoesListResponse,
  RequestCertidoesPayload,
  RequestCertidoesResponse,
} from '../types/certidao'
import { CERTIDAO_CATALOG, CERTIDAO_LABEL, getDaysUntilExpiry } from './certidoesCatalog'
import { onlyDigits } from './document'

const MOCK_DELAY_MS = 1200

let mockStore: Certidao[] | null = null

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function addDays(date: Date, days: number) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

function randomId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `mock-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function situationFor(document: string, type: CertidaoTipo): CertidaoSituacao {
  const lastDigit = onlyDigits(document).slice(-1)
  if (type === 'fgts' && lastDigit !== '7') {
    return lastDigit === '9' ? 'irregular' : 'regular'
  }
  if (lastDigit === '9') return 'positiva'
  if (lastDigit === '8') return 'positiva_efeito_negativa'
  if (lastDigit === '7') return 'erro'
  return 'negativa'
}

function buildCertidao(
  partial: Pick<Certidao, 'type' | 'document' | 'documentType' | 'holderName'> & {
    issuedAt: Date
    proposalId?: string | null
  },
): Certidao {
  const status = situationFor(partial.document, partial.type)
  const validity =
    CERTIDAO_CATALOG.find((item) => item.type === partial.type)?.defaultValidityDays ?? 30
  const isError = status === 'erro'

  return {
    id: randomId(),
    type: partial.type,
    document: onlyDigits(partial.document),
    documentType: partial.documentType,
    holderName: partial.holderName,
    status,
    statusDetail: isError
      ? 'O site do órgão não respondeu. Tente novamente mais tarde.'
      : status === 'positiva' || status === 'irregular'
        ? 'Constam pendências em nome do contribuinte.'
        : null,
    controlCode: isError
      ? null
      : Math.random().toString(16).slice(2, 10).toUpperCase(),
    issuedAt: isError ? null : partial.issuedAt.toISOString(),
    expiresAt: isError ? null : addDays(partial.issuedAt, validity).toISOString(),
    hasPdf: !isError,
    proposalId: partial.proposalId ?? null,
    requestedByName: 'Você (simulação)',
    createdAt: partial.issuedAt.toISOString(),
  }
}

function getStore() {
  if (mockStore) return mockStore

  const now = new Date()
  mockStore = [
    buildCertidao({
      type: 'federal',
      document: '52998224725',
      documentType: 'cpf',
      holderName: 'Maria Exemplo da Silva',
      issuedAt: addDays(now, -170),
    }),
    buildCertidao({
      type: 'trabalhista',
      document: '52998224725',
      documentType: 'cpf',
      holderName: 'Maria Exemplo da Silva',
      issuedAt: addDays(now, -20),
    }),
    buildCertidao({
      type: 'fgts',
      document: '11222333000181',
      documentType: 'cnpj',
      holderName: 'Construtora Exemplo Ltda',
      issuedAt: addDays(now, -40),
    }),
  ]
  return mockStore
}

export async function fetchCertidoesMock({
  document,
  proposalId,
  page,
  pageSize,
}: {
  document?: string
  proposalId?: string
  page: number
  pageSize: number
}): Promise<CertidoesListResponse> {
  await wait(300)
  const digits = document ? onlyDigits(document) : ''
  const filtered = getStore()
    .filter((item) => (digits ? item.document.includes(digits) : true))
    .filter((item) => (proposalId ? item.proposalId === proposalId : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
  }
}

export async function requestCertidoesMock(
  payload: RequestCertidoesPayload,
): Promise<RequestCertidoesResponse> {
  await wait(MOCK_DELAY_MS)
  const store = getStore()
  const document = onlyDigits(payload.document)
  const now = new Date()
  const items: Certidao[] = []
  const reusedIds: string[] = []

  for (const type of payload.types) {
    const stillValid = payload.forceRefresh
      ? undefined
      : store.find(
          (item) =>
            item.document === document &&
            item.type === type &&
            item.status !== 'erro' &&
            (getDaysUntilExpiry(item.expiresAt, now) ?? -1) >= 0,
        )

    if (stillValid) {
      items.push(stillValid)
      reusedIds.push(stillValid.id)
      continue
    }

    const created = buildCertidao({
      type,
      document,
      documentType: payload.documentType,
      holderName: payload.holderName?.trim() || null,
      issuedAt: now,
      proposalId: payload.proposalId,
    })
    store.push(created)
    items.push(created)
  }

  return { items, reusedIds }
}

export async function downloadCertidaoMock(certidao: Certidao) {
  await wait(300)
  const content = [
    'CERTIDÃO SIMULADA — SEM VALOR LEGAL',
    '',
    CERTIDAO_LABEL[certidao.type],
    `Documento: ${certidao.document}`,
    `Titular: ${certidao.holderName ?? '-'}`,
    `Situação: ${certidao.status}`,
    `Código de controle: ${certidao.controlCode ?? '-'}`,
    `Emitida em: ${certidao.issuedAt ?? '-'}`,
    `Válida até: ${certidao.expiresAt ?? '-'}`,
  ].join('\n')

  return {
    blob: new Blob([content], { type: 'text/plain;charset=utf-8' }),
    filename: `certidao-${certidao.type}-${certidao.document}-simulada.txt`,
  }
}
