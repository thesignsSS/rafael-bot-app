import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import type { useProposalForm } from '../hooks/useProposalForm'
import { missingItems, REVIEW_STEP } from '../lib/proposalSteps'
import { ProposalReview } from './ProposalReview'
import { ProposalStepIndicator } from './ProposalStepIndicator'

type ProposalStepsProps = {
  form: ReturnType<typeof useProposalForm>
  /** Campos de cada etapa, na ordem; a última etapa (conferir) é montada aqui. */
  sections: ReactNode[]
  onMove: () => void
}

/** Nova Proposta no celular: um assunto por vez e a conferência no fim. */
export function ProposalSteps({ form, sections, onMove }: ProposalStepsProps) {
  const { step } = form
  const goToStep = (target: number) => {
    onMove()
    form.goToStep(target)
  }
  const missing = missingItems({ ...form, files: form.extraFiles })

  // Quem volta da conferência para corrigir já encontra os campos marcados.
  const fixStep = (target: number) => {
    if (target === 1) {
      form.validateClientCpf()
      form.validateClientPhone()
      form.validateClientEmail()
    }
    if (target === 2) {
      form.validateState()
      form.validateCity()
      form.validateSelectedBank()
    }
    goToStep(target)
  }

  const submit = () => {
    // Faltando algo, o envio só avisa o primeiro item; aqui também leva até ele.
    if (missing.length > 0) fixStep(missing[0].step)
    void form.handleSubmit()
  }

  return (
    <div className="pb-28">
      <ProposalStepIndicator step={step} missing={missing} onStepChange={goToStep} />

      <div className="space-y-5">
        {step === REVIEW_STEP ? (
          <ProposalReview
            missing={missing}
            onStepChange={fixStep}
            groups={[
              {
                step: 1,
                rows: [
                  { label: 'Nome', value: form.clientName.trim() },
                  { label: 'CPF', value: form.clientCpf },
                  { label: 'Telefone', value: form.clientPhone },
                  { label: 'E-mail', value: form.clientEmail.trim() },
                  { label: 'WhatsApp do corretor', value: form.brokerPhone },
                ],
              },
              {
                step: 2,
                rows: [
                  { label: 'Tipo do imóvel', value: form.propertyType },
                  { label: 'Estado', value: form.propertyState },
                  { label: 'Município', value: form.city },
                  { label: 'Banco', value: form.selectedBank },
                ],
              },
              {
                step: 3,
                rows: [
                  { label: 'Anexos', value: form.extraFiles.map((file) => file.name).join(', ') },
                  { label: 'Informações adicionais', value: form.additionalInfo.trim() },
                  { label: 'Renda informal', value: form.informalIncome },
                  {
                    label: 'Trabalha nisso desde',
                    value: form.informalStartMonth.split('-').reverse().join('/'),
                  },
                ],
              },
            ]}
          />
        ) : (
          sections[step - 1]
        )}

        <div className="flex gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => goToStep(step - 1)}
              className="h-14 shrink-0 rounded-lg border border-outline bg-surface-container-lowest px-5 text-base font-semibold text-primary"
            >
              Voltar
            </button>
          ) : null}
          {step === REVIEW_STEP ? (
            <Button onClick={submit} loading={form.isSubmitting} icon="send" className="h-14 text-base">
              Enviar proposta
            </Button>
          ) : (
            <Button onClick={() => goToStep(step + 1)} icon="arrow_forward" className="h-14 text-base">
              Continuar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
