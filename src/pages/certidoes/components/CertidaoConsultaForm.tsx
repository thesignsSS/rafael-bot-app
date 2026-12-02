import type { FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { FormSection } from '../../../components/ui/FormSection'
import { TextField } from '../../../components/ui/TextField'
import type { useCertidoesPage } from '../hooks/useCertidoesPage'

type CertidaoConsultaFormProps = {
  form: ReturnType<typeof useCertidoesPage>['form']
}

export function CertidaoConsultaForm({ form }: CertidaoConsultaFormProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void form.submit()
  }

  const allSelected = form.availableTypes.every((item) =>
    form.selectedTypes.includes(item.type),
  )

  return (
    <form onSubmit={handleSubmit} noValidate>
      <FormSection
        icon="fact_check"
        title="Nova consulta"
        description="Informe o CPF ou CNPJ e escolha as certidões. Certidões ainda válidas do histórico são reaproveitadas, sem novo custo."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="CPF ou CNPJ"
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            value={form.document}
            onChange={(event) => form.setDocument(event.target.value)}
            error={form.documentError ?? undefined}
          />
          <TextField
            label={form.documentType === 'cnpj' ? 'Razão social (opcional)' : 'Nome do titular (opcional)'}
            autoComplete="off"
            placeholder="Para identificar no histórico"
            value={form.holderName}
            onChange={(event) => form.setHolderName(event.target.value)}
          />
          {form.needsBirthDate ? (
            <TextField
              label="Data de nascimento do titular"
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              value={form.birthDate}
              onChange={(event) => form.setBirthDate(event.target.value)}
              error={form.birthDateError ?? undefined}
            />
          ) : null}
        </div>
        {form.needsBirthDate ? (
          <p className="mt-2 text-body-sm text-on-surface-variant">
            A Receita Federal exige a data de nascimento para emitir a certidão de CPF.
          </p>
        ) : null}

        <fieldset className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <legend className="text-label-md font-medium text-on-surface-variant">
              Certidões
            </legend>
            {!allSelected ? (
              <button
                type="button"
                onClick={form.selectAllTypes}
                className="text-body-sm font-semibold text-primary hover:underline"
              >
                Selecionar todas
              </button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {form.availableTypes.map((item) => (
              <div
                key={item.type}
                className="rounded-lg border border-outline-variant/60 bg-surface p-3"
              >
                <Checkbox
                  label={item.label}
                  checked={form.selectedTypes.includes(item.type)}
                  onChange={() => form.toggleType(item.type)}
                />
                <p className="mt-1 pl-7 text-body-sm text-outline">
                  {item.issuer} · validade usual de {item.defaultValidityDays} dias
                </p>
              </div>
            ))}
          </div>

          {form.typesError ? (
            <p className="mt-2 text-body-sm text-error" role="alert">
              {form.typesError}
            </p>
          ) : null}
        </fieldset>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Checkbox
            label="Emitir de novo mesmo se houver certidão válida (gera novo custo)"
            checked={form.forceRefresh}
            onChange={(event) => form.setForceRefresh(event.target.checked)}
          />
          <Button
            type="submit"
            icon="search"
            loading={form.isSubmitting}
            className="sm:w-auto sm:px-8"
          >
            Consultar
          </Button>
        </div>
      </FormSection>
    </form>
  )
}
