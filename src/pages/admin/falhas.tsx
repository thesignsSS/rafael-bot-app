import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  type Incident,
  INCIDENT_KIND_LABEL,
  INCIDENT_STATUS_LABEL,
  type IncidentKind,
  type IncidentStatus,
  listIncidents,
  OPEN_STATUSES,
  scanIncidents,
  applyIncidentSuggestion,
  setIncidentStatus,
} from './lib/incidentsApi'
import { FalhaNota } from './components/FalhaNota'
import { FalhasSemanaReflexos } from './components/FalhasSemanaReflexos'
import { resolveMany, selectedOnScreen } from './lib/falhasSelecao'

type View = 'abertas' | 'resolvida' | 'ignorada' | 'todas'

const VIEWS: Array<{ id: View; label: string; statuses: IncidentStatus[] }> = [
  { id: 'abertas', label: 'Abertas', statuses: OPEN_STATUSES },
  { id: 'resolvida', label: 'Resolvidas', statuses: ['resolvida'] },
  { id: 'ignorada', label: 'Ignoradas', statuses: ['ignorada'] },
  { id: 'todas', label: 'Todas', statuses: [] },
]

const card =
  'rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 shadow-[0px_1px_3px_rgba(0,0,0,0.05)] sm:p-6'
const button =
  'rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
const ghost =
  'rounded-xl border border-outline-variant px-3 py-2 text-label-md font-semibold text-on-surface transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50'

const EVIDENCE_LABEL: Record<string, string> = {
  status: 'Situação do pedido',
  resultMessage: 'Mensagem do robô',
  extractionEngine: 'Lidos por',
  screenshotPath: 'Print do robô',
  attempts: 'Tentativas',
  missingFields: 'Campos que faltam',
  claimedAt: 'Robô pegou em',
  finishedAt: 'Terminou em',
  updatedAt: 'Atualizado em',
  lastSeenAt: 'Último sinal',
  state: 'Estado do robô',
  robotVersion: 'Versão do robô',
  message: 'Mensagem',
  lastError: 'Erro',
  sqls: 'SQLs que faltam',
  lastFinishedAt: 'Última busca',
}

function formatDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function evidenceValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'string' && /At$/.test(key)) return formatDate(value)
  return String(value)
}

function statusTone(status: IncidentStatus) {
  if (status === 'nova') return 'bg-error-container text-on-error-container'
  if (status === 'resolvida') return 'bg-primary-fixed text-on-primary-fixed'
  if (status === 'ignorada') return 'bg-surface-container-high text-on-surface-variant'
  return 'bg-secondary-container text-on-secondary-container'
}

export default function AdminFalhasPage() {
  const { currentUserProfile } = useAuth()
  const userId = currentUserProfile?.id ?? ''
  const [view, setView] = useState<View>('abertas')
  const [kind, setKind] = useState<IncidentKind | ''>('')
  const [items, setItems] = useState<Incident[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isScanning, setIsScanning] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [summaryKey, setSummaryKey] = useState(0)
  /** Falha com o campo de recado aberto, antes de resolver ou ignorar. */
  const [closing, setClosing] = useState<{ id: string; status: 'resolvida' | 'ignorada' } | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [isClosingMany, setIsClosingMany] = useState(false)
  const [isSavingMany, setIsSavingMany] = useState(false)

  useDocumentTitle('Falhas do sistema | Effectus')

  const load = useCallback(async () => {
    if (!userId) return
    setIsLoading(true)
    try {
      const statuses = VIEWS.find((item) => item.id === view)?.statuses ?? []
      setItems(await listIncidents(userId, statuses))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar as falhas.')
    } finally {
      setIsLoading(false)
    }
  }, [userId, view])

  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => (kind ? items.filter((item) => item.kind === kind) : items), [items, kind])

  const openShown = useMemo(() => shown.filter((item) => OPEN_STATUSES.includes(item.status)), [shown])
  const chosen = useMemo(() => selectedOnScreen(shown, selected), [shown, selected])

  function clearSelection() {
    setSelected(new Set())
    setIsClosingMany(false)
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function handleResolveMany(note: string) {
    setIsSavingMany(true)
    try {
      const { done, failed, error } = await resolveMany(chosen, note, (item, diagnosis) =>
        setIncidentStatus(userId, item.id, 'resolvida', diagnosis),
      )
      if (done) toast.success(`${done} ${done === 1 ? 'falha marcada como resolvida' : 'falhas marcadas como resolvidas'}.`)
      if (failed.length) toast.error(`${failed.length} não foi possível marcar: ${error}`)
      // As que falharam continuam marcadas, para tentar de novo.
      setSelected(new Set(failed.map((item) => item.id)))
      setIsClosingMany(false)
      setSummaryKey((key) => key + 1)
      await load()
    } finally {
      setIsSavingMany(false)
    }
  }

  async function handleScan() {
    setIsScanning(true)
    try {
      const { fresh, errors, lastError } = await scanIncidents(userId)
      if (errors) {
        toast.error(`Não consegui registrar ${errors} falha(s): ${lastError ?? 'erro no servidor'}`)
      } else {
        toast.success(fresh === 0 ? 'Nenhuma falha nova.' : `${fresh} falha(s) nova(s).`)
      }
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível olhar agora.')
    } finally {
      setIsScanning(false)
    }
  }

  async function handleStatus(item: Incident, status: IncidentStatus, note = '') {
    const diagnosis = note.trim() || undefined
    setBusyId(item.id)
    try {
      const { reflex } = await setIncidentStatus(userId, item.id, status, diagnosis)
      toast.success(`Falha marcada como ${INCIDENT_STATUS_LABEL[status].toLowerCase()}.`)
      if (reflex) {
        toast.info('Reflexo novo: vocês ignoraram 3 iguais, então as próximas assim o sistema ignora sozinho.')
      }
      setClosing(null)
      setSummaryKey((key) => key + 1)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível mudar a situação.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleApply(item: Incident) {
    const suggestion = item.suggestion
    if (!suggestion) return
    const who = suggestion.person === 0 ? 'proponente principal' : 'cônjuge / 2º proponente'
    const lines = Object.entries(suggestion.fields).map(([field, value]) => `• ${field}: ${value}`)
    const ok = window.confirm(
      `Salvar no Cadastro CAIXA (${who}):\n\n${lines.join('\n')}\n\nO robô não é chamado: confira na proposta e use "Salvar e enviar ao robô" quando quiser.`,
    )
    if (!ok) return
    setBusyId(item.id)
    try {
      await applyIncidentSuggestion(userId, item.id)
      toast.success('Sugestão aplicada. Confira o cadastro na proposta.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível aplicar a sugestão.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6">
      <section className="rounded-[28px] border border-outline-variant bg-[linear-gradient(135deg,var(--color-surface-container-lowest)_0%,var(--color-surface-container-low)_100%)] p-6 shadow-[0px_10px_32px_rgba(19,27,46,0.08)] sm:p-8">
        <p className="text-label-sm font-semibold uppercase tracking-[0.16em] text-primary/80">Administração</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-headline-xl font-semibold text-on-surface">Falhas do sistema</h1>
            <p className="mt-3 max-w-3xl text-body-md text-on-surface-variant">
              O servidor olha a cada 10 minutos o robô CAIXA, a leitura de documentos, a fila e os e-mails, e registra
              aqui cada falha com as provas. A mesma falha só soma no contador. O agente de triagem investiga as
              novas às 8h e às 14h.
            </p>
          </div>
          <button type="button" className={button} onClick={() => void handleScan()} disabled={isScanning || !userId}>
            {isScanning ? 'Olhando…' : 'Olhar agora'}
          </button>
        </div>
      </section>

      <FalhasSemanaReflexos userId={userId} refreshKey={summaryKey} />

      <section className={`${card} flex flex-wrap items-center gap-3`}>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Situação">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={view === item.id}
              onClick={() => {
                setView(item.id)
                clearSelection()
                setClosing(null)
              }}
              className={`rounded-full px-4 py-2 text-label-md font-semibold transition-colors ${
                view === item.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Tipo de falha"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as IncidentKind | '')
            clearSelection()
          }}
          className="ml-auto rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface"
        >
          <option value="">Todos os tipos</option>
          {Object.entries(INCIDENT_KIND_LABEL).map(([id, item]) => (
            <option key={id} value={id}>
              {item.label}
            </option>
          ))}
        </select>
        {!isLoading && openShown.length > 0 ? (
          <label className="flex w-full cursor-pointer items-center gap-2 border-t border-outline-variant pt-3 text-label-md font-semibold text-on-surface">
            <input
              type="checkbox"
              className="h-5 w-5 accent-primary"
              checked={chosen.length === openShown.length}
              disabled={isSavingMany}
              onChange={(event) =>
                event.target.checked ? setSelected(new Set(openShown.map((item) => item.id))) : clearSelection()
              }
            />
            Selecionar todas as abertas desta lista ({openShown.length})
          </label>
        ) : null}
      </section>

      {isLoading ? (
        <p className="text-body-md text-on-surface-variant">Carregando…</p>
      ) : shown.length === 0 ? (
        <section className={`${card} text-center`}>
          <span className="material-symbols-outlined text-primary">task_alt</span>
          <p className="mt-2 text-body-md text-on-surface-variant">
            {view === 'abertas' ? 'Nenhuma falha aberta. Tudo em dia.' : 'Nada por aqui.'}
          </p>
        </section>
      ) : (
        <ul className="space-y-4">
          {shown.map((item) => {
            // Tipo novo do servidor que este site ainda não conhece não pode derrubar a tela.
            const kindInfo = INCIDENT_KIND_LABEL[item.kind] ?? { label: item.kind, icon: 'error' }
            const evidence = Object.entries(item.evidence ?? {})
              .filter(([key]) => key !== 'jobId' && key !== 'configured' && key !== 'running')
              .map(([key, value]) => [EVIDENCE_LABEL[key] ?? key, evidenceValue(key, value)] as const)
              .filter(([, value]) => value)
            const closed = item.status === 'resolvida' || item.status === 'ignorada'

            return (
              <li key={item.id} className={card}>
                <div className="flex items-start gap-3">
                  {closed ? null : (
                    <input
                      type="checkbox"
                      aria-label={`Selecionar: ${item.title}`}
                      className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-primary"
                      checked={selected.has(item.id)}
                      disabled={isSavingMany}
                      onChange={() => toggle(item.id)}
                    />
                  )}
                  <span className="material-symbols-outlined mt-0.5 text-primary" aria-hidden>
                    {kindInfo.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-label-sm font-semibold uppercase tracking-wide text-on-surface-variant">
                        {kindInfo.label}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-label-sm font-semibold ${statusTone(item.status)}`}>
                        {INCIDENT_STATUS_LABEL[item.status]}
                      </span>
                      {item.occurrences > 1 ? (
                        <span className="rounded-full bg-tertiary-container px-2.5 py-0.5 text-label-sm font-semibold text-on-tertiary-container">
                          {item.occurrences} vezes
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-1 text-headline-md font-semibold text-on-surface">{item.title}</h2>
                    <p className="mt-1 whitespace-pre-line text-body-sm text-on-surface-variant">{item.message}</p>
                    <p className="mt-2 text-label-sm text-on-surface-variant">
                      Primeira vez {formatDate(item.firstSeenAt)} · última {formatDate(item.lastSeenAt)}
                      {item.resolvedAt ? ` · fechada ${formatDate(item.resolvedAt)}` : ''}
                    </p>

                    {item.diagnosis ? (
                      <div className="mt-3 rounded-xl bg-surface-container-low p-3 text-body-sm text-on-surface">
                        <span className="font-semibold">Diagnóstico: </span>
                        <span className="whitespace-pre-line">{item.diagnosis}</span>
                      </div>
                    ) : null}
                    {item.prUrl ? (
                      <a
                        href={item.prUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-label-md font-semibold text-primary hover:underline"
                      >
                        <span className="material-symbols-outlined text-[18px]">merge</span>
                        Correção proposta (PR)
                      </a>
                    ) : null}
                    {item.suggestion ? (
                      <div className="mt-3 rounded-xl border border-primary/30 bg-primary-fixed/40 p-3 text-body-sm text-on-surface">
                        <p className="font-semibold">
                          Sugestão do agente ({item.suggestion.person === 0 ? 'proponente principal' : 'cônjuge / 2º proponente'})
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {Object.entries(item.suggestion.fields).map(([field, value]) => (
                            <li key={field}>
                              <span className="text-on-surface-variant">{field}:</span> <span className="font-semibold">{value}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-1 text-on-surface-variant">{item.suggestion.reason}</p>
                      </div>
                    ) : null}

                    {evidence.length ? (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-label-md font-semibold text-primary">Ver provas</summary>
                        <dl className="mt-2 grid gap-x-4 gap-y-1 text-body-sm sm:grid-cols-[180px_1fr]">
                          {evidence.map(([label, value]) => (
                            <div key={label} className="contents">
                              <dt className="font-semibold text-on-surface-variant">{label}</dt>
                              <dd className="break-words text-on-surface">{value}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-outline-variant pt-4">
                  {closing?.id === item.id ? (
                    <FalhaNota
                      key={closing.status}
                      question={closing.status === 'resolvida' ? 'O que resolveu?' : 'Por que ignorar?'}
                      initialNote={item.diagnosis ?? ''}
                      confirmLabel={closing.status === 'resolvida' ? 'Marcar como resolvida' : 'Ignorar'}
                      busy={busyId === item.id}
                      onConfirm={(note) => void handleStatus(item, closing.status, note)}
                      onCancel={() => setClosing(null)}
                    />
                  ) : (
                  <>
                  {item.proposalId ? (
                    <Link to={`/propostas/${item.proposalId}?tab=caixa`} className={ghost}>
                      Abrir proposta
                    </Link>
                  ) : null}
                  {closed ? (
                    <button type="button" className={ghost} disabled={busyId === item.id} onClick={() => void handleStatus(item, 'nova')}>
                      Reabrir
                    </button>
                  ) : (
                    <>
                      {item.suggestion && item.proposalId ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-label-md font-semibold text-on-primary transition hover:opacity-90 disabled:opacity-50"
                          disabled={busyId === item.id}
                          onClick={() => void handleApply(item)}
                        >
                          <span className="material-symbols-outlined text-[18px]">auto_fix_high</span>
                          Aplicar sugestão
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={ghost}
                        disabled={busyId === item.id}
                        onClick={() => setClosing({ id: item.id, status: 'resolvida' })}
                      >
                        Marcar como resolvida
                      </button>
                      <button
                        type="button"
                        className={ghost}
                        disabled={busyId === item.id}
                        onClick={() => setClosing({ id: item.id, status: 'ignorada' })}
                      >
                        Ignorar
                      </button>
                    </>
                  )}
                  </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {!isLoading && chosen.length > 0 ? (
        <section
          aria-label="Falhas selecionadas"
          className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/40 bg-surface-container-lowest p-4 shadow-[0px_10px_32px_rgba(19,27,46,0.2)]"
        >
          {isClosingMany ? (
            <FalhaNota
              question={`O que resolveu ${chosen.length === 1 ? 'esta falha' : `estas ${chosen.length} falhas`}?`}
              confirmLabel={`Confirmar ${chosen.length}`}
              busy={isSavingMany}
              onConfirm={(note) => void handleResolveMany(note)}
              onCancel={() => setIsClosingMany(false)}
            />
          ) : (
            <>
              <p className="mr-auto text-label-md font-semibold text-on-surface">
                {chosen.length} {chosen.length === 1 ? 'selecionada' : 'selecionadas'}
              </p>
              <button type="button" className={ghost} onClick={clearSelection}>
                Limpar
              </button>
              <button type="button" className={button} onClick={() => setIsClosingMany(true)}>
                Marcar como {chosen.length === 1 ? 'resolvida' : 'resolvidas'}
              </button>
            </>
          )}
        </section>
      ) : null}
    </div>
  )
}
