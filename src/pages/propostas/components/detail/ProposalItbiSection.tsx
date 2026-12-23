import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Icon } from '../../../../components/ui/Icon'
import { useAuth } from '../../../../contexts/auth-context'
import { fetchItbiSource } from '../../lib/caixaRegistrationApi'
import { templatesFor, todayBr } from '../../lib/itbi/itbiTemplates'
import { computeOficioItbi, formatBrMoney, needsOficioSfh } from '../../lib/itbi/oficioSfh'
import { needsDeclaracaoCaixa } from '../../lib/itbi/declaracaoItbiCaixa'
import {
  EMPTY_PARTY,
  type ItbiForm,
  type ItbiParty,
  type ItbiProperty,
  type ItbiSource,
  type ItbiValues,
} from '../../lib/itbi/itbiTypes'

type Field<T> = { key: keyof T; label: string; wide?: boolean }

const PARTY_FIELDS: Field<ItbiParty>[] = [
  { key: 'nome', label: 'Nome / Razão social', wide: true },
  { key: 'cpfCnpj', label: 'CPF / CNPJ' },
  { key: 'estadoCivil', label: 'Estado civil' },
  { key: 'documentoTipo', label: 'Documento (RG, CNH…)' },
  { key: 'documentoNumero', label: 'Número do documento' },
  { key: 'documentoOrgao', label: 'Órgão expedidor' },
  { key: 'documentoUf', label: 'UF do documento' },
  { key: 'documentoData', label: 'Data de emissão' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'email', label: 'E-mail', wide: true },
  { key: 'logradouro', label: 'Logradouro', wide: true },
  { key: 'numero', label: 'Número' },
  { key: 'complemento', label: 'Complemento' },
  { key: 'bairro', label: 'Bairro' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'uf', label: 'UF' },
  { key: 'cep', label: 'CEP' },
]

const PROPERTY_FIELDS: Field<ItbiProperty>[] = [
  { key: 'logradouro', label: 'Logradouro', wide: true },
  { key: 'numero', label: 'Número' },
  { key: 'complemento', label: 'Complemento' },
  { key: 'bairro', label: 'Bairro' },
  { key: 'cidade', label: 'Município' },
  { key: 'uf', label: 'UF' },
  { key: 'cep', label: 'CEP' },
  { key: 'condominio', label: 'Condomínio / loteamento' },
  { key: 'quadra', label: 'Quadra' },
  { key: 'lote', label: 'Lote' },
  { key: 'inscricaoIptu', label: 'Inscrição do IPTU' },
  { key: 'matricula', label: 'Matrícula' },
  { key: 'tipo', label: 'Tipo (casa, apartamento…)' },
  { key: 'areaTerreno', label: 'Área do terreno (m²)' },
  { key: 'areaPrivativa', label: 'Área privativa (m²)' },
  { key: 'areaComum', label: 'Área comum (m²)' },
  { key: 'areaTotal', label: 'Área total (m²)' },
  { key: 'fracaoIdeal', label: 'Fração ideal' },
]

const VALUE_FIELDS: Field<ItbiValues>[] = [
  { key: 'compraVenda', label: 'Valor total declarado (compra e venda)' },
  { key: 'financiado', label: 'Valor financiado (SFH)' },
  { key: 'naoFinanciado', label: 'Valor não financiado' },
  { key: 'avaliacao', label: 'Valor de avaliação (engenharia)' },
  { key: 'orgaoFinanciador', label: 'Órgão financiador' },
]

const inputClass =
  'w-full rounded-lg border border-outline-variant bg-surface px-3 py-2 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20'

function TextInput({ label, value, onChange, wide }: { label: string; value: string; onChange: (value: string) => void; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-label-sm font-semibold text-on-surface-variant">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} />
    </label>
  )
}

function FieldGrid<T extends Record<string, unknown>>({
  fields,
  value,
  onChange,
}: {
  fields: Field<T>[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      {fields.map((field) => (
        <TextInput
          key={String(field.key)}
          label={field.label}
          wide={field.wide}
          value={String(value[field.key] ?? '')}
          onChange={(text) => onChange({ ...value, [field.key]: text })}
        />
      ))}
    </div>
  )
}

function PartyList({
  title,
  parties,
  onChange,
}: {
  title: string
  parties: ItbiParty[]
  onChange: (next: ItbiParty[]) => void
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-title-md font-semibold text-on-surface">{title}</h4>
        <button
          type="button"
          onClick={() => onChange([...parties, { ...EMPTY_PARTY }])}
          className="inline-flex items-center gap-1 rounded-lg border border-outline px-3 py-1.5 text-label-md font-semibold text-primary hover:bg-surface-container"
        >
          <Icon name="add" size={16} />
          Adicionar
        </button>
      </div>
      {parties.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">Ninguém informado.</p>
      ) : null}
      {parties.map((party, index) => (
        <div key={index} className="rounded-xl border border-outline-variant p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-label-md font-semibold text-on-surface">{index + 1}º</span>
            <button
              type="button"
              onClick={() => onChange(parties.filter((_, position) => position !== index))}
              className="inline-flex items-center gap-1 text-label-md font-semibold text-error hover:underline"
            >
              <Icon name="delete" size={16} />
              Remover
            </button>
          </div>
          <FieldGrid
            fields={PARTY_FIELDS}
            value={party}
            onChange={(next) => onChange(parties.map((item, position) => (position === index ? next : item)))}
          />
        </div>
      ))}
    </section>
  )
}

function safeFileName(text: string) {
  return text.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Requerimento de ITBI (aba Cadastro CAIXA, só admin): lê o espelho da
 * proposta e o Cadastro CAIXA, deixa conferir tudo e gera o PDF no modelo da
 * prefeitura do imóvel.
 */
export function ProposalItbiSection({ proposalId, clientName }: { proposalId: string; clientName: string }) {
  const { user } = useAuth()
  const userId = user?.id
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [source, setSource] = useState<ItbiSource | null>(null)
  const [form, setForm] = useState<ItbiForm | null>(null)
  const [templateId, setTemplateId] = useState('')
  const [isGeneratingOficio, setIsGeneratingOficio] = useState(false)
  const [isGeneratingDeclaracao, setIsGeneratingDeclaracao] = useState(false)

  const templates = useMemo(() => (form ? templatesFor(form) : null), [form])
  const template = templates?.all.find((item) => item.id === templateId) ?? null
  // Pacajus pede também o ofício (declaração SFH) que a agência assina pelo gov.br.
  const showOficio = Boolean(form && (needsOficioSfh(form) || templateId === 'pacajus'))
  const oficioItbi = form && showOficio ? computeOficioItbi(form) : null
  // Itaitinga, Eusébio, Maracanaú e Caucaia: declaração de ITBI da CAIXA (SFH) que a agência assina.
  const showDeclaracao = Boolean(form && (needsDeclaracaoCaixa(form) || ['itaitinga', 'eusebio', 'maracanau', 'caucaia'].includes(templateId)))

  const open = async () => {
    if (!userId) return

    setIsOpen(true)
    setIsLoading(true)

    try {
      const loaded = await fetchItbiSource(proposalId, userId)
      const next: ItbiForm = {
        ...loaded.data,
        // Backend antigo pode não mandar a avaliação.
        valores: { ...loaded.data.valores, avaliacao: loaded.data.valores.avaliacao ?? '' },
        dataRequerimento: todayBr(),
        percentualTransmitido: '100%',
      }
      setSource(loaded)
      setForm(next)
      setTemplateId(templatesFor(next).suggested?.id ?? '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível ler os dados do ITBI.')
      setIsOpen(false)
    } finally {
      setIsLoading(false)
    }
  }

  const generate = async () => {
    if (!form || !template) return

    setIsGenerating(true)

    try {
      const response = await fetch(template.file)

      if (!response.ok) {
        throw new Error('Modelo da prefeitura não encontrado.')
      }

      // pdf-lib só é baixado quando alguém gera um requerimento.
      const { fillItbiPdf } = await import('../../lib/itbi/fillItbiPdf')
      const { bytes, missingFields } = await fillItbiPdf(await response.arrayBuffer(), template, form)

      if (missingFields.length) {
        console.warn('ITBI: campos do modelo não encontrados', template.id, missingFields)
      }

      download(bytes, `ITBI ${form.imovel.cidade || template.id} - ${form.adquirentes[0]?.nome || clientName}.pdf`)
      toast.success('Requerimento de ITBI gerado. Confira antes de imprimir e assinar.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar o PDF.')
    } finally {
      setIsGenerating(false)
    }
  }

  const download = (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = safeFileName(filename)
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const generateOficio = async () => {
    if (!form) return
    setIsGeneratingOficio(true)
    try {
      // pdf-lib só é baixado quando alguém gera o ofício.
      const { buildOficioSfhPdf } = await import('../../lib/itbi/oficioSfh')
      const bytes = await buildOficioSfhPdf(form)
      download(bytes, `Oficio ITBI Pacajus - ${form.adquirentes[0]?.nome || clientName}.pdf`)
      toast.success('Ofício gerado. Confira e envie para a agência assinar pelo gov.br.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar o ofício.')
    } finally {
      setIsGeneratingOficio(false)
    }
  }

  const generateDeclaracao = async () => {
    if (!form) return
    setIsGeneratingDeclaracao(true)
    try {
      // pdf-lib só é baixado quando alguém gera a declaração.
      const { buildDeclaracaoCaixaPdf } = await import('../../lib/itbi/declaracaoItbiCaixa')
      const bytes = await buildDeclaracaoCaixaPdf(form)
      download(bytes, `Declaracao ITBI CAIXA - ${form.adquirentes[0]?.nome || clientName}.pdf`)
      toast.success('Declaração gerada. Confira e envie para a agência assinar.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar a declaração.')
    } finally {
      setIsGeneratingDeclaracao(false)
    }
  }

  const update = (patch: Partial<ItbiForm>) => setForm((current) => (current ? { ...current, ...patch } : current))

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="request_quote" size={22} />
          <h3 className="text-headline-md font-semibold text-on-surface">Requerimento de ITBI</h3>
        </div>
        <button
          type="button"
          disabled={!userId || isLoading}
          onClick={() => void open()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="description" size={18} />
          {isLoading ? 'Lendo o espelho…' : 'Preparar requerimento'}
        </button>
      </div>
      <p className="mt-2 text-body-md text-on-surface-variant">
        Preenche o formulário de ITBI da prefeitura do imóvel com o espelho da proposta anexado (PDF do SIOPI com
        "espelho" no nome) e os dados do Cadastro CAIXA. Você confere e ajusta tudo antes de gerar o PDF.
      </p>

      {isOpen && form && templates
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/55 p-4 backdrop-blur-[2px]">
              <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_20px_40px_rgba(0,0,0,0.18)]">
                <div className="flex items-start justify-between gap-4 border-b border-outline-variant p-6">
                  <div>
                    <h3 className="text-headline-md font-semibold text-on-surface">Conferir requerimento de ITBI</h3>
                    <p className="mt-1 text-body-md text-on-surface-variant">
                      {source?.espelho
                        ? `Dados lidos de "${source.espelho.filename}" e do Cadastro CAIXA.`
                        : 'Sem espelho legível: preencha o que faltar.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="rounded-full p-1 text-on-surface-variant hover:bg-surface-container"
                    aria-label="Fechar"
                  >
                    <Icon name="close" size={22} />
                  </button>
                </div>

                <div className="flex-1 space-y-8 overflow-y-auto p-6">
                  {source?.warnings.length ? (
                    <ul className="space-y-1 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
                      {source.warnings.map((warning) => (
                        <li key={warning} className="flex items-start gap-2">
                          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-amber-500" />
                          <span>{warning}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <section className="space-y-3">
                    <h4 className="text-title-md font-semibold text-on-surface">Modelo da prefeitura</h4>
                    <select
                      value={templateId}
                      onChange={(event) => setTemplateId(event.target.value)}
                      className={inputClass}
                    >
                      <option value="">Escolha o modelo…</option>
                      {templates.all.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                          {item.id === templates.suggested?.id ? ' (município do imóvel)' : ''}
                        </option>
                      ))}
                    </select>
                    {!templates.suggested ? (
                      <p className="text-body-sm text-on-surface-variant">
                        Ainda não há modelo para {form.imovel.cidade || 'o município do imóvel'}. Escolha um modelo ou envie
                        o requerimento dessa prefeitura para cadastrarmos.
                      </p>
                    ) : null}
                    {form.pmcmv && templates.all.some((item) => item.id === 'fortaleza-isencao-pmcmv') ? (
                      <p className="text-body-sm text-on-surface-variant">
                        Imóvel do Minha Casa Minha Vida em Fortaleza: há também o requerimento de isenção (PMCMV).
                      </p>
                    ) : null}
                  </section>

                  <section className="space-y-3">
                    <h4 className="text-title-md font-semibold text-on-surface">Transação</h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <TextInput
                        label="Natureza da transação"
                        wide
                        value={form.naturezaTransacao}
                        onChange={(value) => update({ naturezaTransacao: value })}
                      />
                      <TextInput
                        label="% transmitido"
                        value={form.percentualTransmitido}
                        onChange={(value) => update({ percentualTransmitido: value })}
                      />
                      <TextInput
                        label="Data do requerimento (DD/MM/AAAA)"
                        value={form.dataRequerimento}
                        onChange={(value) => update({ dataRequerimento: value })}
                      />
                    </div>
                  </section>

                  <PartyList
                    title="Adquirentes (compradores)"
                    parties={form.adquirentes}
                    onChange={(adquirentes) => update({ adquirentes })}
                  />
                  <PartyList
                    title="Transmitentes (vendedores)"
                    parties={form.transmitentes}
                    onChange={(transmitentes) => update({ transmitentes })}
                  />

                  <section className="space-y-3">
                    <h4 className="text-title-md font-semibold text-on-surface">Imóvel</h4>
                    <FieldGrid fields={PROPERTY_FIELDS} value={form.imovel} onChange={(imovel) => update({ imovel })} />
                  </section>

                  <section className="space-y-3">
                    <h4 className="text-title-md font-semibold text-on-surface">Valores (R$)</h4>
                    <FieldGrid fields={VALUE_FIELDS} value={form.valores} onChange={(valores) => update({ valores })} />
                    <p className="text-body-sm text-on-surface-variant">
                      Campos de corretagem/imobiliária ficam em branco no requerimento.
                    </p>
                  </section>

                  {showOficio ? (
                    <section className="space-y-3 rounded-xl border border-outline-variant p-4">
                      <h4 className="text-headline-md font-semibold text-on-surface">Ofício de Pacajus (declaração SFH)</h4>
                      <p className="text-body-sm text-on-surface-variant">
                        Vai junto com o requerimento; a agência assina pelo gov.br. Usa os mesmos dados acima, inclusive o valor de avaliação (lido da Avaliação de Engenharia do espelho).
                      </p>
                      {oficioItbi ? (
                        <p className="text-body-md text-on-surface">
                          ITBI: {formatBrMoney(oficioItbi.itbiFinanciado)} (0,5% de {formatBrMoney(oficioItbi.financiado)} financiado) +{' '}
                          {formatBrMoney(oficioItbi.itbiNaoFinanciado)} (2% de {formatBrMoney(oficioItbi.naoFinanciado)} não financiado) ={' '}
                          <strong>{formatBrMoney(oficioItbi.total)}</strong>
                        </p>
                      ) : (
                        <p className="text-body-sm text-error">Informe o valor de compra e venda para calcular o ITBI.</p>
                      )}
                    </section>
                  ) : null}

                  {showDeclaracao ? (
                    <section className="space-y-3 rounded-xl border border-outline-variant p-4">
                      <h4 className="text-headline-md font-semibold text-on-surface">Declaração de ITBI da CAIXA (SFH)</h4>
                      <p className="text-body-sm text-on-surface-variant">
                        Vai junto com o requerimento em Itaitinga, Eusébio, Maracanaú e Caucaia; a agência assina. Usa os mesmos dados acima: compradores, vendedores, endereço do imóvel, avaliação, venda, financiamento e não financiado.
                      </p>
                      {!form.valores.avaliacao.trim() ? (
                        <p className="text-body-sm text-error">Informe o valor de avaliação (Avaliação de Engenharia do espelho).</p>
                      ) : null}
                    </section>
                  ) : null}
                </div>

                <div className="flex flex-wrap justify-end gap-3 border-t border-outline-variant p-6">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary hover:bg-surface-container-low"
                  >
                    Fechar
                  </button>
                  {showOficio ? (
                    <button
                      type="button"
                      disabled={isGeneratingOficio}
                      onClick={() => void generateOficio()}
                      className="inline-flex items-center gap-2 rounded-lg border border-primary px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Icon name="draft" size={18} />
                      {isGeneratingOficio ? 'Gerando…' : 'Gerar ofício (SFH)'}
                    </button>
                  ) : null}
                  {showDeclaracao ? (
                    <button
                      type="button"
                      disabled={isGeneratingDeclaracao}
                      onClick={() => void generateDeclaracao()}
                      className="inline-flex items-center gap-2 rounded-lg border border-primary px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Icon name="draft" size={18} />
                      {isGeneratingDeclaracao ? 'Gerando…' : 'Gerar declaração (CAIXA)'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={!template || isGenerating}
                    onClick={() => void generate()}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Icon name="download" size={18} />
                    {isGenerating ? 'Gerando…' : 'Gerar PDF'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
