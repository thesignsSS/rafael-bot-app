/** Resumo da semana do cadastro CAIXA (GET /api/caixa-registrations/summary, só admin). */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type CaixaWeeklySummary = {
  since: string
  total: number
  byStatus: Array<{ status: string; count: number }>
  reasons: Array<{ reason: string; count: number; proposalIds: string[] }>
  consults: { total: number; stoppedEarly: number }
}

export async function fetchCaixaWeeklySummary(userId: string, days = 7): Promise<CaixaWeeklySummary> {
  if (!formSubmissionApiUrl || !formSubmissionApiKey) {
    throw new Error('Servidor não configurado.')
  }

  const url = new URL(formSubmissionApiUrl.replace(/\/form-submissions\/?$/, '/caixa-registrations/summary'))
  url.searchParams.set('userId', userId)
  url.searchParams.set('days', String(days))
  const response = await fetch(url, { headers: { Authorization: `Bearer ${formSubmissionApiKey}` } })
  const data = (await response.json().catch(() => null)) as
    | { ok: true; summary: CaixaWeeklySummary }
    | { ok: false; error?: string }
    | null

  if (!response.ok || !data || !data.ok) {
    throw new Error((data && !data.ok && data.error) || 'Não foi possível carregar o resumo da semana.')
  }

  return data.summary
}
