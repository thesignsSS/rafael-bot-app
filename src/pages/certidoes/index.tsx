import { Icon } from '../../components/ui/Icon'
import { CertidaoConsultaForm } from './components/CertidaoConsultaForm'
import { CertidoesHistoryTable } from './components/CertidoesHistoryTable'
import { useCertidoesPage } from './hooks/useCertidoesPage'

export default function CertidoesPage() {
  const page = useCertidoesPage()

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 flex flex-col gap-1">
        <h3 className="text-headline-md font-bold text-on-surface">Consulta de certidões</h3>
        <p className="text-body-md text-on-surface-variant">
          Emita certidões de compradores e vendedores e acompanhe a validade de cada uma.
        </p>
      </div>

      {page.isMock ? (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
          <Icon name="science" size={20} className="mt-0.5 shrink-0 text-amber-600" />
          <p>
            <strong>Modo simulação.</strong> As certidões desta tela são fictícias e não têm
            valor legal. A consulta real será ligada quando o fornecedor for contratado.
          </p>
        </div>
      ) : null}

      <CertidaoConsultaForm form={page.form} />

      <section className="mt-10">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-headline-md font-bold text-on-surface">Histórico</h3>
          <div className="relative max-w-sm flex-1">
            <Icon
              name="search"
              size={20}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
            />
            <input
              value={page.history.search}
              onChange={(event) => page.history.setSearch(event.target.value)}
              inputMode="numeric"
              placeholder="Filtrar por CPF ou CNPJ"
              className="proposal-input !pl-10"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
          <CertidoesHistoryTable
            items={page.history.items}
            isLoading={page.history.isLoading}
            error={page.history.error}
            highlightedIds={page.history.highlightedIds}
            downloadingId={page.history.downloadingId}
            onDownload={page.history.download}
            onRenew={page.history.renew}
          />
        </div>
      </section>
    </div>
  )
}
