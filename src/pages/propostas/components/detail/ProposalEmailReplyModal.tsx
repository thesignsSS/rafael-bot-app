import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../../components/ui/Icon'
import { formatEmailDateTime } from '../../lib/proposalEmailStatus'
import type { ProposalEmailHistoryEntry } from '../../types/proposal-detail'

type ProposalEmailReplyModalProps = {
  entry: ProposalEmailHistoryEntry
  onClose: () => void
}

export function ProposalEmailReplyModal({
  entry,
  onClose,
}: ProposalEmailReplyModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proposal-email-reply-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_20px_40px_rgba(0,0,0,0.18)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant p-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-primary">
              <Icon name="mark_email_read" size={22} />
              <h3
                id="proposal-email-reply-title"
                className="text-headline-md font-semibold text-on-surface"
              >
                Resposta ao e-mail
              </h3>
            </div>
            <p className="mt-1 truncate text-body-md text-on-surface-variant">
              “{entry.subject}” · enviado em {formatEmailDateTime(entry.sentAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-all hover:bg-surface-container hover:text-on-surface"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          {entry.messages.map((message) =>
            message.reply ? (
              <article
                key={message.id}
                className="rounded-xl border border-outline-variant bg-surface-container-low p-4"
              >
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-sm">
                  <dt className="text-on-surface-variant">De</dt>
                  <dd className="break-all font-semibold text-on-surface">
                    {message.reply.from ?? message.recipient}
                  </dd>
                  <dt className="text-on-surface-variant">Recebida em</dt>
                  <dd className="text-on-surface">
                    {formatEmailDateTime(
                      message.reply.receivedAt ?? message.repliedAt,
                    )}
                  </dd>
                  {message.reply.subject ? (
                    <>
                      <dt className="text-on-surface-variant">Assunto</dt>
                      <dd className="break-words text-on-surface">
                        {message.reply.subject}
                      </dd>
                    </>
                  ) : null}
                </dl>
                <div className="mt-3 border-t border-outline-variant pt-3">
                  {message.reply.text ? (
                    <p className="whitespace-pre-wrap break-words text-body-md text-on-surface">
                      {message.reply.text}
                    </p>
                  ) : (
                    <p className="text-body-md italic text-on-surface-variant">
                      A resposta não tem texto (pode conter apenas anexos).
                    </p>
                  )}
                </div>
              </article>
            ) : (
              <p key={message.id} className="text-body-sm text-on-surface-variant">
                {message.recipient}: ainda sem resposta.
              </p>
            ),
          )}
        </div>

        <div className="flex justify-end border-t border-outline-variant p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-outline px-4 py-2 text-label-md font-semibold text-primary transition-all hover:bg-surface-container-low"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
