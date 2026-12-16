import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  deleteNormativo,
  listNormativos,
  type Normativo,
  NORMATIVO_EXTENSIONS,
  searchNormativos,
  suggestedName,
  type TrechoEncontrado,
  uploadNormativo,
} from './lib/normativosApi'

type Pending = { file: File; nome: string; status: 'aguardando' | 'enviando' | 'pronto' | 'erro'; detail?: string }

const card =
  'rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 shadow-[0px_1px_3px_rgba(0,0,0,0.05)] sm:p-6'
const button =
  'rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function AdminNormativosPage() {
  const { currentUserProfile } = useAuth()
  const userId = currentUserProfile?.id ?? ''
  const [items, setItems] = useState<Normativo[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [pending, setPending] = useState<Pending[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [question, setQuestion] = useState('')
  const [results, setResults] = useState<TrechoEncontrado[] | null>(null)
  const [isSearching, setIsSearching] = useState(false)

  useDocumentTitle('Normativos | Effectus')

  const load = useCallback(async () => {
    if (!userId) return
    try {
      setItems(await listNormativos(userId))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar os normativos.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  function handleFiles(files: FileList | null) {
    // Copia já: a lista do campo esvazia quando ele é limpo (logo depois, para poder escolher de novo).
    const chosen = Array.from(files ?? [])
    if (chosen.length === 0) return
    setPending((current) => [
      ...current.filter((item) => item.status !== 'pronto'),
      ...chosen.map((file) => ({ file, nome: suggestedName(file.name), status: 'aguardando' as const })),
    ])
  }

  async function handleUpload() {
    setIsUploading(true)
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index]
      if (item.status === 'pronto') continue
      setPending((current) => current.map((p, i) => (i === index ? { ...p, status: 'enviando', detail: undefined } : p)))
      try {
        const saved = await uploadNormativo(userId, item.nome, item.file)
        setPending((current) =>
          current.map((p, i) => (i === index ? { ...p, status: 'pronto', detail: `${saved.trechos} trechos` } : p)),
        )
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Falhou'
        setPending((current) => current.map((p, i) => (i === index ? { ...p, status: 'erro', detail } : p)))
      }
    }
    setIsUploading(false)
    await load()
  }

  async function handleDelete(item: Normativo) {
    if (!window.confirm(`Remover "${item.nome}" da base do assistente? Não dá para desfazer.`)) return
    try {
      await deleteNormativo(userId, item.id)
      toast.success('Normativo removido.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível remover.')
    }
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault()
    if (!question.trim()) return
    setIsSearching(true)
    try {
      setResults(await searchNormativos(userId, question.trim()))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível buscar.')
    } finally {
      setIsSearching(false)
    }
  }

  const waiting = pending.filter((item) => item.status !== 'pronto')

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6">
      <section className="rounded-[28px] border border-outline-variant bg-[linear-gradient(135deg,var(--color-surface-container-lowest)_0%,var(--color-surface-container-low)_100%)] p-6 shadow-[0px_10px_32px_rgba(19,27,46,0.08)] sm:p-8">
        <p className="text-label-sm font-semibold uppercase tracking-[0.16em] text-primary/80">Administração</p>
        <h1 className="mt-2 text-headline-xl font-semibold text-on-surface">Normativos da Caixa</h1>
        <p className="mt-3 max-w-3xl text-body-md text-on-surface-variant">
          Base que o assistente consulta para tirar dúvidas de renda, documentos e ocupação. O corretor recebe só a
          referência do item (documento e item), nunca o texto. Enviar de novo com o mesmo nome troca a versão.
        </p>
      </section>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">Enviar normativos</h2>
        <p className="mt-1 text-body-sm text-on-surface-variant">
          Word (.docx, .dotx, .doc, .dot), PDF ou texto. Confira o nome: é ele que aparece na referência.
        </p>
        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-outline-variant p-6 text-body-sm text-on-surface-variant hover:bg-surface-container-low">
          <span className="material-symbols-outlined text-primary">upload_file</span>
          Clique para escolher os arquivos
          <input
            type="file"
            multiple
            accept={NORMATIVO_EXTENSIONS}
            className="hidden"
            onChange={(event) => {
              handleFiles(event.target.files)
              event.target.value = ''
            }}
          />
        </label>

        {pending.length > 0 ? (
          <div className="mt-4 space-y-2">
            {pending.map((item, index) => (
              <div key={`${item.file.name}-${index}`} className="flex flex-col gap-2 rounded-xl border border-outline-variant p-3 sm:flex-row sm:items-center">
                <input
                  value={item.nome}
                  disabled={item.status === 'enviando' || item.status === 'pronto'}
                  onChange={(event) =>
                    setPending((current) => current.map((p, i) => (i === index ? { ...p, nome: event.target.value } : p)))
                  }
                  className="flex-1 rounded-lg border border-outline-variant bg-transparent px-3 py-2 text-body-sm text-on-surface"
                  aria-label={`Nome de ${item.file.name}`}
                />
                <span className="text-label-sm text-on-surface-variant sm:w-56 sm:truncate" title={item.file.name}>
                  {item.file.name}
                </span>
                <span
                  className={`text-label-sm font-semibold sm:w-40 ${
                    item.status === 'erro' ? 'text-error' : item.status === 'pronto' ? 'text-primary' : 'text-on-surface-variant'
                  }`}
                >
                  {item.status === 'enviando' ? 'lendo e guardando…' : item.status}
                  {item.detail ? ` · ${item.detail}` : ''}
                </span>
                {item.status === 'aguardando' || item.status === 'erro' ? (
                  <button
                    type="button"
                    className="text-label-sm text-error"
                    disabled={isUploading}
                    onClick={() => setPending((current) => current.filter((_, i) => i !== index))}
                  >
                    tirar
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              className={button}
              disabled={isUploading || waiting.length === 0 || waiting.some((item) => !item.nome.trim())}
              onClick={() => void handleUpload()}
            >
              {isUploading ? 'Enviando…' : `Enviar ${waiting.length} arquivo(s)`}
            </button>
          </div>
        ) : null}
      </section>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">Na base</h2>
        {isLoading ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">Carregando…</p>
        ) : items.length === 0 ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">Nenhum normativo enviado ainda.</p>
        ) : (
          <div className="mt-3 divide-y divide-outline-variant">
            {items.map((item) => (
              <div key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-body-md font-semibold text-on-surface">
                    {item.nome}{' '}
                    {!item.ativo ? (
                      <span className="ml-1 rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm text-on-surface-variant">
                        versão anterior
                      </span>
                    ) : null}
                  </p>
                  <p className="text-body-sm text-on-surface-variant">
                    {item.trechos} trechos · {item.arquivo} · {item.enviadoPorNome} em {formatDate(item.criadoEm)}
                  </p>
                </div>
                <button type="button" className="text-label-md font-semibold text-error" onClick={() => void handleDelete(item)}>
                  Remover
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">Testar a busca</h2>
        <p className="mt-1 text-body-sm text-on-surface-variant">
          Mostra os trechos que o assistente receberia para a pergunta (só admin vê o texto).
        </p>
        <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ex.: contracheque com valores totalizados vale?"
            className="flex-1 rounded-xl border border-outline-variant bg-transparent px-4 py-2.5 text-body-md text-on-surface"
          />
          <button type="submit" className={button} disabled={isSearching || !question.trim()}>
            {isSearching ? 'Buscando…' : 'Buscar'}
          </button>
        </form>
        {results ? (
          results.length === 0 ? (
            <p className="mt-4 text-body-sm text-on-surface-variant">Nenhum trecho próximo dessa pergunta.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {results.map((trecho) => (
                <details key={trecho.id} className="rounded-xl border border-outline-variant p-3">
                  <summary className="cursor-pointer text-body-sm font-semibold text-on-surface">
                    {trecho.referencia}
                    {trecho.titulo ? ` — ${trecho.titulo}` : ''}{' '}
                    <span className="font-normal text-on-surface-variant">
                      ({Math.round(trecho.similaridade * 100)}% parecido)
                    </span>
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-body-sm text-on-surface-variant">{trecho.texto}</p>
                </details>
              ))}
            </div>
          )
        ) : null}
      </section>
    </div>
  )
}
