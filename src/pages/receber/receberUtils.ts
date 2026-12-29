import { normalizeProposalStatus } from '../propostas/types/proposal-status'
import type { ProposalListItem } from '../propostas/types/proposal-list-item'

/** Os mesmos tipos que a tela da proposta aceita. */
export const acceptedInProposal = (extension: string) => ['pdf', 'jpg', 'jpeg', 'png'].includes(extension)

/** Pendentes primeiro (é quem está esperando documento); depois, as mais novas. */
export function orderForReceiving(items: ProposalListItem[]): ProposalListItem[] {
  const waiting = (item: ProposalListItem) => (normalizeProposalStatus(item.status) === 'pendente' ? 0 : 1)
  return [...items].sort((a, b) => waiting(a) - waiting(b) || b.createdAt.localeCompare(a.createdAt))
}
