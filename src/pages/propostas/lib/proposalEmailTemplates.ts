export type ProposalEmailTemplateId =
  | 'autorizar_qv'
  | 'desbloquear_cadastro'
  | 'vincular_imovel'
  | 'extrato_fgts'
  | 'cancelar_proposta_siopi'
  | 'cancelar_convenio'
  | 'avaliacao_com_erro'

export type ProposalEmailTemplateClientInput = {
  clientName: string
  clientCpf: string
  propertyCode: string
}

export type ProposalEmailTemplate = {
  id: ProposalEmailTemplateId
  buttonLabel: string
  subject: string
  buildText: (input: ProposalEmailTemplateClientInput) => string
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
    id: 'cancelar_convenio',
    buttonLabel: 'Cancelar convênio',
    subject: 'Cancelar convênio',
    buildText: ({ clientName, clientCpf }) =>
      `Bom dia,\n\n${clientName.toUpperCase()}\n${clientCpf}\n\nSegue carta de cancelamento para liberar o cadastro (cliente atendido por outro convênio).\n\nAt,\nRafael Ribeiro`,
  },
]
