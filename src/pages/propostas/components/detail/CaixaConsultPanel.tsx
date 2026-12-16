import { Icon } from '../../../../components/ui/Icon'
import type { CaixaConsult } from '../../lib/caixaRegistrationApi'

const RESULT_LABEL: Record<NonNullable<CaixaConsult['result']>, string> = {
  completed: 'Já tem cadastro no CAIXA Aqui',
  not_registered: 'Ainda sem cadastro no CAIXA Aqui',
  blocked: 'CAIXA Aqui bloqueou a consulta',
  needs_review: 'Consulta não terminou',
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

type Props = {
  consult: CaixaConsult | null | undefined
  busy: boolean
  disabled: boolean
  onRequest: () => void
  onOpenScreenshot: () => void
}

/**
 * "Consultar no CAIXA Aqui": o robô lê o que a Caixa já tem do CPF (cadastro,
 * comprovante de residência, rendas), avançando só pela seta, sem alterar nada.
 */
export function CaixaConsultPanel({ consult, busy, disabled, onRequest, onOpenScreenshot }: Props) {
  const pending = consult?.status === 'queued' || consult?.status === 'running'
  const snapshot = consult?.status === 'done' ? consult.snapshot : null

  return (
    <div className="mt-8 border-t border-outline-variant pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-label-lg font-bold text-on-surface">Consulta no CAIXA Aqui</h4>
          <p className="mt-1 text-body-sm text-on-surface-variant">
            O robô consulta o CPF e lê o que a Caixa já tem (cadastro, comprovante de residência, rendas), sem
            alterar nada lá.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || disabled || pending}
          onClick={onRequest}
          className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:opacity-50"
        >
          <Icon name="travel_explore" size={18} />
          {pending
            ? consult?.status === 'running'
              ? 'Robô consultando…'
              : 'Na fila do robô…'
            : consult
              ? 'Consultar de novo'
              : 'Consultar no CAIXA Aqui'}
        </button>
      </div>

      {consult?.status === 'done' ? (
        <div className="mt-4 rounded-lg border border-outline-variant bg-surface-container-low p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-label-md font-bold text-on-surface">
              {consult.result ? RESULT_LABEL[consult.result] : 'Consulta feita'}
            </p>
            <span className="text-body-sm text-on-surface-variant">{formatDate(consult.finishedAt)}</span>
          </div>
          {consult.message ? <p className="mt-2 text-body-sm text-on-surface">{consult.message}</p> : null}

          {snapshot && (snapshot.formalIncomes || snapshot.informalIncomes) ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <p className="text-label-sm font-semibold text-on-surface-variant">Renda formal na Caixa</p>
                <p className="mt-1 whitespace-pre-wrap text-body-sm text-on-surface">{snapshot.formalIncomes || '—'}</p>
              </div>
              <div>
                <p className="text-label-sm font-semibold text-on-surface-variant">Renda informal na Caixa</p>
                <p className="mt-1 whitespace-pre-wrap text-body-sm text-on-surface">
                  {snapshot.informalIncomes || '—'}
                </p>
              </div>
            </div>
          ) : null}

          {snapshot && snapshot.fields.length > 0 ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-label-md font-semibold text-primary">
                Ver os {snapshot.fields.length} campos lidos ({snapshot.partsRead} parte
                {snapshot.partsRead === 1 ? '' : 's'})
              </summary>
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-body-sm md:grid-cols-2">
                {snapshot.fields.map((field, index) => (
                  <div key={`${field.label}-${index}`} className="flex gap-2">
                    <dt className="shrink-0 text-on-surface-variant">{field.label}:</dt>
                    <dd className="break-words text-on-surface">{field.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}

          {consult.hasScreenshot ? (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenScreenshot}
              className="mt-3 inline-flex items-center gap-2 text-label-md font-semibold text-primary disabled:opacity-50"
            >
              <Icon name="screenshot_monitor" size={18} />
              Ver print da consulta
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
