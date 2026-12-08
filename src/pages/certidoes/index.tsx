import { Icon } from '../../components/ui/Icon'
import { CertidaoConsultaForm } from './components/CertidaoConsultaForm'
import { CertidoesHistoryTable } from './components/CertidoesHistoryTable'
import { useCertidoesPage } from './hooks/useCertidoesPage'
import { CERTIDAO_SITUACAO_LABEL } from './lib/certidoesCatalog'
import type { CertidaoSituacao } from './types/certidao'

const SITUACAO_FILTER_ORDER: CertidaoSituacao[] = [
  'negativa',
  'positiva_efeito_negativa',
  'positiva',
  'regular',
  'irregular',
  'processando',
  'erro',
]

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
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
            <select
              value={page.history.statusFilter}
              onChange={(event) =>
                page.history.setStatusFilter(event.target.value as CertidaoSituacao | 'todas')
              }
              aria-label="Filtrar por situação"
              className="w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 sm:w-[260px]"
            >
              <option value="todas">Todas as situações ({page.history.totalItems})</option>
              {SITUACAO_FILTER_ORDER.map((status) => (
                <option key={status} value={status}>
                  {CERTIDAO_SITUACAO_LABEL[status]} ({page.history.statusCounts[status] ?? 0})
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-80">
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
