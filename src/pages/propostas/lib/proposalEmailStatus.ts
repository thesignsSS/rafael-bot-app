import type {
  ProposalComment,
  ProposalEmailReplyStatus,
} from '../types/proposal-detail'

export const EMAIL_REPLY_WINDOW_DAYS = 5
export const EMAIL_REPLY_AUTHOR_NAME = 'Resposta por e-mail'

const DAY_MS = 24 * 60 * 60 * 1000

export function isEmailReplyComment(comment: ProposalComment) {
  return comment.authorName === EMAIL_REPLY_AUTHOR_NAME
}

// Usado só quando a lista de e-mails do backend não está disponível.
export function resolveFallbackEmailStatus(
  sentAt: string,
  now: number = Date.now(),
): ProposalEmailReplyStatus {
  const sentTime = new Date(sentAt).getTime()

  if (Number.isNaN(sentTime)) {
    return 'waiting'
  }

  return now - sentTime > EMAIL_REPLY_WINDOW_DAYS * DAY_MS ? 'expired' : 'waiting'
}

export function formatEmailDateTime(value: string | null | undefined) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}
