import type { ProposalStatus } from '../types/proposal-status'

/** Cor de cada situação (kanban e cartões do celular). */
export const statusToneClassName: Record<ProposalStatus, string> = {
  em_analise: 'border-primary/30 bg-primary-fixed text-on-primary-fixed',
  pendente: 'border-amber-200 bg-amber-50 text-amber-800',
  condicionado: 'border-sky-200 bg-sky-50 text-sky-800',
  reprovado: 'border-error-container bg-error-container text-on-error-container',
  aprovado: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  validacao_renda: 'border-violet-200 bg-violet-50 text-violet-800',
  renda_validada: 'border-lime-200 bg-lime-50 text-lime-800',
  renda_nao_validada: 'border-rose-200 bg-rose-50 text-rose-800',
  engenharia: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  formularios: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  aguardando_reserva: 'border-orange-200 bg-orange-50 text-orange-800',
  conformidade: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
  agendamento_agencia: 'border-teal-200 bg-teal-50 text-teal-800',
  itbi: 'border-yellow-200 bg-yellow-50 text-yellow-800',
  assinatura_contrato: 'border-purple-200 bg-purple-50 text-purple-800',
  registro: 'border-slate-200 bg-slate-50 text-slate-800',
  finalizado: 'border-green-200 bg-green-50 text-green-800',
}
