import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../components/ui/Icon'
import { useAuth } from '../../contexts/auth-context'
import {
  PROPERTY_TYPES,
  STATUS_LABEL,
  UFS,
  addPropertyPhoto,
  deleteProperty,
  emptyForm,
  fetchPhotoUrl,
  formatPrice,
  listProperties,
  lookupCep,
  photoAction,
  saveProperty,
  toForm,
  type MarketingProperty,
  type PropertyForm,
  type PropertyStatus,
} from './marketingApi'

const STATUS_STYLE: Record<PropertyStatus, string> = {
  rascunho: 'bg-surface-container-high text-on-surface-variant',
  ativo: 'bg-emerald-500/15 text-emerald-700',
  pausado: 'bg-amber-500/15 text-amber-700',
  vendido: 'bg-primary-container text-on-primary-container',
  alugado: 'bg-primary-container text-on-primary-container',
}

const COMMON_FEATURES = [
  'Piscina',
  'Churrasqueira',
  'Varanda',
  'Área de serviço',
  'Quintal',
  'Portaria 24h',
  'Elevador',
  'Academia',
  'Salão de festas',
  'Playground',
  'Armários planejados',
  'Mobiliado',
  'Aceita financiamento',
  'Minha Casa Minha Vida',
]

const LABEL = 'text-label-md font-semibold text-on-surface-variant'

/** Marketing → Imóveis: cadastro dos imóveis que vão para anúncios e portais. */
export default function MarketingPage() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [items, setItems] = useState<MarketingProperty[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    document.title = 'Marketing | Effectus'
  }, [])

  const load = useCallback(async () => {
    if (!userId) return

    try {
      setItems(await listProperties(userId))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar os imóveis.')
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  const selected = useMemo(() => items.find((item) => item.id === selectedId) ?? null, [items, selectedId])
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return term
      ? items.filter((item) =>
          [item.title, item.city, item.neighborhood, item.propertyType].some((value) =>
            (value ?? '').toLowerCase().includes(term),
          ),
        )
      : items
  }, [items, search])

  const upsert = (item: MarketingProperty) => {
    setItems((current) =>
      current.some((existing) => existing.id === item.id)
        ? current.map((existing) => (existing.id === item.id ? item : existing))
        : [item, ...current],
    )
    setSelectedId(item.id)
    setIsCreating(false)
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-headline-md font-bold text-on-surface">Marketing · Imóveis</h3>
          <p className="text-body-md text-on-surface-variant">
            Cadastre os imóveis com fotos e dados. Eles serão usados nos anúncios (Facebook, Instagram, Google,
            TikTok) e nos portais imobiliários.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedId(null)
            setIsCreating(true)
          }}
          className="flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-label-md font-semibold text-on-primary transition-all hover:bg-surface-tint"
        >
          <Icon name="add_home" size={18} />
          Novo imóvel
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="flex flex-col gap-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por título, cidade, bairro ou tipo"
            className="proposal-input"
          />
          {isLoading ? (
            <p className="text-body-md text-on-surface-variant">Carregando...</p>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-outline-variant p-6 text-center text-body-md text-on-surface-variant">
              {items.length === 0 ? 'Nenhum imóvel cadastrado ainda. Clique em “Novo imóvel”.' : 'Nenhum imóvel encontrado.'}
            </div>
          ) : (
            filtered.map((item) => (
              <PropertyCard
                key={item.id}
                item={item}
                userId={userId}
                active={item.id === selectedId}
                onSelect={() => {
                  setSelectedId(item.id)
                  setIsCreating(false)
                }}
              />
            ))
          )}
        </section>

        <section>
          {isCreating || selected ? (
            <PropertyEditor
              key={selected?.id ?? 'novo'}
              userId={userId}
              item={selected}
              onSaved={upsert}
              onDeleted={(id) => {
                setItems((current) => current.filter((item) => item.id !== id))
                setSelectedId(null)
              }}
              onCancel={() => setIsCreating(false)}
            />
          ) : (
            <div className="flex h-full min-h-48 items-center justify-center rounded-lg border border-dashed border-outline-variant p-8 text-center text-body-md text-on-surface-variant">
              Escolha um imóvel para editar ou clique em “Novo imóvel”.
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function usePhotoUrl(userId: string | null, propertyId: string, photoId: string | undefined) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!userId || !photoId) {
      setUrl(null)
      return
    }

    let active = true
    let created: string | null = null
    fetchPhotoUrl(userId, propertyId, photoId)
      .then((value) => {
        created = value
        if (active) setUrl(value)
        else URL.revokeObjectURL(value)
      })
      .catch(() => active && setUrl(null))
    return () => {
      active = false
      if (created) URL.revokeObjectURL(created)
    }
  }, [userId, propertyId, photoId])

  return url
}

function PropertyCard({
  item,
  userId,
  active,
  onSelect,
}: {
  item: MarketingProperty
  userId: string | null
  active: boolean
  onSelect: () => void
}) {
  const cover = usePhotoUrl(userId, item.id, item.photos[0]?.id)
  const place = [item.neighborhood, item.city && item.uf ? `${item.city}/${item.uf}` : item.city].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex gap-3 rounded-lg border p-3 text-left transition-all ${
        active
          ? 'border-primary bg-primary-container/30'
          : 'border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container'
      }`}
    >
      <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-container-high">
        {cover ? (
          <img src={cover} alt="" className="h-full w-full object-cover" />
        ) : (
          <Icon name="home" size={28} className="text-on-surface-variant" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <span className="truncate text-body-md font-semibold text-on-surface">{item.title}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[item.status]}`}>
            {STATUS_LABEL[item.status]}
          </span>
        </div>
        <span className="text-body-sm text-on-surface-variant">
          {item.propertyType} · {item.purpose === 'venda' ? 'Venda' : 'Aluguel'} · {formatPrice(item.price)}
        </span>
        {place ? <span className="truncate text-body-sm text-on-surface-variant">{place}</span> : null}
        <span className="text-body-sm text-on-surface-variant">
          {item.photos.length} {item.photos.length === 1 ? 'foto' : 'fotos'}
        </span>
      </div>
    </button>
  )
}

function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  )
}

function PropertyEditor({
  userId,
  item,
  onSaved,
  onDeleted,
  onCancel,
}: {
  userId: string | null
  item: MarketingProperty | null
  onSaved: (item: MarketingProperty) => void
  onDeleted: (id: string) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState<PropertyForm>(() => (item ? toForm(item) : emptyForm()))
  const [isSaving, setIsSaving] = useState(false)
  const [customFeature, setCustomFeature] = useState('')
  const set = <K extends keyof PropertyForm>(key: K, value: PropertyForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const input = (key: keyof PropertyForm, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input
      value={form[key] as string}
      onChange={(event) => set(key, event.target.value as never)}
      className="proposal-input"
      {...props}
    />
  )

  const toggleFeature = (feature: string) =>
    set(
      'features',
      form.features.includes(feature) ? form.features.filter((value) => value !== feature) : [...form.features, feature],
    )

  const fillFromCep = async () => {
    try {
      const data = await lookupCep(form.cep)
      if (!data) return
      setForm((current) => ({
        ...current,
        address: current.address || data.logradouro || '',
        neighborhood: current.neighborhood || data.bairro || '',
        city: data.localidade || current.city,
        uf: data.uf || current.uf,
      }))
    } catch {
      // CEP é só ajuda para preencher.
    }
  }

  const save = async () => {
    if (!userId) return

    if (!form.title.trim()) {
      toast.error('Informe o título do imóvel.')
      return
    }

    try {
      setIsSaving(true)
      const saved = await saveProperty(userId, form, item?.id)
      onSaved(saved)
      toast.success(item ? 'Imóvel atualizado.' : 'Imóvel cadastrado. Agora adicione as fotos.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o imóvel.')
    } finally {
      setIsSaving(false)
    }
  }

  const remove = async () => {
    if (!userId || !item) return
    if (!window.confirm(`Excluir o imóvel "${item.title}"? Esta ação não pode ser desfeita.`)) return

    try {
      await deleteProperty(userId, item.id)
      onDeleted(item.id)
      toast.success('Imóvel excluído.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível excluir o imóvel.')
    }
  }

  return (
    <div className="flex flex-col gap-6 rounded-lg border border-outline-variant/60 bg-surface-container-lowest p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-body-lg font-bold text-on-surface">{item ? 'Editar imóvel' : 'Novo imóvel'}</h4>
        {item ? (
          <span className="text-body-sm text-on-surface-variant">
            Cadastrado por {item.createdByName ?? '—'} em {new Date(item.createdAt).toLocaleDateString('pt-BR')}
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Título do anúncio" className="sm:col-span-2">
          {input('title', { placeholder: 'Ex.: Casa 3 quartos com quintal no Eusébio', maxLength: 120 })}
        </Field>
        <Field label="Tipo">
          <select value={form.propertyType} onChange={(event) => set('propertyType', event.target.value)} className="proposal-input">
            {PROPERTY_TYPES.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </Field>
        <Field label="Finalidade">
          <select
            value={form.purpose}
            onChange={(event) => set('purpose', event.target.value as PropertyForm['purpose'])}
            className="proposal-input"
          >
            <option value="venda">Venda</option>
            <option value="aluguel">Aluguel</option>
          </select>
        </Field>
        <Field label="Situação">
          <select
            value={form.status}
            onChange={(event) => set('status', event.target.value as PropertyStatus)}
            className="proposal-input"
          >
            {(Object.keys(STATUS_LABEL) as PropertyStatus[]).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="CRECI do anúncio">{input('creci', { placeholder: 'Ex.: CRECI-CE 12345' })}</Field>
      </div>

      <div>
        <h5 className="mb-3 text-body-md font-bold text-on-surface">Valores</h5>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={form.purpose === 'aluguel' ? 'Aluguel (R$/mês)' : 'Preço (R$)'}>
            {input('price', { inputMode: 'decimal', placeholder: '350.000,00' })}
          </Field>
          <Field label="Condomínio (R$/mês)">{input('condoFee', { inputMode: 'decimal' })}</Field>
          <Field label="IPTU (R$/ano)">{input('iptu', { inputMode: 'decimal' })}</Field>
        </div>
      </div>

      <div>
        <h5 className="mb-3 text-body-md font-bold text-on-surface">Endereço</h5>
        <div className="grid gap-4 sm:grid-cols-6">
          <Field label="CEP" className="sm:col-span-2">
            {input('cep', { inputMode: 'numeric', placeholder: '00000-000', onBlur: () => void fillFromCep() })}
          </Field>
          <Field label="Logradouro" className="sm:col-span-4">
            {input('address')}
          </Field>
          <Field label="Número" className="sm:col-span-2">
            {input('addressNumber')}
          </Field>
          <Field label="Complemento" className="sm:col-span-4">
            {input('complement')}
          </Field>
          <Field label="Bairro" className="sm:col-span-2">
            {input('neighborhood')}
          </Field>
          <Field label="Cidade" className="sm:col-span-3">
            {input('city')}
          </Field>
          <Field label="UF">
            <select value={form.uf} onChange={(event) => set('uf', event.target.value)} className="proposal-input">
              <option value="">—</option>
              {UFS.map((uf) => (
                <option key={uf}>{uf}</option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <div>
        <h5 className="mb-3 text-body-md font-bold text-on-surface">Características</h5>
        <div className="grid gap-4 sm:grid-cols-5">
          <Field label="Quartos">{input('bedrooms', { inputMode: 'numeric' })}</Field>
          <Field label="Suítes">{input('suites', { inputMode: 'numeric' })}</Field>
          <Field label="Banheiros">{input('bathrooms', { inputMode: 'numeric' })}</Field>
          <Field label="Vagas">{input('parkingSpaces', { inputMode: 'numeric' })}</Field>
          <Field label="Área (m²)">{input('areaM2', { inputMode: 'decimal' })}</Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[...COMMON_FEATURES, ...form.features.filter((value) => !COMMON_FEATURES.includes(value))].map((feature) => {
            const on = form.features.includes(feature)
            return (
              <button
                key={feature}
                type="button"
                onClick={() => toggleFeature(feature)}
                className={`rounded-full border px-3 py-1 text-body-sm transition-all ${
                  on
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {feature}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={customFeature}
            onChange={(event) => setCustomFeature(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && customFeature.trim()) {
                event.preventDefault()
                if (!form.features.includes(customFeature.trim())) toggleFeature(customFeature.trim())
                setCustomFeature('')
              }
            }}
            placeholder="Outro item (Enter para adicionar)"
            className="proposal-input"
          />
        </div>
      </div>

      <Field label="Descrição do anúncio">
        <textarea
          value={form.description}
          onChange={(event) => set('description', event.target.value)}
          rows={6}
          maxLength={5000}
          placeholder="Conte os destaques do imóvel, a localização e as condições."
          className="proposal-input resize-y"
        />
      </Field>

      {item ? (
        <PhotoManager userId={userId} item={item} onChange={onSaved} />
      ) : (
        <p className="rounded-lg bg-surface-container p-3 text-body-sm text-on-surface-variant">
          As fotos podem ser adicionadas depois de salvar o imóvel.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-4">
        {item ? (
          <button
            type="button"
            onClick={() => void remove()}
            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-label-md font-semibold text-red-600 hover:bg-red-500/10"
          >
            <Icon name="delete" size={18} />
            Excluir imóvel
          </button>
        ) : (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-2 text-label-md font-semibold text-on-surface-variant hover:bg-surface-container"
          >
            Cancelar
          </button>
        )}
        <button
          type="button"
          onClick={() => void save()}
          disabled={isSaving}
          className="flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-label-md font-semibold text-on-primary transition-all hover:bg-surface-tint disabled:opacity-50"
        >
          <Icon name="save" size={18} />
          {isSaving ? 'Salvando...' : item ? 'Salvar alterações' : 'Cadastrar imóvel'}
        </button>
      </div>
    </div>
  )
}

function PhotoManager({
  userId,
  item,
  onChange,
}: {
  userId: string | null
  item: MarketingProperty
  onChange: (item: MarketingProperty) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)

  const upload = async (files: FileList | null) => {
    if (!userId || !files?.length) return
    let latest = item

    for (const file of Array.from(files)) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        toast.error(`${file.name}: use JPG, PNG ou WEBP.`)
        continue
      }

      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name}: a foto passa de 10 MB.`)
        continue
      }

      try {
        setUploading((count) => count + 1)
        latest = await addPropertyPhoto(userId, item.id, file)
        onChange(latest)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : `Não foi possível enviar ${file.name}.`)
      } finally {
        setUploading((count) => count - 1)
      }
    }

    if (fileInput.current) fileInput.current.value = ''
  }

  const act = async (photoId: string, action: 'delete' | 'cover') => {
    if (!userId) return
    if (action === 'delete' && !window.confirm('Tirar esta foto do imóvel?')) return

    try {
      onChange(await photoAction(userId, item.id, photoId, action))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível alterar a foto.')
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-body-md font-bold text-on-surface">
          Fotos <span className="font-normal text-on-surface-variant">({item.photos.length}/30 · a primeira é a capa)</span>
        </h5>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={uploading > 0 || item.photos.length >= 30}
          className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2 text-label-md font-semibold text-primary hover:bg-surface-container disabled:opacity-50"
        >
          <Icon name="add_photo_alternate" size={18} />
          {uploading > 0 ? 'Enviando...' : 'Adicionar fotos'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(event) => void upload(event.target.files)}
        />
      </div>
      {item.photos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-outline-variant p-4 text-center text-body-sm text-on-surface-variant">
          Nenhuma foto ainda.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {item.photos.map((photo, index) => (
            <PhotoTile
              key={photo.id}
              userId={userId}
              propertyId={item.id}
              photoId={photo.id}
              isCover={index === 0}
              onCover={() => void act(photo.id, 'cover')}
              onDelete={() => void act(photo.id, 'delete')}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function PhotoTile({
  userId,
  propertyId,
  photoId,
  isCover,
  onCover,
  onDelete,
}: {
  userId: string | null
  propertyId: string
  photoId: string
  isCover: boolean
  onCover: () => void
  onDelete: () => void
}) {
  const url = usePhotoUrl(userId, propertyId, photoId)

  return (
    <div className="group relative aspect-[4/3] overflow-hidden rounded-md bg-surface-container-high">
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      {isCover ? (
        <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-on-primary">
          Capa
        </span>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        {!isCover ? (
          <button
            type="button"
            onClick={onCover}
            title="Usar como capa"
            className="rounded-md bg-white/90 p-1 text-on-surface hover:bg-white"
          >
            <Icon name="star" size={16} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDelete}
          title="Tirar foto"
          className="rounded-md bg-white/90 p-1 text-red-600 hover:bg-white"
        >
          <Icon name="delete" size={16} />
        </button>
      </div>
    </div>
  )
}
