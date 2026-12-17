import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../../../components/ui/Icon'
import { useAuth } from '../../../../contexts/auth-context'
import { filterProposalDocumentsExcludingIncomeValidation } from '../../lib/proposalDetailUtils'
import { resolveFallbackEmailStatus } from '../../lib/proposalEmailStatus'
import { fetchItbiSource } from '../../lib/caixaRegistrationApi'
import { fetchProposalEmails, sendProposalEmail } from '../../lib/proposalsApi'
import {
  DEFAULT_PROPOSAL_EMAIL_RECIPIENT,
  PROPOSAL_EMAIL_TEMPLATES,
  ESPELHO_EMAIL_TEMPLATES,
  formatSiopiProposalNumber,
  MISSING_SIOPI_PROPOSAL_NUMBER,
  type ProposalEmailTemplateId,
} from '../../lib/proposalEmailTemplates'
import type {
  ProposalComment,
  ProposalDetail,
  ProposalEmailHistoryEntry,
} from '../../types/proposal-detail'
import { ProposalEmailRecipientsModal } from './ProposalEmailRecipientsModal'
import { ProposalEmailReplyModal } from './ProposalEmailReplyModal'
import { ProposalEmailStatusButton } from './ProposalEmailStatusButton'

const EMAIL_STATUS_REFRESH_MS = 60_000

function formatSentAt(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

function getFormDataText(formData: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = formData[key]

    if (typeof value === 'string' || typeof value === 'number') {
      return String(value).trim()
    }
  }

  return ''
}

type ProposalEmailSectionProps = {
  proposal: ProposalDetail
  history: ProposalComment[]
  onSent: () => void
  onUploadAttachment: (files: File[]) => Promise<void>
  onDownloadAttachment: (documentId: string) => void
}

export function ProposalEmailSection({
  proposal,
  history,
  onSent,
  onUploadAttachment,
  onDownloadAttachment,
}: ProposalEmailSectionProps) {
  const { user } = useAuth()
  const [activeTemplateId, setActiveTemplateId] =
    useState<ProposalEmailTemplateId | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false)
  const [emailEntries, setEmailEntries] = useState<ProposalEmailHistoryEntry[]>([])
  const [replyEntry, setReplyEntry] = useState<ProposalEmailHistoryEntry | null>(null)
  /** Dados do espelho da proposta (SIOPI) para os modelos que precisam dele. */
  const [espelho, setEspelho] = useState<{
    proposalId: string
    name: string
    cpf: string
    number: string
  } | null>(null)

  const userId = user?.id
  const historyLength = history.length

  useEffect(() => {
    if (!userId) {
      return
    }

    let isCancelled = false

    const loadEmailStatuses = () => {
      fetchProposalEmails(proposal.id, userId)
        .then((entries) => {
          if (!isCancelled) {
            setEmailEntries(entries)
          }
        })
        .catch(() => {
          // Sem a lista, cada envio mostra o estado estimado pela data.
        })
    }

    loadEmailStatuses()
    const intervalId = window.setInterval(loadEmailStatuses, EMAIL_STATUS_REFRESH_MS)

    return () => {
      isCancelled = true
      window.clearInterval(intervalId)
    }
  }, [proposal.id, userId, historyLength])

  const needsEspelho = activeTemplateId !== null && ESPELHO_EMAIL_TEMPLATES.has(activeTemplateId)

  useEffect(() => {
    if (!needsEspelho || !userId || espelho?.proposalId === proposal.id) {
      return
    }

    let isCancelled = false

    fetchItbiSource(proposal.id, userId)
      .then((source) => {
        if (isCancelled) return
        const buyer = source.data.adquirentes[0]
        setEspelho({
          proposalId: proposal.id,
          name: buyer?.nome?.trim() ?? '',
          cpf: buyer?.cpfCnpj?.trim() ?? '',
          number: formatSiopiProposalNumber(source.data.numeroProposta ?? ''),
        })
        if (!source.espelho) {
          toast.warning('Não achei o espelho da proposta nos documentos (PDF do SIOPI com "espelho" no nome). Preencha o número da proposta no texto.')
        } else if (!source.data.numeroProposta) {
          toast.warning('O espelho não trouxe o número da proposta. Preencha no texto.')
        }
      })
      .catch(() => {
        if (!isCancelled) {
          toast.error('Não consegui ler o espelho da proposta. Confira os dados no texto.')
        }
      })

    return () => {
      isCancelled = true
    }
  }, [needsEspelho, userId, proposal.id, espelho?.proposalId])

  const espelhoForProposal = espelho?.proposalId === proposal.id ? espelho : null
  const templateClientName = (needsEspelho && espelhoForProposal?.name) || proposal.client.name
  const templateClientCpf = (needsEspelho && espelhoForProposal?.cpf) || proposal.client.cpf

  const emailEntryByCommentId = new Map(
    emailEntries.map((entry) => [entry.commentId, entry]),
  )

  const activeTemplate = PROPOSAL_EMAIL_TEMPLATES.find(
    (template) => template.id === activeTemplateId,
  )

  const handleUploadAttachment = async (files: File[]) => {
    try {
      setIsUploadingAttachment(true)
      await onUploadAttachment(files)
    } finally {
      setIsUploadingAttachment(false)
    }
  }

  const attachableDocuments = [...proposal.emailDocuments, ...proposal.documents]

  const handleSend = async (
    recipients: string[],
    attachmentIds: string[],
    bodyText: string,
  ) => {
    if (!user?.id || !activeTemplate) {
      return
    }

    if (bodyText.includes(MISSING_SIOPI_PROPOSAL_NUMBER)) {
      toast.error('Preencha o número da proposta no SIOPI antes de enviar.')
      return
    }

    try {
      setIsSending(true)
      await sendProposalEmail(proposal.id, {
        brokerUserId: user.id,
        to: recipients,
        subject: activeTemplate.subject,
        text: bodyText,
        attachments: attachmentIds.map((documentId) => {
          const document = attachableDocuments.find((item) => item.id === documentId)

          return {
            type: 'proposal_document' as const,
            documentId,
            filename: document?.displayName ?? document?.originalFilename,
          }
        }),
      })
      toast.success('E-mail enviado com sucesso.')
      setActiveTemplateId(null)
      onSent()
    } catch (sendError) {
      toast.error(
        sendError instanceof Error
          ? sendError.message
          : 'Não foi possível enviar o e-mail.',
      )
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
      <div className="mb-2 flex items-center gap-2 text-primary">
        <Icon name="mail" size={22} />
        <h3 className="text-headline-md font-semibold text-on-surface">
          Modelos de e-mail
        </h3>
      </div>
      <p className="text-body-md text-on-surface-variant">
        Envie um e-mail já pronto com os dados do cliente para o correspondente
        bancário. Visível apenas para administradores.
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        {PROPOSAL_EMAIL_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => setActiveTemplateId(template.id)}
            className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container"
          >
            <Icon name="send" size={18} />
            {template.buttonLabel}
          </button>
        ))}
      </div>

      <div className="mt-8 border-t border-outline-variant pt-6">
        <h4 className="text-label-lg font-bold text-on-surface">
          Histórico de envios
        </h4>

        {history.length === 0 ? (
          <p className="mt-2 text-body-sm text-on-surface-variant">
            Nenhum e-mail enviado por esta aba ainda.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {[...history]
              .sort(
                (left, right) =>
                  new Date(right.createdAt).getTime() -
                  new Date(left.createdAt).getTime(),
              )
              .map((entry) => {
                const emailEntry = emailEntryByCommentId.get(entry.id)
                const status =
                  emailEntry?.status ?? resolveFallbackEmailStatus(entry.createdAt)
                const repliedAt =
                  emailEntry?.messages.find((message) => message.repliedAt)
                    ?.repliedAt ?? null

                return (
                <div
                  key={entry.id}
                  className="rounded-lg border border-outline-variant/70 bg-surface-container-lowest p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-body-md text-on-surface">{entry.message}</p>
                      <p className="mt-1 text-body-sm text-on-surface-variant">
                        {entry.authorName} · {formatSentAt(entry.createdAt)}
                      </p>
                    </div>
                    <ProposalEmailStatusButton
                      status={status}
                      repliedAt={repliedAt}
                      onOpenReply={() => {
                        if (emailEntry) {
                          setReplyEntry(emailEntry)
                        }
                      }}
                    />
                  </div>
                  {entry.attachments && entry.attachments.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {entry.attachments.map((attachment) => (
                        <button
                          key={attachment.id}
                          type="button"
                          onClick={() => onDownloadAttachment(attachment.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container px-2.5 py-1 text-body-sm text-on-surface-variant transition-all hover:border-primary hover:text-primary"
                        >
                          <Icon name="attach_file" size={14} />
                          <span className="max-w-[14rem] truncate">
                            {attachment.filename}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                )
              })}
          </div>
        )}
      </div>

      {replyEntry ? (
        <ProposalEmailReplyModal
          entry={replyEntry}
          onClose={() => setReplyEntry(null)}
        />
      ) : null}

      {activeTemplate ? (
        <ProposalEmailRecipientsModal
          isOpen
          isSending={isSending}
          templateLabel={activeTemplate.buttonLabel}
          subject={activeTemplate.subject}
          bodyPreview={activeTemplate.buildText({
            clientName: templateClientName,
            clientCpf: templateClientCpf,
            siopiProposalNumber: espelhoForProposal?.number,
            propertyCode: getFormDataText(proposal.formData, [
              'Código do Imóvel',
              'Codigo do Imovel',
              'codigoImovel',
            ]),
          })}
          defaultRecipient={DEFAULT_PROPOSAL_EMAIL_RECIPIENT}
          existingAttachments={proposal.emailDocuments}
          proposalDocuments={filterProposalDocumentsExcludingIncomeValidation(
            proposal.documents,
            proposal.formData,
          )}
          isUploadingAttachment={isUploadingAttachment}
          onUploadAttachment={(files) => void handleUploadAttachment(files)}
          onClose={() => {
            if (!isSending) {
              setActiveTemplateId(null)
            }
          }}
          onSend={(recipients, attachmentIds, bodyText) =>
            void handleSend(recipients, attachmentIds, bodyText)
          }
        />
      ) : null}
    </div>
  )
}
