import { orderForReceiving } from '../../receber/receberUtils'
import type { ProposalListItem } from '../types/proposal-list-item'
import { normalizeProposalStatus } from '../types/proposal-status'

/** Cartões do celular: primeiro as pendentes, que esperam o corretor; depois as outras, da mais nova para a mais antiga. */
export function splitPending(items: ProposalListItem[]) {
  const ordered = orderForReceiving(items)
  const isPending = (item: ProposalListItem) => normalizeProposalStatus(item.status) === 'pendente'
  return { pending: ordered.filter(isPending), others: ordered.filter((item) => !isPending(item)) }
}

export const formatProposalId = (id: string) => `#${id}`

export const formatCreatedAt = (isoDate: string) => {
  const date = new Date(isoDate)

  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export const normalizeProposalSearch = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
