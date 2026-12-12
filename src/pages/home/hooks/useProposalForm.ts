import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../../contexts/auth-context'
import { formatBrazilianPhone, formatCpf } from '../../../lib/phone'
import { supabase } from '../../../lib/supabase'
import { fileKey } from '../lib/proposalUtils'
import {
  isSupportedFile,
  validateClientCpfValue,
  validateClientEmailValue,
  validateClientPhoneValue,
  validateRequiredDocuments,
} from '../lib/proposalValidation'
import {
  filesToSubmissionDocuments,
  submitProposalToBot,
} from '../lib/submitProposal'
import {
  PROPERTY_TYPE_OPTIONS,
  type PropertyType,
  type ProposalBank,
} from '../types/proposal'
import { useCityCombobox } from './useCityCombobox'

const PROPOSAL_DRAFT_STORAGE_KEY = 'proposal-form-draft'

type ProposalFormDraft = {
  clientName: string
  clientCpf: string
  clientPhone: string
  clientEmail: string
  brokerPhone: string
  propertyType: PropertyType
  propertyState: string
  selectedBank: ProposalBank | ''
  city: string
  additionalInfo: string
  informalIncome?: string
  informalStartMonth?: string
}

export function useProposalForm() {
  const navigate = useNavigate()
  const { currentUserProfile } = useAuth()

  const [clientName, setClientName] = useState('')
  const [clientCpf, setClientCpf] = useState('')
  const [clientCpfError, setClientCpfError] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [clientPhoneError, setClientPhoneError] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [brokerPhone, setBrokerPhone] = useState('')
  const [propertyType, setPropertyType] = useState<PropertyType>('Novo')
  const [propertyState, setPropertyState] = useState('')
  const [selectedBank, setSelectedBank] = useState<ProposalBank | ''>('')
  const [bankError, setBankError] = useState('')
  const [extraFiles, setExtraFiles] = useState<File[]>([])
  const [additionalInfo, setAdditionalInfo] = useState('')
  const [informalIncome, setInformalIncome] = useState('')
  const [informalStartMonth, setInformalStartMonth] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const hasHydratedDraftRef = useRef(false)
  const cityCombobox = useCityCombobox(propertyState)

  const handleClientCpfChange = useCallback(
    (value: string) => {
      setClientCpf(formatCpf(value))
      if (clientCpfError) {
        setClientCpfError('')
      }
    },
    [clientCpfError],
  )

  const handleClientPhoneChange = useCallback(
    (value: string) => {
      setClientPhone(formatBrazilianPhone(value))
      if (clientPhoneError) {
        setClientPhoneError('')
      }
    },
    [clientPhoneError],
  )

  const handleClientEmailChange = useCallback(
    (value: string) => {
      setClientEmail(value)
      if (emailError) {
        setEmailError('')
      }
    },
    [emailError],
  )

  const validateClientEmail = useCallback(() => {
    const error = validateClientEmailValue(clientEmail)
    setEmailError(error ?? '')
    return error === null
  }, [clientEmail])

  const validateClientCpf = useCallback(() => {
    const error = validateClientCpfValue(clientCpf)
    setClientCpfError(error ?? '')
    return error === null
  }, [clientCpf])

  const validateClientPhone = useCallback(() => {
    const error = validateClientPhoneValue(clientPhone)
    setClientPhoneError(error ?? '')
    return error === null
  }, [clientPhone])

  const validateSelectedBank = useCallback(() => {
    const isValid = selectedBank.trim().length > 0
    setBankError(isValid ? '' : 'Selecione o banco antes de enviar.')
    return isValid
  }, [selectedBank])

  const addExtraFiles = useCallback((selectedFiles: File[]) => {
    const unsupportedFiles = selectedFiles.filter((file) => !isSupportedFile(file))
    const supportedFiles = selectedFiles.filter(isSupportedFile)

    if (unsupportedFiles.length > 0) {
      toast.error(
        `Arquivo(s) com extensão não suportada: ${unsupportedFiles
          .map((file) => file.name)
          .join(', ')}`,
      )
    }

    setExtraFiles((currentFiles) => {
      const currentFileKeys = new Set(currentFiles.map(fileKey))
      const newFiles = supportedFiles.filter(
        (file) => !currentFileKeys.has(fileKey(file)),
      )

      return [...currentFiles, ...newFiles]
    })
  }, [])

  const handleExtraFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      addExtraFiles(Array.from(event.target.files ?? []))
      event.target.value = ''
    },
    [addExtraFiles],
  )

  const removeExtraFile = useCallback((fileToRemove: File) => {
    setExtraFiles((currentFiles) =>
      currentFiles.filter((file) => fileKey(file) !== fileKey(fileToRemove)),
    )
  }, [])

  const { validateCity, validateState } = cityCombobox

  useEffect(() => {
    if (hasHydratedDraftRef.current) {
      return
    }

    hasHydratedDraftRef.current = true

    const rawDraft = sessionStorage.getItem(PROPOSAL_DRAFT_STORAGE_KEY)

    if (!rawDraft) {
      return
    }

    try {
      const draft = JSON.parse(rawDraft) as Partial<ProposalFormDraft>

      if (typeof draft.clientName === 'string') {
        setClientName(draft.clientName)
      }

      if (typeof draft.clientCpf === 'string') {
        setClientCpf(formatCpf(draft.clientCpf))
      }

      if (typeof draft.clientPhone === 'string') {
        setClientPhone(formatBrazilianPhone(draft.clientPhone))
      }

      if (typeof draft.clientEmail === 'string') {
        setClientEmail(draft.clientEmail)
      }

      if (typeof draft.brokerPhone === 'string') {
        setBrokerPhone(formatBrazilianPhone(draft.brokerPhone))
      }

      if (
        typeof draft.propertyType === 'string' &&
        PROPERTY_TYPE_OPTIONS.includes(draft.propertyType as PropertyType)
      ) {
        setPropertyType(draft.propertyType)
      }

      if (
        draft.selectedBank === 'Caixa' ||
        draft.selectedBank === 'Bradesco' ||
        draft.selectedBank === 'Itaú' ||
        draft.selectedBank === 'Santander' ||
        draft.selectedBank === 'Inter' ||
        draft.selectedBank === 'Todos'
      ) {
        setSelectedBank(draft.selectedBank)
      }

      if (typeof draft.propertyState === 'string') {
        setPropertyState(draft.propertyState)
      }

      if (typeof draft.city === 'string' && draft.city.trim()) {
        cityCombobox.restoreCity(draft.city)
      }

      if (typeof draft.additionalInfo === 'string') {
        setAdditionalInfo(draft.additionalInfo)
      }

      if (typeof draft.informalIncome === 'string') {
        setInformalIncome(draft.informalIncome)
      }

      if (typeof draft.informalStartMonth === 'string') {
        setInformalStartMonth(draft.informalStartMonth)
      }
    } catch {
      sessionStorage.removeItem(PROPOSAL_DRAFT_STORAGE_KEY)
    }
  }, [cityCombobox])

  useEffect(() => {
    if (!hasHydratedDraftRef.current) {
      return
    }

    const draft: ProposalFormDraft = {
      clientName,
      clientCpf,
      clientPhone,
      clientEmail,
      brokerPhone,
      propertyType,
      propertyState,
      selectedBank,
      city: cityCombobox.city,
      additionalInfo,
      informalIncome,
      informalStartMonth,
    }

    sessionStorage.setItem(PROPOSAL_DRAFT_STORAGE_KEY, JSON.stringify(draft))
  }, [
    additionalInfo,
    informalIncome,
    informalStartMonth,
    brokerPhone,
    cityCombobox.city,
    clientCpf,
    clientEmail,
    clientName,
    clientPhone,
    propertyState,
    propertyType,
    selectedBank,
  ])

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) {
      return
    }

    if (!clientName.trim()) {
      toast.error('Informe o nome do cliente para enviar a documentação.')
      return
    }

    if (!validateClientCpf()) {
      toast.error('Informe o CPF do cliente antes de enviar.')
      return
    }

    if (!validateClientPhone()) {
      toast.error('Informe o telefone do cliente antes de enviar.')
      return
    }

    if (!validateClientEmail()) {
      toast.error('Revise o e-mail do cliente antes de enviar.')
      return
    }

    if (!validateState()) {
      toast.error('Selecione o estado do imóvel antes de enviar.')
      return
    }

    if (!validateCity()) {
      toast.error('Selecione o município do imóvel antes de enviar.')
      return
    }

    if (!validateSelectedBank()) {
      toast.error('Selecione o banco antes de enviar.')
      return
    }

    const documentsError = validateRequiredDocuments(extraFiles)

    if (documentsError) {
      toast.error(documentsError)
      return
    }

    const unsupportedFiles = extraFiles.filter((file) => !isSupportedFile(file))

    if (unsupportedFiles.length > 0) {
      toast.error('Remova arquivos com extensão não suportada antes de enviar.')
      return
    }

    try {
      setIsSubmitting(true)

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError || !user) {
        throw new Error('Sessão expirada. Faça login novamente para enviar a proposta.')
      }

      const brokerName =
        currentUserProfile?.fullName ||
        (typeof user.user_metadata.full_name === 'string'
          ? user.user_metadata.full_name
          : user.email ?? 'Corretor')

      const documents = await filesToSubmissionDocuments(extraFiles)

      const submission = await submitProposalToBot({
        brokerUserId: user.id,
        brokerName,
        brokerPhone: brokerPhone.trim(),
        clientName: clientName.trim(),
        formData: {
          'Nome do Corretor': brokerName,
          'WhatsApp do Corretor': brokerPhone.trim(),
          'Nome do Cliente Completo': clientName.trim(),
          'CPF do Cliente': clientCpf.trim(),
          'Telefone do Cliente': clientPhone.trim(),
          'E-mail do Cliente': clientEmail.trim(),
          'Tipo do Imóvel': propertyType,
          'Banco Escolhido': selectedBank,
          'Município do Imóvel': cityCombobox.city,
          'UF do Imóvel': propertyState,
          'Informações Adicionais': additionalInfo.trim(),
          // Renda informal declarada pelo cliente (cadastro CAIXA).
          'Renda Mensal Informal Declarada': informalIncome.trim(),
          'Início da Atividade Informal': monthToCaixaDate(informalStartMonth),
        },
        documents,
      })

      if (!submission.proposalId) {
        throw new Error('Proposta criada sem identificador para abrir o detalhe.')
      }

      if (submission.savedClient === false) {
        toast.warning(
          'Arquivos enviados com sucesso, mas o cadastro do cliente não foi persistido.',
        )
      } else {
        const proposalLabel = submission.proposalCode
          ? ` ${submission.proposalCode}`
          : ''

        toast.success(
          `Proposta${proposalLabel} enviada com sucesso. Arquivos recebidos e cliente cadastrado.`,
        )
      }

      sessionStorage.removeItem(PROPOSAL_DRAFT_STORAGE_KEY)
      navigate(`/propostas/${submission.proposalId}`)
    } catch (error) {
      console.error('Falha ao enviar proposta para o bot:', error)
      toast.error(
        error instanceof Error
          ? error.message
          : 'Falha ao enviar documentação. Tente novamente.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }, [
    isSubmitting,
    clientName,
    clientCpf,
    clientPhone,
    clientEmail,
    propertyType,
    propertyState,
    selectedBank,
    brokerPhone,
    additionalInfo,
    informalIncome,
    informalStartMonth,
    extraFiles,
    cityCombobox.city,
    validateClientCpf,
    validateClientPhone,
    validateClientEmail,
    validateState,
    validateCity,
    validateSelectedBank,
    currentUserProfile?.fullName,
    navigate,
  ])

  const clientLabel = clientName.trim() || 'Ainda não informado'
  const emailLabel = clientEmail.trim() || 'Ainda não informado'
  const bankLabel = selectedBank || 'Ainda não informado'

  return {
    clientName,
    setClientName,
    clientCpf,
    clientCpfError,
    clientPhone,
    clientPhoneError,
    clientEmail,
    emailError,
    brokerPhone,
    setBrokerPhone,
    propertyType,
    setPropertyType,
    propertyState,
    setPropertyState,
    selectedBank,
    setSelectedBank,
    bankError,
    extraFiles,
    additionalInfo,
    setAdditionalInfo,
    informalIncome,
    setInformalIncome,
    informalStartMonth,
    setInformalStartMonth,
    isSubmitting,
    clientLabel,
    emailLabel,
    bankLabel,
    handleClientCpfChange,
    handleClientPhoneChange,
    handleClientEmailChange,
    validateClientCpf,
    validateClientPhone,
    validateClientEmail,
    validateSelectedBank,
    handleExtraFileChange,
    addExtraFiles,
    removeExtraFile,
    handleSubmit,
    ...cityCombobox,
  }
}

/** "2021-05" (campo de mês) → "05/2021" (mês/ano para o cadastro). */
function monthToCaixaDate(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  return match ? `${match[2]}/${match[1]}` : ''
}
