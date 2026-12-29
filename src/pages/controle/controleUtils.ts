import { getProposalStatusLabel, normalizeProposalStatus } from '../propostas/types/proposal-status'
import type { ControlColumn, ControlRow, ControlValue } from './controleApi'

const DAY_MS = 24 * 60 * 60 * 1000

export const officeToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' })

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function formatCpf(value: string) {
  return value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
}

export function formatDate(iso: string) {
  const [year, month, day] = iso.split('-')
  return `${day}/${month}/${year}`
}

export function formatCell(column: Pick<ControlColumn, 'key' | 'type'>, value: ControlValue | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (column.type === 'money') {
    return Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  if (column.type === 'date') return formatDate(String(value))
  if (column.type === 'stage') return getProposalStatusLabel(normalizeProposalStatus(value))
  return column.key === 'cpf' ? formatCpf(String(value)) : String(value)
}

/** Prazos que o controle de usados acompanha. */
const DEADLINES = ['matriculaVencimento', 'laudoValidade', 'avaliacaoValidade']
const FINISHED = ['assinatura_contrato', 'registro', 'finalizado', 'reprovado']

export type Deadline = 'expired' | 'soon' | null

/** Vermelho: vencida. Amarelo: vence em até 5 dias. Com o contrato assinado, o prazo não importa mais. */
export function deadlineOf(row: ControlRow, key: string, today: string): Deadline {
  const value = row.values[key]
  if (!DEADLINES.includes(key) || typeof value !== 'string' || !value) return null
  if (FINISHED.includes(String(row.values.etapa ?? ''))) return null
  const days = Math.round((Date.parse(`${value}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS)
  return days < 0 ? 'expired' : days <= 5 ? 'soon' : null
}

export const hasDeadline = (row: ControlRow, today: string) =>
  DEADLINES.some((key) => deadlineOf(row, key, today) !== null)

export function matchesSearch(row: ControlRow, search: string) {
  const wanted = plain(search.trim())
  if (!wanted) return true
  const digits = wanted.replace(/\D/g, '')
  const text = plain([row.proposalCode, row.values.nome, row.values.corretor].filter(Boolean).join(' '))
  return text.includes(wanted) || (digits.length >= 3 && String(row.values.cpf ?? '').includes(digits))
}

export type DateOrder = 'asc' | 'desc'

/** Pela data da linha; no mesmo dia, pelo número da proposta. Sem data fica sempre no fim. */
export function sortByDate(rows: ControlRow[], order: DateOrder): ControlRow[] {
  const direction = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const [first, second] = [String(a.values.data ?? ''), String(b.values.data ?? '')]
    if (!first || !second) return Number(!first) - Number(!second)
    const byDate = first.localeCompare(second)
    const byCode = (a.proposalCode ?? '').localeCompare(b.proposalCode ?? '', 'pt-BR', { numeric: true })
    return direction * (byDate || byCode)
  })
}

export const ZOOM_MIN = 0.3
const ZOOM_MAX = 2

/** Tamanho em que a tabela inteira cabe na largura (sem aumentar além do normal). */
export function fitZoom(available: number, natural: number): number {
  if (available <= 0 || natural <= 0) return 1
  // Arredonda para baixo: um pixel a mais já faria aparecer a barra de rolagem.
  return Math.min(1, Math.max(ZOOM_MIN, Math.floor((available / natural) * 100) / 100))
}

/** De 10 em 10%, a partir do múltiplo de 10 mais próximo naquela direção. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const tenths = Math.round(zoom * 100) / 10
  const next = direction > 0 ? Math.floor(tenths) + 1 : Math.ceil(tenths) - 1
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next / 10))
}

/** Meses do primeiro até o atual, do mais novo para o mais antigo. */
export function controlMonths(first: string, today: string): string[] {
  const months: string[] = []
  let [year, month] = first.split('-').map(Number)
  const last = today.slice(0, 7) < first ? first : today.slice(0, 7)
  for (;;) {
    const current = `${year}-${String(month).padStart(2, '0')}`
    months.unshift(current)
    if (current >= last) return months
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
}

export function monthLabel(month: string) {
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * Arquivo que o Excel em português abre direto (separado por ";", com BOM). Texto que
 * começa com sinal de fórmula ganha um apóstrofo, e o CPF vai com pontuação para não
 * perder o zero da frente.
 */
export function toExcelCsv(columns: ControlColumn[], rows: ControlRow[]): string {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value
    return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const lines = rows.map((row) => [row.proposalCode ?? '', ...columns.map((column) => formatCell(column, row.values[column.key]))])
  return `\uFEFF${[['Proposta', ...columns.map((column) => column.label)], ...lines]
    .map((line) => line.map(cell).join(';'))
    .join('\r\n')}`
}
