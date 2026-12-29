import { useRef, useState } from 'react'
import type { ControlColumn, ControlRow, ControlValue } from './controleApi'
import { PROPOSAL_STATUSES, PROPOSAL_STATUS_LABELS } from '../propostas/types/proposal-status'
import { type Deadline, formatCell } from './controleUtils'

const STATUS_TONE: Record<string, string> = {
  APROVADO: 'bg-green-100 text-green-900',
  REPROVADO: 'bg-red-100 text-red-900',
  CONDICIONADO: 'bg-amber-100 text-amber-900',
  BLOQUEADO: 'bg-blue-100 text-blue-900',
  'AGUARDANDO DOC': 'bg-purple-100 text-purple-900',
  'AGUARDANDO QV': 'bg-purple-100 text-purple-900',
  'EM ANÁLISE': 'bg-slate-100 text-slate-900',
}

const DEADLINE_TONE: Record<'expired' | 'soon', string> = {
  expired: 'bg-red-100 text-red-900',
  soon: 'bg-amber-100 text-amber-900',
}

const field =
  'w-full rounded-md border border-transparent px-2 py-1.5 text-body-sm outline-none hover:border-outline-variant focus:border-primary disabled:opacity-50'

type Props = {
  column: ControlColumn
  row: ControlRow
  statuses: string[]
  deadline: Deadline
  /** Aba separada: colunas mais estreitas, para caber mais na tela. */
  dense?: boolean
  onSave: (value: ControlValue) => Promise<boolean>
}

export function ControleCell({ column, row, statuses, deadline, dense = false, onSave }: Props) {
  const value = row.values[column.key] ?? null
  const isManual = row.manual.includes(column.key)
  const [draft, setDraft] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const canceled = useRef(false)
  const label = `${column.label} de ${String(row.values.nome ?? '')}`
  const tone = deadline ? DEADLINE_TONE[deadline] : column.type === 'status' ? (STATUS_TONE[String(value)] ?? '') : ''
  const title = [
    deadline === 'expired' ? 'Vencida.' : deadline === 'soon' ? 'Vence em até 5 dias.' : '',
    isManual ? 'Digitado aqui. Apague para voltar ao valor da proposta.' : '',
  ].filter(Boolean).join(' ')
  const className = `${field} ${tone || 'bg-transparent'} ${isManual ? 'font-semibold' : ''}`

  async function save(next: ControlValue) {
    setIsSaving(true)
    await onSave(next)
    setIsSaving(false)
    setDraft(null)
  }

  if (column.type === 'stage' && row.proposalId) {
    return (
      <select
        aria-label={label}
        title="Muda a etapa da proposta"
        className={`${className} ${dense ? 'min-w-[11rem]' : 'min-w-[12rem]'} font-semibold`}
        disabled={isSaving}
        value={String(value ?? '')}
        onChange={(event) => void save(event.target.value)}
      >
        {PROPOSAL_STATUSES.map((stage) => (
          <option key={stage} value={stage}>
            {PROPOSAL_STATUS_LABELS[stage]}
          </option>
        ))}
      </select>
    )
  }

  if (!column.editable) {
    const text = formatCell(column, value)
    const width = !dense ? '' : column.key === 'nome' ? 'max-w-[13rem]' : column.key === 'corretor' ? 'max-w-[8rem]' : ''
    return (
      <span className={`block truncate whitespace-nowrap px-2 py-1.5 ${width}`} title={width ? text : undefined}>
        {text}
      </span>
    )
  }

  if (column.type === 'yesno' || column.type === 'status') {
    const options = column.type === 'status' ? statuses : ['Sim', 'Não']
    return (
      <select
        aria-label={label}
        title={title}
        className={`${className} ${column.type === 'status' ? 'min-w-[11rem]' : dense ? 'min-w-[4rem]' : 'min-w-[5.5rem]'}`}
        disabled={isSaving}
        value={formatCell(column, value)}
        onChange={(event) => {
          const next = event.target.value
          void save(next === '' ? null : column.type === 'status' ? next : next === 'Sim')
        }}
      >
        <option value="">{isManual ? 'Voltar ao automático' : '—'}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  }

  const shown = column.type === 'date' ? String(value ?? '') : formatCell(column, value)

  return (
    <input
      aria-label={label}
      title={title}
      type={column.type === 'date' ? 'date' : 'text'}
      inputMode={column.type === 'money' ? 'decimal' : undefined}
      maxLength={column.type === 'text' ? 500 : undefined}
      className={`${className} ${column.type === 'money' ? `${dense ? 'min-w-[6rem]' : 'min-w-[7rem]'} text-right` : column.type === 'date' ? (dense ? 'min-w-[7.5rem]' : 'min-w-[9rem]') : dense ? 'min-w-[9rem]' : 'min-w-[11rem]'}`}
      disabled={isSaving}
      value={draft ?? shown}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          canceled.current = true
          event.currentTarget.blur()
        }
      }}
      onBlur={() => {
        const next = draft
        if (canceled.current || next === null || next.trim() === shown) {
          canceled.current = false
          setDraft(null)
          return
        }
        void save(next.trim() || null)
      }}
    />
  )
}
