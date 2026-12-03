// Edge Function `certidoes` — consulta e emite certidões via Infosimples.
//
// Segredo necessário (Dashboard → Edge Functions → Secrets): INFOSIMPLES_TOKEN.
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já vêm do Supabase.
//
// Chamada pelo frontend com `supabase.functions.invoke('certidoes', { body })`.
// Ações (campo `action` do body):
//   - "list":     histórico (filtros: document, proposalId, page, pageSize)
//   - "request":  emite/reaproveita certidões (document, documentType, types, ...)
//   - "download": conteúdo do arquivo em base64 (id)
// Contrato completo em docs/ESTADO-ATUAL.md#contrato-de-certidões.

import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2'

type CertidaoTipo = 'federal' | 'trabalhista' | 'fgts' | 'estadual' | 'municipal'
type CertidaoSituacao =
  | 'negativa'
  | 'positiva_efeito_negativa'
  | 'positiva'
  | 'regular'
  | 'irregular'
  | 'processando'
  | 'erro'

type CertidaoRow = {
  id: string
  type: CertidaoTipo
  document: string
  document_type: 'cpf' | 'cnpj'
  holder_name: string | null
  status: CertidaoSituacao
  status_detail: string | null
  control_code: string | null
  issued_at: string | null
  expires_at: string | null
  pdf_path: string | null
  pdf_content_type: string | null
  proposal_id: string | null
  requested_by: string | null
  requested_by_name: string | null
  created_at: string
}

type InfosimplesResponse = {
  code: number
  code_message: string
  header?: { price?: string; billable?: boolean }
  data_count?: number
  data?: Record<string, unknown>[]
  errors?: string[]
  site_receipts?: string[]
}

const INFOSIMPLES_BASE = 'https://api.infosimples.com/api/v2/consultas'
/**
 * Tempo máximo (s) que a Infosimples tem por tentativa. Cabe duas tentativas no
 * limite do gateway (Kong `read_timeout` 150 s) e do worker (`workerTimeoutMs`
 * em `functions/main/index.ts`, que precisa ser >= 150 s no servidor).
 */
const PROVIDER_TIMEOUT_SECONDS = 60

/**
 * Falhas do lado do site de origem (robô bloqueado, site lento/fora do ar).
 * Para essas vale tentar de novo; para erro de dado (CPF, data) não.
 */
function isTransientProviderError(result: InfosimplesResponse) {
  if (result.code === 0 || result.code === 605 || result.code === 609 || result.code === 615) return true
  const message = [result.code_message, ...(result.errors ?? [])].join(' ').toLowerCase()
  return /excedid|indispon|instáve|instave|demorou|timeout|tempo limite/.test(message)
}
const BUCKET = 'certidoes'

/** Serviços da Infosimples por tipo. Tipos ausentes ainda não são suportados. */
const PROVIDERS: Partial<
  Record<CertidaoTipo, { path: string; validityDays: number; extraParams?: Record<string, string> }>
> = {
  federal: {
    path: 'receita-federal/pgfn',
    validityDays: 180,
    // Recomendação da Infosimples: tentar 2ª via válida antes de emitir nova.
    extraParams: { preferencia_emissao: '2via' },
  },
  trabalhista: { path: 'tribunal/tst/cndt', validityDays: 180 },
  fgts: { path: 'caixa/regularidade', validityDays: 30, extraParams: { preferencia_emissao: '2via' } },
  // Por enquanto só o Ceará (SEFAZ-CE). Outros estados usam serviços diferentes na Infosimples.
  estadual: { path: 'sefaz/ce/certidao-debitos', validityDays: 60 },
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function onlyDigits(value: unknown) {
  return typeof value === 'string' ? value.replace(/\D/g, '') : ''
}

function isAdmin(user: User) {
  return user.app_metadata?.role === 'admin'
}

function toApi(row: CertidaoRow) {
  return {
    id: row.id,
    type: row.type,
    document: row.document,
    documentType: row.document_type,
    holderName: row.holder_name,
    status: row.status,
    statusDetail: row.status_detail,
    controlCode: row.control_code,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    hasPdf: Boolean(row.pdf_path),
    proposalId: row.proposal_id,
    requestedByName: row.requested_by_name,
    createdAt: row.created_at,
  }
}

// ---------- Interpretação da resposta da Infosimples ----------

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number') return String(value)
  return null
}

/** Aceita "dd/mm/aaaa", "dd/mm/aaaa hh:mm[:ss]" e ISO. Retorna ISO ou null. */
function parseDate(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (br) {
    const [, day, month, year, hour = '12', minute = '00', second = '00'] = br
    // Horário de Brasília (-03:00).
    const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}-03:00`)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function firstDate(data: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const parsed = parseDate(data[key])
    if (parsed) return parsed
  }
  return null
}

/** aaaa-mm-dd, data real, entre 1900 e hoje. */
function isValidBirthDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  return Number(match[1]) >= 1900 && date.getTime() <= Date.now()
}

function toBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

function addDays(iso: string, days: number) {
  const date = new Date(iso)
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

function classify(type: CertidaoTipo, data: Record<string, unknown>): {
  status: CertidaoSituacao
  detail: string | null
} {
  if (type === 'fgts') {
    const situacao = (text(data.situacao) ?? '').toLowerCase()
    if (situacao.includes('irregular')) return { status: 'irregular', detail: text(data.situacao) }
    if (situacao.includes('regular')) return { status: 'regular', detail: null }
    return { status: 'erro', detail: text(data.situacao) ?? 'Situação do FGTS não reconhecida.' }
  }

  // Federal: o campo `tipo` traz "Negativa", "Positiva" ou "Positiva com Efeitos de Negativa".
  // TST: não tem `tipo`; usa a flag de emissão e procura "efeito" no texto da certidão.
  // SEFAZ-CE: igual ao TST (flag `conseguiu_emitir_certidao_negativa` + `mensagem`).
  const label = (text(data.tipo) ?? text(data.situacao) ?? '').toLowerCase()
  const fullText = [label, text(data.certidao), text(data.mensagem)].join(' ').toLowerCase()

  if ((type === 'federal' ? label : fullText).includes('efeito')) {
    return { status: 'positiva_efeito_negativa', detail: text(data.mensagem) }
  }
  if (label.includes('positiva')) return { status: 'positiva', detail: text(data.mensagem) ?? text(data.observacoes) }
  if (label.includes('negativa')) return { status: 'negativa', detail: null }

  if (data.conseguiu_emitir_certidao_negativa === true) return { status: 'negativa', detail: null }
  if (data.conseguiu_emitir_certidao_negativa === false) {
    return { status: 'positiva', detail: text(data.mensagem) ?? 'Não foi possível emitir certidão negativa.' }
  }
  return { status: 'erro', detail: text(data.mensagem) ?? 'Resposta do fornecedor sem situação reconhecida.' }
}

// ---------- Fornecedor ----------

async function callInfosimples(
  type: CertidaoTipo,
  document: string,
  documentType: 'cpf' | 'cnpj',
  extraParams: Record<string, string> = {},
  omitParams: string[] = [],
): Promise<InfosimplesResponse> {
  const provider = PROVIDERS[type]
  if (!provider) throw new HttpError(400, `Certidão "${type}" ainda não disponível.`)

  const token = Deno.env.get('INFOSIMPLES_TOKEN')
  if (!token) throw new HttpError(500, 'INFOSIMPLES_TOKEN não configurado nos Secrets da função.')

  const body = new URLSearchParams({
    token,
    timeout: String(PROVIDER_TIMEOUT_SECONDS),
    [documentType]: document,
    ...provider.extraParams,
    ...extraParams,
  })
  for (const name of omitParams) body.delete(name)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), (PROVIDER_TIMEOUT_SECONDS + 10) * 1000)
  try {
    const response = await fetch(`${INFOSIMPLES_BASE}/${provider.path}`, {
      method: 'POST',
      body,
      signal: controller.signal,
    })
    const result = (await response.json()) as InfosimplesResponse
    if (result.code === 601) {
      throw new HttpError(500, 'Token da Infosimples inválido. Confira INFOSIMPLES_TOKEN.')
    }
    return result
  } catch (error) {
    if (error instanceof HttpError) throw error
    return {
      code: 0,
      code_message:
        error instanceof DOMException && error.name === 'AbortError'
          ? 'O site do órgão demorou demais para responder. Tente novamente.'
          : 'Falha de comunicação com o fornecedor de certidões.',
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Guarda o comprovante da certidão. A Infosimples pode devolver mais de um
 * (`site_receipts`), em HTML e/ou PDF: preferimos o PDF; sem PDF, fica o primeiro.
 */
async function storeReceipt(
  admin: SupabaseClient,
  urls: string[] | undefined,
  path: string,
): Promise<{ path: string; contentType: string } | null> {
  let fallback: { bytes: ArrayBuffer; contentType: string } | null = null
  let chosen: { bytes: ArrayBuffer; contentType: string } | null = null

  for (const url of urls ?? []) {
    try {
      const response = await fetch(url)
      if (!response.ok) continue
      const bytes = await response.arrayBuffer()
      const header = response.headers.get('content-type')?.split(';')[0]?.trim() ?? ''
      // Alguns servidores mandam PDF como octet-stream: confere a assinatura "%PDF".
      const isPdf =
        header.includes('pdf') ||
        new TextDecoder().decode(new Uint8Array(bytes.slice(0, 5))) === '%PDF-'
      if (isPdf) {
        chosen = { bytes, contentType: 'application/pdf' }
        break
      }
      fallback ??= { bytes, contentType: header || 'text/html' }
    } catch {
      // tenta o próximo comprovante
    }
  }

  const file = chosen ?? fallback
  if (!file) return null
  const extension = file.contentType.includes('pdf') ? 'pdf' : file.contentType.includes('html') ? 'html' : 'bin'
  const fullPath = `${path}.${extension}`
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(fullPath, file.bytes, { contentType: file.contentType, upsert: true })
  return error ? null : { path: fullPath, contentType: file.contentType }
}

async function issueOne(
  admin: SupabaseClient,
  user: User,
  input: {
    type: CertidaoTipo
    document: string
    documentType: 'cpf' | 'cnpj'
    holderName: string | null
    proposalId: string | null
    birthDate: string | null
  },
): Promise<CertidaoRow> {
  const provider = PROVIDERS[input.type]!
  // A Receita exige a data de nascimento (aaaa-mm-dd) na consulta por CPF.
  const extraParams: Record<string, string> =
    input.type === 'federal' && input.documentType === 'cpf' && input.birthDate
      ? { birthdate: input.birthDate }
      : {}
  let result = await callInfosimples(input.type, input.document, input.documentType, extraParams)
  // Federal: o caminho da 2ª via às vezes falha no portal da Receita mesmo com o
  // site funcionando. Tenta uma vez emitindo direto (sem preferencia_emissao).
  if (input.type === 'federal' && result.code !== 200 && isTransientProviderError(result)) {
    console.warn('[certidoes] federal falhou com 2via, tentando emissão direta', result.code, result.code_message)
    result = await callInfosimples(input.type, input.document, input.documentType, extraParams, ['preferencia_emissao'])
  }
  const id = crypto.randomUUID()
  const data = result.data?.[0] ?? {}
  const ok = result.code === 200 && result.data && result.data.length > 0

  let status: CertidaoSituacao = 'erro'
  let detail: string | null = [result.code_message, ...(result.errors ?? [])].filter(Boolean).join(' — ')
  if (!ok && isTransientProviderError(result)) {
    detail = `O site do órgão não respondeu para o robô de consulta (${detail || 'sem detalhe'}). Tente novamente em alguns minutos.`
  }
  let issuedAt: string | null = null
  let expiresAt: string | null = null
  let receipt: { path: string; contentType: string } | null = null

  if (ok) {
    const classified = classify(input.type, data)
    status = classified.status
    detail = classified.detail
    issuedAt =
      firstDate(data, ['emissao_data', 'normalizado_expedicao', 'expedicao', 'validade_inicio_data', 'normalizado_consulta_datahora', 'consulta_datahora', 'datahora']) ??
      new Date().toISOString()
    expiresAt =
      firstDate(data, ['validade_data', 'normalizado_validade', 'validade_fim_data', 'validade']) ??
      (status === 'erro' ? null : addDays(issuedAt, provider.validityDays))
    receipt = await storeReceipt(admin, result.site_receipts, `${user.id}/${id}`)
  }

  const row = {
    id,
    type: input.type,
    document: input.document,
    document_type: input.documentType,
    holder_name: input.holderName ?? text(data.nome) ?? text(data.razao_social),
    status,
    status_detail: detail || null,
    control_code: text(data.certidao_codigo) ?? text(data.crf),
    issued_at: issuedAt,
    expires_at: expiresAt,
    pdf_path: receipt?.path ?? null,
    pdf_content_type: receipt?.contentType ?? null,
    proposal_id: input.proposalId,
    requested_by: user.id,
    requested_by_name:
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      user.email ??
      null,
    provider_code: result.code,
    provider_price: result.header?.price ? Number(result.header.price) : null,
    provider_response: ok ? data : { code: result.code, code_message: result.code_message, errors: result.errors },
  }

  const { data: saved, error } = await admin.from('certidoes').insert(row).select().single()
  if (error) throw new HttpError(500, `Falha ao salvar certidão: ${error.message}`)
  return saved as CertidaoRow
}

// ---------- Ações ----------

async function handleList(admin: SupabaseClient, user: User, body: Record<string, unknown>) {
  const page = Math.max(1, Number(body.page) || 1)
  const pageSize = Math.min(100, Math.max(1, Number(body.pageSize) || 50))
  let query = admin.from('certidoes').select('*', { count: 'exact' })

  if (!isAdmin(user)) query = query.eq('requested_by', user.id)
  const document = onlyDigits(body.document)
  if (document) query = query.like('document', `%${document}%`)
  if (typeof body.proposalId === 'string' && body.proposalId) query = query.eq('proposal_id', body.proposalId)

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)
  if (error) throw new HttpError(500, error.message)

  return { items: (data as CertidaoRow[]).map(toApi), total: count ?? 0, page, pageSize }
}

async function handleRequest(admin: SupabaseClient, user: User, body: Record<string, unknown>) {
  const document = onlyDigits(body.document)
  const documentType = document.length === 11 ? 'cpf' : document.length === 14 ? 'cnpj' : null
  if (!documentType) throw new HttpError(400, 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).')

  const types = Array.isArray(body.types)
    ? [...new Set(body.types.filter((type): type is CertidaoTipo => typeof type === 'string' && type in PROVIDERS))]
    : []
  if (types.length === 0) throw new HttpError(400, 'Selecione ao menos uma certidão disponível.')

  const holderName = typeof body.holderName === 'string' && body.holderName.trim() ? body.holderName.trim() : null
  const proposalId = typeof body.proposalId === 'string' && body.proposalId ? body.proposalId : null
  const forceRefresh = body.forceRefresh === true

  const reused: CertidaoRow[] = []
  const toIssue: CertidaoTipo[] = []

  for (const type of types) {
    if (forceRefresh) {
      toIssue.push(type)
      continue
    }
    const { data } = await admin
      .from('certidoes')
      .select('*')
      .eq('document', document)
      .eq('type', type)
      .neq('status', 'erro')
      .gte('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
    const existing = (data as CertidaoRow[] | null)?.[0]
    if (existing) reused.push(existing)
    else toIssue.push(type)
  }

  const birthDate = typeof body.birthDate === 'string' ? body.birthDate.trim() : ''
  const needsBirthDate = documentType === 'cpf' && toIssue.includes('federal')
  if (needsBirthDate && !isValidBirthDate(birthDate)) {
    throw new HttpError(400, 'Informe a data de nascimento do titular para emitir a Certidão Federal de CPF.')
  }

  const issued = await Promise.all(
    toIssue.map((type) =>
      issueOne(admin, user, {
        type,
        document,
        documentType,
        holderName,
        proposalId,
        birthDate: needsBirthDate ? birthDate : null,
      }),
    ),
  )

  return {
    items: [...reused, ...issued].map(toApi),
    reusedIds: reused.map((row) => row.id),
  }
}

async function handleDownload(admin: SupabaseClient, user: User, body: Record<string, unknown>) {
  if (typeof body.id !== 'string') throw new HttpError(400, 'Informe a certidão.')
  const { data } = await admin.from('certidoes').select('*').eq('id', body.id).maybeSingle()
  const row = data as CertidaoRow | null
  if (!row || (!isAdmin(user) && row.requested_by !== user.id)) {
    throw new HttpError(404, 'Certidão não encontrada.')
  }
  if (!row.pdf_path) throw new HttpError(404, 'Esta certidão não tem arquivo.')

  // Devolve o arquivo em base64 em vez de URL assinada: no Supabase self-hosted
  // a URL assinada sai com o endereço interno do servidor (ex.: http://kong:8000),
  // que o navegador não alcança.
  const { data: file, error } = await admin.storage.from(BUCKET).download(row.pdf_path)
  if (error || !file) throw new HttpError(500, 'Não foi possível ler o arquivo da certidão.')

  const extension = row.pdf_path.split('.').pop() ?? 'pdf'
  return {
    filename: `certidao-${row.type}-${row.document}.${extension}`,
    contentType: row.pdf_content_type ?? file.type ?? 'application/pdf',
    base64: toBase64(new Uint8Array(await file.arrayBuffer())),
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const authHeader = request.headers.get('Authorization') ?? ''
    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) throw new HttpError(401, 'Sessão expirada. Faça login novamente.')

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

    switch (body.action) {
      case 'list':
        return json(await handleList(admin, user, body))
      case 'request':
        return json(await handleRequest(admin, user, body))
      case 'download':
        return json(await handleDownload(admin, user, body))
      default:
        throw new HttpError(400, 'Ação inválida.')
    }
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    const message = error instanceof Error ? error.message : 'Erro inesperado.'
    console.error('[certidoes]', status, message)
    return json({ error: message }, status)
  }
})
