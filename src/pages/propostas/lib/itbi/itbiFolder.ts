/** Pasta do ITBI: documentos que o escritório junta e manda para a prefeitura. */

export type ItbiFolderFinding = { level: 'ok' | 'warn'; text: string }
type Stamp = { by: string; at: string }

export type ItbiFolderItem = {
  key: string
  label: string
  required: boolean
  signed?: boolean
  hint?: string
  documents: string[]
  checked: Stamp | null
  skipped: Stamp | null
  findings: ItbiFolderFinding[]
}

export type ItbiFolderDocument = { id: string; name: string; contentType: string; item: string | null; read: boolean }

export type ItbiFolder = {
  city: string
  knownCity: boolean
  link: string
  notes: string
  espelho: string | null
  items: ItbiFolderItem[]
  documents: ItbiFolderDocument[]
  unread: number
}

export type ItbiItemStatus = 'checked' | 'skipped' | 'review' | 'missing' | 'optional'

export function itemStatus(item: ItbiFolderItem): ItbiItemStatus {
  if (item.skipped) return 'skipped'
  if (item.checked) return 'checked'
  if (item.documents.length) return 'review'
  return item.required ? 'missing' : 'optional'
}

/** Obrigatórios que ainda seguram o arquivo único. */
export function pendingItems(folder: ItbiFolder): ItbiFolderItem[] {
  return folder.items.filter((item) => item.required && !['checked', 'skipped'].includes(itemStatus(item)))
}

export type ItbiFolderFile = { id: string; label: string; name: string }

const safe = (text: string) => text.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Só o que foi conferido, na ordem da prefeitura, com nome numerado. */
export function checkedFiles(folder: ItbiFolder): ItbiFolderFile[] {
  const byId = new Map(folder.documents.map((document) => [document.id, document]))
  let position = 0
  return folder.items
    .filter((item) => itemStatus(item) === 'checked')
    .flatMap((item) =>
      item.documents.flatMap((id, index) => {
        const document = byId.get(id)
        if (!document) return []
        position += 1
        const extension = document.name.match(/\.[a-z0-9]{2,5}$/i)?.[0].toLowerCase() ?? (document.contentType === 'application/pdf' ? '.pdf' : '')
        const part = item.documents.length > 1 ? ` ${index + 1}` : ''
        return [{ id, label: item.label, name: `${String(position).padStart(2, '0')} - ${safe(item.label)}${part}${extension}` }]
      }),
    )
}

/** Onde o anexo novo entra na proposta, conforme o item. */
export function uploadScope(key: string): 'proposal' | 'seller' | 'property' {
  if (key.startsWith('vendedor')) return 'seller'
  return ['matricula', 'laudo', 'iptu', 'cnd'].includes(key) ? 'property' : 'proposal'
}

const api = (path = '') => new URL((import.meta.env.VITE_FORM_SUBMISSION_API_URL ?? '').replace(/\/form-submissions\/?$/, `/itbi-folder${path}`))
const headers = () => ({ Authorization: `Bearer ${import.meta.env.VITE_FORM_SUBMISSION_API_KEY}`, 'Content-Type': 'application/json' })

async function folderOf(response: Response): Promise<ItbiFolder> {
  const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; folder?: ItbiFolder } | null
  if (response.ok && data?.folder) return data.folder
  throw new Error(response.status === 404 ? 'O servidor ainda não tem a pasta do ITBI. Tente depois da atualização.' : (data?.error ?? 'Não foi possível abrir a pasta do ITBI.'))
}

export async function fetchItbiFolder(proposalId: string, userId: string): Promise<ItbiFolder> {
  const url = api()
  url.searchParams.set('proposalId', proposalId)
  url.searchParams.set('userId', userId)
  return folderOf(await fetch(url, { headers: headers() }))
}

const post = async (path: string, body: object) => folderOf(await fetch(api(path), { method: 'POST', headers: headers(), body: JSON.stringify(body) }))

type Who = { proposalId: string; userId: string }

export const readItbiFolder = (who: Who) => post('/read', who)
export const changeItbiItem = (who: Who, key: string, change: { documents?: string[]; checked?: boolean; skipped?: boolean }) =>
  post('/item', { ...who, key, ...change })
export const saveItbiCity = (who: Who, value: { link: string; notes: string }) => post('/city', { ...who, ...value })
