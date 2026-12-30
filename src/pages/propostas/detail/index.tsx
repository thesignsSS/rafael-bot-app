import { INFORMAL_INCOME_KEY, INFORMAL_START_KEY, readFormText } from '../../home/lib/informalIncome'
import { useEffect, useMemo, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/auth-context'
import { useNotifications } from '../../../hooks/useNotifications'
import {
  ASSISTANT_CONTEXT_EVENT,
  ASSISTANT_OPEN_EVENT,
} from '../../../lib/assistant'
import {
  buildProposalAssistantContext,
  buildProposalOperationalGuide,
} from '../lib/proposalOperationalGuide'
import { useIsSmallTouchScreen } from '../../../lib/device'
import { COMMENT_FIELD_ID, filterProposalDocumentsExcludingIncomeValidation } from '../lib/proposalDetailUtils'
import { DeleteProposalModal } from '../components/detail/DeleteProposalModal'
import { PendingReasonModal } from '../components/detail/PendingReasonModal'
import { PendingDocumentsUploadModal } from '../components/detail/PendingDocumentsUploadModal'
import { ProposalBrokerCard } from '../components/detail/ProposalBrokerCard'
import { ProposalCommentsSection } from '../components/detail/ProposalCommentsSection'
import { ProposalClientCard } from '../components/detail/ProposalClientCard'
import { ProposalDetailHeader } from '../components/detail/ProposalDetailHeader'
import { ProposalDocumentsSection } from '../components/detail/ProposalDocumentsSection'
import { ProposalEditForm } from '../components/detail/ProposalEditForm'
import { ProposalDocumentPreviewModal } from '../components/detail/ProposalDocumentPreviewModal'
import { ProposalEmailSection } from '../components/detail/ProposalEmailSection'
import { ProposalCaixaRegistrationSection } from '../components/detail/ProposalCaixaRegistrationSection'
import { ProposalDocumentIssues } from '../components/detail/ProposalDocumentIssues'
import { ProposalItbiFolderSection } from '../components/detail/ProposalItbiFolderSection'
import { ProposalItbiSection } from '../components/detail/ProposalItbiSection'
import { ProposalGuestsSection } from '../components/detail/ProposalGuestsSection'
import { ProposalIncomeValidationForm } from '../components/detail/ProposalIncomeValidationForm'
import { ProposalInfoField } from '../components/detail/ProposalInfoField'
import { ProposalOperationalGuideCard } from '../components/detail/ProposalOperationalGuideCard'
import { ProposalMobileBar } from '../components/detail/ProposalMobileBar'
import { ProposalPropertyCard } from '../components/detail/ProposalPropertyCard'
import { RemoveProposalGuestModal } from '../components/detail/RemoveProposalGuestModal'
import { ProposalStatusControl } from '../components/detail/ProposalStatusControl'
import { ProposalTimelineSection } from '../components/detail/ProposalTimelineSection'
import { useProposalDetailPage } from '../hooks/useProposalDetailPage'
import { normalizeProposalStatus } from '../types/proposal-status'
import type { ProposalCommentScope } from '../types/proposal-detail'
import { Icon } from '../../../components/ui/Icon'

type MainDetailTab =
  | 'dados_proposta'
  | 'validacao_renda'
  | 'seller_documents'
  | 'property_documents'

type ProposalSectionTab =
  | 'visao_geral'
  | 'tratativa'
  | 'comentarios'
  | 'timeline'
  | 'convidados'
  | 'email'
  | 'cadastro_caixa'

function readIncomeValidationFinalized(formData: Record<string, unknown> | undefined) {
  const rawValue = formData?.validacao_renda

  if (typeof rawValue !== 'object' || rawValue === null) {
    return false
  }

  return (rawValue as { finalized?: boolean }).finalized === true
}

export default function ProposalDetailPage() {
  const [searchParams] = useSearchParams()
  const { currentUserProfile } = useAuth()
  const { items: notifications, markAsRead } = useNotifications(
    currentUserProfile?.id,
  )
  const {
    status,
    proposal,
    error,
    refetch,
    isEditing,
    isAdmin,
    isBrokerReadOnly,
    canBrokerHandlePending,
    canViewGuests,
    canManageGuests,
    canDeleteProposal,
    editDraft,
    shareLink,
    inviteQuery,
    inviteCandidates,
    selectedInviteeId,
    inviteHelperMessage,
    documentPreview,
    isSavingProposal,
    isSavingStatus,
    isSavingComment,
    statusOptions,
    isUpdatingDocuments,
    isManagingGuests,
    guestPendingRemoval,
    isGeneratingShareLink,
    isSearchingInviteCandidates,
    isPendingReasonModalOpen,
    isPendingDocumentsModalOpen,
    isDeleteProposalModalOpen,
    isDeletingProposal,
    pendingReasonDraft,
    pendingDocumentsDraft,
    commentDraft,
    commentDrafts,
    hasPendingUpdates,
    proposalBank,
    updateProposalState,
    goBack,
    startEditing,
    cancelEditing,
    updateEditDraft,
    saveProposal,
    changeProposalStatus,
    closePendingReasonModal,
    confirmPendingReason,
    setPendingReasonDraft,
    downloadAll,
    renameDocument,
    downloadDocument,
    deleteDocument,
    viewDocument,
    addDocumentsInPlace,
    openAllDocumentsPreview,
    closeDocumentPreview,
    addDocuments,
    generateShareLink,
    updateInviteQuery,
    selectInvitee,
    sendInvitation,
    openRemoveGuestModal,
    closeRemoveGuestModal,
    confirmRemoveGuest,
    openPendingDocumentsModal,
    closePendingDocumentsModal,
    openDeleteProposalModal,
    closeDeleteProposalModal,
    confirmDeleteProposal,
    stagePendingDocuments,
    removePendingDocument,
    addComment,
    setCommentDraft,
    setScopedCommentDraft,
    resendForAnalysis,
  } = useProposalDetailPage()
  const [activeMainTab, setActiveMainTab] = useState<MainDetailTab>('dados_proposta')
  const [activeProposalSectionTab, setActiveProposalSectionTab] =
    useState<ProposalSectionTab>('visao_geral')
  const [isIncomeValidationFinalized, setIsIncomeValidationFinalized] =
    useState(false)
  const [isIncomeValidationTransitionModalOpen, setIsIncomeValidationTransitionModalOpen] =
    useState(false)
  const isSmallTouchScreen = useIsSmallTouchScreen()
  const [isMobileUploadOpen, setIsMobileUploadOpen] = useState(false)
  const mobileUpload =
    activeMainTab === 'seller_documents'
      ? ({ scope: 'seller', title: 'Documentos do vendedor' } as const)
      : activeMainTab === 'property_documents'
        ? ({ scope: 'property', title: 'Documentos do imóvel' } as const)
        : ({ scope: 'proposal', title: 'Documentos da proposta' } as const)
  const normalizedStatus = normalizeProposalStatus(proposal?.status)
  const commentsForScope = (scope: ProposalCommentScope) =>
    proposal?.comments.filter((comment) => comment.scope === scope) ?? []
  // A resposta da agência por e-mail também aparece aqui (PROP-241: o anexo parecia perdido).
  const proposalComments = commentsForScope('proposal')
  const hasIncomeValidationStep =
    normalizedStatus === 'validacao_renda' ||
    normalizedStatus === 'renda_validada' ||
    normalizedStatus === 'renda_nao_validada' ||
    normalizedStatus === 'engenharia' ||
    normalizedStatus === 'formularios' ||
    normalizedStatus === 'aguardando_reserva' ||
    normalizedStatus === 'conformidade' ||
    normalizedStatus === 'agendamento_agencia' ||
    normalizedStatus === 'itbi' ||
    normalizedStatus === 'assinatura_contrato' ||
    normalizedStatus === 'registro' ||
    normalizedStatus === 'finalizado'
  const canAdvanceToIncomeValidation = normalizedStatus === 'aprovado'
  const shouldHighlightComments = canBrokerHandlePending
  const canResendForAnalysis =
    canBrokerHandlePending &&
    (hasPendingUpdates || commentDraft.trim().length > 0 || pendingDocumentsDraft.length > 0)
  const isBrokerFullyLocked =
    isBrokerReadOnly || (!isAdmin && isIncomeValidationFinalized)
  const canEditProposal = !isBrokerFullyLocked
  const latestComment = proposalComments[proposalComments.length - 1] ?? null
  const shouldShowPendingIndicator = normalizedStatus === 'pendente'
  const shouldShowCommentsIndicator =
    normalizedStatus === 'pendente' && latestComment?.authorRole === 'admin'
  const shouldEmphasizeLatestAdminComment =
    canBrokerHandlePending &&
    normalizedStatus === 'pendente' &&
    latestComment?.authorRole === 'admin'
  const latestAdminCommentId = shouldEmphasizeLatestAdminComment
    ? latestComment?.id ?? null
    : null
  const operationalGuide = useMemo(
    () =>
      proposal
        ? buildProposalOperationalGuide({
            proposal,
            normalizedStatus,
            hasPendingUpdates,
            pendingDocumentsCount: pendingDocumentsDraft.length,
            hasDraftComment: commentDraft.trim().length > 0,
            isEditing,
          })
        : null,
    [
      commentDraft,
      hasPendingUpdates,
      isEditing,
      normalizedStatus,
      pendingDocumentsDraft.length,
      proposal,
    ],
  )
  const assistantProposalContext = useMemo(
    () =>
      proposal && operationalGuide
        ? buildProposalAssistantContext({
            proposal,
            normalizedStatus,
            guide: operationalGuide,
          })
        : null,
    [normalizedStatus, operationalGuide, proposal],
  )
  const unreadGuestNotifications = useMemo(
    () =>
      proposal && canManageGuests
        ? notifications.filter(
            (item) =>
              item.type === 'proposal_collaborator_added' &&
              item.proposalId === proposal.id &&
              item.readAt === null,
          )
        : [],
    [canManageGuests, notifications, proposal],
  )
  const unreadGuestsCount = unreadGuestNotifications.length
  const shouldShowGuestsIndicator = unreadGuestsCount > 0
  const proposalDocumentsOnly = useMemo(
    () =>
      proposal
        ? filterProposalDocumentsExcludingIncomeValidation(
            proposal.documents,
            proposal.formData,
          )
        : [],
    [proposal],
  )
  const sellerDocuments = proposal?.sellerDocuments ?? []
  const propertyDocuments = proposal?.propertyDocuments ?? []
  useEffect(() => {
    setIsIncomeValidationFinalized(readIncomeValidationFinalized(proposal?.formData))
  }, [proposal?.formData])

  useEffect(() => {
    if (searchParams.get('tab') === 'comentarios') {
      setActiveProposalSectionTab('comentarios')
      return
    }

    if (searchParams.get('tab') === 'email' && isAdmin) {
      setActiveMainTab('dados_proposta')
      setActiveProposalSectionTab('email')
      return
    }

    if (searchParams.get('tab') === 'caixa' && isAdmin) {
      setActiveMainTab('dados_proposta')
      setActiveProposalSectionTab('cadastro_caixa')
      return
    }

    if (canBrokerHandlePending && normalizedStatus === 'pendente') {
      setActiveProposalSectionTab('tratativa')
    }
  }, [canBrokerHandlePending, isAdmin, normalizedStatus, searchParams])

  useEffect(() => {
    if (!hasIncomeValidationStep && activeMainTab === 'validacao_renda') {
      setActiveMainTab('dados_proposta')
    }
  }, [activeMainTab, hasIncomeValidationStep])

  useEffect(() => {
    if (activeProposalSectionTab !== 'convidados' || unreadGuestNotifications.length === 0) {
      return
    }

    unreadGuestNotifications.forEach((notification) => {
      void markAsRead(notification.id)
    })
  }, [activeProposalSectionTab, markAsRead, unreadGuestNotifications])

  useEffect(() => {
    if (!assistantProposalContext) {
      window.dispatchEvent(new CustomEvent(ASSISTANT_CONTEXT_EVENT, { detail: null }))
      return
    }

    window.dispatchEvent(
      new CustomEvent(ASSISTANT_CONTEXT_EVENT, {
        detail: assistantProposalContext,
      }),
    )

    return () => {
      window.dispatchEvent(new CustomEvent(ASSISTANT_CONTEXT_EVENT, { detail: null }))
    }
  }, [assistantProposalContext])

  const goToCommentField = () => {
    // Desenha a aba antes: o celular só abre o teclado se o campo for focado no mesmo toque.
    flushSync(() => {
      if (activeMainTab === 'dados_proposta') {
        setActiveProposalSectionTab('comentarios')
      }
    })
    const field = document.getElementById(COMMENT_FIELD_ID)
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center' })
  }

  if (status === 'loading' || !proposal) {
    if (status === 'error') {
      return (
        <div className="mx-auto max-w-[1200px] rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
          <h2 className="text-headline-lg font-semibold text-on-surface">
            Não foi possível carregar a proposta
          </h2>
          <p className="mt-2 text-body-md text-on-surface-variant">
            {error ?? 'Tente novamente em instantes.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={goBack}
              className="rounded-lg border border-outline px-4 py-2 text-label-md font-semibold text-primary transition-all hover:bg-surface-container-low"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={refetch}
              className="rounded-lg bg-primary px-4 py-2 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="mx-auto max-w-[1200px] animate-pulse space-y-6">
        <div className="h-24 rounded-xl bg-surface-container" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6">
            <div className="h-56 rounded-xl bg-surface-container" />
            <div className="h-40 rounded-xl bg-surface-container" />
          </div>
          <div className="h-[520px] rounded-xl bg-surface-container lg:col-span-2" />
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1200px] animate-fade-up">
      <PendingReasonModal
        isOpen={isPendingReasonModalOpen}
        isSaving={isSavingStatus}
        value={pendingReasonDraft}
        onChange={setPendingReasonDraft}
        onClose={closePendingReasonModal}
        onConfirm={confirmPendingReason}
      />

      <PendingDocumentsUploadModal
        isOpen={isPendingDocumentsModalOpen}
        isSaving={false}
        onClose={closePendingDocumentsModal}
        onSave={stagePendingDocuments}
      />

      <PendingDocumentsUploadModal
        isOpen={isMobileUploadOpen}
        isSaving={isUpdatingDocuments}
        title={mobileUpload.title}
        description="Escolha os arquivos e toque em Enviar."
        saveLabel="Enviar"
        savingLabel="Enviando..."
        onClose={() => setIsMobileUploadOpen(false)}
        onSave={async (files) => {
          const isSent = await addDocuments(files, mobileUpload.scope)
          if (isSent) setIsMobileUploadOpen(false)
          return isSent
        }}
      />

      <DeleteProposalModal
        isOpen={isDeleteProposalModalOpen}
        isDeleting={isDeletingProposal}
        proposalCode={proposal.proposalCode}
        onClose={closeDeleteProposalModal}
        onConfirm={confirmDeleteProposal}
      />

      <RemoveProposalGuestModal
        isOpen={guestPendingRemoval !== null}
        guestName={guestPendingRemoval?.name ?? ''}
        isRemoving={isManagingGuests}
        onClose={closeRemoveGuestModal}
        onConfirm={() => void confirmRemoveGuest()}
      />

      {documentPreview ? (
        <ProposalDocumentPreviewModal
          fileName={documentPreview.fileName}
          kind={documentPreview.kind}
          url={documentPreview.url}
          onClose={closeDocumentPreview}
        />
      ) : null}

      <ProposalDetailHeader
        proposalCode={proposal.proposalCode}
        brokerName={proposal.brokerName}
        ownerName={proposal.ownerName}
        isOwnedByCurrentUser={proposal.isOwnedByCurrentUser}
        isSharedWithCurrentUser={proposal.isSharedWithCurrentUser}
        canEditProposal={canEditProposal}
        canDeleteProposal={canDeleteProposal && !isBrokerFullyLocked}
        canShareProposal={canManageGuests && !isBrokerFullyLocked}
        onBack={goBack}
        onEdit={startEditing}
        onDownloadAll={downloadAll}
        onShare={() => void generateShareLink()}
        onDelete={openDeleteProposalModal}
        isSharing={isGeneratingShareLink}
        isDeleting={isDeletingProposal}
      />

      <div className="mb-6">
        <ProposalStatusControl
          status={normalizeProposalStatus(proposal.status)}
          statusOptions={statusOptions}
          canChangeStatus={isAdmin}
          isSaving={isSavingStatus}
          onChangeStatus={changeProposalStatus}
        />
      </div>

      <section className="mb-8 rounded-xl border border-outline-variant bg-surface-container-lowest px-5 py-4 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-label-sm font-medium uppercase tracking-[0.08em] text-on-surface-variant">
              Etapa
            </p>
            <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Etapas da proposta">
              <button
                type="button"
                onClick={() => setActiveMainTab('dados_proposta')}
                aria-pressed={activeMainTab === 'dados_proposta'}
                className={`rounded-xl border px-4 py-2.5 text-label-md font-semibold transition-all ${
                  activeMainTab === 'dados_proposta'
                    ? 'border-primary/30 bg-primary/12 text-on-surface shadow-[0_8px_24px_rgba(96,165,250,0.14)]'
                    : 'border-outline bg-surface-container-low text-on-surface-variant hover:border-primary/30 hover:bg-surface hover:text-on-surface'
                }`}
              >
                Proposta
              </button>

              {hasIncomeValidationStep ? (
                <button
                  type="button"
                  onClick={() => setActiveMainTab('validacao_renda')}
                  aria-pressed={activeMainTab === 'validacao_renda'}
                  className={`rounded-xl border px-4 py-2.5 text-label-md font-semibold transition-all ${
                    activeMainTab === 'validacao_renda'
                      ? 'border-primary/30 bg-primary/12 text-on-surface shadow-[0_8px_24px_rgba(96,165,250,0.14)]'
                      : 'border-outline bg-surface-container-low text-on-surface-variant hover:border-primary/30 hover:bg-surface hover:text-on-surface'
                  }`}
                >
                  Validação de Renda
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setActiveMainTab('seller_documents')}
                aria-pressed={activeMainTab === 'seller_documents'}
                className={`rounded-xl border px-4 py-2.5 text-label-md font-semibold transition-all ${
                  activeMainTab === 'seller_documents'
                    ? 'border-primary/30 bg-primary/12 text-on-surface shadow-[0_8px_24px_rgba(96,165,250,0.14)]'
                    : 'border-outline bg-surface-container-low text-on-surface-variant hover:border-primary/30 hover:bg-surface hover:text-on-surface'
                }`}
              >
                Vendedor
              </button>

              <button
                type="button"
                onClick={() => setActiveMainTab('property_documents')}
                aria-pressed={activeMainTab === 'property_documents'}
                className={`rounded-xl border px-4 py-2.5 text-label-md font-semibold transition-all ${
                  activeMainTab === 'property_documents'
                    ? 'border-primary/30 bg-primary/12 text-on-surface shadow-[0_8px_24px_rgba(96,165,250,0.14)]'
                    : 'border-outline bg-surface-container-low text-on-surface-variant hover:border-primary/30 hover:bg-surface hover:text-on-surface'
                }`}
              >
                Imóvel
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {canAdvanceToIncomeValidation ? (
              <button
                type="button"
                onClick={() => setIsIncomeValidationTransitionModalOpen(true)}
                disabled={isSavingStatus}
                className="rounded-lg bg-primary px-4 py-2 text-label-md font-semibold text-on-primary shadow-[0_0_0_1px_rgba(147,197,253,0.28),0_0_24px_rgba(96,165,250,0.22)] ring-1 ring-primary/30 transition-all hover:bg-primary-container hover:shadow-[0_0_0_1px_rgba(147,197,253,0.4),0_0_32px_rgba(96,165,250,0.3)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingStatus ? 'Alterando...' : 'Seguir para validação de renda'}
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {activeMainTab === 'dados_proposta' ? (
        <div className="mb-8 border-b border-outline-variant">
          <div
            role="tablist"
            aria-label="Navegação da proposta"
            className="flex flex-wrap gap-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeProposalSectionTab === 'visao_geral'}
              onClick={() => setActiveProposalSectionTab('visao_geral')}
              className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                activeProposalSectionTab === 'visao_geral'
                  ? 'border-primary text-on-surface'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Dados
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeProposalSectionTab === 'tratativa'}
              onClick={() => setActiveProposalSectionTab('tratativa')}
              className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                activeProposalSectionTab === 'tratativa'
                  ? 'border-primary text-on-surface'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>Tratativa</span>
                {shouldShowPendingIndicator ? (
                  <span
                    className="inline-flex h-2.5 w-2.5 rounded-full bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.12)] animate-gentle-pulse"
                    aria-label="Há tratativa pendente"
                    title="Há tratativa pendente"
                  />
                ) : null}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeProposalSectionTab === 'comentarios'}
              onClick={() => setActiveProposalSectionTab('comentarios')}
              className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                activeProposalSectionTab === 'comentarios'
                  ? 'border-primary text-on-surface'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>Comentários</span>
                {shouldShowCommentsIndicator ? (
                  <span
                    className="inline-flex h-2.5 w-2.5 rounded-full bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.12)] animate-gentle-pulse"
                    aria-label="Há comentário pendente do administrador"
                    title="Há comentário pendente do administrador"
                  />
                ) : null}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeProposalSectionTab === 'timeline'}
              onClick={() => setActiveProposalSectionTab('timeline')}
              className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                activeProposalSectionTab === 'timeline'
                  ? 'border-primary text-on-surface'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Linha do tempo
            </button>
            {canViewGuests ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeProposalSectionTab === 'convidados'}
                onClick={() => setActiveProposalSectionTab('convidados')}
                className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                  activeProposalSectionTab === 'convidados'
                    ? 'border-primary text-on-surface'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>Convidados</span>
                  {canManageGuests && shouldShowGuestsIndicator ? (
                    <span
                      className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-semibold text-white shadow-[0_0_0_3px_rgba(245,158,11,0.12)] animate-gentle-pulse"
                      aria-label={`${unreadGuestsCount} novo${unreadGuestsCount === 1 ? '' : 's'} convidado${unreadGuestsCount === 1 ? '' : 's'} não visualizado${unreadGuestsCount === 1 ? '' : 's'}`}
                      title={`${unreadGuestsCount} novo${unreadGuestsCount === 1 ? '' : 's'} convidado${unreadGuestsCount === 1 ? '' : 's'} não visualizado${unreadGuestsCount === 1 ? '' : 's'}`}
                    >
                      {unreadGuestsCount > 9 ? '9+' : unreadGuestsCount}
                    </span>
                  ) : null}
                </span>
              </button>
            ) : null}
            {isAdmin ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeProposalSectionTab === 'email'}
                onClick={() => setActiveProposalSectionTab('email')}
                className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                  activeProposalSectionTab === 'email'
                    ? 'border-primary text-on-surface'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Email
              </button>
            ) : null}
            {isAdmin ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeProposalSectionTab === 'cadastro_caixa'}
                onClick={() => setActiveProposalSectionTab('cadastro_caixa')}
                className={`border-b-2 px-1 pb-3 text-label-lg font-semibold transition-all ${
                  activeProposalSectionTab === 'cadastro_caixa'
                    ? 'border-primary text-on-surface'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Cadastro CAIXA
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {isBrokerFullyLocked &&
      activeMainTab === 'dados_proposta' &&
      activeProposalSectionTab === 'visao_geral' ? (
        <div className="mb-6 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
          Essa proposta está aprovada, não é possível modificá-la.
        </div>
      ) : null}

      {activeMainTab === 'dados_proposta' && activeProposalSectionTab === 'visao_geral' ? (
        <>
          {isEditing && editDraft ? (
            <ProposalEditForm
              draft={editDraft}
              isSaving={isSavingProposal}
              onChange={updateEditDraft}
              onCancel={cancelEditing}
              onSave={saveProposal}
            />
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-1">
              <ProposalBrokerCard
                name={proposal.brokerName}
                phone={proposal.brokerPhone}
              />

              <ProposalClientCard
                name={proposal.client.name}
                cpf={proposal.client.cpf}
                phone={proposal.client.phone}
                email={proposal.client.email}
              />

              <ProposalPropertyCard
                propertyType={proposal.property.type}
                city={proposal.property.city}
                state={proposal.property.state}
              />

              <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
                <div className="mb-4 flex items-center gap-2 text-primary">
                  <Icon name="account_balance" size={22} />
                  <h3 className="text-headline-md font-semibold text-on-surface">
                    Banco da proposta
                  </h3>
                </div>
                <div className="mt-4">
                  <ProposalInfoField
                    label="Banco selecionado"
                    value={proposalBank || 'Não informado'}
                  />
                </div>
              </section>

              <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
                <div className="mb-4 flex items-center gap-2 text-primary">
                  <Icon name="info" size={22} />
                  <h3 className="text-headline-md font-semibold text-on-surface">
                    Informações adicionais
                  </h3>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-body-md text-on-surface-variant">
                  {proposal.additionalInfo || 'Nenhuma informação adicional registrada.'}
                </p>
                {readFormText(proposal.formData, INFORMAL_INCOME_KEY) ||
                readFormText(proposal.formData, INFORMAL_START_KEY) ? (
                  <p className="mt-3 text-body-md text-on-surface-variant">
                    <span className="font-semibold text-on-surface">Renda informal declarada:</span>{' '}
                    {readFormText(proposal.formData, INFORMAL_INCOME_KEY)
                      ? `R$ ${readFormText(proposal.formData, INFORMAL_INCOME_KEY)}`
                      : 'valor não informado'}
                    {readFormText(proposal.formData, INFORMAL_START_KEY)
                      ? ` · desde ${readFormText(proposal.formData, INFORMAL_START_KEY)}`
                      : ''}
                  </p>
                ) : null}
              </section>
            </div>

            <div className="lg:col-span-2">
              <ProposalDocumentIssues proposalId={proposal.id} refreshKey={proposalDocumentsOnly.length} />
              <ProposalDocumentsSection
                title="Documentos da Proposta"
                documents={proposalDocumentsOnly}
                isBusy={isUpdatingDocuments}
                canManageDocuments
                canDeleteDocument={(document) =>
                  isAdmin || document.uploadedByUserId === currentUserProfile?.id
                }
                onRename={renameDocument}
                onDownload={downloadDocument}
                onDelete={deleteDocument}
                onView={viewDocument}
                onViewAll={openAllDocumentsPreview}
                onFilesSelected={addDocuments}
              />
            </div>
          </div>

          <div className="mt-6">
            <ProposalCommentsSection
              pendingReason={proposal.pendingReason}
              comments={proposalComments}
              emphasized={shouldHighlightComments}
              highlightedCommentId={latestAdminCommentId}
              scrollToCommentId={null}
              commentDraft={commentDraft}
              isSavingComment={isSavingComment}
              canAddComment
              onCommentDraftChange={setCommentDraft}
              onAddComment={() => void addComment('proposal')}
            />
          </div>
        </>
      ) : activeMainTab === 'validacao_renda' ? (
        <div className="space-y-6">
          <ProposalIncomeValidationForm
            proposal={proposal}
            isAdmin={isAdmin}
            isFinalized={isIncomeValidationFinalized}
            onFinalize={() => setIsIncomeValidationFinalized(true)}
            onPersistedFormDataChange={(formData) =>
              updateProposalState((currentProposal) => ({
                ...currentProposal,
                formData,
              }))
            }
            onProposalRefreshed={(updated) => updateProposalState(() => updated)}
          />
          <ProposalCommentsSection
            pendingReason=""
            comments={commentsForScope('income_validation')}
            commentDraft={commentDrafts.income_validation}
            isSavingComment={isSavingComment}
            canAddComment
            onCommentDraftChange={(value) =>
              setScopedCommentDraft('income_validation', value)
            }
            onAddComment={() => void addComment('income_validation')}
          />
        </div>
      ) : activeMainTab === 'seller_documents' ? (
        <div className="space-y-6">
          <ProposalDocumentsSection
            title="Documentos do Vendedor"
            documents={sellerDocuments}
            isBusy={isUpdatingDocuments}
            canManageDocuments
            canDeleteDocument={(document) =>
              isAdmin || document.uploadedByUserId === currentUserProfile?.id
            }
            onRename={renameDocument}
            onDownload={downloadDocument}
            onDelete={deleteDocument}
            onView={viewDocument}
            onViewAll={openAllDocumentsPreview}
            onFilesSelected={(files) => void addDocuments(files, 'seller')}
          />
          <ProposalCommentsSection
            pendingReason=""
            comments={commentsForScope('seller')}
            commentDraft={commentDrafts.seller}
            isSavingComment={isSavingComment}
            canAddComment
            onCommentDraftChange={(value) => setScopedCommentDraft('seller', value)}
            onAddComment={() => void addComment('seller')}
          />
        </div>
      ) : activeMainTab === 'property_documents' ? (
        <div className="space-y-6">
          <ProposalDocumentsSection
            title="Documentos do Imóvel"
            documents={propertyDocuments}
            isBusy={isUpdatingDocuments}
            canManageDocuments
            canDeleteDocument={(document) =>
              isAdmin || document.uploadedByUserId === currentUserProfile?.id
            }
            onRename={renameDocument}
            onDownload={downloadDocument}
            onDelete={deleteDocument}
            onView={viewDocument}
            onViewAll={openAllDocumentsPreview}
            onFilesSelected={(files) => void addDocuments(files, 'property')}
          />
          <ProposalCommentsSection
            pendingReason=""
            comments={commentsForScope('property')}
            commentDraft={commentDrafts.property}
            isSavingComment={isSavingComment}
            canAddComment
            onCommentDraftChange={(value) => setScopedCommentDraft('property', value)}
            onAddComment={() => void addComment('property')}
          />
        </div>
      ) : activeProposalSectionTab === 'tratativa' ? (
        operationalGuide ? (
          <ProposalOperationalGuideCard
            guide={operationalGuide}
            pendingReason={proposal.pendingReason}
            pendingDocuments={pendingDocumentsDraft.map((file) => ({
              file,
              key: `${file.name}-${file.size}-${file.lastModified}`,
            }))}
            isBusy={isUpdatingDocuments || isSavingStatus}
            canUploadPendingDocuments={canBrokerHandlePending}
            canResend={canResendForAnalysis}
            onOpenComments={() => setActiveProposalSectionTab('comentarios')}
            onOpenPendingDocuments={openPendingDocumentsModal}
            onRemovePendingDocument={removePendingDocument}
            onResend={resendForAnalysis}
            onOpenAssistant={() => {
              window.dispatchEvent(
                new CustomEvent(ASSISTANT_OPEN_EVENT, {
                  detail: { prompt: operationalGuide.recommendedPrompt },
                }),
              )
            }}
          />
        ) : null
      ) : activeProposalSectionTab === 'comentarios' ? (
        <ProposalCommentsSection
          pendingReason={proposal.pendingReason}
          comments={proposalComments}
          emphasized={shouldHighlightComments}
          highlightedCommentId={latestAdminCommentId}
          scrollToCommentId={null}
          commentDraft={commentDraft}
          isSavingComment={isSavingComment}
          canAddComment
          onCommentDraftChange={setCommentDraft}
          onAddComment={() => void addComment('proposal')}
        />
      ) : activeProposalSectionTab === 'cadastro_caixa' && isAdmin ? (
        <div className="space-y-6">
          <ProposalCaixaRegistrationSection
            proposalId={proposal.id}
            onOpenEmailTab={() => setActiveProposalSectionTab('email')}
          />
          <ProposalItbiSection proposalId={proposal.id} clientName={proposal.client.name} />
          <ProposalItbiFolderSection
            proposalId={proposal.id}
            clientName={proposal.client.name}
            onView={viewDocument}
            onUpload={addDocumentsInPlace}
          />
        </div>
      ) : activeProposalSectionTab === 'email' && isAdmin ? (
        <ProposalEmailSection
          proposal={proposal}
          history={commentsForScope('email')}
          onSent={refetch}
          onUploadAttachment={async (files) => {
            await addDocuments(files, 'email')
          }}
          onDownloadAttachment={downloadDocument}
        />
      ) : (
        activeProposalSectionTab === 'convidados' && canViewGuests ? (
          <ProposalGuestsSection
            guests={proposal.guests}
            pendingInvitations={proposal.pendingInvitations}
            ownerName={proposal.ownerName}
            canManageGuests={canManageGuests}
            shareLink={shareLink}
            isBusy={isManagingGuests || isGeneratingShareLink}
            inviteQuery={inviteQuery}
            inviteCandidates={inviteCandidates}
            selectedInviteeId={selectedInviteeId}
            isSearchingInviteCandidates={isSearchingInviteCandidates}
            inviteHelperMessage={inviteHelperMessage}
            onInviteQueryChange={updateInviteQuery}
            onSelectInvitee={selectInvitee}
            onSendInvite={() => void sendInvitation()}
            onCopyShareLink={() => void generateShareLink()}
            onRemoveGuest={openRemoveGuestModal}
          />
        ) : (
          <ProposalTimelineSection
            proposalCode={proposal.proposalCode}
            createdAt={proposal.createdAt}
            brokerName={proposal.brokerName}
            ownerAvatarPath={proposal.ownerAvatarPath}
            status={normalizedStatus}
            comments={proposal.comments}
          />
        )
      )}

      {/* Na validação de renda e na edição, a tela já tem os próprios botões. */}
      {isSmallTouchScreen && !isEditing && activeMainTab !== 'validacao_renda' ? (
        <ProposalMobileBar
          isBusy={isUpdatingDocuments || isSavingStatus}
          readyDocuments={pendingDocumentsDraft.length}
          onResend={canResendForAnalysis ? () => void resendForAnalysis() : undefined}
          onSendDocument={
            canBrokerHandlePending && activeMainTab === 'dados_proposta'
              ? openPendingDocumentsModal
              : () => setIsMobileUploadOpen(true)
          }
          onComment={goToCommentField}
        />
      ) : null}

      {isIncomeValidationTransitionModalOpen
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/55 p-4 backdrop-blur-[2px]">
              <div className="w-full max-w-xl rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_24px_60px_rgba(0,0,0,0.25)]">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-full bg-orange-500/16 p-2 text-orange-400">
                    <Icon name="warning" size={22} />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-title-lg font-semibold text-on-surface">
                      Seguir para validação de renda
                    </h4>
                    <p className="mt-2 text-body-md text-on-surface-variant">
                      Siga para validação de renda apenas se o cliente realmente for
                      continuar com o financiamento.
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsIncomeValidationTransitionModalOpen(false)}
                    disabled={isSavingStatus}
                    className="rounded-xl border border-outline px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const hasChangedStatus = await changeProposalStatus(
                        'validacao_renda',
                      )

                      if (!hasChangedStatus) {
                        return
                      }

                      setIsIncomeValidationTransitionModalOpen(false)
                      setActiveMainTab('validacao_renda')
                    }}
                    disabled={isSavingStatus}
                    className="rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingStatus ? 'Alterando...' : 'Confirmar'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
