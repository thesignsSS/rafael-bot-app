/**
 * Cadastro automático do cliente no CAIXA Aqui (robô). Contrato em
 * docs/ESTADO-ATUAL.md#contrato-do-cadastro-caixa.
 */

import type { ItbiSource } from './itbi/itbiTypes'

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type CaixaRegistrationStatus =
  | 'extracting'
  | 'missing_data'
  | 'queued'
  | 'running'
  | 'completed'
  | 'already_registered'
  | 'blocked'
  | 'failed'
  | 'needs_review'

/** Cônjuge ou segundo proponente: cadastrado depois do proponente principal. */
export type CaixaRegistrationPerson = {
  role: 'conjuge' | 'segundo_proponente'
  label: string
  registrationData: Record<string, string>
  missingFields: string[]
  resultMessage: string | null
  completed: boolean
}

export type CaixaRegistration = {
  status: CaixaRegistrationStatus
  statusLabel: string
  updatedAt: string
  finishedAt: string | null
  reviewedAt: string | null
  /** Documentos que faltam ou estão vencidos (o corretor também vê). */
  documentIssues?: string[]
  // Campos abaixo só vêm para administradores.
  id?: string
  clientCpf?: string
  clientName?: string
  registrationData?: Record<string, string>
  missingFields?: string[]
  extractionEngine?: string | null
  resultMessage?: string | null
  hasScreenshot?: boolean
  attempts?: number
  createdAt?: string
  /** Outras pessoas da proposta (cônjuge / 2º proponente), na ordem do cadastro. */
  people?: CaixaRegistrationPerson[]
  /** Pessoa que o robô cadastra agora: 0 = proponente principal, 1 = people[0]... */
  currentPerson?: number
  /** Última consulta (só leitura) do CPF no CAIXA Aqui. */
  caixaConsult?: CaixaConsult | null
}

/** O que o robô leu no CAIXA Aqui sem alterar nada. */
export type CaixaConsultSnapshot = {
  prefilled: boolean
  fields: Array<{ label: string; value: string }>
  formalIncomes: string
  informalIncomes: string
  partsRead: number
  stoppedReason: string | null
}

export type CaixaConsult = {
  status: 'queued' | 'running' | 'done'
  requestedAt: string
  startedAt: string | null
  finishedAt: string | null
  result: 'completed' | 'not_registered' | 'blocked' | 'needs_review' | null
  message: string | null
  snapshot: CaixaConsultSnapshot | null
  hasScreenshot?: boolean
}

export type CaixaRobotStatus =
  | { state: 'never_seen'; online: false }
  | {
      state: 'ready' | 'busy' | 'logged_out'
      online: boolean
      message: string | null
      robotVersion: string | null
      lastSeenAt: string
      stateChangedAt: string
      /** Operador logado no CAIXA Aqui (rodapé "Identificação do Operador"). */
      operator?: string | null
    }

/** Status em que o admin pode editar os dados e mandar de novo para o robô. */
export const CAIXA_EDITABLE_STATUSES: CaixaRegistrationStatus[] = [
  'missing_data',
  'queued',
  'failed',
  'needs_review',
  'blocked',
]

function apiUrl(path: string) {
  if (!formSubmissionApiUrl) {
    throw new Error('URL de envio do formulário não configurada.')
  }

  return formSubmissionApiUrl.replace(/\/form-submissions\/?$/, path)
}

function headers(json = false): Record<string, string> {
  if (!formSubmissionApiKey) {
    throw new Error('Chave de API de envio do formulário não configurada.')
  }

  return {
    Authorization: `Bearer ${formSubmissionApiKey}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as
    | (T & { ok?: boolean; error?: string })
    | null

  if (!response.ok || !data || data.ok === false) {
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor do cadastro CAIXA.')
  }

  return data
}

/** Listas do CAIXA Aqui que o backend manda (só admin), para sugerir nos campos. */
export type CaixaFieldOptions = {
  fields: Record<string, string[]>
  /** "Ocupação" segue o Tipo de Ocupação. */
  occupationByType: Record<string, string[]>
}

/** Opções da Caixa para um campo (vazio: campo livre). */
export function caixaOptionsFor(
  options: CaixaFieldOptions | null | undefined,
  field: string,
  draft: Record<string, string>,
): string[] {
  if (!options) return []
  if (field === 'Ocupação') {
    return options.occupationByType[(draft['Tipo de Ocupação'] ?? '').trim().toUpperCase()] ?? []
  }
  return options.fields[field] ?? []
}

/** Etapa 4 dos normativos: o que conferir na renda, com a referência do item. */
export type IncomeCheck = { text: string; reference: string; problem?: boolean }
export type PersonIncomeChecks = { person: string; name: string; items: IncomeCheck[] }

export async function fetchCaixaRegistration(proposalId: string, userId: string) {
  const url = new URL(apiUrl(`/proposals/${proposalId}/caixa-registration`))
  url.searchParams.set('brokerUserId', userId)
  const data = await parse<{
    enabled: boolean
    registration: CaixaRegistration | null
    options?: CaixaFieldOptions | null
    incomeChecks?: PersonIncomeChecks[]
  }>(await fetch(url, { headers: headers() }))
  return data
}

export async function saveCaixaRegistrationData(
  proposalId: string,
  userId: string,
  registrationData: Record<string, string>,
  sendToRobot: boolean,
  /** 0 = proponente principal; 1, 2... = cônjuge / 2º proponente. */
  person = 0,
) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration`), {
      method: 'PATCH',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId, data: registrationData, sendToRobot, person }),
    }),
  )
  return data.registration
}

/** Tira o cônjuge / 2º proponente do cadastro (ex.: a leitura achou uma pessoa que não é proponente). */
export async function removeCaixaRegistrationPerson(proposalId: string, userId: string, person: number) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration/remove-person`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId, person }),
    }),
  )
  return data.registration
}

export async function reextractCaixaRegistration(proposalId: string, userId: string) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration/reextract`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId }),
    }),
  )
  return data.registration
}

/** Pede ao robô outra tentativa com os dados salvos (qualquer resultado anterior). */
export async function retryCaixaRegistration(proposalId: string, userId: string) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration/retry`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId }),
    }),
  )
  return data.registration
}

export async function markCaixaRegistrationReviewed(proposalId: string, userId: string) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration/reviewed`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId }),
    }),
  )
  return data.registration
}

/** Pede ao robô para ler o que o CAIXA Aqui já tem do CPF (não altera nada lá). */
export async function requestCaixaConsult(proposalId: string, userId: string) {
  const data = await parse<{ registration: CaixaRegistration }>(
    await fetch(apiUrl(`/proposals/${proposalId}/caixa-registration/consult`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ brokerUserId: userId }),
    }),
  )
  return data.registration
}

/** Print da última tela do robô (PNG) como URL de objeto; revogar ao fechar. `consult`: print da consulta. */
export async function fetchCaixaRegistrationScreenshot(proposalId: string, userId: string, consult = false) {
  const url = new URL(apiUrl(`/proposals/${proposalId}/caixa-registration/screenshot`))
  url.searchParams.set('brokerUserId', userId)
  if (consult) {
    url.searchParams.set('consulta', '1')
  }
  const response = await fetch(url, { headers: headers() })

  if (!response.ok) {
    throw new Error('Print do robô não encontrado.')
  }

  return URL.createObjectURL(await response.blob())
}

export async function fetchCaixaRobotStatus(userId: string) {
  const url = new URL(apiUrl('/caixa-robot/status'))
  url.searchParams.set('userId', userId)
  const data = await parse<{ robot: CaixaRobotStatus }>(await fetch(url, { headers: headers() }))
  return data.robot
}

export async function fetchCaixaRegistrationStatuses(userId: string, proposalIds: string[]) {
  type Item = { proposalId: string; status: CaixaRegistrationStatus; statusLabel: string }
  // Lotes de 100 ids para a URL não passar do limite de cabeçalho do servidor.
  const chunks: string[][] = []

  for (let index = 0; index < proposalIds.length; index += 100) {
    chunks.push(proposalIds.slice(index, index + 100))
  }

  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const url = new URL(apiUrl('/caixa-registrations/statuses'))
      url.searchParams.set('userId', userId)
      url.searchParams.set('proposalIds', chunk.join(','))
      const data = await parse<{ items: Item[] }>(await fetch(url, { headers: headers() }))
      return data.items
    }),
  )

  return results.flat()
}

/**
 * Campos do formulário do CAIXA Aqui, agrupados como nas telas
 * (Serviços ao Cliente → Negócios → Cadastro de Clientes).
 * As chaves são as mesmas do servidor (customer-registration-fields).
 */
export const CAIXA_FIELD_GROUPS: Array<{ title: string; fields: string[] }> = [
  {
    title: 'Conferência da Effectus',
    fields: ['Alertas do Cadastro'],
  },
  {
    title: 'Dados cadastrais',
    fields: [
      'CPF do Cliente',
      'Nome do Cliente Completo',
      'Nome do Cliente Reduzido',
      'Data de Nascimento',
      'Sexo',
      'Nacionalidade',
      'Naturalidade UF',
      'Naturalidade Município',
      'Nome do Pai',
      'Nome da Mãe',
      'Grau de Instrução',
      'PIS/NIS',
      'Estado Civil',
      'CPF do Cônjuge',
      'Tipo de Ocupação',
      'Ocupação',
    ],
  },
  {
    title: 'Declaração de propósitos (SIM / NÃO)',
    fields: [
      'Movimentação de Conta de Depósito/Poupança',
      'Empréstimos/Financiamentos',
      'Financiamento Habitacional',
      'Investimentos',
      'Cartão de Crédito',
      'Seguros/Previdência Privada/Capitalização/Consórcios',
      'Operações Internacionais/Câmbio',
    ],
  },
  {
    title: 'Documento de identificação',
    fields: [
      'Tipo de Documento de Identificação',
      'Número da Carteira Nacional de Habilitação',
      'Órgão Emissor',
      'UF do Documento',
      'Data da 1ª Habilitação',
      'Data de Emissão',
      'Data Fim Validade',
    ],
  },
  {
    title: 'Endereço e contato',
    fields: [
      'CEP',
      'Endereço',
      'Número',
      'Complemento',
      'Bairro',
      'UF do Endereço',
      'Município',
      'Tipo de Imóvel',
      'Ocupação do Imóvel',
      'Mês do Comprovante de Residência',
      'Ano do Comprovante de Residência',
      'Telefone Celular DDD',
      'Telefone Celular Número',
      'E-mail',
    ],
  },
  {
    title: 'Renda formal',
    fields: [
      'Característica da Renda',
      'Tipo de Fonte',
      'CPF/CNPJ da Fonte Pagadora',
      'Nome da Fonte Pagadora',
      'Ocupação da Renda Formal',
      'Data de Admissão',
      'Renda Bruta',
      'Renda Líquida',
      'Documento de Comprovante de Renda',
      'Data do Comprovante de Renda',
      'Alertas da Renda',
    ],
  },
  {
    title: 'Renda informal',
    fields: [
      'Atividade da Renda Informal',
      'Data de Início da Renda Informal',
      'Renda Informal Líquida Mensal',
    ],
  },
  {
    title: 'Dependentes, despesas e agência',
    fields: [
      'Número de Dependentes',
      'Despesa Mensal com Aluguel',
      'Despesa Mensal com Condomínio',
      'Despesa Mensal com Pensão Alimentícia',
      'Agência de Relacionamento UF',
      'Agência de Relacionamento Município',
      'Código e Nome da Agência',
    ],
  },
]

/** Dicas de preenchimento mostradas abaixo de alguns campos. */
export const CAIXA_FIELD_HINTS: Record<string, string> = {
  'Estado Civil': 'Casado: informe o regime, ex.: CASADO (A) COM COMUNHÃO PARCIAL DE BENS',
  'Código e Nome da Agência': 'Basta o código, ex.: 4551',
  'Número da Carteira Nacional de Habilitação': 'Número do documento escolhido (CNH ou RG)',
  'Documento de Comprovante de Renda':
    'Ex.: CONTRACHEQUE/HOLLERITH, DECORE, EXTRATO DE BENEFÍCIO PREVIDENCIÁRIO. Vazio: o robô usa contracheque',
  'Data do Comprovante de Renda':
    'Mês/ano do documento, ex.: 11/2026. Prazo da Caixa: até 2 meses atrás; notas rurais, 12 meses; declaração de IR: mês da entrega da do último ano. Vazio ou fora do prazo: o robô não cadastra',
  'Atividade da Renda Informal': 'Da lista informal da Caixa, a mais parecida com a função do cliente',
  'Data de Início da Renda Informal': 'Desde quando o cliente trabalha nisso, como ele declarou (DD/MM/AAAA). Não invente',
  'Renda Informal Líquida Mensal': 'Renda mensal que o cliente declarou (um valor só). Não invente',
  'Alertas do Cadastro':
    'O que a Effectus achou para conferir antes do CAIXA Aqui (ex.: CEP que não existe nos Correios). Confira, corrija e apague o alerta para mandar ao robô',
  'Ocupação': 'Da lista da Caixa do Tipo de Ocupação (FORMAL: cargos; INFORMAL: atividades)',
  'Alertas da Renda':
    'O que impede usar a renda pela regra da Caixa. Confira, corrija e apague o alerta para mandar ao robô',
}

export type CaixaBadgeTone = 'primary' | 'amber' | 'emerald' | 'error' | 'neutral' | 'sky'

export function caixaStatusTone(status: CaixaRegistrationStatus): CaixaBadgeTone {
  switch (status) {
    case 'completed':
      return 'emerald'
    case 'already_registered':
      return 'sky'
    case 'blocked':
    case 'failed':
      return 'error'
    case 'missing_data':
    case 'needs_review':
      return 'amber'
    case 'extracting':
    case 'queued':
    case 'running':
      return 'primary'
    default:
      return 'neutral'
  }
}

// ---- Tela ao vivo do robô ("Entrar no CAIXA Aqui") ----------------------

/** Computador com o robô instalado. Só um (active) trabalha por vez. */
export type CaixaRobotMachine = {
  id: string
  name: string
  active: boolean
  online: boolean
  state: 'ready' | 'busy' | 'logged_out' | null
  busy: boolean
  operator: string | null
  version: string | null
  lastSeenAt: string | null
  /** Instalado pelo site: tem chave própria e dá para cancelar só ele. */
  ownKey?: boolean
}

export type CaixaRobotLiveView = {
  frame: { image: string; width: number; height: number; updatedAt: string } | null
  operator: string | null
  robotConnected: boolean
  busy: boolean
  /** Computador em uso e os outros. O servidor antigo não manda. */
  machine?: { id: string; name: string } | null
  /** Computador anterior, que ainda está terminando depois da troca. */
  waitingFor?: string | null
  machines?: CaixaRobotMachine[]
  /** O servidor cria instaladores ("Adicionar computador"). */
  canAddMachine?: boolean
}

export type CaixaRobotLiveInput =
  | { type: 'click'; x: number; y: number }
  | { type: 'text'; text: string }
  | { type: 'key'; key: 'Enter' | 'Tab' | 'Backspace' | 'Escape' | 'ArrowDown' | 'ArrowUp' }
  | { type: 'scroll'; deltaY: number }
  | { type: 'reload' }

export async function fetchCaixaRobotLive(userId: string) {
  const url = new URL(apiUrl('/caixa-robot/live'))
  url.searchParams.set('userId', userId)
  const data = await parse<{ live: CaixaRobotLiveView }>(
    await fetch(url, { headers: headers(), cache: 'no-store' }),
  )
  return data.live
}

/** Clique ou tecla do admin na janela do robô. Não fica guardado em lugar nenhum. */
export async function sendCaixaRobotLiveInput(userId: string, input: CaixaRobotLiveInput, machine?: string) {
  await parse(
    await fetch(apiUrl('/caixa-robot/live/input'), {
      method: 'POST',
      headers: headers(true),
      // Vai junto o computador que está na tela: se outro admin trocar, a tecla é recusada.
      body: JSON.stringify({ userId, input, machine }),
    }),
  )
}

async function postMachine(action: 'select' | 'rename' | 'revoke', body: Record<string, string>) {
  const data = await parse<{ live: CaixaRobotLiveView }>(
    await fetch(apiUrl(`/caixa-machines/${action}`), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify(body),
    }),
  )
  return data.live
}

/** Escolhe em qual computador o robô vai trabalhar. */
export function selectRobotMachine(userId: string, machine: string) {
  return postMachine('select', { userId, machine })
}

export function renameRobotMachine(userId: string, machine: string, name: string) {
  return postMachine('rename', { userId, machine, name })
}

/** Cancela a chave deste computador: o robô dele para na hora. */
export function revokeRobotMachine(userId: string, machine: string) {
  return postMachine('revoke', { userId, machine })
}

/** Instalador do robô para um computador novo (arquivo em base64). */
export async function createRobotInstaller(userId: string, name: string) {
  return parse<{ name: string; expiresAt: string; file: string }>(
    await fetch(apiUrl('/caixa-machines/create'), {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ userId, name }),
    }),
  )
}

/** Dados do requerimento de ITBI: espelho da proposta (SIOPI) completado pelo Cadastro CAIXA. Só admin. */
export async function fetchItbiSource(proposalId: string, userId: string) {
  const url = new URL(apiUrl(`/proposals/${proposalId}/caixa-registration/itbi`))
  url.searchParams.set('brokerUserId', userId)
  return parse<ItbiSource>(await fetch(url, { headers: headers() }))
}

/** Tipo de cada documento da proposta, como o backend classificou. */
export type IncomeDocumentKind =
  | 'ficha_cadastro'
  | 'simulacao'
  | 'identidade'
  | 'contracheque'
  | 'imposto_renda'
  | 'darf'
  | 'beneficio_inss'
  | 'extrato_bancario'
  | 'pj'
  | 'conselho_classe'
  | 'comprovante_residencia'
  | 'certidao'
  | 'imovel'
  | 'fgts'
  | 'fatura_cartao'
  | 'comprovante_transferencia'
  | 'outro'

export type IncomeValidationSuggestion = {
  /** Pelo cadastro lido dos documentos; null quando não deu para saber. */
  incomeType: 'Renda formal' | 'Renda informal' | 'Renda mista' | null
  documents: Array<{ documentId: string; name: string; kind: IncomeDocumentKind }>
  /** Lidos da simulação (em reais) e do cadastro; só vem o que foi achado. */
  values?: {
    propertyValue?: number
    downPaymentValue?: number
    financedAmountValue?: number
    financingInstallmentValue?: number
    activityDescription?: string
  }
}

/** Validação de renda: tipo de renda e onde vai cada documento da proposta (admin ou corretor). */
export async function fetchIncomeValidationSuggestion(proposalId: string, userId: string) {
  const url = new URL(apiUrl(`/proposals/${proposalId}/caixa-registration/income-validation`))
  url.searchParams.set('brokerUserId', userId)
  return parse<IncomeValidationSuggestion>(await fetch(url, { headers: headers() }))
}

/**
 * Abriu a validação de renda: pede ao servidor para completar o que estiver
 * vazio. filling = true: o servidor está preenchendo (a tela trava até acabar).
 */
export async function requestIncomeValidationPrefill(proposalId: string, userId: string) {
  const url = new URL(apiUrl(`/proposals/${proposalId}/caixa-registration/income-validation`))
  url.searchParams.set('brokerUserId', userId)
  return parse<{ filling: boolean }>(await fetch(url, { method: 'POST', headers: headers() }))
}

/** Marca do servidor "preenchendo a validação" (vale por 5 minutos, depois a tela destrava). */
export function isIncomeValidationFilling(formData: Record<string, unknown> | null | undefined) {
  const mark = formData?._preenchendoValidacaoRenda
  const since = typeof mark === 'string' ? Date.parse(mark) : NaN
  return Number.isFinite(since) && Date.now() - since < 5 * 60 * 1000
}
