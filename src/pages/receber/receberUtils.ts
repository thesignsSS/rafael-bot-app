import { fileKey } from '../home/lib/proposalUtils'
import { normalizeProposalStatus } from '../propostas/types/proposal-status'
import type { ProposalListItem } from '../propostas/types/proposal-list-item'

/** Os mesmos tipos que a tela da proposta aceita. */
export const acceptedInProposal = (extension: string) => ['pdf', 'jpg', 'jpeg', 'png'].includes(extension)

/** O mesmo arquivo pode vir do servidor e do que já estava guardado no celular. */
export function withoutRepeated(files: File[]): File[] {
  return [...new Map(files.map((file) => [fileKey(file), file])).values()]
}

/** Pendentes primeiro (é quem está esperando documento); depois, as mais novas. */
export function orderForReceiving(items: ProposalListItem[]): ProposalListItem[] {
  const waiting = (item: ProposalListItem) => (normalizeProposalStatus(item.status) === 'pendente' ? 0 : 1)
  return [...items].sort((a, b) => waiting(a) - waiting(b) || b.createdAt.localeCompare(a.createdAt))
}
