/** Sala dos agentes: o que cada agente está fazendo (GET /api/agents/activity, só admin). */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type AgentActivity = {
  robot: { state: string; online: boolean; message: string | null }
  reading: Array<{ id: string; proposalId: string; clientName: string }>
  running: { id: string; proposalId: string; clientName: string; person: string } | null
  counts: { queued: number; missingData: number; toReview: number; failed: number; doneToday: number }
  recent: Array<{
    id: string
    proposalId: string
    clientName: string
    status: string
    statusLabel: string
    updatedAt: string
  }>
  email: {
    configured: boolean
    running: boolean
    lastStartedAt: string | null
    lastFinishedAt: string | null
    lastRecorded: number | null
    lastError: string | null
  } | null
  /** Validador de renda: preenchimentos da validação (memória do servidor, zera no deploy). */
  validation?: {
    filling: Array<{ proposalId: string; clientName: string }>
    doneToday: number
    failedToday: number
    recent: Array<{
      proposalId: string
      clientName: string
      documents: number
      fields: number
      failed: boolean
      finishedAt: string
    }>
  }
  /** Agente de triagem de falhas: falhas abertas e quando ele passou por último (pode faltar). */
  triage?: {
    open: number
    fresh: number
    proposed: number
    lastAgentAt: string | null
    lastAgentAction: string | null
  } | null
  /** Agente de segurança: vigia do servidor e alertas de segurança abertos (pode faltar). */
  security?: {
    open: number
    fresh: number
    lastAlertAt: string | null
    watching: boolean
    tokens: Record<string, number> | null
    /** Última vez que o agente de segurança (PC do escritório, 7h) falou com o servidor. */
    lastAgentAt?: string | null
    lastAgentAction?: string | null
  } | null
  /** Assistente virtual do site: quem está sendo atendido e respostas do dia (memória; pode faltar). */
  assistant?: {
    answering: string[]
    answeredToday: number
    failedToday: number
    lastAnsweredAt: string | null
  } | null
  /** Movimento do escritório, para o papo da copa (pode faltar). */
  office?: {
    proposalsByStatus: Record<string, number>
    proposalsToday: number
    proposalsThisMonth: number
    engineeringByStatus: Record<string, number>
    engineeringToday: number
    topBrokersThisMonth: Array<{ name: string; count: number }>
    latestClients: string[]
    latestCities: string[]
  } | null
}

export async function fetchAgentActivity(userId: string): Promise<AgentActivity> {
  if (!formSubmissionApiUrl || !formSubmissionApiKey) {
    throw new Error('Servidor não configurado.')
  }

  const url = new URL(formSubmissionApiUrl.replace(/\/form-submissions\/?$/, '/agents/activity'))
  url.searchParams.set('userId', userId)
  const response = await fetch(url, { headers: { Authorization: `Bearer ${formSubmissionApiKey}` } })
  const data = (await response.json().catch(() => null)) as
    | { ok: true; activity: AgentActivity }
    | { ok: false; error?: string }
    | null

  if (!response.ok || !data || !data.ok) {
    throw new Error((data && !data.ok && data.error) || 'Não foi possível carregar os agentes.')
  }

  return data.activity
}
