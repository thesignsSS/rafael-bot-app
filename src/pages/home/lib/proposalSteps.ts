import {
  validateCityValue,
  validateClientCpfValue,
  validateClientEmailValue,
  validateClientPhoneValue,
  validateRequiredDocuments,
  validateStateValue,
} from './proposalValidation'

/** Etapas da Nova Proposta no celular. */
export const PROPOSAL_STEPS = [
  { title: 'Cliente', icon: 'person' },
  { title: 'Imóvel e banco', icon: 'home' },
  { title: 'Documentos', icon: 'drive_folder_upload' },
  { title: 'Conferir e enviar', icon: 'fact_check' },
] as const

export const REVIEW_STEP = PROPOSAL_STEPS.length

/** Etapa que veio do endereço (?etapa=) ou do rascunho; qualquer outra coisa é a primeira. */
export function toProposalStep(value: unknown): number {
  const step = Number(value)
  return Number.isInteger(step) && step >= 1 && step <= REVIEW_STEP ? step : 1
}

export type MissingItem = { step: number; message: string }

/** O que ainda impede o envio, na mesma ordem e com as mesmas regras do envio. */
export function missingItems(values: {
  clientName: string
  clientCpf: string
  clientPhone: string
  clientEmail: string
  propertyState: string
  city: string
  selectedBank: string
  files: File[]
}): MissingItem[] {
  const checks: [number, string | null][] = [
    [1, values.clientName.trim() ? null : 'Informe o nome do cliente.'],
    [1, validateClientCpfValue(values.clientCpf)],
    [1, validateClientPhoneValue(values.clientPhone)],
    [1, validateClientEmailValue(values.clientEmail)],
    [2, validateStateValue(values.propertyState)],
    [2, validateCityValue(values.city)],
    [2, values.selectedBank ? null : 'Selecione o banco.'],
    [3, validateRequiredDocuments(values.files)],
  ]
  return checks.flatMap(([step, message]) => (message ? [{ step, message }] : []))
}
