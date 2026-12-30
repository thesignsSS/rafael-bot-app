import { Icon } from '../../../components/ui/Icon'
import { PROPOSAL_STEPS, type MissingItem } from '../lib/proposalSteps'
import { SummaryRow } from './SummaryRow'

export type ReviewGroup = {
  step: number
  /** Linhas com valor vazio não aparecem: o que é obrigatório já sai em "o que falta". */
  rows: { label: string; value: string }[]
}

type ProposalReviewProps = {
  groups: ReviewGroup[]
  missing: MissingItem[]
  onStepChange: (step: number) => void
}

/** Última etapa no celular: o que foi preenchido, o que falta e o caminho direto para corrigir. */
export function ProposalReview({ groups, missing, onStepChange }: ProposalReviewProps) {
  return (
    <div className="space-y-4">
      <p
        className={`flex items-center gap-3 rounded-lg border p-4 text-body-md font-semibold text-on-surface ${
          missing.length > 0 ? 'border-error/30 bg-error/5' : 'border-emerald-500/25 bg-emerald-500/10'
        }`}
      >
        <Icon
          name={missing.length > 0 ? 'error' : 'check_circle'}
          size={24}
          className={missing.length > 0 ? 'text-error' : 'text-emerald-600'}
        />
        {missing.length > 0
          ? `Antes de enviar, ${missing.length === 1 ? 'falta 1 item' : `faltam ${missing.length} itens`}.`
          : 'Tudo pronto. Confira e envie.'}
      </p>

      {groups.map(({ step, rows }) => {
        const { title, icon } = PROPOSAL_STEPS[step - 1]
        const groupMissing = missing.filter((item) => item.step === step)
        return (
          <section
            key={step}
            className="rounded-lg border border-outline-variant/60 bg-surface-container-lowest p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-headline-md font-bold text-on-surface">
                <Icon name={icon} size={22} className="text-primary" />
                {title}
              </h2>
              <button
                type="button"
                onClick={() => onStepChange(step)}
                aria-label={`${groupMissing.length > 0 ? 'Preencher' : 'Alterar'} ${title}`}
                className={`min-h-11 shrink-0 rounded-lg px-4 text-label-md font-semibold ${
                  groupMissing.length > 0 ? 'bg-primary text-on-primary' : 'border border-outline text-primary'
                }`}
              >
                {groupMissing.length > 0 ? 'Preencher' : 'Alterar'}
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-body-md break-words">
              {rows
                .filter((row) => row.value)
                .map((row) => (
                  <SummaryRow key={row.label} label={row.label} value={row.value} />
                ))}
            </dl>
            {groupMissing.length > 0 ? (
              <ul className="mt-3 space-y-1 text-body-md text-error">
                {groupMissing.map((item) => (
                  <li key={item.message}>{item.message}</li>
                ))}
              </ul>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
