import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../../../components/ui/Icon'
import { useAuth } from '../../../../contexts/auth-context'
import { downloadProposalDocument } from '../../lib/proposalsApi'
import {
  changeItbiItem,
  checkedFiles,
  fetchItbiFolder,
  itemStatus,
  pendingItems,
  readItbiFolder,
  saveItbiCity,
  uploadScope,
  type ItbiFolder,
  type ItbiFolderDocument,
  type ItbiFolderItem,
  type ItbiItemStatus,
} from '../../lib/itbi/itbiFolder'
import type { ProposalDocumentScope } from '../../types/proposal-detail'

const STATUS: Record<ItbiItemStatus, { label: string; icon: string; className: string }> = {
  checked: { label: 'Conferido', icon: 'check_circle', className: 'text-emerald-600' },
  skipped: { label: 'Não precisa', icon: 'do_not_disturb_on', className: 'text-on-surface-variant' },
  review: { label: 'Conferir', icon: 'visibility', className: 'text-amber-600' },
  missing: { label: 'Falta', icon: 'error', className: 'text-error' },
  optional: { label: 'Opcional', icon: 'radio_button_unchecked', className: 'text-on-surface-variant' },
}

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-outline px-3 py-1.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50'
const primaryClass =
  'inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50'
const inputClass =
  'w-full rounded-lg border border-outline-variant bg-surface px-3 py-2 text-body-md text-on-surface outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const when = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback)

type Props = {
  proposalId: string
  clientName: string
  onView: (documentId: string) => Promise<void> | void
  onUpload: (files: File[], scope: ProposalDocumentScope) => Promise<void>
}

/**
 * Pasta do ITBI (aba Cadastro CAIXA, só admin): acha nos anexos o que a
 * prefeitura do imóvel pede, mostra o que falta e, depois de conferido, junta
 * em um PDF ou baixa separado. O envio para a prefeitura é feito pelo escritório.
 */
export function ProposalItbiFolderSection({ proposalId, clientName, onView, onUpload }: Props) {
  const { user } = useAuth()
  const userId = user?.id
  const [folder, setFolder] = useState<ItbiFolder | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const files = useRef(new Map<string, Blob>())
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  /** O servidor lê um pouco por pedido; aqui pede até acabar. */
  const readAll = useCallback(
    async (current: ItbiFolder) => {
      if (!userId || !current.unread) return
      setIsReading(true)
      try {
        let left = current.unread
        while (left > 0 && alive.current) {
          const next = await readItbiFolder({ proposalId, userId })
          if (!alive.current) return
          setFolder(next)
          if (next.unread >= left) break
          left = next.unread
        }
      } catch (error) {
        toast.error(messageOf(error, 'Não consegui ler todos os documentos. Confira abrindo cada um.'))
      } finally {
        setIsReading(false)
      }
    },
    [proposalId, userId],
  )

  const open = async () => {
    if (!userId) return
    setIsLoading(true)
    try {
      const loaded = await fetchItbiFolder(proposalId, userId)
      setFolder(loaded)
      void readAll(loaded)
    } catch (error) {
      toast.error(messageOf(error, 'Não foi possível abrir a pasta do ITBI.'))
    } finally {
      setIsLoading(false)
    }
  }

  const run = async (name: string, action: () => Promise<ItbiFolder | void>) => {
    setBusy(name)
    try {
      const next = await action()
      if (next) setFolder(next)
      return next
    } catch (error) {
      toast.error(messageOf(error, 'Não deu certo. Tente de novo.'))
    } finally {
      setBusy(null)
    }
  }

  const change = (item: ItbiFolderItem, value: Parameters<typeof changeItbiItem>[2]) =>
    run(item.key, () => changeItbiItem({ proposalId, userId: userId! }, item.key, value))

  const attach = async (item: ItbiFolderItem, selected: File[]) => {
    if (!userId || !folder || !selected.length) return
    const known = new Set(folder.documents.map((document) => document.id))
    const next = await run(item.key, async () => {
      await onUpload(selected, uploadScope(item.key))
      const updated = await fetchItbiFolder(proposalId, userId)
      const added = updated.documents.filter((document) => !known.has(document.id)).map((document) => document.id)
      const kept = updated.items.find((entry) => entry.key === item.key)?.documents ?? []
      return changeItbiItem({ proposalId, userId }, item.key, { documents: [...new Set([...kept, ...added])] })
    })
    if (next) void readAll(next)
  }

  /** Guarda o que já baixou: juntar depois de baixar separado não busca de novo. */
  const fetchFile = async (documentId: string) => {
    const cached = files.current.get(documentId)
    if (cached) return cached
    const { blob } = await downloadProposalDocument(proposalId, documentId, userId!)
    files.current.set(documentId, blob)
    return blob
  }

  const downloadOne = (document: ItbiFolderDocument) =>
    run(`file:${document.id}`, async () => saveFile(await fetchFile(document.id), document.name))

  const downloadSeparately = () =>
    run('separate', async () => {
      for (const file of checkedFiles(folder!)) {
        saveFile(await fetchFile(file.id), file.name)
        // O navegador descarta downloads disparados ao mesmo tempo.
        await new Promise((resolve) => window.setTimeout(resolve, 400))
      }
    })

  const join = () =>
    run('join', async () => {
      const loaded = []
      for (const file of checkedFiles(folder!)) {
        const name = folder!.documents.find((document) => document.id === file.id)?.name ?? file.name
        loaded.push({ name, bytes: new Uint8Array(await (await fetchFile(file.id)).arrayBuffer()) })
      }
      // pdf-lib só é baixado quando alguém junta os documentos.
      const { joinItbiFiles } = await import('../../lib/itbi/joinItbiFiles')
      const { bytes, pages, signed } = await joinItbiFiles(loaded)
      const name = `ITBI ${folder!.city} - ${clientName}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
      saveFile(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${name}.pdf`)
      const size = (bytes.length / 1024 / 1024).toFixed(1).replace('.', ',')
      toast.success(`Arquivo pronto: ${loaded.length} documentos, ${pages} páginas, ${size} MB.`)
      if (signed.length) {
        toast.warning(
          'No arquivo único a assinatura digital aparece, mas não dá para validar. Se a prefeitura conferir a assinatura, mande também o original separado.',
          { duration: 12_000 },
        )
      }
    })

  const pending = folder ? pendingItems(folder) : []
  const ready = folder ? checkedFiles(folder) : []
  const unconfirmed = folder?.items.filter((item) => !item.required && itemStatus(item) === 'review') ?? []
  const loose = folder?.documents.filter((document) => !document.item) ?? []

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-[0px_1px_3px_rgba(0,0,0,0.05)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="folder_open" size={22} />
          <h3 className="text-headline-md font-semibold text-on-surface">Pasta do ITBI</h3>
        </div>
        <button type="button" disabled={!userId || isLoading || isReading || Boolean(busy)} onClick={() => void open()} className={folder ? buttonClass : primaryClass}>
          <Icon name={folder ? 'refresh' : 'folder_open'} size={18} />
          {isLoading ? 'Procurando nos anexos…' : folder ? 'Atualizar' : 'Montar a pasta'}
        </button>
      </div>
      <p className="mt-2 text-body-md text-on-surface-variant">
        Junta os documentos que a prefeitura pede para o ITBI. Confira cada um e depois baixe em um arquivo só ou separado. O envio
        para a prefeitura continua sendo feito por vocês.
      </p>

      {folder ? (
        <div className="mt-5 space-y-5">
          <CityBox key={`${folder.city}|${folder.link}|${folder.notes}`} folder={folder} busy={busy === 'city'} onSave={(value) => run('city', () => saveItbiCity({ proposalId, userId: userId! }, value))} />

          {!folder.espelho ? (
            <Notice>Sem o espelho da proposta não sei quem é o vendedor nem o número da matrícula. Anexe o PDF do espelho para eu conferir melhor.</Notice>
          ) : null}
          {isReading ? (
            <p role="status" className="flex items-center gap-2 text-body-md text-on-surface-variant">
              <Icon name="progress_activity" size={18} className="animate-spin" />
              Lendo os documentos para conferir ({folder.unread} {folder.unread === 1 ? 'faltando' : 'faltando ler'})…
            </p>
          ) : null}

          <ul className="space-y-3">
            {folder.items.map((item) => (
              <ItemCard
                key={item.key}
                item={item}
                folder={folder}
                busy={busy}
                onView={(id) => void onView(id)}
                onDownload={(document) => void downloadOne(document)}
                onChange={(value) => void change(item, value)}
                onAttach={(selected) => void attach(item, selected)}
              />
            ))}
          </ul>

          {loose.length ? (
            <details className="rounded-xl border border-outline-variant p-4">
              <summary className="cursor-pointer text-label-md font-semibold text-on-surface">
                Outros anexos da proposta, fora da pasta ({loose.length})
              </summary>
              <ul className="mt-3 space-y-1">
                {loose.map((document) => (
                  <li key={document.id}>
                    <button type="button" onClick={() => void onView(document.id)} className="break-all text-left text-body-md text-primary hover:underline">
                      {document.name}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <div className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
            {pending.length ? (
              <p className="text-body-md text-on-surface">
                <strong>Para juntar em um arquivo só, falta:</strong> {pending.map((item) => item.label).join('; ')}.
              </p>
            ) : (
              <p className="flex items-center gap-2 text-body-md font-semibold text-on-surface">
                <Icon name="check_circle" size={20} className="text-emerald-600" />
                Tudo conferido.
              </p>
            )}
            {unconfirmed.length ? (
              <p className="text-body-sm text-on-surface-variant">
                Não obrigatórios que ficam de fora até alguém conferir: {unconfirmed.map((item) => item.label).join('; ')}.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={Boolean(busy) || pending.length > 0 || !ready.length} onClick={() => void join()} className={primaryClass}>
                <Icon name="picture_as_pdf" size={18} />
                {busy === 'join' ? 'Juntando…' : 'Juntar em um arquivo só'}
              </button>
              <button type="button" disabled={Boolean(busy) || !ready.length} onClick={() => void downloadSeparately()} className={buttonClass}>
                <Icon name="download" size={18} />
                {busy === 'separate' ? 'Baixando…' : `Baixar os conferidos separados (${ready.length})`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Notice({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
      <Icon name="info" size={18} className="mt-0.5 shrink-0 text-amber-500" />
      <span>{children}</span>
    </p>
  )
}

function CityBox({ folder, busy, onSave }: { folder: ItbiFolder; busy: boolean; onSave: (value: { link: string; notes: string }) => void }) {
  const [isEditing, setIsEditing] = useState(false)
  const [link, setLink] = useState(folder.link)
  const [notes, setNotes] = useState(folder.notes)

  if (!folder.city) return <Notice>A proposta não tem o município do imóvel. Preencha a cidade para eu saber o que a prefeitura pede.</Notice>

  return (
    <section className="space-y-3 rounded-xl border border-outline-variant p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-label-sm font-semibold text-on-surface-variant">Prefeitura</p>
          <p className="text-title-md font-semibold text-on-surface">{folder.city}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {folder.link ? (
            <a href={folder.link} target="_blank" rel="noopener noreferrer" className={buttonClass}>
              <Icon name="open_in_new" size={16} />
              Abrir o site da prefeitura
            </a>
          ) : null}
          <button type="button" onClick={() => setIsEditing((value) => !value)} className={buttonClass}>
            <Icon name="edit" size={16} />
            {folder.link ? 'Mudar link' : 'Colocar o link'}
          </button>
        </div>
      </div>
      {!folder.knownCity ? <p className="text-body-sm text-on-surface-variant">Não tenho a lista desta prefeitura: estou usando a lista básica.</p> : null}
      {folder.notes && !isEditing ? <p className="whitespace-pre-line text-body-md text-on-surface-variant">{folder.notes}</p> : null}
      {isEditing ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            onSave({ link, notes })
          }}
        >
          <label className="block space-y-1">
            <span className="text-label-sm font-semibold text-on-surface-variant">Link do site da prefeitura</span>
            <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://" className={inputClass} />
          </label>
          <label className="block space-y-1">
            <span className="text-label-sm font-semibold text-on-surface-variant">Observações (ex.: anexar tudo separado, limite de tamanho)</span>
            <textarea value={notes} maxLength={1000} rows={2} onChange={(event) => setNotes(event.target.value)} className={inputClass} />
          </label>
          <p className="text-body-sm text-on-surface-variant">Vale para todas as propostas de {folder.city}.</p>
          <button type="submit" disabled={busy} className={primaryClass}>
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
        </form>
      ) : null}
    </section>
  )
}

function ItemCard({
  item,
  folder,
  busy,
  onView,
  onDownload,
  onChange,
  onAttach,
}: {
  item: ItbiFolderItem
  folder: ItbiFolder
  busy: string | null
  onView: (documentId: string) => void
  onDownload: (document: ItbiFolderDocument) => void
  onChange: (value: { documents?: string[]; checked?: boolean; skipped?: boolean }) => void
  onAttach: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const kind = itemStatus(item)
  const status = STATUS[kind]
  const documents = item.documents.flatMap((id) => folder.documents.find((document) => document.id === id) ?? [])
  const others = folder.documents.filter((document) => !item.documents.includes(document.id))
  const isBusy = Boolean(busy)

  return (
    <li className="space-y-3 rounded-xl border border-outline-variant p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-body-lg font-semibold text-on-surface">{item.label}</h4>
        <span className={`inline-flex items-center gap-1 text-label-md font-semibold ${status.className}`}>
          <Icon name={status.icon} size={18} />
          {status.label}
        </span>
      </div>

      {item.hint && kind !== 'skipped' ? <p className="text-body-sm text-on-surface-variant">{item.hint}</p> : null}

      {documents.length ? (
        <ul className="space-y-2">
          {documents.map((document) => (
            <li key={document.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button type="button" onClick={() => onView(document.id)} className="min-w-0 flex-1 basis-48 break-all text-left text-body-md font-medium text-primary hover:underline">
                {document.name}
              </button>
              <span className="flex gap-1">
                <IconButton icon="visibility" label={`Abrir ${document.name}`} onClick={() => onView(document.id)} />
                <IconButton icon="download" label={`Baixar ${document.name}`} disabled={isBusy} onClick={() => onDownload(document)} />
                <IconButton icon="close" label={`Tirar ${document.name} deste item`} disabled={isBusy} onClick={() => onChange({ documents: item.documents.filter((id) => id !== document.id) })} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {kind !== 'skipped' && item.findings.length ? (
        <ul className="space-y-1">
          {item.findings.map((finding) => (
            <li key={finding.text} className="flex items-start gap-2 text-body-sm text-on-surface">
              <Icon name={finding.level === 'ok' ? 'check' : 'warning'} size={16} className={`mt-0.5 shrink-0 ${finding.level === 'ok' ? 'text-emerald-600' : 'text-amber-600'}`} />
              <span>{finding.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {item.checked || item.skipped ? (
        <p className="text-body-sm text-on-surface-variant">
          {item.checked ? 'Conferido' : 'Marcado como "não precisa"'} por {(item.checked ?? item.skipped)!.by} em {when((item.checked ?? item.skipped)!.at)}.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {kind === 'review' ? (
          <button type="button" disabled={isBusy} onClick={() => onChange({ checked: true })} className={buttonClass}>
            <Icon name="check" size={16} />
            {item.signed ? 'Conferi, está assinado' : 'Conferi, está certo'}
          </button>
        ) : null}
        {kind === 'checked' ? (
          <button type="button" disabled={isBusy} onClick={() => onChange({ checked: false })} className={buttonClass}>
            Desmarcar
          </button>
        ) : null}
        {kind === 'skipped' ? (
          <button type="button" disabled={isBusy} onClick={() => onChange({ skipped: false })} className={buttonClass}>
            Voltar a pedir
          </button>
        ) : (
          <>
            <input
              ref={input}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              aria-label={`Anexar ${item.label}`}
              onChange={(event) => {
                onAttach([...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
            <button type="button" disabled={isBusy} onClick={() => input.current?.click()} className={buttonClass}>
              <Icon name="attach_file" size={16} />
              {busy === item.key ? 'Um instante…' : 'Anexar'}
            </button>
            {others.length ? (
              <select
                value=""
                disabled={isBusy}
                aria-label={`Usar um anexo da proposta em ${item.label}`}
                onChange={(event) => onChange({ documents: [...item.documents, event.target.value] })}
                className="max-w-full rounded-lg border border-outline bg-surface px-3 py-1.5 text-label-md font-semibold text-primary sm:max-w-64"
              >
                <option value="">Usar um anexo da proposta…</option>
                {others.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.name}
                  </option>
                ))}
              </select>
            ) : null}
            {item.required && kind !== 'checked' ? (
              <button type="button" disabled={isBusy} onClick={() => onChange({ skipped: true })} className="px-2 py-1.5 text-label-md font-semibold text-on-surface-variant hover:underline disabled:opacity-50">
                Não precisa
              </button>
            ) : null}
          </>
        )}
      </div>
    </li>
  )
}

function IconButton({ icon, label, disabled, onClick }: { icon: string; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-50 pointer-coarse:p-2.5">
      <Icon name={icon} size={18} />
    </button>
  )
}
