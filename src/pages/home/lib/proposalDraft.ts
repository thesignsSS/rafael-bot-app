import { isTouchDevice } from '../../../lib/device'
import { clearDeviceFiles, DEVICE_FILES_MAX_AGE_MS } from '../../../lib/deviceFiles'

const DRAFT_KEY = 'proposal-form-draft'

/**
 * No computador o rascunho dura enquanto a aba está aberta. No celular o aplicativo é
 * fechado ao ir para o WhatsApp, então ele fica guardado por um dia (ou até enviar ou sair).
 */
const storage = () => (isTouchDevice() ? localStorage : sessionStorage)

export function readProposalDraft(): Record<string, unknown> | null {
  const raw = storage().getItem(DRAFT_KEY)
  if (!raw) return null
  try {
    const draft = JSON.parse(raw) as Record<string, unknown>
    const savedAt = Number(draft.savedAt)
    if (isTouchDevice() && !(Date.now() - savedAt < DEVICE_FILES_MAX_AGE_MS)) throw new Error('rascunho antigo')
    return draft
  } catch {
    storage().removeItem(DRAFT_KEY)
    return null
  }
}

export function writeProposalDraft(draft: object) {
  storage().setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }))
}

/** Nome do cliente do rascunho; vazio quando só há CPF; null quando não há o que continuar. */
export function draftClientName(draft: Record<string, unknown> | null): string | null {
  const name = typeof draft?.clientName === 'string' ? draft.clientName.trim() : ''
  const cpf = typeof draft?.clientCpf === 'string' ? draft.clientCpf.trim() : ''
  return name || cpf ? name : null
}

export async function clearProposalDraft() {
  localStorage.removeItem(DRAFT_KEY)
  sessionStorage.removeItem(DRAFT_KEY)
  await clearDeviceFiles('rascunho')
}
