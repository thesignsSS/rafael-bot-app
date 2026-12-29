import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { MobileFileButtons } from '../../components/ui/MobileFileButtons'
import { Icon } from '../../components/ui/Icon'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { addReceivedFiles, clearDeviceFiles, readDeviceFiles, saveDraftFiles } from '../../lib/deviceFiles'
import { confirmShortcutFiles, fetchShortcutFiles } from '../../lib/iphoneShortcut'
import { clearProposalDraft, draftClientName, readProposalDraft } from '../home/lib/proposalDraft'
import { fileKey, formatFileSize, getFileExtension } from '../home/lib/proposalUtils'
import { isSupportedFile } from '../home/lib/proposalValidation'
import { filesToSubmissionDocuments } from '../home/lib/submitProposal'
import { invalidateProposalsListCache, useProposalsList } from '../propostas/hooks/useProposalsList'
import { updateProposalStatus, uploadProposalDocuments } from '../propostas/lib/proposalsApi'
import type { ProposalListItem } from '../propostas/types/proposal-list-item'
import { getProposalStatusLabel, normalizeProposalStatus } from '../propostas/types/proposal-status'
import { acceptedInProposal, orderForReceiving, withoutRepeated } from './receberUtils'

const LIST_SIZE = 30

const primary =
  'w-full rounded-xl bg-primary px-4 py-3.5 text-label-md font-semibold text-on-primary disabled:opacity-50'
const secondary =
  'w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3.5 text-label-md font-semibold text-on-surface disabled:opacity-50'

/** O Atalho do iPhone deixa os documentos no servidor: traz para o celular e confirma. */
async function bringFromShortcut(): Promise<File[]> {
  const { ids, files } = await fetchShortcutFiles()
  if (files.length === 0) return []
  // Sem conseguir guardar no celular (janela anônima), seguem só nesta tela.
  await addReceivedFiles(files).catch(() => undefined)
  await confirmShortcutFiles(ids).catch(() => undefined)
  return files
}

/** Destino do "Compartilhar → Effectus": o corretor diz para qual proposta vão os documentos. */
export default function ReceberDocumentosPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user, isAdmin } = useAuth()
  const userId = user?.id ?? ''
  const fromShortcut = params.has('iphone')
  const [files, setFiles] = useState<File[] | null>(null)
  const [shortcutError, setShortcutError] = useState('')
  const [draft] = useState(readProposalDraft)
  const [isChoosing, setIsChoosing] = useState(false)
  const [chosen, setChosen] = useState<ProposalListItem | null>(null)
  const [isSending, setIsSending] = useState(false)

  useDocumentTitle('Receber documentos | Effectus')

  useEffect(() => {
    let isCurrent = true
    async function open() {
      const brought = fromShortcut
        ? await bringFromShortcut().catch((error: unknown) => {
            if (isCurrent) setShortcutError(error instanceof Error ? error.message : 'Não foi possível buscar os documentos.')
            return []
          })
        : []
      const received = await readDeviceFiles('recebidos').catch(() => [])
      if (isCurrent) setFiles(withoutRepeated([...received, ...brought]))
    }
    void open()
    return () => {
      isCurrent = false
    }
  }, [fromShortcut])

  const ready = useMemo(() => (files ?? []).filter(isSupportedFile), [files])
  const draftName = draftClientName(draft)

  function add(added: File[]) {
    setFiles((current) => withoutRepeated([...(current ?? []), ...added]))
  }

  async function openForm(keepDraft: boolean) {
    setIsSending(true)
    try {
      if (!keepDraft) await clearProposalDraft()
      const already = keepDraft ? await readDeviceFiles('rascunho') : []
      await saveDraftFiles([...already, ...ready])
      await clearDeviceFiles('recebidos')
      navigate('/')
    } catch {
      toast.error('Não foi possível guardar os documentos no celular. Veja se há espaço livre e tente de novo.')
      setIsSending(false)
    }
  }

  async function send(proposal: ProposalListItem, resend: boolean) {
    setIsSending(true)
    try {
      await uploadProposalDocuments(proposal.id, userId, await filesToSubmissionDocuments(ready))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar os documentos.')
      setIsSending(false)
      return
    }

    // Daqui em diante os documentos já estão na proposta: não podem ser enviados de novo.
    await clearDeviceFiles('recebidos').catch(() => undefined)
    toast.success(ready.length === 1 ? 'Documento enviado.' : `${ready.length} documentos enviados.`)
    if (resend) {
      try {
        await updateProposalStatus(proposal.id, { brokerUserId: userId, status: 'em_analise' })
        toast.success('Proposta reenviada para análise.')
      } catch {
        toast.error('Os documentos foram enviados, mas a proposta não voltou para análise. Toque em reenviar na proposta.')
      }
    }
    invalidateProposalsListCache(userId)
    navigate(`/propostas/${proposal.id}`, { replace: true, state: { documentsSent: true } })
  }

  if (!files) return <p className="p-6 text-body-md text-on-surface-variant">Abrindo os documentos...</p>

  const refused = chosen ? ready.filter((file) => !acceptedInProposal(getFileExtension(file.name))) : []
  const isPending = chosen !== null && normalizeProposalStatus(chosen.status) === 'pendente' && !isAdmin

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 pb-24">
      <h1 className="text-headline-lg font-bold text-on-surface">
        {files.length === 0
          ? 'Enviar documentos'
          : files.length === 1
            ? '1 documento recebido'
            : `${files.length} documentos recebidos`}
      </h1>

      {params.has('erro') ? (
        <p className="rounded-xl bg-error-container p-4 text-body-md text-on-error-container">
          O celular não conseguiu entregar os documentos. Compartilhe de novo, em menos arquivos por vez, ou use os
          botões abaixo.
        </p>
      ) : null}

      {fromShortcut && files.length === 0 ? (
        <p className="rounded-xl bg-error-container p-4 text-body-md text-on-error-container">
          {shortcutError || 'Nenhum documento chegou pelo atalho.'} Compartilhe de novo. Se continuar, confira a chave em{' '}
          <Link className="font-semibold underline" to="/atalho-iphone">
            Atalho do iPhone
          </Link>
          .
        </p>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {files.map((file) => (
            <li
              key={fileKey(file)}
              className="flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-3"
            >
              <Icon name="draft" size={22} className="shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label-md font-semibold text-on-surface">{file.name}</span>
                <span className={`text-body-sm ${isSupportedFile(file) ? 'text-on-surface-variant' : 'text-error'}`}>
                  {isSupportedFile(file) ? formatFileSize(file.size) : 'Tipo não aceito: não será enviado'}
                </span>
              </span>
              <button
                type="button"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-error"
                aria-label={`Remover ${file.name}`}
                disabled={isSending}
                onClick={() => setFiles((current) => (current ?? []).filter((item) => fileKey(item) !== fileKey(file)))}
              >
                <Icon name="delete" size={22} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {ready.length === 0 ? (
        <MobileFileButtons documentTypes=".pdf,.doc,.docx,.xls,.xlsx,.txt" onFiles={add} />
      ) : chosen ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface-container-lowest p-4">
          <p className="text-body-md text-on-surface-variant">Enviar para</p>
          <p className="text-headline-md font-semibold text-on-surface">{chosen.clientName}</p>
          <p className="text-body-sm text-on-surface-variant">
            {chosen.proposalCode} · {getProposalStatusLabel(normalizeProposalStatus(chosen.status))}
          </p>
          {refused.length > 0 ? (
            <p className="rounded-xl bg-error-container p-3 text-body-sm text-on-error-container">
              Esta proposta só aceita PDF, JPG e PNG. Remova: {refused.map((file) => file.name).join(', ')}.
            </p>
          ) : null}
          {isPending ? (
            <button
              type="button"
              className={primary}
              disabled={isSending || refused.length > 0}
              onClick={() => void send(chosen, true)}
            >
              {isSending ? 'Enviando...' : 'Enviar e devolver para análise'}
            </button>
          ) : null}
          <button
            type="button"
            className={isPending ? secondary : primary}
            disabled={isSending || refused.length > 0}
            onClick={() => void send(chosen, false)}
          >
            {isPending ? 'Só enviar, ainda falta documento' : isSending ? 'Enviando...' : 'Enviar documentos'}
          </button>
          <button type="button" className={secondary} disabled={isSending} onClick={() => setChosen(null)}>
            Escolher outra proposta
          </button>
        </section>
      ) : isChoosing ? (
        <ProposalPicker onChoose={setChosen} onBack={() => setIsChoosing(false)} />
      ) : (
        <section className="flex flex-col gap-3">
          <h2 className="text-headline-md font-semibold text-on-surface">Para onde vão?</h2>
          <button type="button" className={primary} disabled={isSending} onClick={() => setIsChoosing(true)}>
            Proposta que já existe
          </button>
          {draftName !== null ? (
            <button type="button" className={secondary} disabled={isSending} onClick={() => void openForm(true)}>
              Continuar a proposta de {draftName || 'cliente sem nome'}
            </button>
          ) : null}
          <button type="button" className={secondary} disabled={isSending} onClick={() => void openForm(false)}>
            Nova proposta
          </button>
        </section>
      )}
    </div>
  )
}

function ProposalPicker({ onChoose, onBack }: { onChoose: (item: ProposalListItem) => void; onBack: () => void }) {
  const { query, setQuery, items, isLoading, error } = useProposalsList()
  const shown = useMemo(() => orderForReceiving(items).slice(0, LIST_SIZE), [items])

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-headline-md font-semibold text-on-surface">Qual proposta?</h2>
      <input
        type="search"
        aria-label="Buscar proposta"
        placeholder="Nome do cliente ou número"
        className="h-12 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 text-body-md text-on-surface"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {error ? (
        <p className="text-body-md text-error">{error}</p>
      ) : isLoading ? (
        <p className="text-body-md text-on-surface-variant">Carregando...</p>
      ) : shown.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">Nenhuma proposta encontrada.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((item) => {
            const status = normalizeProposalStatus(item.status)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onChoose(item)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 text-left active:bg-surface-container-low"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-label-md font-semibold text-on-surface">{item.clientName}</span>
                    <span className="text-body-sm text-on-surface-variant">{item.proposalCode}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-label-sm font-semibold ${
                      status === 'pendente' ? 'bg-amber-100 text-amber-900' : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    {getProposalStatusLabel(status)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <button type="button" className={secondary} onClick={onBack}>
        Voltar
      </button>
    </section>
  )
}
