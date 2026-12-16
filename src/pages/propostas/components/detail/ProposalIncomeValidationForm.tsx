import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { useAuth } from '../../../../contexts/auth-context'
import { Icon } from '../../../../components/ui/Icon'
import { filesToSubmissionDocuments } from '../../../home/lib/submitProposal'
import {
  filterProposalDocumentsExcludingIncomeValidation,
  inferDocumentKindFromContent,
} from '../../lib/proposalDetailUtils'
import {
  downloadProposalDocument,
  deleteProposalDocument,
  fetchProposalDetail,
  renameProposalDocument,
  sendIncomeValidationTestEmail,
  updateProposal,
  uploadProposalDocuments,
  viewProposalDocument,
} from '../../lib/proposalsApi'
import type { ProposalDetail, ProposalDocumentKind } from '../../types/proposal-detail'
import {
  fetchIncomeValidationSuggestion,
  type IncomeDocumentKind,
} from '../../lib/caixaRegistrationApi'
import { DASHBOARD_HEADER_FEEDBACK_EVENT } from '../../../../lib/dashboard-header-feedback'
import { ProposalDocumentPreviewModal } from './ProposalDocumentPreviewModal'

const PRODUCT_OPTIONS = [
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
const DEFAULT_SEGURIDADE_DETAILS = 'RD 720,00'

const INCOME_TYPE_OPTIONS = [
  'Renda formal',
  'Renda informal',
  'Renda mista',
] as const

const COMMON_DOCUMENT_FIELDS = [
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

const INCOME_VALIDATION_FORM_DATA_KEY = 'validacao_renda'
const TEST_EMAIL_TO = 'ag4551ce02@caixa.gov.br'

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function formatCurrencyInput(value: string) {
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

type ProposalIncomeValidationFormProps = {
  proposal: ProposalDetail
  isAdmin: boolean
  isFinalized: boolean
  onFinalize: () => void
  onPersistedFormDataChange?: (formData: Record<string, unknown>) => void
}

type DocumentFieldConfig = {
  id: string
  label: string
  instructions: string
  optional?: boolean
}

type SavedIncomeValidationDocument = {
  id?: string
  name: string
  sizeBytes?: number
  source?: 'income_validation' | 'proposal' | 'proposal_reference' | 'proposal_copy'
  sourceProposalDocumentId?: string
}

type EmailAttachment =
  | {
      kind: 'proposal_document'
      documentId: string
      name: string
      sizeBytes?: number
    }
  | {
      kind: 'uploaded_file'
      tempId: string
      name: string
      sizeBytes: number
      contentType?: string
      base64Content: string
    }

type DocumentFieldFiles = Record<string, SavedIncomeValidationDocument[]>

type SavedIncomeValidationData = {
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
}

/**
 * Espaço da validação de renda para cada tipo de documento da proposta.
 * Null: o documento não entra sozinho (comprovante de endereço, certidão...).
 */
function incomeValidationFieldFor(
  kind: IncomeDocumentKind,
  incomeType: (typeof INCOME_TYPE_OPTIONS)[number],
): string | null {
  switch (kind) {
    case 'ficha_cadastro':
      return 'registration_form'
    case 'simulacao':
      return 'simulation_document'
    case 'identidade':
      return 'identity_document'
    case 'contracheque':
    case 'imposto_renda':
    case 'darf':
    case 'beneficio_inss':
      return incomeType === 'Renda informal' ? 'informal_income_document' : 'formal_income_document'
    case 'extrato_bancario':
      return incomeType === 'Renda formal' ? 'formal_income_proof_document' : 'informal_income_document'
    case 'pj':
      return incomeType === 'Renda formal' ? 'formal_income_proof_document' : 'pj_income_document'
    case 'conselho_classe':
      return incomeType === 'Renda formal' ? null : 'professional_registry_document'
    default:
      return null
  }
}

/** Espaços de documento de cada tipo de renda. */
function incomeSpecificFieldsFor(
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

function documentFieldsFor(incomeType: (typeof INCOME_TYPE_OPTIONS)[number]): DocumentFieldConfig[] {
  return [...COMMON_DOCUMENT_FIELDS, ...incomeSpecificFieldsFor(incomeType)]
}

function isSavedIncomeValidationData(
  value: unknown,
): value is SavedIncomeValidationData {
  return typeof value === 'object' && value !== null
}

function resolveIncomeValidationProducts(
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

function formatEmailProducts(products: Array<(typeof PRODUCT_OPTIONS)[number]>) {
  return products.map((product) => product.toLowerCase()).join(', ')
}

function formatProductsLabel(products: Array<(typeof PRODUCT_OPTIONS)[number]>) {
  return products.length > 0 ? products.join(', ') : 'Não informado'
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildInitialEmailAttachments(
  documentsByField: DocumentFieldFiles,
): EmailAttachment[] {
  return Object.values(documentsByField)
    .flat()
    .filter(
      (document): document is SavedIncomeValidationDocument & { id: string } =>
        typeof document.id === 'string' && document.id.length > 0,
    )
    .map((document) => ({
      kind: 'proposal_document' as const,
      documentId: document.id,
      name: document.name,
      sizeBytes: document.sizeBytes,
    }))
}

function isProposalReferenceDocument(document: SavedIncomeValidationDocument) {
  return document.source === 'proposal' || document.source === 'proposal_reference'
}

function isValidationOwnedDocument(document: SavedIncomeValidationDocument) {
  return !isProposalReferenceDocument(document)
}

function getStoredDocumentIds(documentsByField: DocumentFieldFiles) {
  return new Set(
    Object.values(documentsByField)
      .flat()
      .map((document) => document.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )
}

function matchesProposalDocumentReference(
  document: SavedIncomeValidationDocument,
  proposalDocumentId: string,
) {
  return (
    document.sourceProposalDocumentId === proposalDocumentId ||
    (isProposalReferenceDocument(document) && document.id === proposalDocumentId)
  )
}

function resolveReusableDocumentFileName(document: ProposalDetail['documents'][number]) {
  const displayName = document.displayName || document.originalFilename || ''

  if (/\.[a-z0-9]+$/i.test(displayName)) {
    return displayName
  }

  if (/\.[a-z0-9]+$/i.test(document.originalFilename)) {
    return document.originalFilename
  }

  return document.filename
}

function normalizeDocumentFiles(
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

async function fileToEmailAttachment(file: File): Promise<EmailAttachment> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })

  return {
    kind: 'uploaded_file',
    tempId: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    sizeBytes: file.size,
    contentType: file.type || undefined,
    base64Content: window.btoa(binary),
  }
}

export function ProposalIncomeValidationForm({
  proposal,
  isAdmin,
  isFinalized,
  onFinalize,
  onPersistedFormDataChange,
}: ProposalIncomeValidationFormProps) {
  const { user, currentUserProfile } = useAuth()
  const savedIncomeValidationData = isSavedIncomeValidationData(
    proposal.formData?.[INCOME_VALIDATION_FORM_DATA_KEY],
  )
    ? (proposal.formData[INCOME_VALIDATION_FORM_DATA_KEY] as SavedIncomeValidationData)
    : null
  const [products, setProducts] = useState<Array<(typeof PRODUCT_OPTIONS)[number]>>(
    resolveIncomeValidationProducts(savedIncomeValidationData),
  )
  const [seguridadeDetails, setSeguridadeDetails] = useState(
    savedIncomeValidationData?.seguridadeDetails ?? DEFAULT_SEGURIDADE_DETAILS,
  )
  const [propertyValidationType, setPropertyValidationType] = useState<
    'Individual' | 'Na Planta'
  >(savedIncomeValidationData?.propertyValidationType ?? 'Individual')
  const [propertyValue, setPropertyValue] = useState(
    savedIncomeValidationData?.propertyValue ?? '',
  )
  const [downPaymentValue, setDownPaymentValue] = useState(
    savedIncomeValidationData?.downPaymentValue ?? '',
  )
  const [financedAmountValue, setFinancedAmountValue] = useState(
    savedIncomeValidationData?.financedAmountValue ?? '',
  )
  const [financingInstallmentValue, setFinancingInstallmentValue] = useState(
    savedIncomeValidationData?.financingInstallmentValue ?? '',
  )
  const [builderInstallmentValue, setBuilderInstallmentValue] = useState(
    savedIncomeValidationData?.builderInstallmentValue ?? '',
  )
  const [postSignatureValue, setPostSignatureValue] = useState(
    savedIncomeValidationData?.postSignatureValue ?? '',
  )
  const [activityDescription, setActivityDescription] = useState(
    savedIncomeValidationData?.activityDescription ?? '',
  )
  const [incomeType, setIncomeType] = useState<
    (typeof INCOME_TYPE_OPTIONS)[number]
  >(savedIncomeValidationData?.incomeType ?? 'Renda formal')
  const [documentFiles, setDocumentFiles] = useState<DocumentFieldFiles>(
    normalizeDocumentFiles(savedIncomeValidationData?.documentsByField, proposal),
  )
  const [uploadingFieldIds, setUploadingFieldIds] = useState<string[]>([])
  const [proposalDocumentsPickerFieldId, setProposalDocumentsPickerFieldId] = useState<
    string | null
  >(null)
  const [selectedProposalDocumentIds, setSelectedProposalDocumentIds] = useState<string[]>(
    [],
  )
  const [editingProposalDocumentId, setEditingProposalDocumentId] = useState<string | null>(
    null,
  )
  const [editingProposalDocumentName, setEditingProposalDocumentName] = useState('')
  const [renamingProposalDocumentId, setRenamingProposalDocumentId] = useState<string | null>(
    null,
  )
  const [proposalDocumentNameOverrides, setProposalDocumentNameOverrides] = useState<
    Record<string, string>
  >({})
  const [isSubmittingProposalDocumentsPicker, setIsSubmittingProposalDocumentsPicker] =
    useState(false)
  const [isFinalizeModalOpen, setIsFinalizeModalOpen] = useState(false)
  const [autoFilled, setAutoFilled] = useState(savedIncomeValidationData?.autoFilled === true)
  const [isAutoFilling, setIsAutoFilling] = useState(false)
  const [isReadingSuggestion, setIsReadingSuggestion] = useState(false)
  const [autoFillNote, setAutoFillNote] = useState<string | null>(null)
  const autoFillStartedRef = useRef(false)
  const [isIncomeTypeChangeModalOpen, setIsIncomeTypeChangeModalOpen] = useState(false)
  const [pendingIncomeType, setPendingIncomeType] = useState<
    (typeof INCOME_TYPE_OPTIONS)[number] | null
  >(null)
  const [isClearingIncomeTypeDocuments, setIsClearingIncomeTypeDocuments] =
    useState(false)
  const [isSendEmailModalOpen, setIsSendEmailModalOpen] = useState(false)
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false)
  const [emailRecipients, setEmailRecipients] = useState<string[]>([TEST_EMAIL_TO])
  const [isEditingEmailBody, setIsEditingEmailBody] = useState(false)
  const [emailBodyDraft, setEmailBodyDraft] = useState('')
  const [emailAttachments, setEmailAttachments] = useState<EmailAttachment[]>([])
  const [previewingDocumentKey, setPreviewingDocumentKey] = useState<string | null>(null)
  const [downloadingDocumentId, setDownloadingDocumentId] = useState<string | null>(null)
  const [documentPreview, setDocumentPreview] = useState<{
    fileName: string
    kind: ProposalDocumentKind
    url: string
  } | null>(null)
  const [autosaveState, setAutosaveState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle')
  const hasHydratedAutosaveRef = useRef(false)
  const isHydratingFromProposalRef = useRef(false)
  const baseFormDataRef = useRef(proposal.formData ?? {})
  const autosaveTimeoutRef = useRef<number | null>(null)
  const persistIncomeValidationDataRef = useRef<
    ((overrides?: Partial<SavedIncomeValidationData>) => Promise<void>) | null
  >(null)
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const isFeedbackVisibleRef = useRef(false)
  const hasScheduledAutosaveRef = useRef(false)
  const pendingSaveRequestsRef = useRef(0)

  const propertyCity = proposal.property.city
  const clientEmail = proposal.client.email
  const clientPhone = proposal.client.phone
  const availableProposalDocuments = useMemo(
    () =>
      filterProposalDocumentsExcludingIncomeValidation(
        proposal.documents,
        proposal.formData,
      ).map((document) => ({
        ...document,
        displayName:
          proposalDocumentNameOverrides[document.id] ||
          document.displayName ||
          document.originalFilename ||
          document.filename,
      })),
    [proposal.documents, proposal.formData, proposalDocumentNameOverrides],
  )
  const incomeValidationDocumentIds = useMemo(
    () => new Set(proposal.incomeValidationDocuments.map((document) => document.id)),
    [proposal.incomeValidationDocuments],
  )
  const canDeleteIncomeValidationDocument = (documentId: string) => {
    const persistedDocument = proposal.incomeValidationDocuments.find(
      (document) => document.id === documentId,
    )

    return isAdmin || persistedDocument?.uploadedByUserId === user?.id
  }
  const emailSubject = `Validação de renda - ${proposal.client.name.toUpperCase()} - ${proposal.client.cpf}`
  const senderName = currentUserProfile?.fullName?.trim() || proposal.ownerName
  const emailProducts = formatEmailProducts(products)
  const hasSeguridadeSelected = products.includes('Seguridade')
  const emailFieldLines = [
    `Cliente: ${proposal.client.name.trim() || 'Não informado'}`,
    `CPF: ${proposal.client.cpf.trim() || 'Não informado'}`,
    `Produtos selecionados: ${formatProductsLabel(products)}`,
    ...(hasSeguridadeSelected
      ? [`Detalhes de seguridade: ${seguridadeDetails.trim() || 'Não informado'}`]
      : []),
    `Resumo comercial: ${emailProducts || 'Não informado'}`,
    `Tipo de renda: ${incomeType.trim() || 'Não informado'}`,
    `Tipo do imóvel: ${propertyValidationType}`,
    `Localização do imóvel: ${propertyCity.trim() || 'Não informado'}`,
    `Valor do imóvel: ${propertyValue.trim() || 'Não informado'}`,
    `Valor da entrada: ${downPaymentValue.trim() || 'Não informado'}`,
    `Valor financiado: ${financedAmountValue.trim() || 'Não informado'}`,
    `Prestação do financiamento: ${financingInstallmentValue.trim() || 'Não informado'}`,
    ...(propertyValidationType === 'Na Planta'
      ? [
          `Prestação a ser paga à construtora: ${builderInstallmentValue.trim() || 'Não informado'}`,
          `Valor pago após assinatura do contrato: ${postSignatureValue.trim() || 'Não informado'}`,
        ]
      : []),
    `Descrição detalhada da atividade: ${activityDescription.trim() || 'Não informado'}`,
    `E-mail do cliente: ${clientEmail.trim() || 'Não informado'}`,
    `Telefone do cliente: ${clientPhone.trim() || 'Não informado'}`,
  ]
  const emailLines = [
    'Bom Dia,',
    '',
    'Resumo da validação de renda:',
    ...emailFieldLines.map((line) => `- ${line}`),
    '',
    'At,',
    senderName,
  ].filter((line): line is string => line !== null)
  const defaultEmailText = emailLines.join('\n')
  const emailText = emailBodyDraft || defaultEmailText
  const emailHtml = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #202124; background: #ffffff; padding: 8px 0;">
      ${emailText
        .split('\n')
        .map((line) =>
          line.trim().length === 0
            ? '<div style="height: 12px;"></div>'
            : `<p style="margin: 0 0 8px; font-size: 18px; line-height: 1.6;">${escapeHtml(line)}</p>`,
        )
        .join('')}
    </div>
  `.trim()
  const hasAtLeastOneEmailRecipient = emailRecipients.some(
    (recipient) => recipient.trim().length > 0,
  )
  const hasInvalidEmailRecipients = emailRecipients.some(
    (recipient) => recipient.trim().length === 0 || !isValidEmail(recipient),
  )

  const showHeaderFeedback = () => {
    if (isFeedbackVisibleRef.current) {
      return
    }

    isFeedbackVisibleRef.current = true
    window.dispatchEvent(
      new CustomEvent(DASHBOARD_HEADER_FEEDBACK_EVENT, {
        detail: {
          visible: true,
          message: 'Salvo com sucesso.',
        },
      }),
    )
  }

  const hideHeaderFeedbackIfFinished = () => {
    if (hasScheduledAutosaveRef.current || pendingSaveRequestsRef.current > 0) {
      return
    }

    if (!isFeedbackVisibleRef.current) {
      return
    }

    isFeedbackVisibleRef.current = false
    window.dispatchEvent(
      new CustomEvent(DASHBOARD_HEADER_FEEDBACK_EVENT, {
        detail: { visible: false },
      }),
    )
  }

  const hasPendingLocalAutosaveWork = () =>
    autosaveTimeoutRef.current !== null ||
    hasScheduledAutosaveRef.current ||
    pendingSaveRequestsRef.current > 0

  const markAutosaveScheduled = () => {
    hasScheduledAutosaveRef.current = true
    showHeaderFeedback()
  }

  const beginSaveRequest = () => {
    pendingSaveRequestsRef.current += 1
    showHeaderFeedback()
  }

  const finishSaveRequest = () => {
    pendingSaveRequestsRef.current = Math.max(0, pendingSaveRequestsRef.current - 1)
    hideHeaderFeedbackIfFinished()
  }

  const handleCurrencyChange =
    (setter: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
      setter(formatCurrencyInput(event.target.value))
    }

  const handleFilesChange =
    (fieldId: string) => async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? [])
    event.target.value = ''

    if (selectedFiles.length === 0) {
      return
    }

    if (!user?.id) {
      toast.error('Usuário não autenticado para salvar documentos.')
      return
    }

    try {
      setAutosaveState('saving')
      setUploadingFieldIds((currentFieldIds) =>
        currentFieldIds.includes(fieldId) ? currentFieldIds : [...currentFieldIds, fieldId],
      )
      beginSaveRequest()
      const documents = await filesToSubmissionDocuments(selectedFiles)
      await uploadProposalDocuments(
        proposal.id,
        user.id,
        documents,
        'income_validation',
      )

      const updatedProposal = await fetchProposalDetail(proposal.id, user.id)

      const usedIds = getStoredDocumentIds(documentFiles)

      const uploadedEntries = selectedFiles.map((file) => {
        const matchedDocument = updatedProposal.incomeValidationDocuments.find((document) => {
          if (usedIds.has(document.id)) {
            return false
          }

          return document.originalFilename === file.name
        })

        if (matchedDocument) {
          usedIds.add(matchedDocument.id)
        }

        return {
          id: matchedDocument?.id,
          name: file.name,
          sizeBytes: matchedDocument?.sizeBytes ?? file.size,
          source: 'income_validation' as const,
        }
      })

      markAutosaveScheduled()
      setDocumentFiles((currentFiles) => ({
        ...currentFiles,
        [fieldId]: [...(currentFiles[fieldId] ?? []), ...uploadedEntries],
      }))
      toast.success(
        selectedFiles.length === 1
          ? 'Documento salvo automaticamente.'
          : 'Documentos salvos automaticamente.',
      )
    } catch (uploadError) {
      setAutosaveState('error')
      toast.error(
        uploadError instanceof Error
          ? uploadError.message
          : 'Não foi possível salvar os documentos.',
      )
    } finally {
      setUploadingFieldIds((currentFieldIds) =>
        currentFieldIds.filter((currentFieldId) => currentFieldId !== fieldId),
      )
      finishSaveRequest()
    }
  }

  const openFilePicker = (fieldId: string) => {
    inputRefs.current[fieldId]?.click()
  }

  const clearIncomeValidationDocumentsForIncomeTypeChange = async (
    nextIncomeType: (typeof INCOME_TYPE_OPTIONS)[number],
  ) => {
    if (!user?.id) {
      throw new Error('Usuário não autenticado para atualizar o tipo de renda.')
    }

    const documentIds = Array.from(
      new Set(
        Object.values(documentFiles)
          .flat()
          .filter(isValidationOwnedDocument)
          .filter(
            (document) =>
              !document.id || canDeleteIncomeValidationDocument(document.id),
          )
          .map((document) => document.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    )

    setAutosaveState('saving')
    beginSaveRequest()

    try {
      for (const documentId of documentIds) {
        await deleteProposalDocument(proposal.id, documentId, user.id)
      }

      setDocumentFiles({})
      setIncomeType(nextIncomeType)
      markAutosaveScheduled()
    } finally {
      finishSaveRequest()
    }
  }

  const removeDocument = async (fieldId: string, targetIndex: number) => {
    const targetDocument = (documentFiles[fieldId] ?? [])[targetIndex]

    if (!targetDocument) {
      return
    }

    const shouldDeleteStoredIncomeValidationDocument =
      !!targetDocument.id &&
      !!user?.id &&
      isValidationOwnedDocument(targetDocument) &&
      incomeValidationDocumentIds.has(targetDocument.id)

    if (shouldDeleteStoredIncomeValidationDocument && targetDocument.id && user?.id) {
      try {
        setAutosaveState('saving')
        beginSaveRequest()
        await deleteProposalDocument(proposal.id, targetDocument.id, user.id)
      } catch (deleteError) {
        toast.error(
          deleteError instanceof Error
            ? deleteError.message
            : 'Não foi possível remover o documento.',
        )
        return
      } finally {
        finishSaveRequest()
      }
    }

    markAutosaveScheduled()
    setDocumentFiles((currentFiles) => ({
      ...currentFiles,
      [fieldId]: (currentFiles[fieldId] ?? []).filter(
        (_, index) => index !== targetIndex,
      ),
    }))
  }

  const openProposalDocumentsPicker = (fieldId: string) => {
    setProposalDocumentsPickerFieldId(fieldId)
    setSelectedProposalDocumentIds([])
  }

  const toggleProposalDocumentSelection = (documentId: string) => {
    setSelectedProposalDocumentIds((currentIds) =>
      currentIds.includes(documentId)
        ? currentIds.filter((currentId) => currentId !== documentId)
        : [...currentIds, documentId],
    )
  }

  /**
   * Copia documentos da proposta para a validação de renda (cada um com o
   * espaço de destino) e devolve o que entra em cada espaço.
   */
  const copyProposalDocuments = async (
    userId: string,
    targets: Array<{ fieldId: string; document: (typeof availableProposalDocuments)[number] }>,
  ) => {
    const copiedFiles = await Promise.all(
      targets.map(async ({ document }) => {
        const result = await downloadProposalDocument(proposal.id, document.id, userId)

        return new File(
          [result.blob],
          resolveReusableDocumentFileName(document),
          {
            type: result.blob.type || document.contentType || 'application/octet-stream',
            lastModified: Date.now(),
          },
        )
      }),
    )
    const documents = await filesToSubmissionDocuments(copiedFiles)

    await uploadProposalDocuments(
      proposal.id,
      userId,
      documents,
      'income_validation',
    )

    const updatedProposal = await fetchProposalDetail(proposal.id, userId)
    const usedIds = getStoredDocumentIds(documentFiles)

    return targets.map(({ fieldId, document }, index) => {
      const copiedFile = copiedFiles[index]
      const matchedDocument = updatedProposal.incomeValidationDocuments.find(
        (incomeValidationDocument) => {
          if (usedIds.has(incomeValidationDocument.id)) {
            return false
          }

          return incomeValidationDocument.originalFilename === copiedFile.name
        },
      )

      if (matchedDocument) {
        usedIds.add(matchedDocument.id)
      }

      return {
        fieldId,
        entry: {
          id: matchedDocument?.id,
          name:
            matchedDocument?.displayName ||
            matchedDocument?.originalFilename ||
            document.displayName ||
            document.originalFilename ||
            document.filename,
          sizeBytes: matchedDocument?.sizeBytes ?? document.sizeBytes,
          source: 'proposal_copy' as const,
          sourceProposalDocumentId: document.id,
        },
      }
    })
  }

  const attachSelectedProposalDocuments = async () => {
    if (!proposalDocumentsPickerFieldId || selectedProposalDocumentIds.length === 0) {
      setProposalDocumentsPickerFieldId(null)
      setSelectedProposalDocumentIds([])
      return
    }

    const targetFieldId = proposalDocumentsPickerFieldId

    if (!user?.id) {
      toast.error('Usuário não autenticado para usar documentos da proposta.')
      return
    }

    const selectedDocuments = availableProposalDocuments.filter((document) =>
      selectedProposalDocumentIds.includes(document.id),
    )

    const currentFieldFiles = documentFiles[targetFieldId] ?? []
    const documentsToCopy = selectedDocuments.filter(
      (document) =>
        !currentFieldFiles.some((currentFile) =>
          matchesProposalDocumentReference(currentFile, document.id),
        ),
    )

    if (documentsToCopy.length === 0) {
      setProposalDocumentsPickerFieldId(null)
      setSelectedProposalDocumentIds([])
      return
    }

    try {
      setIsSubmittingProposalDocumentsPicker(true)
      setAutosaveState('saving')
      setUploadingFieldIds((currentFieldIds) =>
        currentFieldIds.includes(targetFieldId)
          ? currentFieldIds
          : [...currentFieldIds, targetFieldId],
      )
      beginSaveRequest()

      const copiedEntries = (
        await copyProposalDocuments(
          user.id,
          documentsToCopy.map((document) => ({ fieldId: targetFieldId, document })),
        )
      ).map(({ entry }) => entry)

      markAutosaveScheduled()
      setDocumentFiles((currentFiles) => ({
        ...currentFiles,
        [targetFieldId]: [
          ...(currentFiles[targetFieldId] ?? []),
          ...copiedEntries,
        ],
      }))
      setProposalDocumentsPickerFieldId(null)
      setSelectedProposalDocumentIds([])
      toast.success(
        copiedEntries.length === 1
          ? 'Documento da proposta copiado para a validação de renda.'
          : 'Documentos da proposta copiados para a validação de renda.',
      )
    } catch (copyError) {
      setAutosaveState('error')
      toast.error(
        copyError instanceof Error
          ? copyError.message
          : 'Não foi possível copiar os documentos da proposta.',
      )
    } finally {
      setIsSubmittingProposalDocumentsPicker(false)
      setUploadingFieldIds((currentFieldIds) =>
        currentFieldIds.filter(
          (currentFieldId) => currentFieldId !== targetFieldId,
        ),
      )
      finishSaveRequest()
    }
  }

  const incomeSpecificDocumentFields: DocumentFieldConfig[] = incomeSpecificFieldsFor(incomeType)
  const documentFields: DocumentFieldConfig[] = [
    ...COMMON_DOCUMENT_FIELDS,
    ...incomeSpecificDocumentFields,
  ]
  const isSeguridadeFilled =
    !hasSeguridadeSelected || seguridadeDetails.trim().length > 0
  const areBaseFieldsFilled =
    products.length > 0 &&
    isSeguridadeFilled &&
    propertyValue.trim().length > 0 &&
    downPaymentValue.trim().length > 0 &&
    financedAmountValue.trim().length > 0 &&
    financingInstallmentValue.trim().length > 0 &&
    activityDescription.trim().length > 0 &&
    incomeType.trim().length > 0
  const arePlantFieldsFilled =
    propertyValidationType !== 'Na Planta' ||
    (builderInstallmentValue.trim().length > 0 &&
      postSignatureValue.trim().length > 0)
  const areDocumentsFilled = documentFields.every(
    (field) => field.optional || (documentFiles[field.id] ?? []).length > 0,
  )
  const canFinalizeIncomeValidation =
    !isFinalized && areBaseFieldsFilled && arePlantFieldsFilled && areDocumentsFilled
  const isFormLocked = isFinalized && !isAdmin

  const buildSavedIncomeValidationData =
    (): SavedIncomeValidationData => ({
      products,
      seguridadeDetails,
      propertyValidationType,
      propertyValue,
      downPaymentValue,
      financedAmountValue,
      financingInstallmentValue,
      builderInstallmentValue,
      postSignatureValue,
      activityDescription,
      incomeType,
      documentsByField: documentFiles,
      finalized: isFinalized,
      autoFilled,
    })

  const buildNextIncomeValidationFormData = (
    overrides?: Partial<SavedIncomeValidationData>,
  ) => {
    const nextData = {
      ...buildSavedIncomeValidationData(),
      ...overrides,
    }

    return {
      nextData,
      nextFormData: {
        ...baseFormDataRef.current,
        [INCOME_VALIDATION_FORM_DATA_KEY]: nextData,
      },
    }
  }

  const persistIncomeValidationData = async (
    overrides?: Partial<SavedIncomeValidationData>,
  ) => {
    if (!user?.id) {
      throw new Error('Usuário não autenticado para salvar a validação de renda.')
    }

    const { nextFormData } = buildNextIncomeValidationFormData(overrides)

    await updateProposal(proposal.id, {
      brokerUserId: user.id,
      brokerPhone: proposal.brokerPhone.trim(),
      clientName: proposal.client.name.trim(),
      clientCpf: proposal.client.cpf.trim(),
      clientEmail: proposal.client.email.trim(),
      clientPhone: proposal.client.phone.trim(),
      propertyType: proposal.property.type,
      propertyCity: proposal.property.city.trim(),
      propertyState: proposal.property.state.trim(),
      additionalInfo: proposal.additionalInfo.trim(),
      formData: nextFormData,
    })

    baseFormDataRef.current = nextFormData
    onPersistedFormDataChange?.(nextFormData)
  }

  const finalizeIncomeValidation = async () => {
    if (!user?.id) {
      throw new Error('Usuário não autenticado para finalizar a validação de renda.')
    }

    if (autosaveTimeoutRef.current !== null) {
      window.clearTimeout(autosaveTimeoutRef.current)
      autosaveTimeoutRef.current = null
    }

    hasScheduledAutosaveRef.current = false

    const { nextFormData } = buildNextIncomeValidationFormData({ finalized: true })

    await updateProposal(proposal.id, {
      brokerUserId: user.id,
      formData: nextFormData,
    })

    baseFormDataRef.current = nextFormData
    onPersistedFormDataChange?.(nextFormData)
  }

  const handleSendTestEmail = async () => {
    if (!user?.id) {
      throw new Error('Usuário não autenticado para enviar o e-mail.')
    }

    await sendIncomeValidationTestEmail(proposal.id, {
      brokerUserId: user.id,
      to: emailRecipients.map((recipient) => recipient.trim()),
      subject: emailSubject,
      text: emailText,
      html: emailHtml,
      attachments: emailAttachments.map((attachment) =>
        attachment.kind === 'proposal_document'
          ? {
              type: 'proposal_document' as const,
              documentId: attachment.documentId,
              filename: attachment.name,
            }
          : {
              type: 'uploaded_file' as const,
              filename: attachment.name,
              contentType: attachment.contentType,
              base64Content: attachment.base64Content,
            },
      ),
    })
  }

  persistIncomeValidationDataRef.current = persistIncomeValidationData

  /**
   * Toda vez que a validação abre: campos e espaços obrigatórios vazios
   * recebem o que o sistema leu (valores da simulação/espelho, descrição da
   * atividade, documentos da proposta no espaço certo). Na primeira vez também
   * o tipo de renda e os espaços opcionais. Nunca troca o que já está lá.
   */
  useEffect(() => {
    if (autoFillStartedRef.current || isFinalized || isFormLocked || !user?.id) {
      return
    }

    autoFillStartedRef.current = true
    const userId = user.id

    void (async () => {
      let suggestion
      try {
        setIsReadingSuggestion(true)
        suggestion = await fetchIncomeValidationSuggestion(proposal.id, userId)
      } catch {
        // Sem a sugestão (servidor fora, cadastro desligado): tenta de novo na próxima vez.
        autoFillStartedRef.current = false
        return
      } finally {
        setIsReadingSuggestion(false)
      }

      const notes: string[] = []

      // Valores da simulação/espelho e descrição da atividade: só nos campos vazios.
      const values = suggestion.values ?? {}
      const money = (amount: number | undefined) =>
        amount ? formatCurrencyInput(String(Math.round(amount * 100))) : ''
      const filled: string[] = []
      const fill = (current: string, next: string, setter: (value: string) => void, label: string) => {
        if (!current.trim() && next) {
          setter(next)
          filled.push(label)
        }
      }
      fill(propertyValue, money(values.propertyValue), setPropertyValue, 'valor do imóvel')
      fill(downPaymentValue, money(values.downPaymentValue), setDownPaymentValue, 'entrada')
      fill(financedAmountValue, money(values.financedAmountValue), setFinancedAmountValue, 'valor financiado')
      fill(
        financingInstallmentValue,
        money(values.financingInstallmentValue),
        setFinancingInstallmentValue,
        'prestação',
      )
      fill(activityDescription, values.activityDescription ?? '', setActivityDescription, 'descrição da atividade')
      if (filled.length > 0) {
        notes.push(`Preenchido pela simulação/espelho e pelo cadastro: ${filled.join(', ')}.`)
      }

      const firstTime = !autoFilled
      const typeWasSaved = Boolean(savedIncomeValidationData?.incomeType)
      const nextIncomeType = typeWasSaved || !firstTime ? incomeType : suggestion.incomeType ?? incomeType
      const kindById = new Map(suggestion.documents.map((document) => [document.documentId, document.kind]))
      const alreadyUsed = (documentId: string) =>
        Object.values(documentFiles).some((files) =>
          files.some((file) => matchesProposalDocumentReference(file, documentId)),
        )
      const fieldsInUse = new Set(documentFieldsFor(nextIncomeType).map((field) => field.id))
      const optionalFields = new Set(
        documentFieldsFor(nextIncomeType).filter((field) => field.optional).map((field) => field.id),
      )
      const targets = availableProposalDocuments.flatMap((document) => {
        const kind = kindById.get(document.id)
        const fieldId = kind ? incomeValidationFieldFor(kind, nextIncomeType) : null

        if (
          !fieldId ||
          !fieldsInUse.has(fieldId) ||
          // Depois da primeira vez, só os espaços obrigatórios (o opcional que o usuário esvaziou fica vazio).
          (!firstTime && optionalFields.has(fieldId)) ||
          (documentFiles[fieldId] ?? []).length > 0 ||
          alreadyUsed(document.id)
        ) {
          return []
        }

        return [{ fieldId, document }]
      })

      if (firstTime && !typeWasSaved && suggestion.incomeType) {
        setIncomeType(suggestion.incomeType)
        notes.push(`Tipo de renda identificado pelo cadastro: ${suggestion.incomeType}.`)
      }

      if (targets.length > 0) {
        try {
          setIsAutoFilling(true)
          setUploadingFieldIds([...new Set(targets.map((target) => target.fieldId))])
          beginSaveRequest()
          const copied = await copyProposalDocuments(userId, targets)
          markAutosaveScheduled()
          setDocumentFiles((currentFiles) => {
            const nextFiles = { ...currentFiles }
            for (const { fieldId, entry } of copied) {
              nextFiles[fieldId] = [...(nextFiles[fieldId] ?? []), entry]
            }
            return nextFiles
          })
          notes.push(
            copied.length === 1
              ? '1 documento da proposta foi colocado no espaço certo.'
              : `${copied.length} documentos da proposta foram colocados nos espaços certos.`,
          )
        } catch {
          toast.error('Não consegui colocar os documentos da proposta sozinho. Use "Usar documentos da proposta".')
        } finally {
          setIsAutoFilling(false)
          setUploadingFieldIds([])
          finishSaveRequest()
        }
      }

      if (
        (documentFiles.registration_form ?? []).length === 0 &&
        !suggestion.documents.some((document) => document.kind === 'ficha_cadastro')
      ) {
        notes.push('A ficha cadastro do CAIXA Aqui não está na proposta: anexe no espaço "Ficha cadastro".')
      }

      if (firstTime) {
        setAutoFilled(true)
      }
      setAutoFillNote(notes.length > 0 ? `${notes.join(' ')} Confira antes de enviar.` : null)
    })()
    // Roda só ao abrir: as demais dependências mudam com o próprio preenchimento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFinalized, isFormLocked, proposal.id, user?.id])

  useEffect(() => {
    baseFormDataRef.current = proposal.formData ?? {}
  }, [proposal.formData])

  useEffect(() => {
    if (hasPendingLocalAutosaveWork()) {
      return
    }

    isHydratingFromProposalRef.current = true
    setProducts(resolveIncomeValidationProducts(savedIncomeValidationData))
    setSeguridadeDetails(savedIncomeValidationData?.seguridadeDetails ?? DEFAULT_SEGURIDADE_DETAILS)
    setPropertyValidationType(
      savedIncomeValidationData?.propertyValidationType ?? 'Individual',
    )
    setPropertyValue(savedIncomeValidationData?.propertyValue ?? '')
    setDownPaymentValue(savedIncomeValidationData?.downPaymentValue ?? '')
    setFinancedAmountValue(savedIncomeValidationData?.financedAmountValue ?? '')
    setFinancingInstallmentValue(
      savedIncomeValidationData?.financingInstallmentValue ?? '',
    )
    setBuilderInstallmentValue(
      savedIncomeValidationData?.builderInstallmentValue ?? '',
    )
    setPostSignatureValue(savedIncomeValidationData?.postSignatureValue ?? '')
    setActivityDescription(savedIncomeValidationData?.activityDescription ?? '')
    setIncomeType(savedIncomeValidationData?.incomeType ?? 'Renda formal')
    setDocumentFiles(
      normalizeDocumentFiles(savedIncomeValidationData?.documentsByField, proposal),
    )
  }, [
    proposal.id,
    proposal.documents,
    proposal.incomeValidationDocuments,
    savedIncomeValidationData,
  ])

  useEffect(() => {
    if (!hasHydratedAutosaveRef.current) {
      hasHydratedAutosaveRef.current = true
      return
    }

    if (isHydratingFromProposalRef.current) {
      isHydratingFromProposalRef.current = false
      return
    }

    if (!user?.id || isFormLocked) {
      return
    }

    if (autosaveTimeoutRef.current !== null) {
      window.clearTimeout(autosaveTimeoutRef.current)
    }

    setAutosaveState('saving')
    markAutosaveScheduled()

    autosaveTimeoutRef.current = window.setTimeout(async () => {
      autosaveTimeoutRef.current = null
      hasScheduledAutosaveRef.current = false
      beginSaveRequest()

      try {
        await persistIncomeValidationData()
        setAutosaveState('saved')
      } catch (autosaveError) {
        setAutosaveState('error')
        toast.error(
          autosaveError instanceof Error
            ? autosaveError.message
            : 'Não foi possível salvar a validação de renda.',
        )
      } finally {
        finishSaveRequest()
      }
    }, 800)

    return () => {
      if (autosaveTimeoutRef.current !== null) {
        window.clearTimeout(autosaveTimeoutRef.current)
      }
    }
  }, [
    activityDescription,
    autoFilled,
    builderInstallmentValue,
    documentFiles,
    downPaymentValue,
    financedAmountValue,
    incomeType,
    isFormLocked,
    isFinalized,
    postSignatureValue,
    products,
    seguridadeDetails,
    propertyValidationType,
    propertyValue,
    proposal.additionalInfo,
    proposal.brokerPhone,
    proposal.client.cpf,
    proposal.client.email,
    proposal.client.name,
    proposal.client.phone,
    proposal.id,
    proposal.property.city,
    proposal.property.state,
    proposal.property.type,
    financingInstallmentValue,
    user?.id,
  ])

  useEffect(() => {
    return () => {
      const shouldFlushPendingAutosave =
        autosaveTimeoutRef.current !== null &&
        hasScheduledAutosaveRef.current &&
        !!user?.id &&
        !isFormLocked &&
        persistIncomeValidationDataRef.current !== null

      if (autosaveTimeoutRef.current !== null) {
        window.clearTimeout(autosaveTimeoutRef.current)
        autosaveTimeoutRef.current = null
      }

      if (shouldFlushPendingAutosave) {
        hasScheduledAutosaveRef.current = false
        void persistIncomeValidationDataRef.current?.().catch(() => undefined)
      }

      hasScheduledAutosaveRef.current = false
      pendingSaveRequestsRef.current = 0

      if (isFeedbackVisibleRef.current) {
        isFeedbackVisibleRef.current = false
        window.dispatchEvent(
          new CustomEvent(DASHBOARD_HEADER_FEEDBACK_EVENT, {
            detail: { visible: false },
          }),
        )
      }
    }
  }, [isFormLocked, user?.id])

  const toggleProduct = (option: (typeof PRODUCT_OPTIONS)[number]) => {
    if (isFormLocked) {
      return
    }

    setProducts((currentProducts) =>
      currentProducts.includes(option)
        ? currentProducts.filter((item) => item !== option)
        : [...currentProducts, option],
    )
  }

  const handleIncomeTypeChange = (
    nextIncomeType: (typeof INCOME_TYPE_OPTIONS)[number],
  ) => {
    if (isFormLocked || nextIncomeType === incomeType) {
      return
    }

    const hasUploadedDocuments = Object.values(documentFiles).some(
      (files) => files.length > 0,
    )

    if (!hasUploadedDocuments) {
      setIncomeType(nextIncomeType)
      return
    }

    setPendingIncomeType(nextIncomeType)
    setIsIncomeTypeChangeModalOpen(true)
  }

  const removeEmailAttachment = (targetKey: string) => {
    setEmailAttachments((currentAttachments) =>
      currentAttachments.filter((attachment) =>
        attachment.kind === 'proposal_document'
          ? attachment.documentId !== targetKey
          : attachment.tempId !== targetKey,
      ),
    )
  }

  const updateEmailRecipient = (index: number, value: string) => {
    setEmailRecipients((currentRecipients) =>
      currentRecipients.map((recipient, recipientIndex) =>
        recipientIndex === index ? value : recipient,
      ),
    )
  }

  const addEmailRecipient = () => {
    setEmailRecipients((currentRecipients) => [...currentRecipients, ''])
  }

  const removeEmailRecipient = (targetIndex: number) => {
    setEmailRecipients((currentRecipients) =>
      currentRecipients.length === 1
        ? currentRecipients
        : currentRecipients.filter((_, recipientIndex) => recipientIndex !== targetIndex),
    )
  }

  const previewProposalDocument = async (
    documentId: string,
    fallbackName: string,
  ) => {
    if (!user?.id) {
      toast.error('Usuário não autenticado para visualizar o documento.')
      return
    }

    try {
      setPreviewingDocumentKey(documentId)
      const proposalDocument = proposal.documents.find((item) => item.id === documentId)
      const incomeValidationDocument = proposal.incomeValidationDocuments.find(
        (item) => item.id === documentId,
      )
      const currentDocument = proposalDocument ?? incomeValidationDocument
      const result = await viewProposalDocument(proposal.id, documentId, user.id)

      setDocumentPreview({
        fileName:
          proposalDocumentNameOverrides[documentId] ??
          currentDocument?.displayName ??
          currentDocument?.originalFilename ??
          fallbackName,
        kind: inferDocumentKindFromContent(
          currentDocument?.contentType ?? 'application/pdf',
          currentDocument?.filename ?? fallbackName,
        ),
        url: result.url,
      })
    } catch (previewError) {
      toast.error(
        previewError instanceof Error
          ? previewError.message
          : 'Não foi possível visualizar o documento.',
      )
    } finally {
      setPreviewingDocumentKey(null)
    }
  }

  const downloadStoredDocument = async (
    documentId: string,
    fallbackName: string,
  ) => {
    if (!user?.id) {
      toast.error('Usuário não autenticado para baixar o documento.')
      return
    }

    try {
      setDownloadingDocumentId(documentId)
      const result = await downloadProposalDocument(proposal.id, documentId, user.id)
      const url = URL.createObjectURL(result.blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename || fallbackName || 'documento'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (downloadError) {
      toast.error(
        downloadError instanceof Error
          ? downloadError.message
          : 'Não foi possível baixar o documento.',
      )
    } finally {
      setDownloadingDocumentId(null)
    }
  }

  const startEditingProposalDocumentName = (
    documentId: string,
    currentName: string,
  ) => {
    setEditingProposalDocumentId(documentId)
    setEditingProposalDocumentName(currentName)
  }

  const cancelEditingProposalDocumentName = () => {
    setEditingProposalDocumentId(null)
    setEditingProposalDocumentName('')
  }

  const saveProposalDocumentName = async (documentId: string) => {
    if (!user?.id) {
      toast.error('Usuário não autenticado para renomear o documento.')
      return
    }

    const nextName = editingProposalDocumentName.trim()
    if (!nextName) {
      toast.error('Informe um nome para o documento.')
      return
    }

    try {
      setRenamingProposalDocumentId(documentId)
      await renameProposalDocument(proposal.id, documentId, user.id, nextName)
      setProposalDocumentNameOverrides((currentOverrides) => ({
        ...currentOverrides,
        [documentId]: nextName,
      }))
      cancelEditingProposalDocumentName()
      toast.success('Nome do documento atualizado.')
    } catch (renameError) {
      toast.error(
        renameError instanceof Error
          ? renameError.message
          : 'Não foi possível atualizar o nome do documento.',
      )
    } finally {
      setRenamingProposalDocumentId(null)
    }
  }

  const previewEmailAttachment = async (attachment: EmailAttachment) => {
    if (attachment.kind === 'proposal_document') {
      await previewProposalDocument(attachment.documentId, attachment.name)
      return
    }

    try {
      setPreviewingDocumentKey(attachment.tempId)
      setDocumentPreview({
        fileName: attachment.name,
        kind: inferDocumentKindFromContent(
          attachment.contentType ?? 'application/pdf',
          attachment.name,
        ),
        url: `data:${attachment.contentType ?? 'application/octet-stream'};base64,${attachment.base64Content}`,
      })
    } finally {
      setPreviewingDocumentKey(null)
    }
  }

  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
      {documentPreview ? (
        <ProposalDocumentPreviewModal
          fileName={documentPreview.fileName}
          kind={documentPreview.kind}
          url={documentPreview.url}
          onClose={() => setDocumentPreview(null)}
        />
      ) : null}

      <div className="flex items-center gap-2 text-primary">
        <Icon name="fact_check" size={22} />
        <h3 className="text-headline-md font-semibold text-on-surface">
          Validação de Renda
        </h3>
      </div>

      <p className="mt-2 text-body-sm text-on-surface-variant">
        Preencha as informações obrigatórias desta etapa e organize a documentação
        que será anexada ao processo.
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <div className="flex h-full flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Produto
          </span>
          <div className="flex-1 rounded-xl border border-outline-variant bg-surface p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {PRODUCT_OPTIONS.map((option) => {
                const isSelected = products.includes(option)

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleProduct(option)}
                    aria-pressed={isSelected}
                    disabled={isFormLocked}
                    className={`flex min-h-9 items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${
                      isSelected
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary/50'
                    } ${isFormLocked ? 'cursor-not-allowed opacity-60' : ''}`}
                  >
                    <span className="text-body-sm">{option}</span>
                    <span
                      className={`flex h-4 w-4 flex-none items-center justify-center rounded-full border transition-all ${
                        isSelected
                          ? 'border-primary bg-primary text-white'
                          : 'border-outline-variant text-transparent'
                      }`}
                    >
                      <Icon name="check" size={12} />
                    </span>
                  </button>
                )
              })}
            </div>

            {hasSeguridadeSelected ? (
              <label className="mt-4 flex flex-col gap-2">
                <span className="text-label-md font-semibold text-on-surface">
                  Detalhes da seguridade
                </span>
                <input
                  type="text"
                  value={seguridadeDetails}
                  onChange={(event) =>
                    setSeguridadeDetails(event.target.value.slice(0, 500))
                  }
                  disabled={isFormLocked}
                  maxLength={500}
                  placeholder="Descreva as informações da seguridade."
                  className="rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </label>
            ) : null}
          </div>
        </div>

        <div className="flex h-full flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Informações extras
          </span>
          <div className="flex-1 rounded-xl border border-outline-variant bg-surface p-3">
            <div className="space-y-3 rounded-lg bg-surface-container-low px-3 py-3">
              <div>
                <p className="text-label-sm font-semibold text-on-surface-variant">
                  Localização do imóvel
                </p>
                <p className="mt-1 text-body-sm text-on-surface">{propertyCity}</p>
              </div>

              <div>
                <p className="text-label-sm font-semibold text-on-surface-variant">
                  E-mail do cliente
                </p>
                <p className="mt-1 break-all text-body-sm text-on-surface">
                  {clientEmail}
                </p>
              </div>

              <div>
                <p className="text-label-sm font-semibold text-on-surface-variant">
                  Telefone do cliente
                </p>
                <p className="mt-1 text-body-sm text-on-surface">{clientPhone}</p>
              </div>
            </div>
          </div>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Valor do imóvel
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={propertyValue}
            onChange={handleCurrencyChange(setPropertyValue)}
            disabled={isFormLocked}
            placeholder="R$ 0,00"
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Valor da entrada
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={downPaymentValue}
            onChange={handleCurrencyChange(setDownPaymentValue)}
            disabled={isFormLocked}
            placeholder="R$ 0,00"
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Prestação do financiamento
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={financingInstallmentValue}
            onChange={handleCurrencyChange(setFinancingInstallmentValue)}
            disabled={isFormLocked}
            placeholder="R$ 0,00"
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Tipo do imóvel
          </span>
          <div className="flex flex-col gap-3 sm:flex-row">
          {(['Individual', 'Na Planta'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setPropertyValidationType(option)}
              disabled={isFormLocked}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-label-md font-semibold transition-all ${
                propertyValidationType === option
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-primary/50'
              } ${isFormLocked ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                  propertyValidationType === option
                    ? 'border-primary bg-primary text-white'
                    : 'border-outline-variant'
                }`}
              >
                {propertyValidationType === option ? (
                  <span className="h-2 w-2 rounded-full bg-white" />
                ) : null}
              </span>
              {option}
            </button>
          ))}
        </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Valor Financiado
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={financedAmountValue}
            onChange={handleCurrencyChange(setFinancedAmountValue)}
            disabled={isFormLocked}
            placeholder="R$ 0,00"
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>
      </div>

      {propertyValidationType === 'Na Planta' ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-label-md font-semibold text-on-surface">
              Valor da prestação a ser paga à construtora
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={builderInstallmentValue}
              onChange={handleCurrencyChange(setBuilderInstallmentValue)}
              disabled={isFormLocked}
              placeholder="R$ 0,00"
              className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-label-md font-semibold text-on-surface">
              Valor pago após assinatura do contrato
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={postSignatureValue}
              onChange={handleCurrencyChange(setPostSignatureValue)}
              disabled={isFormLocked}
              placeholder="R$ 0,00"
              className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>
        </div>
      ) : null}

      <div className="mt-6 grid gap-5">
        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Descrição detalhada da atividade
          </span>
          <textarea
            value={activityDescription}
            onChange={(event) =>
              setActivityDescription(event.target.value.slice(0, 10000))
            }
            disabled={isFormLocked}
            rows={8}
            maxLength={10000}
            placeholder="Descreva a atividade que gera a renda do cliente, ocupação e telefones atualizados."
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <span className="text-right text-body-sm text-on-surface-variant">
            {activityDescription.length}/10000 caracteres
          </span>
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Tipo de renda
          </span>
          <select
            value={incomeType}
            onChange={(event) =>
              handleIncomeTypeChange(
                event.target.value as (typeof INCOME_TYPE_OPTIONS)[number],
              )
            }
            disabled={isFormLocked}
            className="rounded-xl border border-outline-variant bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            {INCOME_TYPE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-6 rounded-xl border border-outline-variant bg-surface-container-low p-5">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="attach_file" size={20} />
          <h4 className="text-label-lg font-semibold text-on-surface">
            Documentos
          </h4>
        </div>

        <p className="mt-2 text-body-sm text-on-surface-variant">
          Anexe a documentação necessária para a etapa de validação de renda.
        </p>

        {isReadingSuggestion ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-body-sm text-on-surface">
            <Icon name="progress_activity" size={18} className="animate-spin text-primary" />
            Lendo os documentos da proposta para preencher a validação. Na primeira vez pode levar até 1 minuto: fique nesta tela.
          </div>
        ) : isAutoFilling ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-body-sm text-on-surface">
            <Icon name="progress_activity" size={18} className="animate-spin text-primary" />
            Colocando os documentos da proposta nos espaços certos...
          </div>
        ) : autoFillNote ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-body-sm text-on-surface">
            <Icon name="auto_awesome" size={18} className="mt-0.5 text-primary" />
            <span className="flex-1">{autoFillNote}</span>
            <button
              type="button"
              onClick={() => setAutoFillNote(null)}
              className="text-on-surface-variant hover:text-on-surface"
              aria-label="Fechar aviso"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        ) : null}

        <div className="mt-4 rounded-xl border border-outline-variant bg-surface-container p-4">
          <p className="text-label-md font-semibold text-on-surface">
            Instruções para envio
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-body-sm text-on-surface-variant">
            <li>Anexe os documentos de identidade de todos os clientes da proposta.</li>
            <li>Inclua os comprovantes de renda conforme o tipo de renda selecionado.</li>
          </ul>
        </div>

        <div className="mt-5 grid gap-4">
          {documentFields.map((field) => {
            const files = documentFiles[field.id] ?? []
            const isUploading = uploadingFieldIds.includes(field.id)

            return (
              <div
                key={field.id}
                className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4"
              >
                <div className="flex flex-col gap-2">
                  <p className="text-label-md font-semibold text-on-surface">
                    {field.label}
                    {field.optional ? (
                      <span className="ml-2 text-body-sm font-medium text-on-surface-variant">
                        (opcional)
                      </span>
                    ) : null}
                  </p>
                  <p className="text-body-sm text-on-surface-variant">
                    {field.instructions}
                  </p>
                </div>

                <input
                  ref={(element) => {
                    inputRefs.current[field.id] = element
                  }}
                  type="file"
                  multiple
                  className="sr-only"
                  disabled={isFormLocked}
                  onChange={handleFilesChange(field.id)}
                />

                <button
                  type="button"
                  onClick={() => openFilePicker(field.id)}
                  disabled={isFormLocked || isUploading}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl border border-outline px-4 py-3 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon
                    name={isUploading ? 'progress_activity' : 'upload_file'}
                    size={20}
                    className={isUploading ? 'animate-spin' : undefined}
                  />
                  {isUploading
                    ? 'Enviando arquivos...'
                    : files.length > 0
                      ? 'Adicionar mais arquivos'
                      : 'Adicionar arquivos'}
                </button>

                <button
                  type="button"
                  onClick={() => openProposalDocumentsPicker(field.id)}
                  disabled={isFormLocked || availableProposalDocuments.length === 0}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl border border-outline px-4 py-3 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon name="folder_open" size={20} />
                  Usar documentos da proposta
                </button>

                <div className="mt-4 rounded-xl border border-dashed border-outline-variant bg-surface p-4">
                  {isUploading ? (
                    <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-3 text-primary">
                      <Icon
                        name="progress_activity"
                        size={18}
                        className="animate-spin"
                      />
                      <div>
                        <p className="text-body-md font-medium">Enviando documento...</p>
                        <p className="text-body-sm text-on-surface-variant">
                          Aguarde a conclusao do upload para continuar.
                        </p>
                      </div>
                    </div>
                  ) : files.length > 0 ? (
                    <div className="space-y-3">
                      {files.map((document, index) => (
                        (() => {
                          const documentPreviewKey = document.id ?? `${field.id}-${document.name}-${index}`
                          const canRemoveDocument =
                            !document.id ||
                            !isValidationOwnedDocument(document) ||
                            canDeleteIncomeValidationDocument(document.id)

                          return (
                        <div
                          key={`${field.id}-${document.id ?? document.name}-${index}`}
                          className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2"
                        >
                          <div className="min-w-0 overflow-hidden">
                            <p className="truncate text-body-md font-medium text-on-surface">
                              {document.name}
                            </p>
                            <p className="text-body-sm text-on-surface-variant">
                              {(((document.sizeBytes ?? 0) || 0) / 1024 / 1024).toFixed(2)} MB
                            </p>
                          </div>
                          <div className="shrink-0 flex items-center gap-1">
                            {document.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void downloadStoredDocument(document.id!, document.name)}
                                  disabled={downloadingDocumentId === document.id}
                                  className="rounded-lg p-2 text-on-surface-variant transition-all hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                                  aria-label={`Baixar ${document.name}`}
                                >
                                  <Icon
                                    name={
                                      downloadingDocumentId === document.id
                                        ? 'progress_activity'
                                        : 'download'
                                    }
                                    size={18}
                                    className={
                                      downloadingDocumentId === document.id
                                        ? 'animate-spin'
                                        : undefined
                                    }
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void previewProposalDocument(document.id!, document.name)}
                                  disabled={previewingDocumentKey === documentPreviewKey}
                                  className="rounded-lg p-2 text-on-surface-variant transition-all hover:bg-primary/10 hover:text-primary"
                                  aria-label={`Visualizar ${document.name}`}
                                >
                                  <Icon
                                    name={
                                      previewingDocumentKey === documentPreviewKey
                                        ? 'progress_activity'
                                        : 'visibility'
                                    }
                                    size={18}
                                    className={
                                      previewingDocumentKey === documentPreviewKey
                                        ? 'animate-spin'
                                        : undefined
                                    }
                                  />
                                </button>
                              </>
                            ) : null}
                            {(!isFinalized || isAdmin) && canRemoveDocument ? (
                              <button
                                type="button"
                                onClick={() => void removeDocument(field.id, index)}
                                disabled={isFormLocked}
                                className="rounded-lg p-2 text-on-surface-variant transition-all hover:bg-error/10 hover:text-error"
                                aria-label={`Remover ${document.name}`}
                              >
                                <Icon name="delete" size={18} />
                              </button>
                            ) : null}
                          </div>
                        </div>
                          )
                        })()
                      ))}
                    </div>
                  ) : (
                    <p className="text-body-md text-on-surface-variant">
                      Nenhum arquivo adicionado para este item.
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 p-4 shadow-[0px_8px_24px_rgba(0,0,0,0.08)]">
          <p className="text-label-md font-semibold text-on-surface">
            Fluxo de validação
          </p>
          <p className="mt-2 text-body-md font-medium text-on-surface">
            A validação será realizada mediante contato com o cliente. Em um
            segundo momento, haverá o atendimento comercial presencial ou por
            telefone.
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-body-sm text-on-surface-variant">
            {autosaveState === 'saving'
              ? 'Salvando automaticamente...'
              : autosaveState === 'saved'
              ? 'Dados salvos automaticamente.'
              : autosaveState === 'error'
              ? 'Falha ao salvar automaticamente.'
              : 'As alterações desta etapa são salvas automaticamente.'}
          </p>
        </div>

        <div className="mt-6 flex flex-col items-end gap-2">
          {isFinalized ? (
            <p className="text-body-sm text-primary">
              Validação de renda finalizada. Esta etapa não pode mais ser alterada.
            </p>
          ) : (
            <p className="text-body-sm text-on-surface-variant">
              O botão será liberado quando todos os campos e documentos forem preenchidos.
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            {!isFinalized ? (
              <button
                type="button"
                disabled={!canFinalizeIncomeValidation}
                onClick={() => setIsFinalizeModalOpen(true)}
                className="rounded-xl bg-primary px-5 py-3 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
              >
                Finalizar
              </button>
            ) : null}
          </div>
        </div>

        {isAdmin && isFinalized ? (
          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEmailRecipients([TEST_EMAIL_TO])
                setEmailBodyDraft(defaultEmailText)
                setIsEditingEmailBody(false)
                setEmailAttachments(buildInitialEmailAttachments(documentFiles))
                setIsSendEmailModalOpen(true)
              }}
              className="rounded-xl bg-primary px-5 py-3 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container"
            >
              Enviar
            </button>
          </div>
        ) : null}
      </div>

      {isFinalizeModalOpen
        ? createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4">
          <div className="w-full max-w-xl rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_24px_60px_rgba(0,0,0,0.25)]">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-full bg-orange-500/16 p-2 text-orange-400">
                <Icon name="warning" size={22} />
              </div>
              <div className="flex-1">
                <h4 className="text-title-lg font-semibold text-on-surface">
                  Confirmar finalização
                </h4>
                <p className="mt-2 text-body-md text-on-surface-variant">
                  Se a validação de renda for finalizada, não poderá ser alterada e
                  será disponibilizada para envio.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsFinalizeModalOpen(false)}
                className="rounded-xl border border-outline px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    setAutosaveState('saving')
                    beginSaveRequest()
                    await finalizeIncomeValidation()
                    setAutosaveState('saved')
                    onFinalize()
                    setIsFinalizeModalOpen(false)
                  } catch (finalizeError) {
                    setAutosaveState('error')
                    toast.error(
                      finalizeError instanceof Error
                        ? finalizeError.message
                        : 'Não foi possível finalizar a validação de renda.',
                    )
                  } finally {
                    finishSaveRequest()
                  }
                }}
                className="rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container"
              >
                Confirmar finalização
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}

      {isIncomeTypeChangeModalOpen
        ? createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4">
          <div className="w-full max-w-xl rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_24px_60px_rgba(0,0,0,0.25)]">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-full bg-orange-500/16 p-2 text-orange-400">
                <Icon name="warning" size={22} />
              </div>
              <div className="flex-1">
                <h4 className="text-title-lg font-semibold text-on-surface">
                  Alterar tipo de renda
                </h4>
                <p className="mt-2 text-body-md text-on-surface-variant">
                  Ao alterar o tipo de renda, os documentos anexados nesta etapa serão
                  excluídos para que você reenvie os documentos compatíveis com a nova renda.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={isClearingIncomeTypeDocuments}
                onClick={() => {
                  setIsIncomeTypeChangeModalOpen(false)
                  setPendingIncomeType(null)
                }}
                className="rounded-xl border border-outline px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isClearingIncomeTypeDocuments || pendingIncomeType === null}
                onClick={async () => {
                  if (pendingIncomeType === null) {
                    return
                  }

                  try {
                    setIsClearingIncomeTypeDocuments(true)
                    await clearIncomeValidationDocumentsForIncomeTypeChange(
                      pendingIncomeType,
                    )
                    setIsIncomeTypeChangeModalOpen(false)
                    setPendingIncomeType(null)
                    toast.success('Tipo de renda alterado e documentos removidos.')
                  } catch (changeError) {
                    toast.error(
                      changeError instanceof Error
                        ? changeError.message
                        : 'Não foi possível alterar o tipo de renda.',
                    )
                  } finally {
                    setIsClearingIncomeTypeDocuments(false)
                  }
                }}
                className="rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isClearingIncomeTypeDocuments ? 'Alterando...' : 'Confirmar alteração'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}

      {proposalDocumentsPickerFieldId
        ? createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4">
          <div className="relative flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_24px_60px_rgba(0,0,0,0.25)]">
            {isSubmittingProposalDocumentsPicker ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-container-lowest/80 backdrop-blur-[1px]">
                <div className="flex items-center gap-3 rounded-xl border border-outline-variant bg-surface px-4 py-3 text-on-surface shadow-[0px_8px_24px_rgba(0,0,0,0.08)]">
                  <Icon name="progress_activity" size={18} className="animate-spin text-primary" />
                  <div>
                    <p className="text-body-md font-semibold">Adicionando documentos...</p>
                    <p className="text-body-sm text-on-surface-variant">
                      Aguarde a conclusão do envio.
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
            <div className="border-b border-outline-variant px-5 py-4">
              <h4 className="text-title-lg font-semibold text-on-surface">
                Usar documentos da proposta
              </h4>
              <p className="mt-1 text-body-sm text-on-surface-variant">
                Selecione um ou mais documentos já enviados na proposta para reutilizar
                neste campo.
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {availableProposalDocuments.length > 0 ? (
                <div className="space-y-3">
                  {availableProposalDocuments.map((document) => {
                    const isSelected = selectedProposalDocumentIds.includes(document.id)
                    const displayName =
                      document.displayName || document.originalFilename || document.filename
                    const isEditingName = editingProposalDocumentId === document.id
                    const isRenamingName = renamingProposalDocumentId === document.id

                    return (
                      <div
                        key={document.id}
                        onClick={() => {
                          if (!isSubmittingProposalDocumentsPicker) {
                            toggleProposalDocumentSelection(document.id)
                          }
                        }}
                        className={`grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border px-4 py-3 text-left transition-all ${
                          isSelected
                            ? 'border-primary bg-primary/10'
                            : 'border-outline-variant bg-surface hover:border-primary/40'
                        } ${isSubmittingProposalDocumentsPicker ? 'cursor-not-allowed opacity-60' : ''}`}
                        role="button"
                        tabIndex={isSubmittingProposalDocumentsPicker ? -1 : 0}
                        onKeyDown={(event) => {
                          if (
                            !isSubmittingProposalDocumentsPicker &&
                            (event.key === 'Enter' || event.key === ' ')
                          ) {
                            event.preventDefault()
                            toggleProposalDocumentSelection(document.id)
                          }
                        }}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                            isSelected
                              ? 'border-primary bg-primary text-white'
                              : 'border-outline-variant text-transparent'
                          }`}
                        >
                          <Icon name="check" size={12} />
                        </span>
                        <span className="min-w-0">
                          {isEditingName ? (
                            <span className="block">
                              <input
                                type="text"
                                value={editingProposalDocumentName}
                                onChange={(event) =>
                                  setEditingProposalDocumentName(event.target.value)
                                }
                                onClick={(event) => event.stopPropagation()}
                                onKeyDown={(event) => {
                                  event.stopPropagation()

                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    void saveProposalDocumentName(document.id)
                                  }

                                  if (event.key === 'Escape') {
                                    event.preventDefault()
                                    cancelEditingProposalDocumentName()
                                  }
                                }}
                                disabled={isRenamingName}
                                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
                              />
                              <span className="mt-2 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void saveProposalDocumentName(document.id)
                                  }}
                                  disabled={isRenamingName || !editingProposalDocumentName.trim()}
                                  className="rounded-lg bg-primary px-3 py-1.5 text-label-sm font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {isRenamingName ? 'Salvando...' : 'Salvar nome'}
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    cancelEditingProposalDocumentName()
                                  }}
                                  disabled={isRenamingName}
                                  className="rounded-lg border border-outline px-3 py-1.5 text-label-sm font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Cancelar
                                </button>
                              </span>
                            </span>
                          ) : (
                            <span className="block truncate text-body-md font-medium text-on-surface">
                              {displayName}
                            </span>
                          )}
                          <span className="mt-1 block text-body-sm text-on-surface-variant">
                            {((document.sizeBytes || 0) / 1024 / 1024).toFixed(2)} MB
                          </span>
                          <span className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void previewProposalDocument(document.id, displayName)
                              }}
                              disabled={isSubmittingProposalDocumentsPicker}
                              className="rounded-lg border border-outline px-3 py-1.5 text-label-sm font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Visualizar
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void downloadStoredDocument(document.id, displayName)
                              }}
                              disabled={
                                isSubmittingProposalDocumentsPicker ||
                                downloadingDocumentId === document.id
                              }
                              className="rounded-lg border border-outline px-3 py-1.5 text-label-sm font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {downloadingDocumentId === document.id
                                ? 'Baixando...'
                                : 'Baixar'}
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                startEditingProposalDocumentName(document.id, displayName)
                              }}
                              disabled={isSubmittingProposalDocumentsPicker || isRenamingName}
                              className="rounded-lg border border-outline px-3 py-1.5 text-label-sm font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Editar nome
                            </button>
                          </span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-body-md text-on-surface-variant">
                  Nenhum documento disponível na proposta para reutilização.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-outline-variant px-5 py-4">
              <button
                type="button"
                disabled={isSubmittingProposalDocumentsPicker}
                onClick={() => {
                  setProposalDocumentsPickerFieldId(null)
                  setSelectedProposalDocumentIds([])
                  cancelEditingProposalDocumentName()
                }}
                className="rounded-xl border border-outline px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  selectedProposalDocumentIds.length === 0 ||
                  isSubmittingProposalDocumentsPicker
                }
                onClick={attachSelectedProposalDocuments}
                className="rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmittingProposalDocumentsPicker
                  ? 'Adicionando...'
                  : 'Adicionar selecionados'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}

      {isSendEmailModalOpen
        ? createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_24px_60px_rgba(0,0,0,0.28)]">
            <div className="shrink-0 border-b border-outline-variant bg-surface-container px-5 py-3">
              <p className="text-label-md font-semibold text-on-surface">
                Pré-visualização do e-mail
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-surface-container-lowest px-5 py-4">
              <div className="space-y-3">
                <div className="border-b border-outline-variant pb-3">
                  <div className="flex items-start gap-3">
                    <span className="min-w-16 pt-3 text-body-sm font-medium text-on-surface-variant">
                      Para
                    </span>
                    <div className="flex-1 space-y-2">
                      {emailRecipients.map((recipient, index) => {
                        const recipientHasError =
                          recipient.trim().length > 0 && !isValidEmail(recipient)

                        return (
                          <div key={`recipient-${index}`} className="flex items-center gap-2">
                            <input
                              type="email"
                              value={recipient}
                              onChange={(event) =>
                                updateEmailRecipient(index, event.target.value)
                              }
                              placeholder="destinatario@empresa.com"
                              className={`w-full rounded-xl border bg-surface px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:ring-2 ${
                                recipientHasError
                                  ? 'border-error text-error focus:border-error focus:ring-error/20'
                                  : 'border-outline-variant focus:border-primary focus:ring-primary/20'
                              }`}
                            />
                            {emailRecipients.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => removeEmailRecipient(index)}
                                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-outline text-on-surface-variant transition-all hover:border-error/40 hover:bg-error/10 hover:text-error"
                                aria-label="Remover destinatário"
                              >
                                <Icon name="close" size={18} />
                              </button>
                            ) : null}
                            {index === emailRecipients.length - 1 ? (
                              <button
                                type="button"
                                onClick={addEmailRecipient}
                                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-outline text-primary transition-all hover:bg-surface-container"
                                aria-label="Adicionar destinatário"
                              >
                                <Icon name="add" size={18} />
                              </button>
                            ) : null}
                          </div>
                        )
                      })}
                      {hasInvalidEmailRecipients ? (
                        <p className="text-body-sm text-error">
                          Preencha todos os destinatários com e-mails válidos.
                        </p>
                      ) : !hasAtLeastOneEmailRecipient ? (
                        <p className="text-body-sm text-error">
                          Informe ao menos um destinatário para enviar o e-mail.
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 border-b border-outline-variant pb-3">
                  <span className="min-w-16 text-body-sm font-medium text-on-surface-variant">
                    Assunto
                  </span>
                  <span className="text-body-md text-on-surface">{emailSubject}</span>
                </div>

                <div className="rounded-2xl border border-outline-variant bg-surface p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <p className="text-label-md font-semibold text-on-surface">
                      Corpo do e-mail
                    </p>
                    <button
                      type="button"
                      disabled={isSendingTestEmail}
                      onClick={() => {
                        setEmailBodyDraft(emailText)
                        setIsEditingEmailBody((currentValue) => !currentValue)
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-outline px-3 py-2 text-label-sm font-semibold text-primary transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Icon name="edit" size={16} />
                      {isEditingEmailBody ? 'Concluir edição' : 'Editar'}
                    </button>
                  </div>

                  <div className="text-body-md leading-8 text-on-surface">
                    {isEditingEmailBody ? (
                      <textarea
                        value={emailBodyDraft}
                        onChange={(event) => setEmailBodyDraft(event.target.value)}
                        rows={18}
                        className="min-h-[420px] w-full resize-y rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-4 text-body-md leading-8 text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
                      />
                    ) : (
                      <div className="space-y-4">
                        {emailText.split('\n').map((line, index) =>
                          line.length > 0 ? (
                            <p
                              key={`${line}-${index}`}
                              className="break-words whitespace-pre-wrap"
                            >
                              {line}
                            </p>
                          ) : (
                            <div key={`spacer-${index}`} className="h-3" />
                          ),
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-outline-variant bg-surface p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-label-md font-semibold text-on-surface">
                      Anexos do e-mail
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-outline px-3 py-2 text-label-sm font-semibold text-primary transition-all hover:bg-surface-container">
                      <Icon name="attach_file" size={18} />
                      Adicionar arquivo
                      <input
                        type="file"
                        multiple
                        className="sr-only"
                        onChange={async (event) => {
                          const selectedFiles = Array.from(event.target.files ?? [])
                          event.target.value = ''

                          if (selectedFiles.length === 0) {
                            return
                          }

                          try {
                            const uploadedAttachments = await Promise.all(
                              selectedFiles.map((file) => fileToEmailAttachment(file)),
                            )
                            setEmailAttachments((currentAttachments) => [
                              ...currentAttachments,
                              ...uploadedAttachments,
                            ])
                          } catch {
                            toast.error('Não foi possível preparar os anexos do e-mail.')
                          }
                        }}
                      />
                    </label>
                  </div>

                  <div className="mt-4 space-y-2">
                    {emailAttachments.length > 0 ? (
                      emailAttachments.map((attachment) => {
                        const attachmentKey =
                          attachment.kind === 'proposal_document'
                            ? attachment.documentId
                            : attachment.tempId

                        return (
                          <div
                            key={attachmentKey}
                            className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2"
                          >
                            <div className="min-w-0 overflow-hidden">
                              <p className="truncate text-body-md font-medium text-on-surface">
                                {attachment.name}
                              </p>
                              <p className="text-body-sm text-on-surface-variant">
                                {attachment.kind === 'proposal_document'
                                  ? 'Arquivo da proposta'
                                  : 'Arquivo extra do e-mail'}
                              </p>
                            </div>
                            <div className="shrink-0 flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isSendingTestEmail}
                                onClick={() => void previewEmailAttachment(attachment)}
                                className="rounded-lg p-2 text-on-surface-variant transition-all hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                                aria-label={`Visualizar ${attachment.name}`}
                              >
                                <Icon
                                  name={
                                    previewingDocumentKey === attachmentKey
                                      ? 'progress_activity'
                                      : 'visibility'
                                  }
                                  size={18}
                                  className={
                                    previewingDocumentKey === attachmentKey
                                      ? 'animate-spin'
                                      : undefined
                                  }
                                />
                              </button>
                              <button
                                type="button"
                                disabled={isSendingTestEmail}
                                onClick={() => removeEmailAttachment(attachmentKey)}
                                className="rounded-lg p-2 text-on-surface-variant transition-all hover:bg-error/10 hover:text-error disabled:cursor-not-allowed disabled:opacity-60"
                                aria-label={`Remover ${attachment.name} do e-mail`}
                              >
                                <Icon name="delete" size={18} />
                              </button>
                            </div>
                          </div>
                        )
                      })
                    ) : (
                      <p className="text-body-sm text-on-surface-variant">
                        Nenhum anexo selecionado para este e-mail.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex justify-end gap-3 border-t border-outline-variant bg-surface-container px-5 py-4">
              <button
                type="button"
                disabled={isSendingTestEmail}
                onClick={() => setIsSendEmailModalOpen(false)}
                className="rounded-xl border border-outline bg-surface-container-lowest px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:border-primary/50 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  isSendingTestEmail ||
                  !hasAtLeastOneEmailRecipient ||
                  hasInvalidEmailRecipients
                }
                onClick={async () => {
                  try {
                    if (!hasAtLeastOneEmailRecipient || hasInvalidEmailRecipients) {
                      toast.error(
                        !hasAtLeastOneEmailRecipient
                          ? 'Informe ao menos um destinatário.'
                          : 'Preencha todos os destinatários com e-mails válidos.',
                      )
                      return
                    }
                    setIsSendingTestEmail(true)
                    await handleSendTestEmail()
                    toast.success('E-mail enviado com sucesso.')
                    setIsSendEmailModalOpen(false)
                  } catch (sendError) {
                    toast.error(
                      sendError instanceof Error
                        ? sendError.message
                        : 'Não foi possível enviar o e-mail de teste.',
                    )
                  } finally {
                    setIsSendingTestEmail(false)
                  }
                }}
                className="rounded-xl bg-[#0b57d0] px-4 py-2.5 text-label-md font-semibold text-white transition-all hover:bg-[#0842a0] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSendingTestEmail ? 'Enviando...' : 'Confirmar envio'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}
    </section>
  )
}
