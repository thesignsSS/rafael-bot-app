import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Icon } from '../../../components/ui/Icon'
import { useAuth } from '../../../contexts/auth-context'
import {
  addLaudoAttachment,
  addLaudoComment,
  createLaudoConsultation,
  fetchCartorios,
  fetchLaudoAttachmentUrl,
  fetchMunicipios,
  listLaudoConsultations,
  retryLaudoConsultation,
  type LaudoConsultation,
  type LaudoStatus,
  type SiopiCartorio,
  type SiopiStatus,
  UFS,
} from './laudoApi'

const POLL_MS = 10_000
const CARTORIO_POLL_MS = 3_000
const EMPTY_FORM = { matricula: '', uf: 'CE', municipio: '', cartorio: '', cartorioNome: '' }

function cartorioLabel(item: { cartorio: string; cartorioNome: string | null; municipio: string | null; uf: string | null }) {
  const place = item.municipio && item.uf ? ` · ${item.municipio}/${item.uf}` : ''
  return `Cartório ${item.cartorio}${item.cartorioNome ? ` (${item.cartorioNome})` : ''}${place}`
}

const STATUS_STYLE: Record<LaudoStatus, string> = {
  queued: 'bg-surface-container-high text-on-surface-variant',
  running: 'bg-primary-container text-on-primary-container',
  completed: 'bg-emerald-500/15 text-emerald-700',
  not_found: 'bg-amber-500/15 text-amber-700',
  needs_review: 'bg-amber-500/15 text-amber-700',
  failed: 'bg-red-500/15 text-red-700',
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function LaudoConsultaPage() {
  const { currentUserProfile, isAdmin } = useAuth()

  // Admin ou usuário liberado em Administração ("Consulta de laudo").
  if (currentUserProfile && !isAdmin && !currentUserProfile.canConsultLaudo) {
    return <Navigate to="/" replace state={{ permissionDenied: true }} />
  }

  return <LaudoConsulta />
}

function LaudoConsulta() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [items, setItems] = useState<LaudoConsultation[]>([])
  const [siopi, setSiopi] = useState<SiopiStatus | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  /** Filtro do admin: nome de quem pediu ('' = todos). */
  const [requester, setRequester] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    document.title = 'Consulta de laudo | Effectus'
  }, [])

  const load = useCallback(async () => {
    if (!userId) return

    try {
      const data = await listLaudoConsultations(userId)
      setItems(data.items)
      setSiopi(data.siopi)
      setIsAdmin(Boolean(data.isAdmin))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar as consultas.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  // Atualiza sozinho enquanto o robô tem consulta na fila ou em andamento.
  const hasPending = items.some((item) => item.status === 'queued' || item.status === 'running')
  useEffect(() => {
    if (!hasPending) return
    const timer = window.setInterval(() => void load(), POLL_MS)
    return () => window.clearInterval(timer)
  }, [hasPending, load])

  const replaceItem = useCallback((item: LaudoConsultation) => {
    setItems((current) => current.map((existing) => (existing.id === item.id ? item : existing)))
  }, [])

  const submit = async () => {
    if (!userId) return

    if (!form.matricula.trim() || !form.municipio || !form.cartorio) {
      toast.error('Informe a matrícula e escolha UF, município e cartório.')
      return
    }

    try {
      setIsSubmitting(true)
      const created = await createLaudoConsultation(userId, form)
      setItems((current) => [created, ...current])
      setSelectedId(created.id)
      setForm((current) => ({ ...EMPTY_FORM, uf: current.uf, municipio: current.municipio }))
      toast.success('Consulta enviada para o robô.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a consulta.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const selected = useMemo(() => items.find((item) => item.id === selectedId) ?? null, [items, selectedId])
  const requesters = useMemo(
    () =>
      [...new Set(items.map((item) => item.requestedByName ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [items],
  )
  const visibleItems = useMemo(
    () => (requester ? items.filter((item) => item.requestedByName === requester) : items),
    [items, requester],
  )

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-col gap-1">
        <h3 className="text-headline-md font-bold text-on-surface">Consulta de laudo</h3>
        <p className="text-body-md text-on-surface-variant">
          O robô consulta o laudo no SIOPI pela matrícula e pelo cartório, anexa o print de “Dados da
          Atribuição de Valor” e comenta o valor atribuído e a data de validade.
        </p>
      </div>

      <SiopiBanner siopi={siopi} />

      <section className="mb-8 rounded-lg border border-outline-variant/60 bg-surface-container-lowest p-5 shadow-sm sm:p-6">
        <h4 className="text-body-lg font-bold text-on-surface">Nova consulta</h4>
        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_6rem_1.5fr_2fr_auto] sm:items-end">
          <label className="flex flex-col gap-1">
            <span className="text-label-md font-semibold text-on-surface-variant">Matrícula</span>
            <input
              value={form.matricula}
              onChange={(event) => setForm((current) => ({ ...current, matricula: event.target.value }))}
              inputMode="numeric"
              placeholder="Ex.: 24102"
              className="proposal-input"
            />
          </label>
          <CartorioPicker
            userId={userId}
            uf={form.uf}
            municipio={form.municipio}
            cartorio={form.cartorio}
            onChange={(next) => setForm((current) => ({ ...current, ...next }))}
          />
          <button
            type="button"
            onClick={() => void submit()}
            disabled={isSubmitting}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-label-md font-semibold text-on-primary transition-all hover:bg-surface-tint disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="search" size={18} />
            {isSubmitting ? 'Enviando...' : 'Consultar'}
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-body-lg font-bold text-on-surface">{isAdmin ? 'Consultas' : 'Minhas consultas'}</h4>
            {isAdmin && requesters.length > 1 ? (
              <label className="flex items-center gap-2 text-body-sm text-on-surface-variant">
                Pedida por
                <select
                  value={requester}
                  onChange={(event) => setRequester(event.target.value)}
                  className="h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-body-sm text-on-surface"
                >
                  <option value="">Todos</option>
                  {requesters.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {isLoading ? (
            <p className="text-body-md text-on-surface-variant">Carregando...</p>
          ) : visibleItems.length === 0 ? (
            <p className="text-body-md text-on-surface-variant">Nenhuma consulta ainda.</p>
          ) : (
            visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`flex flex-col gap-1 rounded-lg border p-4 text-left transition-colors ${
                  item.id === selectedId
                    ? 'border-primary bg-primary-container/30'
                    : 'border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container-high'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-label-md font-semibold text-on-surface">
                    Matrícula {item.matricula} · {cartorioLabel(item)}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[item.status]}`}>
                    {item.statusLabel}
                  </span>
                </div>
                {item.referencia ? (
                  <span className="text-body-sm text-on-surface-variant">{item.referencia}</span>
                ) : null}
                {isAdmin ? (
                  <span className="text-body-sm text-on-surface-variant">
                    Pedida por {item.requestedByName ?? '—'}
                  </span>
                ) : null}
                <span className="text-body-sm text-on-surface-variant">
                  {item.result?.valorAtribuido
                    ? `${item.result.valorAtribuido} · validade ${item.result.dataValidade ?? '—'}`
                    : formatDateTime(item.createdAt)}
                </span>
              </button>
            ))
          )}
        </section>

        <section>
          {selected && userId ? (
            <LaudoDetail key={selected.id} item={selected} userId={userId} onChange={replaceItem} />
          ) : (
            <div className="rounded-lg border border-dashed border-outline-variant p-8 text-center text-body-md text-on-surface-variant">
              Escolha uma consulta para ver o resultado, o print, os anexos e os comentários.
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function SiopiBanner({ siopi }: { siopi: SiopiStatus | null }) {
  if (!siopi || siopi.state === 'ready') {
    return null
  }

  const text =
    siopi.state === 'offline'
      ? 'O robô não deu sinal nos últimos minutos. As consultas ficam na fila até ele voltar.'
      : 'O SIOPI está deslogado na janela do robô. Um admin precisa entrar no SIOPI na aba “Habitação Caixa” do computador do robô; as consultas ficam na fila até lá.'

  return (
    <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
      <Icon name="warning" size={20} className="mt-0.5 shrink-0 text-amber-600" />
      <p>{text}</p>
    </div>
  )
}

function LaudoDetail({
  item,
  userId,
  onChange,
}: {
  item: LaudoConsultation
  userId: string
  onChange: (item: LaudoConsultation) => void
}) {
  const [comment, setComment] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [printUrl, setPrintUrl] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const robotPrint = [...item.attachments].reverse().find((attachment) => attachment.source === 'robot')

  // Mostra o print mais recente do robô dentro do cartão.
  useEffect(() => {
    if (!robotPrint) return
    let revoked = false
    let objectUrl: string | null = null
    fetchLaudoAttachmentUrl(userId, item.id, robotPrint.id)
      .then((url) => {
        if (revoked) {
          URL.revokeObjectURL(url)
          return
        }
        objectUrl = url
        setPrintUrl(url)
      })
      .catch(() => setPrintUrl(null))
    return () => {
      revoked = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [userId, item.id, robotPrint?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (action: () => Promise<LaudoConsultation>, success?: string) => {
    try {
      setIsSaving(true)
      onChange(await action())
      if (success) toast.success(success)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.')
      return false
    } finally {
      setIsSaving(false)
    }
  }

  const openAttachment = async (attachmentId: string) => {
    try {
      const url = await fetchLaudoAttachmentUrl(userId, item.id, attachmentId)
      window.open(url, '_blank', 'noopener')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o anexo.')
    }
  }

  const canRetry = !['queued', 'running'].includes(item.status)
  const result = item.result

  return (
    <div className="flex flex-col gap-5 rounded-lg border border-outline-variant/60 bg-surface-container-lowest p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-body-lg font-bold text-on-surface">
            Matrícula {item.matricula} · {cartorioLabel(item)}
          </h4>
          <p className="text-body-sm text-on-surface-variant">
            Pedida por {item.requestedByName ?? '—'} em {formatDateTime(item.createdAt)}
            {item.referencia ? ` · ${item.referencia}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[item.status]}`}>
            {item.statusLabel}
          </span>
          {canRetry ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void run(() => retryLaudoConsultation(userId, item.id), 'Consulta enviada de novo.')}
              className="flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-1.5 text-label-md font-semibold text-on-surface hover:bg-surface-container-high disabled:opacity-50"
            >
              <Icon name="refresh" size={16} />
              Consultar de novo
            </button>
          ) : null}
        </div>
      </div>

      {item.resultMessage && item.status !== 'completed' ? (
        <p className="rounded-lg bg-surface-container-high px-4 py-3 text-body-md text-on-surface">{item.resultMessage}</p>
      ) : null}

      {result ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            ['Valor atribuído', result.valorAtribuido],
            ['Data de validade', result.dataValidade],
            ['Data da peça técnica', result.dataPecaTecnica],
            ['Prazo de validade', result.prazoValidade],
            ['Valor da compra e venda', result.valorCompraVenda],
            ['Ordem de serviço', result.ordemServico],
            ['Situação do laudo', result.situacaoLaudo],
            ['Cidade/UF', result.cidadeUf],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-outline-variant/60 px-3 py-2">
              <dt className="text-body-sm text-on-surface-variant">{label}</dt>
              <dd className="text-label-md font-semibold text-on-surface">{value || '—'}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {printUrl ? (
        <img
          src={printUrl}
          alt="Print de Dados da Atribuição de Valor no SIOPI"
          className="w-full rounded-lg border border-outline-variant/60"
        />
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h5 className="text-body-md font-bold text-on-surface">Anexos</h5>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => fileInput.current?.click()}
            className="flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-1.5 text-label-md font-semibold text-on-surface hover:bg-surface-container-high disabled:opacity-50"
          >
            <Icon name="attach_file" size={16} />
            Anexar arquivo
          </button>
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void run(() => addLaudoAttachment(userId, item.id, file), 'Arquivo anexado.')
            }}
          />
        </div>
        {item.attachments.length === 0 ? (
          <p className="text-body-sm text-on-surface-variant">Nenhum anexo.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {item.attachments.map((attachment) => (
              <li key={attachment.id}>
                <button
                  type="button"
                  onClick={() => void openAttachment(attachment.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-body-md text-primary hover:bg-surface-container-high"
                >
                  <Icon name={attachment.contentType.startsWith('image/') ? 'image' : 'description'} size={18} />
                  <span className="flex-1 truncate">{attachment.filename}</span>
                  <span className="text-body-sm text-on-surface-variant">
                    {attachment.uploadedBy} · {formatDateTime(attachment.uploadedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h5 className="mb-2 text-body-md font-bold text-on-surface">Comentários</h5>
        <div className="flex flex-col gap-3">
          {item.comments.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">Nenhum comentário.</p>
          ) : (
            item.comments.map((entry) => (
              <article key={entry.id} className="rounded-lg border border-outline-variant/70 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-label-md font-semibold text-on-surface">
                    {entry.authorName}
                    {entry.authorRole === 'robot' ? ' 🤖' : ''}
                  </span>
                  <span className="text-body-sm text-on-surface-variant">{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line text-body-md text-on-surface">{entry.message}</p>
              </article>
            ))
          )}
        </div>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Escreva um comentário..."
          rows={3}
          className="proposal-input mt-3 resize-none"
        />
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            disabled={isSaving || !comment.trim()}
            onClick={async () => {
              if (await run(() => addLaudoComment(userId, item.id, comment))) setComment('')
            }}
            className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-surface-tint disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="send" size={18} />
            Adicionar comentário
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Cartório como no SIOPI: UF → Município → Cartório. A lista de cartórios vem
 * da lupa do SIOPI (o robô busca; a do Ceará ele monta sozinho).
 */
function CartorioPicker({
  userId,
  uf,
  municipio,
  cartorio,
  onChange,
}: {
  userId: string | null
  uf: string
  municipio: string
  cartorio: string
  onChange: (next: { uf?: string; municipio?: string; cartorio?: string; cartorioNome?: string }) => void
}) {
  const [municipios, setMunicipios] = useState<string[]>([])
  const [cartorios, setCartorios] = useState<SiopiCartorio[]>([])
  const [lookupState, setLookupState] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle')
  const [lookupMessage, setLookupMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setMunicipios([])
    fetchMunicipios(uf)
      .then((list) => active && setMunicipios(list))
      .catch(() => active && toast.error('Não foi possível carregar os municípios.'))
    return () => {
      active = false
    }
  }, [uf])

  useEffect(() => {
    setCartorios([])
    setLookupMessage(null)

    if (!userId || !municipio) {
      setLookupState('idle')
      return
    }

    let active = true
    let timer: number | undefined
    setLookupState('loading')

    const ask = async () => {
      try {
        const data = await fetchCartorios(userId, uf, municipio)

        if (!active) return

        if (data.status === 'done') {
          setCartorios(data.cartorios)
          setLookupState('done')
        } else if (data.status === 'failed') {
          setLookupState('failed')
          setLookupMessage(data.message ?? 'O robô não conseguiu ler os cartórios no SIOPI.')
        } else {
          setLookupMessage(
            data.siopi.state === 'ready'
              ? 'O robô está buscando os cartórios no SIOPI...'
              : 'A lista sai quando o SIOPI estiver aberto na janela do robô.',
          )
          timer = window.setTimeout(() => void ask(), CARTORIO_POLL_MS)
        }
      } catch (error) {
        if (!active) return
        setLookupState('failed')
        setLookupMessage(error instanceof Error ? error.message : 'Não foi possível carregar os cartórios.')
      }
    }

    void ask()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [userId, uf, municipio])

  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-label-md font-semibold text-on-surface-variant">UF</span>
        <select
          value={uf}
          onChange={(event) => onChange({ uf: event.target.value, municipio: '', cartorio: '', cartorioNome: '' })}
          className="proposal-input"
        >
          {UFS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-label-md font-semibold text-on-surface-variant">Município</span>
        <select
          value={municipio}
          onChange={(event) => onChange({ municipio: event.target.value, cartorio: '', cartorioNome: '' })}
          className="proposal-input"
          disabled={municipios.length === 0}
        >
          <option value="">{municipios.length === 0 ? 'Carregando...' : 'Selecione'}</option>
          {municipios.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-label-md font-semibold text-on-surface-variant">Cartório</span>
        <select
          value={cartorio}
          onChange={(event) => {
            const chosen = cartorios.find((item) => item.codigo === event.target.value)
            onChange({ cartorio: chosen?.codigo ?? '', cartorioNome: chosen?.nome ?? '' })
          }}
          className="proposal-input"
          disabled={lookupState !== 'done' || cartorios.length === 0}
        >
          <option value="">
            {!municipio
              ? 'Escolha o município'
              : lookupState === 'loading'
                ? 'Buscando no SIOPI...'
                : lookupState === 'done' && cartorios.length === 0
                  ? 'Nenhum cartório no SIOPI'
                  : lookupState === 'failed'
                    ? 'Não foi possível buscar'
                    : 'Selecione'}
          </option>
          {cartorios.map((item) => (
            <option key={item.codigo} value={item.codigo}>
              {item.nome ? `${item.nome} (${item.codigo})` : item.codigo}
            </option>
          ))}
        </select>
        {lookupMessage && lookupState !== 'done' ? (
          <span className="text-body-sm text-on-surface-variant">{lookupMessage}</span>
        ) : null}
      </label>
    </>
  )
}
