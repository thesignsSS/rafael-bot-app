import { Icon } from '../../../../components/ui/Icon'
import { formatEmailDateTime } from '../../lib/proposalEmailStatus'
import type { ProposalEmailReplyStatus } from '../../types/proposal-detail'

type ProposalEmailStatusButtonProps = {
  status: ProposalEmailReplyStatus
  repliedAt?: string | null
  onOpenReply?: () => void
}

const statusAppearance: Record<
  ProposalEmailReplyStatus,
  { icon: string; className: string }
> = {
  replied: {
    icon: 'mark_email_read',
    className:
      'cursor-pointer border-primary/30 bg-primary/10 text-primary hover:bg-primary/15',
  },
  waiting: {
    icon: 'schedule',
    className:
      'cursor-default border-outline-variant bg-surface-container text-on-surface-variant',
  },
  expired: {
    icon: 'timer_off',
    className:
      'cursor-default border-amber-400/30 bg-amber-500/10 text-amber-400',
  },
}

function getTooltip(status: ProposalEmailReplyStatus, repliedAt?: string | null) {
  if (status === 'replied') {
    const date = formatEmailDateTime(repliedAt)

    return date
      ? `Respondido em ${date}. Clique para ver a resposta.`
      : 'Respondido. Clique para ver a resposta.'
  }

  if (status === 'expired') {
    return 'Sem resposta há mais de 5 dias. Envie um novo e-mail, se desejar.'
  }

  return 'Aguardando resposta.'
}

export function ProposalEmailStatusButton({
  status,
  repliedAt,
  onOpenReply,
}: ProposalEmailStatusButtonProps) {
  const appearance = statusAppearance[status]
  const tooltip = getTooltip(status, repliedAt)
  const isReplied = status === 'replied'

  return (
    <span className="group relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={tooltip}
        aria-disabled={!isReplied}
        onClick={isReplied ? onOpenReply : undefined}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-all ${appearance.className}`}
      >
        <Icon name={appearance.icon} size={20} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-20 mt-2 hidden w-56 rounded-lg bg-inverse-surface px-3 py-2 text-body-sm text-inverse-on-surface shadow-[0px_8px_20px_rgba(0,0,0,0.2)] group-hover:block group-focus-within:block"
      >
        {tooltip}
      </span>
    </span>
  )
}
