/**
 * Marketing → Imóveis (somente admin). Cadastro que alimenta os anúncios
 * (Meta, Google, TikTok) e os portais imobiliários. Contrato no README do
 * effectus-backend.
 */

const formSubmissionApiUrl = import.meta.env.VITE_FORM_SUBMISSION_API_URL
const formSubmissionApiKey = import.meta.env.VITE_FORM_SUBMISSION_API_KEY

export type PropertyPurpose = 'venda' | 'aluguel'
export type PropertyStatus = 'rascunho' | 'ativo' | 'pausado' | 'vendido' | 'alugado'

export type PropertyPhoto = {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
  uploadedAt: string
}

export type PropertyForm = {
  title: string
  purpose: PropertyPurpose
  propertyType: string
  status: PropertyStatus
  price: string
  condoFee: string
  iptu: string
  cep: string
  address: string
  addressNumber: string
  complement: string
  neighborhood: string
  city: string
  uf: string
  bedrooms: string
  suites: string
  bathrooms: string
  parkingSpaces: string
  areaM2: string
  description: string
  features: string[]
  creci: string
}

export type MarketingProperty = {
  id: string
  title: string
  purpose: PropertyPurpose
  propertyType: string
  status: PropertyStatus
  price: number | null
  condoFee: number | null
  iptu: number | null
  cep: string | null
  address: string | null
  addressNumber: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  uf: string | null
  bedrooms: number | null
  suites: number | null
  bathrooms: number | null
  parkingSpaces: number | null
  areaM2: number | null
  description: string | null
  features: string[]
  creci: string | null
  photos: PropertyPhoto[]
  createdByName: string | null
  createdAt: string
  updatedAt: string
}

export const PROPERTY_TYPES = [
  'Apartamento',
  'Casa',
  'Casa de condomínio',
  'Cobertura',
  'Kitnet/Studio',
  'Terreno/Lote',
  'Sala comercial',
  'Loja',
  'Galpão',
  'Chácara/Sítio',
]

export const STATUS_LABEL: Record<PropertyStatus, string> = {
  rascunho: 'Rascunho',
  ativo: 'Ativo',
  pausado: 'Pausado',
  vendido: 'Vendido',
  alugado: 'Alugado',
}

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]

function apiUrl(path: string) {
  if (!formSubmissionApiUrl) {
    throw new Error('URL de envio do formulário não configurada.')
  }

  return formSubmissionApiUrl.replace(/\/form-submissions\/?$/, path)
}

function headers(json = false): Record<string, string> {
  if (!formSubmissionApiKey) {
    throw new Error('Chave de API de envio do formulário não configurada.')
  }

  return {
    Authorization: `Bearer ${formSubmissionApiKey}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null

  if (!response.ok || !data || data.ok === false) {
    throw new Error(data?.error ?? 'Não foi possível falar com o servidor do marketing.')
  }

  return data
}

async function post<T>(path: string, body: Record<string, unknown>) {
  return parse<T>(
    await fetch(apiUrl(path), { method: 'POST', headers: headers(true), body: JSON.stringify(body) }),
  )
}

export async function listProperties(userId: string) {
  const url = new URL(apiUrl('/marketing/properties'))
  url.searchParams.set('userId', userId)
  const data = await parse<{ items: MarketingProperty[] }>(await fetch(url, { headers: headers() }))
  return data.items
}

export async function saveProperty(userId: string, form: PropertyForm, id?: string) {
  const data = await post<{ item: MarketingProperty }>(
    id ? `/marketing/properties/${id}` : '/marketing/properties',
    { userId, ...form },
  )
  return data.item
}

export async function deleteProperty(userId: string, id: string) {
  await post(`/marketing/properties/${id}/delete`, { userId })
}

export async function addPropertyPhoto(userId: string, id: string, file: File) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;base64,/, ''))
    reader.onerror = () => reject(new Error('Não foi possível ler a foto.'))
    reader.readAsDataURL(file)
  })
  const data = await post<{ item: MarketingProperty }>(`/marketing/properties/${id}/photos`, {
    userId,
    filename: file.name,
    contentType: file.type,
    base64,
  })
  return data.item
}

export async function photoAction(userId: string, id: string, photoId: string, action: 'delete' | 'cover') {
  const data = await post<{ item: MarketingProperty }>(`/marketing/properties/${id}/photos/${photoId}/${action}`, {
    userId,
  })
  return data.item
}

/** Baixa a foto e devolve um endereço local (blob:) para mostrar. */
export async function fetchPhotoUrl(userId: string, id: string, photoId: string) {
  const url = new URL(apiUrl(`/marketing/properties/${id}/photos/${photoId}`))
  url.searchParams.set('userId', userId)
  const response = await fetch(url, { headers: headers() })

  if (!response.ok) {
    throw new Error('Foto não encontrada.')
  }

  return URL.createObjectURL(await response.blob())
}

export function emptyForm(): PropertyForm {
  return {
    title: '',
    purpose: 'venda',
    propertyType: 'Casa',
    status: 'rascunho',
    price: '',
    condoFee: '',
    iptu: '',
    cep: '',
    address: '',
    addressNumber: '',
    complement: '',
    neighborhood: '',
    city: '',
    uf: 'CE',
    bedrooms: '',
    suites: '',
    bathrooms: '',
    parkingSpaces: '',
    areaM2: '',
    description: '',
    features: [],
    creci: '',
  }
}

const moneyText = (value: number | null) =>
  value === null ? '' : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numText = (value: number | null) => (value === null ? '' : String(value))

export function toForm(item: MarketingProperty): PropertyForm {
  return {
    title: item.title,
    purpose: item.purpose,
    propertyType: item.propertyType,
    status: item.status,
    price: moneyText(item.price),
    condoFee: moneyText(item.condoFee),
    iptu: moneyText(item.iptu),
    cep: item.cep ?? '',
    address: item.address ?? '',
    addressNumber: item.addressNumber ?? '',
    complement: item.complement ?? '',
    neighborhood: item.neighborhood ?? '',
    city: item.city ?? '',
    uf: item.uf ?? '',
    bedrooms: numText(item.bedrooms),
    suites: numText(item.suites),
    bathrooms: numText(item.bathrooms),
    parkingSpaces: numText(item.parkingSpaces),
    areaM2: numText(item.areaM2),
    description: item.description ?? '',
    features: item.features,
    creci: item.creci ?? '',
  }
}

export function formatPrice(value: number | null) {
  return value === null ? 'Sem valor' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Endereço pelo CEP (ViaCEP, serviço público). */
export async function lookupCep(cep: string) {
  const digits = cep.replace(/\D/g, '')

  if (digits.length !== 8) {
    return null
  }

  const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
  const data = (await response.json().catch(() => null)) as
    | { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string }
    | null

  return data && !data.erro ? data : null
}
