import { useMemo, useState } from 'react'
import { Icon } from '../../../../components/ui/Icon'
import type { ProposalDocument } from '../../types/proposal-detail'
import { ProposalDocumentItem } from './ProposalDocumentItem'
import { ProposalDocumentUpload } from './ProposalDocumentUpload'

type DocumentOrder = 'recentes' | 'antigos' | 'nome'

const ORDER_OPTIONS: { value: DocumentOrder; label: string }[] = [
  { value: 'recentes', label: 'Mais recentes primeiro' },
  { value: 'antigos', label: 'Mais antigos primeiro' },
  { value: 'nome', label: 'Nome (A–Z)' },
]

/** A partir de quantos arquivos aparece a busca. */
const SEARCH_MIN_DOCUMENTS = 4

function documentName(document: ProposalDocument): string {
  return document.displayName || document.originalFilename || document.filename
}

function uploadedTime(document: ProposalDocument): number {
  const time = new Date(document.uploadedAt).getTime()
  return Number.isNaN(time) ? 0 : time
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Ordena (padrão: o último enviado primeiro) e filtra por nome do arquivo ou por quem enviou. */
function sortAndFilterDocuments(
  documents: ProposalDocument[],
  order: DocumentOrder,
  search: string,
): ProposalDocument[] {
  const terms = normalize(search).split(/\s+/).filter(Boolean)
  const filtered = terms.length
    ? documents.filter((document) => {
        const haystack = normalize(
          `${documentName(document)} ${document.originalFilename ?? ''} ${document.uploadedByName ?? ''}`,
        )
        return terms.every((term) => haystack.includes(term))
      })
    : documents
  return [...filtered].sort((a, b) => {
    if (order === 'nome') return documentName(a).localeCompare(documentName(b), 'pt-BR', { numeric: true })
    const diff = uploadedTime(a) - uploadedTime(b)
    return order === 'antigos' ? diff : -diff
  })
}

type ProposalDocumentsSectionProps = {
  title?: string
  documents: ProposalDocument[]
  isBusy?: boolean
  canManageDocuments?: boolean
  canDeleteDocument?: (document: ProposalDocument) => boolean
  onRename: (documentId: string) => void
  onDownload: (documentId: string) => void
  onDelete: (documentId: string) => void
  onView: (documentId: string) => void
  onViewAll: () => void
  onFilesSelected: (files: File[]) => void
}

export function ProposalDocumentsSection({
  title = 'Documentos Enviados',
  documents,
  isBusy = false,
  canManageDocuments = true,
  canDeleteDocument,
  onRename,
  onDownload,
  onDelete,
  onView,
  onViewAll,
  onFilesSelected,
}: ProposalDocumentsSectionProps) {
  const [order, setOrder] = useState<DocumentOrder>('recentes')
  const [search, setSearch] = useState('')
  const visibleDocuments = useMemo(
    () => sortAndFilterDocuments(documents, order, search),
    [documents, order, search],
  )
  const fileLabel = documents.length === 1 ? '1 Arquivo' : `${documents.length} Arquivos`

  return (
    <section className="h-fit rounded-xl border border-outline-variant bg-surface-container-lowest shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
      <div className="flex items-center justify-between border-b border-outline-variant p-6">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="folder_shared" size={22} />
          <h3 className="text-headline-md font-semibold text-on-surface">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-3">
          {documents.length > 0 ? (
            <button
              type="button"
              onClick={onViewAll}
              disabled={isBusy}
              className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-40"
            >
              Ver todos
            </button>
          ) : null}
          <span className="rounded bg-surface-container-high px-2 py-1 text-label-sm font-medium text-on-surface-variant">
            {fileLabel}
          </span>
        </div>
      </div>

      {documents.length > 1 ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-outline-variant px-6 py-3">
          {documents.length >= SEARCH_MIN_DOCUMENTS ? (
            <label className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-lg border border-outline px-3 py-2 text-on-surface-variant focus-within:border-primary">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filtrar por nome ou por quem enviou"
                aria-label="Filtrar documentos"
                className="w-full bg-transparent text-body-sm text-on-surface outline-none placeholder:text-on-surface-variant"
              />
            </label>
          ) : null}
          <label className="flex items-center gap-2 text-body-sm text-on-surface-variant">
            <span>Ordem:</span>
            <select
              value={order}
              onChange={(event) => setOrder(event.target.value as DocumentOrder)}
              aria-label="Ordem dos documentos"
              className="rounded-lg border border-outline bg-surface-container-lowest px-2 py-2 text-body-sm text-on-surface"
            >
              {ORDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {documents.length > 0 && visibleDocuments.length === 0 ? (
        <div className="px-6 py-8 text-center text-body-md text-on-surface-variant">
          Nenhum documento com "{search.trim()}".{' '}
          <button type="button" onClick={() => setSearch('')} className="font-semibold text-primary hover:underline">
            Limpar filtro
          </button>
        </div>
      ) : documents.length > 0 ? (
        <div className="divide-y divide-outline-variant">
          {visibleDocuments.map((document) => (
            <ProposalDocumentItem
              key={document.id}
              document={document}
              isBusy={isBusy}
              canRename={canManageDocuments}
              canDelete={
                canManageDocuments &&
                (canDeleteDocument ? canDeleteDocument(document) : true)
              }
              onRename={onRename}
              onDownload={onDownload}
              onDelete={onDelete}
              onView={onView}
            />
          ))}
        </div>
      ) : (
        <div className="px-6 py-10 text-center text-body-md text-on-surface-variant">
          Nenhum documento enviado ainda.
        </div>
      )}

      <ProposalDocumentUpload
        isBusy={isBusy}
        canUpload={canManageDocuments}
        onFilesSelected={onFilesSelected}
      />
    </section>
  )
}
