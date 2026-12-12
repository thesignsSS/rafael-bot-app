import { Field } from '../../../components/ui/Field'
import { FormSection } from '../../../components/ui/FormSection'

type InformalIncomeSectionProps = {
  informalIncome: string
  informalStartMonth: string
  onInformalIncomeChange: (value: string) => void
  onInformalStartMonthChange: (value: string) => void
}

/**
 * Cliente sem comprovante de renda: o que ele declarou ao corretor. Vai para o
 * cadastro CAIXA (renda informal); sem isso, o cadastro para pedindo os dados.
 */
export function InformalIncomeSection({
  informalIncome,
  informalStartMonth,
  onInformalIncomeChange,
  onInformalStartMonthChange,
}: InformalIncomeSectionProps) {
  return (
    <FormSection
      icon="storefront"
      title="Renda Informal"
      description="Só para cliente sem comprovante de renda: preencha com o que o cliente declarou. Escreva a função dele (ex.: diarista, faz unha em casa) nas informações adicionais."
      optional
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Renda mensal informal declarada">
          <input
            value={informalIncome}
            onChange={(event) =>
              onInformalIncomeChange(event.target.value.replace(/[^\d.,]/g, ''))
            }
            placeholder="Ex.: 2.300,00"
            inputMode="decimal"
            maxLength={12}
            className="proposal-input"
          />
        </Field>
        <Field label="Trabalha nisso desde">
          <input
            type="month"
            value={informalStartMonth}
            onChange={(event) => onInformalStartMonthChange(event.target.value)}
            max={new Date().toISOString().slice(0, 7)}
            className="proposal-input"
          />
        </Field>
      </div>
    </FormSection>
  )
}
