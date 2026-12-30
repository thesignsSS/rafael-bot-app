import { Fragment, useState } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { useIsSmallTouchScreen } from '../../../lib/device'
import { useProposalForm } from '../hooks/useProposalForm'
import { AdditionalInfoSection } from './AdditionalInfoSection'
import { InformalIncomeSection } from './InformalIncomeSection'
import { BankSelectionSection } from './BankSelectionSection'
import { BrokerDataSection } from './BrokerDataSection'
import { ClientDataSection } from './ClientDataSection'
import { DocumentsSection } from './DocumentsSection'
import { PropertyDataSection } from './PropertyDataSection'
import { ProposalSteps } from './ProposalSteps'
import { ProposalSummary } from './ProposalSummary'

export function ProposalForm() {
  const form = useProposalForm()
  const inSteps = useIsSmallTouchScreen()
  // Nas etapas o aviso de rascunho aparece só na chegada.
  const [hasMoved, setHasMoved] = useState(false)

  // As mesmas seções nas duas telas: todas juntas no computador, em etapas no celular.
  const broker = (
    <BrokerDataSection
      brokerPhone={form.brokerPhone}
      onBrokerPhoneChange={form.setBrokerPhone}
    />
  )
  const client = (
    <ClientDataSection
      clientName={form.clientName}
      clientCpf={form.clientCpf}
      clientCpfError={form.clientCpfError}
      clientPhone={form.clientPhone}
      clientPhoneError={form.clientPhoneError}
      clientEmail={form.clientEmail}
      emailError={form.emailError}
      onClientNameChange={form.setClientName}
      onClientCpfChange={form.handleClientCpfChange}
      onClientPhoneChange={form.handleClientPhoneChange}
      onClientEmailChange={form.handleClientEmailChange}
      onValidateClientCpf={form.validateClientCpf}
      onValidateClientPhone={form.validateClientPhone}
      onValidateClientEmail={form.validateClientEmail}
    />
  )
  const property = (
    <PropertyDataSection
      propertyType={form.propertyType}
      propertyState={form.propertyState}
      stateError={inSteps && form.propertyState ? '' : form.stateError}
      city={form.city}
      citySearch={form.citySearch}
      cityError={form.cityError}
      citiesError={form.citiesError}
      isLoadingCities={form.isLoadingCities}
      isCityDropdownOpen={form.isCityDropdownOpen}
      filteredCities={form.filteredCities}
      comboboxRef={form.comboboxRef}
      onPropertyTypeChange={form.setPropertyType}
      onPropertyStateChange={form.setPropertyState}
      onCitySearchChange={form.handleCitySearchChange}
      onOpenCityDropdown={form.openCityDropdown}
      onToggleCityDropdown={form.toggleCityDropdown}
      onSelectCity={form.selectCity}
    />
  )
  const bank = (
    <BankSelectionSection
      selectedBank={form.selectedBank}
      bankError={inSteps && form.selectedBank ? '' : form.bankError}
      onSelectedBankChange={form.setSelectedBank}
    />
  )
  const documents = (
    <DocumentsSection
      extraFiles={form.extraFiles}
      onExtraFileChange={form.handleExtraFileChange}
      onExtraFilesDrop={form.addExtraFiles}
      onRemoveExtraFile={form.removeExtraFile}
    />
  )
  const additionalInfo = (
    <AdditionalInfoSection
      additionalInfo={form.additionalInfo}
      onAdditionalInfoChange={form.setAdditionalInfo}
    />
  )
  const informalIncome = (
    <InformalIncomeSection
      informalIncome={form.informalIncome}
      informalStartMonth={form.informalStartMonth}
      onInformalIncomeChange={form.setInformalIncome}
      onInformalStartMonthChange={form.setInformalStartMonth}
    />
  )

  return (
    <div className="relative">
      {form.isSubmitting ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-background/78 backdrop-blur-[2px]">
          <div className="flex min-w-64 items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-5 py-4 shadow-lg">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Icon name="sync" size={24} className="animate-spin" />
            </div>
            <div>
              <p className="text-label-md font-semibold text-on-surface">
                Enviando proposta
              </p>
              <p className="text-body-sm text-on-surface-variant">
                Aguarde enquanto salvamos os dados e anexos.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div
        className={form.isSubmitting ? 'pointer-events-none select-none opacity-70' : ''}
        aria-busy={form.isSubmitting}
      >
      {inSteps ? null : (
      <section className="mb-8 flex items-start gap-4 border-b border-outline-variant/60 pb-7">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon name="note_add" size={32} />
        </div>
        <div>
          <h1 className="text-headline-xl font-bold text-on-surface">
            Nova Proposta
          </h1>
          <p className="mt-1 max-w-3xl text-body-md text-on-surface-variant">
            Preencha os dados do cliente e anexe os documentos para análise de
            crédito imobiliário.
          </p>
        </div>
      </section>
      )}

      {form.isContinuingDraft && !hasMoved ? (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-body-md text-on-surface">
            Você está continuando uma proposta que ainda não foi enviada.
          </p>
          <button
            type="button"
            onClick={() => void form.startOver()}
            className="self-start rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2.5 text-label-md font-semibold text-on-surface"
          >
            Começar do zero
          </button>
        </div>
      ) : null}

      {inSteps ? (
        <ProposalSteps
          form={form}
          onMove={() => setHasMoved(true)}
          sections={[
            <Fragment key="cliente">
              {client}
              {broker}
            </Fragment>,
            <Fragment key="imovel">
              {property}
              {bank}
            </Fragment>,
            <Fragment key="documentos">
              {documents}
              {additionalInfo}
              {informalIncome}
            </Fragment>,
          ]}
        />
      ) : (
      <div className="space-y-6">
        {broker}
        {client}
        {property}
        {bank}
        {documents}
        {additionalInfo}
        {informalIncome}

        <ProposalSummary
          clientLabel={form.clientLabel}
          emailLabel={form.emailLabel}
          propertyType={form.propertyType}
          bankLabel={form.bankLabel}
          stateLabel={form.propertyState}
          cityLabel={form.cityLabel}
          hasClientName={Boolean(form.clientName.trim())}
          hasClientEmail={Boolean(form.clientEmail.trim())}
          hasEmailError={Boolean(form.emailError)}
          hasBank={Boolean(form.selectedBank)}
          hasCity={Boolean(form.city)}
          isSubmitting={form.isSubmitting}
          onSubmit={form.handleSubmit}
        />
      </div>
      )}
      </div>
    </div>
  )
}
