export type ProposalEmailTemplateId =
  | 'autorizar_qv'
  | 'desbloquear_cadastro'
  | 'vincular_imovel'
  | 'extrato_fgts'
  | 'cancelar_proposta_siopi'
  | 'avaliacao_com_erro'
  | 'etapa_negociada'

export type ProposalEmailTemplateClientInput = {
  clientName: string
  clientCpf: string
  propertyCode: string
  /** Nº da proposta no SIOPI, lido do espelho da proposta. */
  siopiProposalNumber?: string
}

export type ProposalEmailTemplate = {
  id: ProposalEmailTemplateId
  buttonLabel: string
  subject: string
  buildText: (input: ProposalEmailTemplateClientInput) => string
}

/** Modelos que tiram os dados do espelho da proposta (PDF do SIOPI anexado). */
export const ESPELHO_EMAIL_TEMPLATES = new Set<ProposalEmailTemplateId>(['etapa_negociada'])

export const MISSING_SIOPI_PROPOSAL_NUMBER = '(preencha: número da proposta no SIOPI)'

/** "0007455100052607" → "0007.4551.0005260-7"; outro formato fica como veio. */
export function formatSiopiProposalNumber(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 16
    ? `${digits.slice(0, 4)}.${digits.slice(4, 8)}.${digits.slice(8, 15)}-${digits.slice(15)}`
    : value.trim()
}

/** "99278022349" → "992.780.223-49"; outro formato fica como veio. */
export function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 11
    ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
    : value.trim()
}

export const DEFAULT_PROPOSAL_EMAIL_RECIPIENT = 'ag4551ce03@caixa.gov.br'

export const PROPOSAL_EMAIL_TEMPLATES: ProposalEmailTemplate[] = [
  {
    id: 'autorizar_qv',
    buttonLabel: 'Autorizar QV',
    subject: 'Autorizar QV',
    buildText: ({ clientName, clientCpf }) =>
      `Boa Tarde,\n\n${clientName.toUpperCase()}\n${clientCpf}\nAUTORIZAR QV\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'desbloquear_cadastro',
    buttonLabel: 'Desbloquear Cadastro',
    subject: 'Desbloquear cadastro',
    buildText: ({ clientName, clientCpf }) =>
      `Bom Dia,\n\n${clientName}\n${clientCpf}\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'vincular_imovel',
    buttonLabel: 'Vincular imóvel',
    subject: 'vincular imóvel',
    buildText: ({ propertyCode }) =>
      `Boa tarde,\n\nCódigo do Imóvel: ${propertyCode}\nCCA 000635448\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'extrato_fgts',
    buttonLabel: 'Extrato FGTS',
    subject: 'Extrato FGTS',
    buildText: ({ clientName, clientCpf }) =>
      `Bom Dia,\n\n${clientName.toUpperCase()}\n${clientCpf}\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'cancelar_proposta_siopi',
    buttonLabel: 'Cancelar proposta no siopi',
    subject: 'Cancelar proposta no siopi',
    buildText: ({ propertyCode }) =>
      `Boa tarde,\n\ncancelar proposta no siopi ${propertyCode}\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'avaliacao_com_erro',
    buttonLabel: 'Avaliação com erro',
    subject: 'Avaliação com erro',
    buildText: ({ clientName, clientCpf }) =>
      `Bom Dia,\n\n${clientName}\nCPF: ${clientCpf}\nAvaliação com erro, segue tela do erro em anexo.\n\nAt,\nRafael Ribeiro`,
  },
  {
    id: 'etapa_negociada',
    buttonLabel: 'Etapa negociada',
    subject: 'Etapa negociada',
    buildText: ({ clientName, clientCpf, siopiProposalNumber }) =>
      `Boa Tarde,\n\nDeixar a etapa negociada.\n\n${clientName.toUpperCase()}\n${formatCpf(clientCpf)}\nN° da Proposta: ${siopiProposalNumber || MISSING_SIOPI_PROPOSAL_NUMBER}\n\nAt,\nRafael Ribeiro`,
  },
]
