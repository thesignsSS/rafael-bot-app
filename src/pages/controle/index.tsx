import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { PendingReasonModal } from '../propostas/components/detail/PendingReasonModal'
import { invalidateProposalsListCache } from '../propostas/hooks/useProposalsList'
import { updateProposalStatus } from '../propostas/lib/proposalsApi'
import {
  getProposalStatusLabel,
  normalizeProposalStatus,
  type ProposalStatus,
} from '../propostas/types/proposal-status'
import { ControleCell } from './ControleCell'
import { ControleImportModal } from './ControleImportModal'
import {
  type ControlKind,
  type ControlList,
  type ControlRow,
  type ControlValue,
  deleteImported,
  editControl,
  listControl,
  requestMatricula,
} from './controleApi'
import {
  controlMonths,
  deadlineOf,
  formatDate,
  hasDeadline,
  matchesSearch,
  monthLabel,
  officeToday,
  toExcelCsv,
  sortByDate,
  type DateOrder,
} from './controleUtils'
import { useTableZoom } from './useTableZoom'

const FIRST_MONTH = '2026-12'
const TABS: Array<{ id: ControlKind; label: string }> = [
  { id: 'clients', label: 'Clientes' },
  { id: 'used', label: 'Usados' },
]

const input = 'rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface'
const ghost =
  'rounded-xl border border-outline-variant px-3 py-2 text-label-md font-semibold text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-50'

const keyOf = (row: ControlRow) => row.proposalId ?? row.controlId ?? ''

type ControlePageProps = {
  /** Aba separada (/admin/controle/tela): sem o menu, com a tabela na tela inteira. */
  standalone?: boolean
}

export default function ControlePage({ standalone = false }: ControlePageProps) {
  const { currentUserProfile } = useAuth()
  const userId = currentUserProfile?.id ?? ''
  const today = officeToday()
  const months = useMemo(() => controlMonths(FIRST_MONTH, today), [today])
  // A aba separada abre na mesma lista e no mesmo mês em que o botão foi clicado.
  const [params] = useSearchParams()
  const [kind, setKind] = useState<ControlKind>(params.get('lista') === 'used' ? 'used' : 'clients')
  const [month, setMonth] = useState(() => months.find((item) => item === params.get('mes')) ?? months[0])
  const [list, setList] = useState<ControlList | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [stage, setStage] = useState('')
  const [broker, setBroker] = useState('')
  const [dateOrder, setDateOrder] = useState<DateOrder>('asc')
  const [onlyDeadlines, setOnlyDeadlines] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [pendingRow, setPendingRow] = useState<ControlRow | null>(null)
  const [pendingReason, setPendingReason] = useState('')
  const [isSavingPending, setIsSavingPending] = useState(false)
  const lastLoad = useRef(0)

  useDocumentTitle('Controle | Effectus')

  const load = useCallback(async () => {
    if (!userId) return
    const current = ++lastLoad.current
    setIsLoading(true)
    try {
      const result = await listControl(userId, kind, month)
      // Trocou de aba ou de mês enquanto carregava: vale só a última busca.
      if (current === lastLoad.current) setList(result)
    } catch (error) {
      if (current !== lastLoad.current) return
      setList(null)
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar o controle.')
    } finally {
      if (current === lastLoad.current) setIsLoading(false)
    }
  }, [userId, kind, month])

  useEffect(() => {
    void load()
  }, [load])

  const rows = useMemo(() => list?.rows ?? [], [list])
  const options = (key: string) =>
    [...new Set(rows.map((row) => String(row.values[key] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const shown = sortByDate(
    rows.filter(
      (row) =>
        matchesSearch(row, search) &&
        (!status || row.values.status === status) &&
        (!stage || row.values.etapa === stage) &&
        (!broker || row.values.corretor === broker) &&
        (kind !== 'used' || !onlyDeadlines || hasDeadline(row, today)),
    ),
    dateOrder,
  )

  const { boxRef, zoom, isFit, change, fit } = useTableZoom(
    standalone ? 'controle-tamanho-tela' : 'controle-tamanho',
    standalone,
    shown,
  )

  function open(nextKind: ControlKind, nextMonth = month) {
    if (nextKind !== kind || nextMonth !== month) setList(null)
    setKind(nextKind)
    setMonth(nextMonth)
    setStatus('')
    setStage('')
    setBroker('')
    setOnlyDeadlines(false)
  }

  const replace = (row: ControlRow) =>
    setList((current) =>
      current ? { ...current, rows: current.rows.map((item) => (keyOf(item) === keyOf(row) ? row : item)) } : current,
    )
  const drop = (row: ControlRow) =>
    setList((current) => (current ? { ...current, rows: current.rows.filter((item) => keyOf(item) !== keyOf(row)) } : current))

  /** Mesma rota da tela da proposta: grava no histórico e avisa o corretor. */
  async function changeStage(row: ControlRow, next: ProposalStatus, reason?: string) {
    if (!row.proposalId) return false
    try {
      await updateProposalStatus(row.proposalId, {
        brokerUserId: userId,
        status: next,
        ...(reason ? { pendingReason: reason } : {}),
      })
      invalidateProposalsListCache(userId)
      toast.success(`${row.proposalCode}: etapa alterada para ${getProposalStatusLabel(next)}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível alterar a etapa.')
      return false
    }
    // A etapa muda outras colunas e pode tirar a linha da lista de usados.
    await load()
    return true
  }

  async function askStage(row: ControlRow, next: ProposalStatus) {
    if (next === 'pendente') {
      setPendingReason('')
      setPendingRow(row)
      return false
    }
    const from = getProposalStatusLabel(normalizeProposalStatus(row.values.etapa))
    const question = `Mudar a ${row.proposalCode} de "${from}" para "${getProposalStatusLabel(next)}"? O corretor recebe o aviso.`
    return window.confirm(question) ? changeStage(row, next) : false
  }

  async function confirmPending() {
    if (!pendingRow) return
    if (!pendingReason.trim()) {
      toast.error('Informe o motivo da pendência.')
      return
    }
    setIsSavingPending(true)
    if (await changeStage(pendingRow, 'pendente', pendingReason.trim())) setPendingRow(null)
    setIsSavingPending(false)
  }

  async function save(row: ControlRow, key: string, value: ControlValue) {
    if (key === 'etapa') return askStage(row, normalizeProposalStatus(value))
    try {
      replace(await editControl(userId, kind, row, key, value))
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.')
      return false
    }
  }

  async function run(row: ControlRow, action: () => Promise<void>) {
    setBusyKey(keyOf(row))
    try {
      await action()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir.')
    } finally {
      setBusyKey(null)
    }
  }

  function askMatricula(row: ControlRow) {
    const due = String(row.values.matriculaVencimento)
    if (!window.confirm(`Pedir ao corretor uma matrícula nova (a atual: ${formatDate(due)})? Ele recebe o aviso no sino e na proposta.`)) return
    void run(row, async () => {
      replace(await requestMatricula(userId, row))
      toast.success('Pedido enviado ao corretor.')
    })
  }

  function remove(row: ControlRow) {
    const name = String(row.values.nome ?? '')
    const question = row.proposalId
      ? `Tirar ${name} da lista de usados? A proposta não muda.`
      : `Excluir a linha importada de ${name}? Ela não tem proposta no sistema e não dá para desfazer.`
    if (!window.confirm(question)) return
    void run(row, async () => {
      if (row.proposalId) await editControl(userId, 'used', row, 'usados', false)
      else await deleteImported(userId, row)
      drop(row)
    })
  }

  function download() {
    if (!list) return
    const url = URL.createObjectURL(new Blob([toExcelCsv(list.columns, shown)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = kind === 'clients' ? `controle-clientes-${month}.csv` : `controle-usados-${today}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div
      className={
        standalone ? 'flex h-screen flex-col gap-3 bg-background p-3 text-on-background' : 'flex flex-col gap-6'
      }
    >
      <div className={`flex flex-wrap items-end justify-between gap-4 ${standalone ? 'hidden' : ''}`}>
        <div>
          <p className="text-label-md font-semibold text-primary">Administração</p>
          <h1 className="mt-2 text-headline-xl font-semibold text-on-surface">Controle</h1>
          <p className="mt-2 max-w-3xl text-body-md text-on-surface-variant">
            As linhas chegam com a proposta e se atualizam com ela. Em <strong>negrito</strong>, o que foi digitado
            aqui; apague para voltar ao valor da proposta.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={ghost} href={`/admin/controle/tela?lista=${kind}&mes=${month}`} target="_blank" rel="noopener">
            Abrir em outra aba
          </a>
          <button type="button" className={ghost} onClick={() => setIsImporting(true)}>
            Importar planilha
          </button>
          <button type="button" className={ghost} disabled={shown.length === 0} onClick={download}>
            Baixar para Excel
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="tablist" aria-label="Controles">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={kind === tab.id}
              onClick={() => open(tab.id)}
              className={`rounded-xl px-4 py-2.5 text-label-md font-semibold ${
                kind === tab.id ? 'bg-primary text-on-primary' : 'border border-outline-variant text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2" role="group" aria-label="Tamanho da tabela">
          <button type="button" className={ghost} aria-label="Diminuir a tabela" onClick={() => change(-1)}>
            −
          </button>
          <span className="w-12 text-center text-label-md font-semibold text-on-surface" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button type="button" className={ghost} aria-label="Aumentar a tabela" onClick={() => change(1)}>
            +
          </button>
          <button
            type="button"
            aria-pressed={isFit}
            className={`${ghost} ${isFit ? 'bg-primary-fixed text-on-primary-fixed' : ''}`}
            onClick={fit}
          >
            Caber na tela
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className={`${input} min-w-[16rem] flex-1`}
          placeholder="Nome, CPF, corretor ou proposta"
          aria-label="Buscar"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {kind === 'clients' ? (
          <select className={input} aria-label="Mês" value={month} onChange={(event) => open('clients', event.target.value)}>
            {months.map((item) => (
              <option key={item} value={item}>
                {monthLabel(item)}
              </option>
            ))}
          </select>
        ) : (
          <label className="flex items-center gap-2 text-body-md text-on-surface">
            <input type="checkbox" checked={onlyDeadlines} onChange={(event) => setOnlyDeadlines(event.target.checked)} />
            Só vencidos ou perto de vencer
          </label>
        )}
        <select
          className={input}
          aria-label="Ordem por data"
          value={dateOrder}
          onChange={(event) => setDateOrder(event.target.value as DateOrder)}
        >
          <option value="asc">Data crescente (mais antigas primeiro)</option>
          <option value="desc">Data decrescente (mais novas primeiro)</option>
        </select>
        <select className={input} aria-label="Etapa" value={stage} onChange={(event) => setStage(event.target.value)}>
          <option value="">Todas as etapas</option>
          {options('etapa').map((item) => (
            <option key={item} value={item}>
              {getProposalStatusLabel(normalizeProposalStatus(item))}
            </option>
          ))}
        </select>
        {kind === 'clients' ? (
          <select className={input} aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todos os status</option>
            {options('status').map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        ) : null}
        <select className={input} aria-label="Corretor" value={broker} onChange={(event) => setBroker(event.target.value)}>
          <option value="">Todos os corretores</option>
          {options('corretor').map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <span className="text-body-sm text-on-surface-variant">
          {shown.length} de {rows.length}
        </span>
      </div>

      <div className={`overflow-hidden rounded-2xl border ${standalone ? 'flex min-h-0 flex-1 flex-col' : ''} border-outline-variant bg-surface-container-lowest`}>
        {!list ? (
          <p className="p-6 text-body-md text-on-surface-variant">
            {isLoading ? 'Carregando...' : 'Não foi possível carregar o controle.'}
          </p>
        ) : shown.length === 0 ? (
          <p className="p-6 text-body-md text-on-surface-variant">Nenhum cliente nesta lista.</p>
        ) : (
          <div ref={boxRef} className={standalone ? 'min-h-0 flex-1 overflow-auto' : 'max-h-[70vh] overflow-auto'}>
            <table
              style={{ zoom }}
              className="w-full border-separate border-spacing-0 text-left text-body-sm text-on-surface"
            >
              <thead>
                <tr>
                  <th className="sticky top-0 z-10 whitespace-nowrap border-b border-outline-variant bg-surface-container-low px-3 py-3 text-label-md">
                    Proposta
                  </th>
                  {list.columns.map((column) => (
                    <th
                      key={column.key}
                      className={`sticky top-0 border-b border-outline-variant bg-surface-container-low px-3 py-3 text-label-md ${standalone ? '' : 'whitespace-nowrap'} ${column.key === 'nome' ? 'left-0 z-20' : 'z-10'}`}
                    >
                      {column.label}
                    </th>
                  ))}
                  <th className="sticky top-0 z-10 border-b border-outline-variant bg-surface-container-low px-3 py-3 text-label-md">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={keyOf(row)} className="hover:bg-surface-container-low">
                    <td className="whitespace-nowrap border-b border-outline-variant px-3 py-1">
                      {row.proposalId ? (
                        <Link className="font-semibold text-primary hover:underline" to={`/propostas/${row.proposalId}`} target={standalone ? '_blank' : undefined}>
                          {row.proposalCode}
                        </Link>
                      ) : (
                        <span className="text-on-surface-variant">Só planilha</span>
                      )}
                    </td>
                    {list.columns.map((column) => (
                      <td
                        key={column.key}
                        // O nome fica parado ao rolar para o lado, para saber de quem é a linha.
                        className={`border-b border-outline-variant px-1 py-1 ${column.key === 'nome' ? 'sticky left-0 z-[5] bg-surface-container-lowest' : ''}`}
                      >
                        <ControleCell
                          column={column}
                          row={row}
                          statuses={list.statuses}
                          dense={standalone}
                          deadline={kind === 'used' ? deadlineOf(row, column.key, today) : null}
                          onSave={(value) => save(row, column.key, value)}
                        />
                      </td>
                    ))}
                    <td className="whitespace-nowrap border-b border-outline-variant px-3 py-1">
                      <span className="flex gap-2">
                        {kind === 'used' && row.proposalId && deadlineOf(row, 'matriculaVencimento', today) ? (
                          <button type="button" className={`${ghost} ${standalone ? '!px-2 !py-1' : ''}`} disabled={busyKey === keyOf(row)} onClick={() => askMatricula(row)}>
                            Pedir matrícula
                          </button>
                        ) : null}
                        {kind === 'used' || !row.proposalId ? (
                          <button type="button" className={`${ghost} ${standalone ? '!px-2 !py-1' : ''}`} disabled={busyKey === keyOf(row)} onClick={() => remove(row)}>
                            {row.proposalId ? 'Tirar da lista' : 'Excluir'}
                          </button>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PendingReasonModal
        isOpen={pendingRow !== null}
        isSaving={isSavingPending}
        value={pendingReason}
        onChange={setPendingReason}
        onClose={() => setPendingRow(null)}
        onConfirm={() => void confirmPending()}
      />

      {isImporting ? (
        <ControleImportModal
          userId={userId}
          months={months}
          initialMonth={month}
          onClose={() => setIsImporting(false)}
          onImported={(importedKind, importedMonth) => {
            setIsImporting(false)
            if (importedKind === kind && importedMonth === month) void load()
            else open(importedKind, importedMonth)
          }}
        />
      ) : null}
    </div>
  )
}
