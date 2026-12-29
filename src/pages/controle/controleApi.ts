/** Controle de clientes e de usados (somente admin). O servidor monta cada linha a partir da proposta. */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type ControlKind = 'clients' | 'used'
export type ControlValue = string | number | boolean | null

export type ControlColumn = {
  key: string
  label: string
  type: 'text' | 'money' | 'date' | 'yesno' | 'status' | 'stage'
  editable: boolean
}

export type ControlRow = {
  controlId: string | null
  proposalId: string | null
  proposalCode: string | null
  values: Record<string, ControlValue>
  /** Colunas em que vale o que foi digitado aqui. */
  manual: string[]
}

export type ControlList = {
  rows: ControlRow[]
  columns: ControlColumn[]
  statuses: string[]
  firstMonth: string
}

export type ControlImportResult = {
  kind: ControlKind
  total: number
  matched: number
  withoutProposal: string[]
  ignored: number
}

function request(path: string): { url: URL; headers: Record<string, string> } {
  if (!formSubmissionApiUrl || !formSubmissionApiKey) {
    throw new Error('Endereço do servidor não configurado.')
  }

  return {
    url: new URL(formSubmissionApiUrl.replace(/\/form-submissions\/?$/, `/proposal-control${path}`)),
    headers: { Authorization: `Bearer ${formSubmissionApiKey}` },
  }
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null

  if (!response.ok || !data || data.ok === false) {
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor.')
  }

  return data
}

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const { url, headers } = request(path)
  return parse<T>(
    await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

/** Linha de proposta vai pelo id da proposta; a importada sem proposta, pelo id dela. */
const target = (row: ControlRow) =>
  row.proposalId ? { proposalId: row.proposalId } : { controlId: row.controlId }

export async function listControl(userId: string, kind: ControlKind, month: string): Promise<ControlList> {
  const { url, headers } = request('')
  url.searchParams.set('userId', userId)
  url.searchParams.set('kind', kind)
  if (kind === 'clients') url.searchParams.set('month', month)
  return parse<ControlList>(await fetch(url, { headers }))
}

export async function editControl(userId: string, kind: ControlKind, row: ControlRow, key: string, value: ControlValue) {
  return (await post<{ row: ControlRow }>('/cell', { userId, kind, ...target(row), key, value })).row
}

export async function requestMatricula(userId: string, row: ControlRow) {
  return (await post<{ row: ControlRow }>('/matricula', { userId, ...target(row) })).row
}

export async function deleteImported(userId: string, row: ControlRow) {
  await post('/delete', { userId, controlId: row.controlId })
}

export async function importControl(userId: string, text: string, month: string, confirm: boolean) {
  return (await post<{ result: ControlImportResult }>('/import', { userId, text, month, confirm })).result
}
