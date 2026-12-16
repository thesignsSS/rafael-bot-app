import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchCaixaWeeklySummary, type CaixaWeeklySummary } from '../lib/caixaSummaryApi'

const STATUS_LABELS: Record<string, string> = {
  extracting: 'Lendo documentos',
  missing_data: 'Faltam dados',
  queued: 'Na fila do robô',
  running: 'Robô cadastrando',
  completed: 'Cadastrado',
  already_registered: 'Já tinha cadastro',
  blocked: 'Bloqueado',
  failed: 'Falhou',
  needs_review: 'Conferir',
}

/** Motivos mais comuns de "Conferir", falha e falta de dados: o que atacar primeiro. */
export function CaixaWeeklySummarySection({ userId }: { userId: string | undefined }) {
  const [summary, setSummary] = useState<CaixaWeeklySummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) {
      return
    }

    let cancelled = false
    fetchCaixaWeeklySummary(userId)
      .then((next) => {
        if (!cancelled) setSummary(next)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o resumo.')
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  return (
    <section className="rounded-[28px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
      <h2 className="text-title-lg font-semibold text-on-surface">Cadastro CAIXA: resumo da semana</h2>
      <p className="mt-1 text-body-sm text-on-surface-variant">
        Por que os cadastros pararam nos últimos 7 dias. Os motivos que mais se repetem são os primeiros a corrigir.
      </p>

      {error ? <p className="mt-3 text-body-sm text-error">{error}</p> : null}
      {!summary && !error ? <p className="mt-3 text-body-sm text-on-surface-variant">Carregando…</p> : null}

      {summary ? (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-full bg-surface-container-high px-3 py-1 text-label-md text-on-surface">
              {summary.total} pedido{summary.total === 1 ? '' : 's'}
            </span>
            {summary.byStatus.map((item) => (
              <span
                key={item.status}
                className="rounded-full bg-surface-container-high px-3 py-1 text-label-md text-on-surface-variant"
              >
                {STATUS_LABELS[item.status] ?? item.status}: {item.count}
              </span>
            ))}
            {summary.consults.total > 0 ? (
              <span className="rounded-full bg-surface-container-high px-3 py-1 text-label-md text-on-surface-variant">
                Consultas no CAIXA Aqui: {summary.consults.total}
                {summary.consults.stoppedEarly > 0 ? ` (${summary.consults.stoppedEarly} pararam antes do fim)` : ''}
              </span>
            ) : null}
          </div>

          {summary.reasons.length === 0 ? (
            <p className="mt-4 text-body-sm text-on-surface-variant">Nenhum cadastro parou nesta semana.</p>
          ) : (
            <ol className="mt-4 divide-y divide-outline-variant">
              {summary.reasons.map((item) => (
                <li key={item.reason} className="flex items-start justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-body-md text-on-surface">{item.reason}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-body-sm">
                      {item.proposalIds.map((id, index) => (
                        <Link key={id} to={`/propostas/${id}?tab=caixa`} className="text-primary hover:underline">
                          Ver proposta {index + 1}
                        </Link>
                      ))}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-label-md font-semibold text-amber-700">
                    {item.count}×
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : null}
    </section>
  )
}
