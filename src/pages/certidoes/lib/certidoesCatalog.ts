import type {
  CertidaoSituacao,
  CertidaoTipo,
  DocumentType,
} from '../types/certidao'

export type CertidaoCatalogItem = {
  type: CertidaoTipo
  label: string
  issuer: string
  /** Validade usual em dias; a data real vem do backend (`expiresAt`). */
  defaultValidityDays: number
  appliesTo: DocumentType[]
  /** `false` = ainda não integrado ao fornecedor; só aparece no modo simulação. */
  supported: boolean
}

export const CERTIDAO_CATALOG: CertidaoCatalogItem[] = [
  {
    type: 'federal',
    label: 'Certidão Federal (tributos e dívida ativa)',
    issuer: 'Receita Federal / PGFN',
    defaultValidityDays: 180,
    appliesTo: ['cpf', 'cnpj'],
    supported: true,
  },
  {
    type: 'trabalhista',
    label: 'Certidão Negativa de Débitos Trabalhistas (CNDT)',
    issuer: 'TST',
    defaultValidityDays: 180,
    appliesTo: ['cpf', 'cnpj'],
    supported: true,
  },
  {
    type: 'fgts',
    label: 'Certificado de Regularidade do FGTS (CRF)',
    issuer: 'Caixa',
    defaultValidityDays: 30,
    appliesTo: ['cnpj'],
    supported: true,
  },
  {
    type: 'estadual',
    label: 'Certidão Negativa de Débitos Estaduais (Ceará)',
    issuer: 'SEFAZ-CE',
    defaultValidityDays: 60,
    appliesTo: ['cpf', 'cnpj'],
    supported: true,
  },
  {
    type: 'municipal',
    label: 'Certidão de Débitos Municipais',
    issuer: 'Prefeitura',
    defaultValidityDays: 60,
    appliesTo: ['cpf', 'cnpj'],
    supported: false,
  },
]

export const CERTIDAO_LABEL: Record<CertidaoTipo, string> = Object.fromEntries(
  CERTIDAO_CATALOG.map((item) => [item.type, item.label]),
) as Record<CertidaoTipo, string>

export const CERTIDAO_SHORT_LABEL: Record<CertidaoTipo, string> = {
  federal: 'Federal',
  trabalhista: 'Trabalhista',
  fgts: 'FGTS',
  estadual: 'Estadual (CE)',
  municipal: 'Municipal',
}

export const CERTIDAO_SITUACAO_LABEL: Record<CertidaoSituacao, string> = {
  negativa: 'Negativa',
  positiva_efeito_negativa: 'Positiva c/ efeito de negativa',
  positiva: 'Positiva',
  regular: 'Regular',
  irregular: 'Irregular',
  processando: 'Processando',
  erro: 'Erro na consulta',
}

export function getCatalogFor(documentType: DocumentType, includeUnsupported = false) {
  return CERTIDAO_CATALOG.filter(
    (item) =>
      item.appliesTo.includes(documentType) && (includeUnsupported || item.supported),
  )
}

/** Dias até o vencimento (negativo = vencida). `null` quando não há validade. */
export function getDaysUntilExpiry(expiresAt: string | null, now = new Date()) {
  if (!expiresAt) return null
  const expiry = new Date(expiresAt)
  if (Number.isNaN(expiry.getTime())) return null
  const msPerDay = 24 * 60 * 60 * 1000
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfExpiry = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate())
  return Math.round((startOfExpiry.getTime() - startOfToday.getTime()) / msPerDay)
}

/** Certidões com menos dias que isso para vencer ganham destaque de "vence em breve". */
export const EXPIRY_WARNING_DAYS = 15
