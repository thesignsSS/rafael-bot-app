import type { ProposalDetail } from '../types/proposal-detail'

/** Regras da validação de renda (o cálculo da renda em si é feito no servidor). */

export const PRODUCT_OPTIONS = [
  'Conta',
  'Cartão',
  'Portabilidade de salário',
  'Seguridade',
  'Open finance',
  'Cadastramento de chave Pix',
  'Investimento',
  'Outro',
] as const

/** Produtos já marcados numa validação nova (o usuário pode mudar). */
const DEFAULT_PRODUCTS: Array<(typeof PRODUCT_OPTIONS)[number]> = [
  'Conta',
  'Cartão',
  'Seguridade',
  'Cadastramento de chave Pix',
]
/** Detalhes da seguridade numa validação nova. */
export const DEFAULT_SEGURIDADE_DETAILS = 'RD 720,00'

export const INCOME_TYPE_OPTIONS = [
  'Renda formal',
  'Renda informal',
  'Renda mista',
] as const

export const COMMON_DOCUMENT_FIELDS = [
  {
    id: 'registration_form',
    label: 'Ficha cadastro',
    instructions: 'Anexe a ficha cadastro com ocupação e telefones atualizados.',
  },
  {
    id: 'simulation_document',
    label: 'Simulação',
    instructions: 'Anexe a simulação correspondente à proposta.',
  },
  {
    id: 'identity_document',
    label: 'Documento de identidade do(s) cliente(s)',
    instructions: 'Anexe os documentos de identidade de todos os clientes envolvidos.',
  },
] as const

const FORMAL_INCOME_DOCUMENT_FIELDS = [
  {
    id: 'formal_income_document',
    label: 'Documento de renda formal',
    instructions:
      'Anexe contracheque, IRPF original e retificadoras, comprovantes de DARFs e demais comprovantes formais, quando houver.',
  },
  {
    id: 'formal_income_proof_document',
    label: 'Comprovação de renda',
    instructions:
      'Anexe extratos dos últimos 6 meses de todas as contas correntes e outros documentos que comprovem renda, como notas fiscais e contratos de prestação de serviços.',
    optional: true,
  },
] as const

const INFORMAL_INCOME_DOCUMENT_FIELDS = [
  {
    id: 'informal_income_document',
    label: 'Documento de comprovação de renda informal',
    instructions:
      'Anexe extratos dos últimos 6 meses de todas as contas correntes e outros documentos que comprovem renda, como notas fiscais e contratos de prestação de serviços.',
  },
] as const

const PJ_DOCUMENT_FIELDS = [
  {
    id: 'pj_income_document',
    label: 'Documentos para renda oriunda de PJ',
    instructions:
      'Anexe contrato social e alterações, extratos da conta PJ, IRPJ, PGDAS ou ECF.',
    optional: true,
  },
] as const

const PROFESSIONAL_DOCUMENT_FIELDS = [
  {
    id: 'professional_registry_document',
    label: 'Registro no conselho de classe',
    instructions:
      'Anexe o comprovante de registro no respectivo conselho de classe, se o cliente possuir.',
    optional: true,
  },
] as const

export function formatCurrencyInput(value: string) {
  const digits = value.replace(/\D/g, '')

  if (!digits) {
    return ''
  }

  const amount = Number(digits) / 100

  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(amount)
}

export type DocumentFieldConfig = {
  id: string
  label: string
  instructions: string
  optional?: boolean
}

export type SavedIncomeValidationDocument = {
  id?: string
  name: string
  sizeBytes?: number
  source?: 'income_validation' | 'proposal' | 'proposal_reference' | 'proposal_copy'
  sourceProposalDocumentId?: string
}

export type DocumentFieldFiles = Record<string, SavedIncomeValidationDocument[]>

export type SavedIncomeValidationData = {
  products?: string[]
  seguridadeDetails?: string
  propertyValidationType?: 'Individual' | 'Na Planta'
  propertyValue?: string
  downPaymentValue?: string
  financedAmountValue?: string
  financingInstallmentValue?: string
  builderInstallmentValue?: string
  postSignatureValue?: string
  activityDescription?: string
  incomeType?: (typeof INCOME_TYPE_OPTIONS)[number]
  documentsByField?: DocumentFieldFiles
  finalized?: boolean
  /** O sistema já preencheu sozinho (tipo de renda e documentos) uma vez. */
  autoFilled?: boolean
  /** Resumo do último preenchimento automático (gravado pelo servidor). */
  autoFillNote?: string
}

/** Espaços de documento de cada tipo de renda. */
export function incomeSpecificFieldsFor(
  incomeType: (typeof INCOME_TYPE_OPTIONS)[number],
): DocumentFieldConfig[] {
  return incomeType === 'Renda formal'
    ? [...FORMAL_INCOME_DOCUMENT_FIELDS]
    : incomeType === 'Renda informal'
    ? [...INFORMAL_INCOME_DOCUMENT_FIELDS, ...PJ_DOCUMENT_FIELDS, ...PROFESSIONAL_DOCUMENT_FIELDS]
    : [
        ...FORMAL_INCOME_DOCUMENT_FIELDS,
        ...INFORMAL_INCOME_DOCUMENT_FIELDS,
        ...PJ_DOCUMENT_FIELDS,
        ...PROFESSIONAL_DOCUMENT_FIELDS,
      ]
}

export function resolveIncomeValidationProducts(
  savedIncomeValidationData: SavedIncomeValidationData | null,
) {
  if (
    Array.isArray(savedIncomeValidationData?.products) &&
    savedIncomeValidationData.products.length > 0
  ) {
    const filteredProducts = savedIncomeValidationData.products.filter(
      (item): item is (typeof PRODUCT_OPTIONS)[number] =>
        PRODUCT_OPTIONS.includes(item as (typeof PRODUCT_OPTIONS)[number]),
    )

    if (filteredProducts.length > 0) {
      return filteredProducts
    }
  }

  return [...DEFAULT_PRODUCTS]
}

export function isProposalReferenceDocument(document: SavedIncomeValidationDocument) {
  return document.source === 'proposal' || document.source === 'proposal_reference'
}

export function normalizeDocumentFiles(
  documentsByField: DocumentFieldFiles | undefined,
  proposal: ProposalDetail,
): DocumentFieldFiles {
  if (!documentsByField) {
    return {}
  }

  const proposalDocumentIds = new Set(proposal.documents.map((document) => document.id))
  const incomeValidationDocumentIds = new Set(
    proposal.incomeValidationDocuments.map((document) => document.id),
  )

  return Object.fromEntries(
    Object.entries(documentsByField).map(([fieldId, documents]) => [
      fieldId,
      documents.map((document) => {
        if (!document.id) {
          return document
        }

        if (incomeValidationDocumentIds.has(document.id)) {
          return {
            ...document,
            source: document.source === 'proposal_copy' ? 'proposal_copy' : 'income_validation',
          }
        }

        if (proposalDocumentIds.has(document.id)) {
          return {
            ...document,
            source: 'proposal_reference',
            sourceProposalDocumentId: document.sourceProposalDocumentId ?? document.id,
          }
        }

        return document
      }),
    ]),
  )
}
