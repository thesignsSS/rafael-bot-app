import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '../../../contexts/auth-context'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { getCatalogFor } from '../lib/certidoesCatalog'
import { htmlToPdf } from '../lib/htmlToPdf'
import { printHtmlAsPdf } from '../lib/printHtmlAsPdf'
import {
  downloadCertidao,
  fetchCertidoes,
  isCertidoesMockEnabled,
  requestCertidoes,
} from '../lib/certidoesApi'
import {
  detectDocumentType,
  formatCpfCnpj,
  onlyDigits,
  validateBirthDate,
  validateDocument,
} from '../lib/document'
import type { Certidao, CertidaoSituacao, CertidaoTipo } from '../types/certidao'

export function useCertidoesPage() {
  useDocumentTitle('Certidões | Effectus')
  const { user, isLoading: isAuthLoading } = useAuth()
  const userId = user?.id ?? null

  const [document, setDocumentState] = useState('')
  const [documentError, setDocumentError] = useState<string | null>(null)
  const [holderName, setHolderName] = useState('')
  const [birthDate, setBirthDateState] = useState('')
  const [birthDateError, setBirthDateError] = useState<string | null>(null)
  const [selectedTypes, setSelectedTypes] = useState<CertidaoTipo[]>(
    getCatalogFor('cpf', isCertidoesMockEnabled).map((item) => item.type),
  )
  const [typesError, setTypesError] = useState<string | null>(null)
  const [forceRefresh, setForceRefresh] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [highlightedIds, setHighlightedIds] = useState<string[]>([])

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<CertidaoSituacao | 'todas'>('todas')
  const [items, setItems] = useState<Certidao[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  // Filtro de situação é local: vale para as certidões já carregadas (as 50 mais recentes da busca).
  const statusCounts = useMemo(() => {
    const counts: Partial<Record<CertidaoSituacao, number>> = {}
    for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1
    return counts
  }, [items])
  const filteredItems = useMemo(
    () => (statusFilter === 'todas' ? items : items.filter((item) => item.status === statusFilter)),
    [items, statusFilter],
  )

  const documentType = detectDocumentType(document) ?? 'cpf'
  const availableTypes = useMemo(
    () => getCatalogFor(documentType, isCertidoesMockEnabled),
    [documentType],
  )

  const needsBirthDate = documentType === 'cpf' && selectedTypes.includes('federal')

  const setBirthDate = (value: string) => {
    setBirthDateState(value)
    setBirthDateError(null)
  }

  const setDocument = (value: string) => {
    const formatted = formatCpfCnpj(value)
    setDocumentState(formatted)
    setDocumentError(null)

    const nextType = detectDocumentType(formatted)
    if (nextType) {
      const allowed = getCatalogFor(nextType, isCertidoesMockEnabled).map(
        (item) => item.type,
      )
      setSelectedTypes((current) => {
        const kept = current.filter((type) => allowed.includes(type))
        return kept.length > 0 ? kept : allowed
      })
    }
  }

  const toggleType = (type: CertidaoTipo) => {
    setTypesError(null)
    setSelectedTypes((current) =>
      current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type],
    )
  }

  const selectAllTypes = () => {
    setTypesError(null)
    setSelectedTypes(availableTypes.map((item) => item.type))
  }

  const loadCertidoes = useCallback(async () => {
    if (isAuthLoading) return
    if (!userId) {
      setItems([])
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)
    try {
      const result = await fetchCertidoes({
        document: onlyDigits(search) || undefined,
      })
      setItems(result.items)
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar as certidões.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId, isAuthLoading, search])

  useEffect(() => {
    const timeout = setTimeout(() => void loadCertidoes(), 300)
    return () => clearTimeout(timeout)
  }, [loadCertidoes])

  const submit = async () => {
    const nextDocumentError = validateDocument(document)
    const applicableTypes = selectedTypes.filter((type) =>
      availableTypes.some((item) => item.type === type),
    )
    const nextTypesError =
      applicableTypes.length === 0 ? 'Selecione ao menos uma certidão.' : null

    const nextBirthDateError = needsBirthDate ? validateBirthDate(birthDate) : null

    setDocumentError(nextDocumentError)
    setTypesError(nextTypesError)
    setBirthDateError(nextBirthDateError)
    if (nextDocumentError || nextTypesError || nextBirthDateError || !userId) return

    setIsSubmitting(true)
    try {
      const result = await requestCertidoes({
        document: onlyDigits(document),
        documentType,
        holderName: holderName.trim() || undefined,
        birthDate: needsBirthDate ? birthDate : undefined,
        types: applicableTypes,
        forceRefresh,
      })

      const newCount = result.items.length - result.reusedIds.length
      const failed = result.items.filter((item) => item.status === 'erro').length
      const parts = []
      if (newCount > 0) parts.push(`${newCount} consultada(s)`)
      if (result.reusedIds.length > 0) {
        parts.push(`${result.reusedIds.length} reaproveitada(s) do histórico, ainda válida(s)`)
      }
      if (failed > 0) {
        toast.warning(`Consulta concluída com ${failed} erro(s). ${parts.join(' · ')}`)
      } else {
        toast.success(`Certidões prontas: ${parts.join(' · ')}.`)
      }

      setHighlightedIds(result.items.map((item) => item.id))
      setSearch(formatCpfCnpj(document))
      setForceRefresh(false)
      await loadCertidoes()
    } catch (submitError) {
      toast.error(
        submitError instanceof Error
          ? submitError.message
          : 'Não foi possível consultar as certidões.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const renew = (certidao: Certidao) => {
    setDocument(certidao.document)
    setHolderName(certidao.holderName ?? '')
    setSelectedTypes([certidao.type])
    setForceRefresh(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const download = async (certidao: Certidao) => {
    setDownloadingId(certidao.id)
    try {
      const downloaded = await downloadCertidao(certidao)
      let { blob, filename } = downloaded
      // Alguns órgãos só têm comprovante em HTML: converte para PDF no navegador.
      if (blob.type.includes('html')) {
        const baseName = filename.replace(/\.html?$/i, '')
        try {
          blob = await htmlToPdf(blob)
          filename = `${baseName}.pdf`
        } catch {
          // Se a conversão falhar, abre a impressão para salvar em PDF.
          await printHtmlAsPdf(downloaded.blob, baseName)
          toast.info('Na janela de impressão, escolha "Salvar como PDF".')
          return
        }
      }
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
    } catch (downloadError) {
      toast.error(
        downloadError instanceof Error
          ? downloadError.message
          : 'Não foi possível baixar a certidão.',
      )
    } finally {
      setDownloadingId(null)
    }
  }

  return {
    isMock: isCertidoesMockEnabled,
    form: {
      document,
      documentError,
      documentType,
      holderName,
      birthDate,
      birthDateError,
      needsBirthDate,
      setBirthDate,
      availableTypes,
      selectedTypes,
      typesError,
      forceRefresh,
      isSubmitting,
      setDocument,
      setHolderName,
      toggleType,
      selectAllTypes,
      setForceRefresh,
      submit,
    },
    history: {
      search,
      setSearch: (value: string) => setSearch(formatCpfCnpj(value)),
      statusFilter,
      setStatusFilter,
      statusCounts,
      items: filteredItems,
      totalItems: items.length,
      isLoading,
      error,
      highlightedIds,
      downloadingId,
      download,
      renew,
      reload: loadCertidoes,
    },
  }
}
