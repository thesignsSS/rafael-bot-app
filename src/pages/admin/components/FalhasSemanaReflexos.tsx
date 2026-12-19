import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  getIncidentReport,
  INCIDENT_KIND_LABEL,
  INCIDENT_STATUS_LABEL,
  type IncidentKind,
  type IncidentReflex,
  type IncidentWeeklyReport,
  type IncidentWeeklySecurity,
  listIncidentReflexes,
  setIncidentReflexActive,
} from '../lib/incidentsApi'

const card =
  'rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 shadow-[0px_1px_3px_rgba(0,0,0,0.05)] sm:p-6'

function formatDay(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

/**
 * Fase 4 do agente de triagem: o resumo dos últimos 7 dias (o mesmo do aviso
 * de segunda) e os reflexos aprendidos, que o escritório pode desligar.
 * `refreshKey` muda quando uma falha é ignorada/resolvida na página.
 */
export function FalhasSemanaReflexos({ userId, refreshKey }: { userId: string; refreshKey: number }) {
  const [report, setReport] = useState<IncidentWeeklyReport | null>(null)
  const [reflexes, setReflexes] = useState<IncidentReflex[]>([])
  const [unavailable, setUnavailable] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const [nextReport, nextReflexes] = await Promise.all([getIncidentReport(userId, 7), listIncidentReflexes(userId)])
      setReport(nextReport)
      setReflexes(nextReflexes)
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  async function toggle(reflex: IncidentReflex) {
    const turningOff = reflex.active
    if (
      turningOff &&
      !window.confirm('Desligar este reflexo? As próximas falhas iguais voltam a aparecer aqui e no agente de triagem.')
    ) {
      return
    }
    setBusyId(reflex.id)
    try {
      await setIncidentReflexActive(userId, reflex.id, !reflex.active)
      toast.success(turningOff ? 'Reflexo desligado.' : 'Reflexo ligado.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível mudar o reflexo.')
    } finally {
      setBusyId(null)
    }
  }

  if (unavailable || !report) return null

  const numbers = [
    { label: 'Falhas na semana', value: report.seen, tone: 'text-on-surface' },
    { label: 'Resolvidas', value: report.resolved, tone: 'text-emerald-600' },
    { label: 'Abertas agora', value: report.openNow, tone: 'text-error' },
    { label: 'Esperando aprovação', value: report.waitingApproval, tone: 'text-amber-600' },
  ]
  const kinds = Object.entries(report.byKind) as Array<[IncidentKind, number]>

  return (
    <>
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-headline-md font-semibold text-on-surface">Esta semana</h2>
          <p className="text-body-sm text-on-surface-variant">
            {formatDay(report.from)} a {formatDay(report.to)} · toda segunda às 8h o resumo vai para o sino
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {numbers.map((item) => (
            <div key={item.label} className="rounded-xl bg-surface-container-low p-3">
              <p className="text-body-sm text-on-surface-variant">{item.label}</p>
              <p className={`mt-1 text-headline-md font-semibold ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </div>

        {kinds.length ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {kinds.map(([kind, count]) => (
              <span
                key={kind}
                className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-3 py-1 text-label-md text-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">{INCIDENT_KIND_LABEL[kind]?.icon ?? 'error'}</span>
                {INCIDENT_KIND_LABEL[kind]?.label ?? kind}: {count}
              </span>
            ))}
          </div>
        ) : null}

        {report.topRepeated.length ? (
          <div className="mt-4">
            <p className="text-label-md font-semibold text-on-surface">Mais repetidas</p>
            <ul className="mt-1 space-y-1 text-body-sm text-on-surface">
              {report.topRepeated.map((item) => (
                <li key={item.id}>
                  {item.title} · <span className="font-semibold">{item.occurrences} vezes</span> ·{' '}
                  <span className="text-on-surface-variant">{INCIDENT_STATUS_LABEL[item.status].toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {report.prs.length ? (
          <div className="mt-4">
            <p className="text-label-md font-semibold text-on-surface">Correções em PR</p>
            <ul className="mt-1 space-y-1 text-body-sm">
              {report.prs.map((item) => (
                <li key={item.prUrl}>
                  <a href={item.prUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {item.title}
                  </a>{' '}
                  <span className="text-on-surface-variant">· {INCIDENT_STATUS_LABEL[item.status].toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {report.security ? <SegurancaSemana security={report.security} /> : null}

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">Reflexos</h2>
        <p className="mt-1 text-body-sm text-on-surface-variant">
          Quando vocês ignoram 3 falhas iguais, elas viram um reflexo: as próximas iguais o sistema ignora sozinho. O
          reflexo só ignora, não conserta nada. Desligue se a falha voltar a importar.
        </p>
        {reflexes.length === 0 ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">Nenhum reflexo ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-outline-variant">
            {reflexes.map((reflex) => (
              <li key={reflex.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body-md font-semibold text-on-surface">
                    {INCIDENT_KIND_LABEL[reflex.kind]?.label ?? reflex.kind}: {reflex.sampleTitle}
                  </p>
                  <p className="truncate text-body-sm text-on-surface-variant">{reflex.sampleMessage}</p>
                  <p className="text-body-sm text-on-surface-variant">
                    Aprendido em {formatDay(reflex.createdAt)}
                    {reflex.active ? '' : ` · desligado${reflex.disabledAt ? ` em ${formatDay(reflex.disabledAt)}` : ''}`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === reflex.id}
                  onClick={() => void toggle(reflex)}
                  className={`rounded-xl px-3 py-2 text-label-md font-semibold transition-colors disabled:opacity-50 ${
                    reflex.active
                      ? 'border border-outline-variant text-on-surface hover:bg-surface-container-low'
                      : 'bg-primary text-on-primary hover:opacity-90'
                  }`}
                >
                  {reflex.active ? 'Desligar' : 'Ligar de novo'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function formatDateTime(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Fase 3 do agente de segurança: alertas da semana e o que o servidor barrou. */
function SegurancaSemana({ security }: { security: IncidentWeeklySecurity }) {
  const server = security.server
  const refused = (server?.logins?.invalid ?? 0) + (server?.logins?.mismatch ?? 0)
  const numbers = [
    { label: 'Alertas na semana', value: security.seen, tone: 'text-on-surface' },
    { label: 'Resolvidos', value: security.resolved, tone: 'text-emerald-600' },
    { label: 'Abertos agora', value: security.openNow, tone: security.openNow ? 'text-error' : 'text-on-surface' },
    { label: 'Logins recusados', value: refused, tone: refused ? 'text-amber-600' : 'text-on-surface' },
  ]

  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-headline-md font-semibold text-on-surface">Segurança da semana</h2>
        <p className="text-body-sm text-on-surface-variant">
          Agente de segurança · última passada {formatDateTime(server?.lastAgentAt ?? null)}
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {numbers.map((item) => (
          <div key={item.label} className="rounded-xl bg-surface-container-low p-3">
            <p className="text-body-sm text-on-surface-variant">{item.label}</p>
            <p className={`mt-1 text-headline-md font-semibold ${item.tone}`}>{item.value}</p>
          </div>
        ))}
      </div>

      {security.open.length ? (
        <div className="mt-4">
          <p className="text-label-md font-semibold text-on-surface">Alertas abertos</p>
          <ul className="mt-1 space-y-1 text-body-sm text-on-surface">
            {security.open.map((item) => (
              <li key={item.id}>
                {item.title} <span className="text-on-surface-variant">· {formatDateTime(item.lastSeenAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 text-body-sm text-on-surface-variant">Nenhum alerta de segurança aberto.</p>
      )}

      {server ? (
        <p className="mt-4 text-body-sm text-on-surface-variant">
          Desde {formatDateTime(server.since)} (último deploy): {server.blockedTotal} IP(s) bloqueado(s) por excesso
          {server.blockedNow ? ` (${server.blockedNow} agora)` : ''}, {server.refusedOrigins} site(s) de fora recusado(s),{' '}
          {server.logins?.none ?? 0} chamada(s) ainda sem token.
        </p>
      ) : null}
    </section>
  )
}
