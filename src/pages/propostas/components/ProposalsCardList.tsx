import { useState } from 'react'
import { Icon } from '../../../components/ui/Icon'
import type { CaixaStatusByProposal } from '../hooks/useCaixaRegistrationOverview'
import { formatCreatedAt, splitPending } from '../lib/proposalListUtils'
import { statusToneClassName } from '../lib/proposalStatusTone'
import type { ProposalListItem } from '../types/proposal-list-item'
import { getProposalStatusLabel, normalizeProposalStatus } from '../types/proposal-status'
import { CaixaStatusBadge } from './CaixaRegistrationBadges'

const PAGE = 20

type ProposalsCardListProps = {
  items: ProposalListItem[]
  isLoading: boolean
  error: string | null
  /** O administrador vê propostas de todos, então o cartão diz de quem é. */
  showBroker: boolean
  onSelectProposal: (proposalId: string) => void
  caixaStatuses?: CaixaStatusByProposal
}

/** Lista do celular: um cartão embaixo do outro, com as pendentes primeiro. */
export function ProposalsCardList(props: ProposalsCardListProps) {
  const { items, isLoading, error } = props

  if (isLoading || error || items.length === 0) {
    return (
      <p
        className={`rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center text-body-md ${
          error ? 'text-error' : 'text-on-surface-variant'
        }`}
      >
        {isLoading ? 'Carregando propostas...' : error || 'Nenhuma proposta encontrada para esta busca.'}
      </p>
    )
  }

  const { pending, others } = splitPending(items)

  return (
    <div className="flex flex-col gap-6 pb-24">
      <CardGroup {...props} title="Pendentes" items={pending} />
      <CardGroup {...props} title={pending.length > 0 ? 'Outras propostas' : 'Propostas'} items={others} />
    </div>
  )
}

function CardGroup({ title, items, showBroker, onSelectProposal, caixaStatuses }: ProposalsCardListProps & { title: string }) {
  const [visible, setVisible] = useState(PAGE)

  if (items.length === 0) return null

  return (
    <section>
      <h3 className="mb-3 text-headline-md font-semibold text-on-surface">
        {title} ({items.length})
      </h3>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.slice(0, visible).map((item) => (
          <li key={item.id} className="min-w-0">
            <ProposalCard
              item={item}
              showBroker={showBroker}
              caixa={caixaStatuses?.get(item.id)}
              onSelect={() => onSelectProposal(item.id)}
            />
          </li>
        ))}
      </ul>
      {items.length > visible ? (
        <button
          type="button"
          onClick={() => setVisible((current) => current + PAGE)}
          className="mt-3 w-full rounded-xl border border-outline px-4 py-3.5 text-label-md font-semibold text-primary"
        >
          Mostrar mais ({items.length - visible})
        </button>
      ) : null}
    </section>
  )
}

function ProposalCard({
  item,
  showBroker,
  caixa,
  onSelect,
}: {
  item: ProposalListItem
  showBroker: boolean
  caixa: ReturnType<CaixaStatusByProposal['get']>
  onSelect: () => void
}) {
  const status = normalizeProposalStatus(item.status)
  const isPending = status === 'pendente'
  const broker = item.isSharedWithCurrentUser
    ? `Compartilhada por ${item.ownerName}`
    : showBroker
      ? `Corretor: ${item.brokerName}`
      : ''

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex h-full w-full flex-col gap-2 rounded-2xl border bg-surface-container-lowest p-4 text-left active:bg-surface-container-low ${
        isPending ? 'border-amber-300' : 'border-outline-variant'
      }`}
    >
      <span className="flex w-full items-center justify-between gap-3">
        <span className="text-label-md font-semibold text-primary">{item.proposalCode}</span>
        <span className={`rounded-full border px-2.5 py-1 text-label-sm font-semibold ${statusToneClassName[status]}`}>
          {getProposalStatusLabel(status)}
        </span>
      </span>
      <span className="break-words text-body-lg font-semibold text-on-surface">{item.clientName}</span>
      {broker ? <span className="break-words text-body-sm text-on-surface-variant">{broker}</span> : null}
      {isPending && item.pendingReason ? (
        <span className="w-full rounded-xl bg-amber-50 p-3 text-body-sm text-amber-900">
          <span className="block font-semibold">O que falta:</span>
          <span className="line-clamp-4 whitespace-pre-line break-words">{item.pendingReason.trim()}</span>
        </span>
      ) : null}
      {caixa ? <CaixaStatusBadge compact status={caixa.status} label={caixa.statusLabel} /> : null}
      <span className="mt-auto flex w-full items-center justify-between gap-3 text-body-sm text-on-surface-variant">
        <span>
          {formatCreatedAt(item.createdAt)} · {item.documentsCount} {item.documentsCount === 1 ? 'documento' : 'documentos'}
        </span>
        <Icon name="chevron_right" size={20} />
      </span>
    </button>
  )
}
