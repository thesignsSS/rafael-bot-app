/**
 * Falhas do sistema (somente admin): o que o monitor do servidor registrou
 * (robô CAIXA, leitura de documentos, fila parada, robô sem sinal, e-mails).
 */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type IncidentKind = 'robo' | 'fila' | 'leitura' | 'robo_offline' | 'email' | 'seguranca' | 'banco'
export type IncidentStatus = 'nova' | 'investigada' | 'correcao_proposta' | 'resolvida' | 'ignorada'

export type Incident = {
  id: string
  kind: IncidentKind
  proposalId: string | null
  title: string
  message: string
  evidence: Record<string, unknown>
  status: IncidentStatus
  occurrences: number
  firstSeenAt: string
  lastSeenAt: string
  diagnosis: string | null
  prUrl: string | null
  /** Correção de dado sugerida pelo agente; "Aplicar sugestão" só salva, não manda ao robô. */
  suggestion: IncidentSuggestion | null
  resolvedAt: string | null
}

export const INCIDENT_KIND_LABEL: Record<IncidentKind, { label: string; icon: string }> = {
  robo: { label: 'Robô CAIXA', icon: 'smart_toy' },
  fila: { label: 'Fila parada', icon: 'hourglass_top' },
  leitura: { label: 'Leitura de documentos', icon: 'document_scanner' },
  robo_offline: { label: 'Robô sem sinal', icon: 'wifi_off' },
  email: { label: 'E-mails', icon: 'mail' },
  seguranca: { label: 'Segurança', icon: 'shield' },
  banco: { label: 'Banco de dados', icon: 'database' },
}

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  nova: 'Nova',
  investigada: 'Investigada',
  correcao_proposta: 'Correção proposta',
  resolvida: 'Resolvida',
  ignorada: 'Ignorada',
}

export const OPEN_STATUSES: IncidentStatus[] = ['nova', 'investigada', 'correcao_proposta']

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
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null

  if (!response.ok || !data || data.ok === false) {
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor das falhas.')
  }

  return data
}

export async function listIncidents(userId: string, statuses: IncidentStatus[]) {
  const url = new URL(apiUrl('/incidents'))
  url.searchParams.set('userId', userId)
  if (statuses.length) url.searchParams.set('status', statuses.join(','))
  return (await parse<{ items: Incident[] }>(await fetch(url, { headers: headers() }))).items
}

export async function setIncidentStatus(userId: string, id: string, status: IncidentStatus, diagnosis?: string) {
  const response = await fetch(apiUrl(`/incidents/${encodeURIComponent(id)}/status`), {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ userId, status, ...(diagnosis !== undefined ? { diagnosis } : {}) }),
  })
  const result = await parse<{ item: Incident; reflex?: IncidentReflex | null }>(response)
  return { item: result.item, reflex: result.reflex ?? null }
}

/** Fase 4: regra aprendida — falhas iguais a esta o monitor ignora sozinho. */
export interface IncidentReflex {
  id: string
  signature: string
  kind: IncidentKind
  sampleTitle: string
  sampleMessage: string
  action: 'ignorar'
  active: boolean
  createdBy: string
  createdAt: string
  disabledAt: string | null
}

export interface IncidentWeeklyReport {
  from: string
  to: string
  seen: number
  fresh: number
  byKind: Partial<Record<IncidentKind, number>>
  resolved: number
  ignored: number
  openNow: number
  waitingApproval: number
  prs: Array<{ title: string; prUrl: string; status: IncidentStatus }>
  topRepeated: Array<{ id: string; title: string; occurrences: number; status: IncidentStatus }>
  reflexesActive: number
  reflexesNew: Array<{ id: string; sampleTitle: string; createdAt: string }>
  /** Agente de segurança: os alertas não entram nos números de falhas. Servidor antigo não manda. */
  security?: IncidentWeeklySecurity
}

export interface IncidentWeeklySecurity {
  seen: number
  fresh: number
  resolved: number
  openNow: number
  open: Array<{ id: string; title: string; lastSeenAt: string | null }>
  /** Contadores do servidor desde o último deploy. */
  server: {
    since: string | null
    logins: { ok: number; invalid: number; mismatch: number; none: number } | null
    blockedTotal: number
    blockedNow: number
    refusedOrigins: number
    lastAgentAt: string | null
  } | null
}

export async function getIncidentReport(userId: string, days = 7) {
  const url = new URL(apiUrl('/incidents/report'))
  url.searchParams.set('userId', userId)
  url.searchParams.set('days', String(days))
  const response = await fetch(url, { headers: headers() })
  return (await parse<{ report: IncidentWeeklyReport }>(response)).report
}

export async function listIncidentReflexes(userId: string) {
  const url = new URL(apiUrl('/incidents/reflexes'))
  url.searchParams.set('userId', userId)
  const response = await fetch(url, { headers: headers() })
  return (await parse<{ items: IncidentReflex[] }>(response)).items
}

export async function setIncidentReflexActive(userId: string, id: string, active: boolean) {
  const response = await fetch(apiUrl(`/incidents/reflexes/${encodeURIComponent(id)}`), {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ userId, active }),
  })
  return (await parse<{ item: IncidentReflex }>(response)).item
}

export interface IncidentSuggestion {
  /** 0 = proponente principal; 1, 2... = cônjuge / 2º proponente. */
  person: number
  fields: Record<string, string>
  reason: string
}

export interface ScanResult {
  fresh: number
  /** Falhas que o servidor achou mas não conseguiu gravar. */
  errors?: number
  lastError?: string
}

export async function applyIncidentSuggestion(userId: string, id: string) {
  const response = await fetch(apiUrl(`/incidents/${encodeURIComponent(id)}/apply`), {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ userId }),
  })
  return (await parse<{ item: Incident }>(response)).item
}

export async function scanIncidents(userId: string): Promise<ScanResult> {
  const response = await fetch(apiUrl('/incidents/scan'), {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ userId }),
  })
  const result = await parse<ScanResult>(response)
  return { fresh: result.fresh, errors: result.errors, lastError: result.lastError }
}
