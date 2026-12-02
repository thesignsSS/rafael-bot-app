import { Icon } from '../../../components/ui/Icon'
import {
  CERTIDAO_SHORT_LABEL,
  EXPIRY_WARNING_DAYS,
  getDaysUntilExpiry,
} from '../lib/certidoesCatalog'
import { maskDocumentForList } from '../lib/document'
import type { Certidao } from '../types/certidao'
import { CertidaoSituacaoBadge } from './CertidaoSituacaoBadge'
import { CertidaoValidade } from './CertidaoValidade'

type CertidoesHistoryTableProps = {
  items: Certidao[]
  isLoading: boolean
  error: string | null
  highlightedIds: string[]
  downloadingId: string | null
  onDownload: (certidao: Certidao) => void
  onRenew: (certidao: Certidao) => void
}

const COLUMN_COUNT = 6

function formatDateTime(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export function CertidoesHistoryTable({
  items,
  isLoading,
  error,
  highlightedIds,
  downloadingId,
  onDownload,
  onRenew,
}: CertidoesHistoryTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-outline-variant bg-surface-container-low">
            {['Certidão', 'Titular', 'Situação', 'Emissão', 'Validade'].map((label) => (
              <th key={label} className="px-6 py-4 text-label-md font-semibold text-on-surface">
                {label}
              </th>
            ))}
            <th className="px-6 py-4 text-right text-label-md font-semibold text-on-surface">
              Ações
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {isLoading ? (
            <tr>
              <td colSpan={COLUMN_COUNT} className="px-6 py-12 text-center text-body-md text-on-surface-variant">
                Carregando certidões...
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={COLUMN_COUNT} className="px-6 py-12 text-center text-body-md text-error">
                {error}
              </td>
            </tr>
          ) : items.length === 0 ? (
            <tr>
              <td colSpan={COLUMN_COUNT} className="px-6 py-12 text-center text-body-md text-on-surface-variant">
                Nenhuma certidão encontrada.
              </td>
            </tr>
          ) : (
            items.map((item) => {
              const days = getDaysUntilExpiry(item.expiresAt)
              const canRenew = item.status === 'erro' || (days !== null && days <= EXPIRY_WARNING_DAYS)
              const isHighlighted = highlightedIds.includes(item.id)

              return (
                <tr
                  key={item.id}
                  className={`transition-colors hover:bg-surface-container ${
                    isHighlighted ? 'bg-primary/5' : ''
                  }`}
                >
                  <td className="px-6 py-4">
                    <div className="text-body-md font-medium text-on-surface">
                      {CERTIDAO_SHORT_LABEL[item.type]}
                    </div>
                    {item.controlCode ? (
                      <div className="text-body-sm text-outline">Cód. {item.controlCode}</div>
                    ) : null}
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-body-md text-on-surface">{item.holderName ?? '—'}</div>
                    <div className="text-body-sm text-on-surface-variant">
                      {item.documentType.toUpperCase()} {maskDocumentForList(item.document)}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <CertidaoSituacaoBadge status={item.status} />
                    {item.statusDetail ? (
                      <p className="mt-1 max-w-56 text-body-sm text-on-surface-variant">
                        {item.statusDetail}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-6 py-4 text-body-md text-on-surface-variant">
                    {formatDateTime(item.issuedAt)}
                  </td>
                  <td className="px-6 py-4">
                    <CertidaoValidade expiresAt={item.expiresAt} />
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex justify-end gap-1">
                      {canRenew ? (
                        <button
                          type="button"
                          onClick={() => onRenew(item)}
                          title="Emitir novamente"
                          aria-label="Emitir novamente"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-primary"
                        >
                          <Icon name="autorenew" size={20} />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onDownload(item)}
                        disabled={!item.hasPdf || downloadingId === item.id}
                        title={item.hasPdf ? 'Baixar certidão' : 'Sem arquivo disponível'}
                        aria-label="Baixar certidão"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-primary disabled:pointer-events-none disabled:opacity-40"
                      >
                        <Icon
                          name={downloadingId === item.id ? 'sync' : 'download'}
                          size={20}
                          className={downloadingId === item.id ? 'animate-spin' : ''}
                        />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
