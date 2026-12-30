import { Icon } from '../../../components/ui/Icon'
import { PROPOSAL_STEPS, REVIEW_STEP, type MissingItem } from '../lib/proposalSteps'

type ProposalStepIndicatorProps = {
  step: number
  missing: MissingItem[]
  onStepChange: (step: number) => void
}

/** Em que etapa a pessoa está e o que já ficou pronto; tocar leva direto à etapa. */
export function ProposalStepIndicator({ step, missing, onStepChange }: ProposalStepIndicatorProps) {
  return (
    <nav aria-label="Etapas da proposta" className="mb-5">
      <p className="text-label-md text-on-surface-variant">
        Etapa {step} de {REVIEW_STEP}
      </p>
      <h1 className="text-headline-lg font-bold text-on-surface">{PROPOSAL_STEPS[step - 1].title}</h1>
      <ol className="mt-3 flex gap-2">
        {PROPOSAL_STEPS.map(({ title, icon }, index) => {
          const number = index + 1
          const isCurrent = number === step
          const isDone = number < REVIEW_STEP && !missing.some((item) => item.step === number)
          return (
            <li key={title} className="flex-1">
              <button
                type="button"
                onClick={() => onStepChange(number)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Etapa ${number}: ${title}${isDone ? ' (pronta)' : ''}`}
                className={`flex h-12 w-full items-center justify-center rounded-lg border ${
                  isCurrent
                    ? 'border-primary bg-primary text-on-primary'
                    : isDone
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
                      : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant'
                }`}
              >
                <Icon name={isDone && !isCurrent ? 'check' : icon} size={22} />
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
