import { baseIncomeField, extraIncomeKey } from './extraIncomes'

/**
 * O que o servidor devolve em "faltam dados" mistura nomes de campos com frases
 * (ex.: "Renda: falta a declaração original", "2ª renda: Data do Comprovante..."). Aqui
 * cada item aponta para o campo da tela onde se resolve, para contar e destacar igual.
 */
const PHRASE_FIELDS: Array<[RegExp, string]> = [
  [/^Estado Civil \(regime de bens\)/, 'Estado Civil'],
  [/^Conferir:/, 'Alertas do Cadastro'],
  [/^Renda:/, 'Alertas da Renda'],
  [/^(Data do Comprovante de Renda|Comprovante de renda de|Declaração de imposto de renda|Notas fiscais rurais)/, 'Data do Comprovante de Renda'],
  [/^Ocupação da Renda Formal/, 'Ocupação da Renda Formal'],
  [/^Atividade da Renda Informal/, 'Atividade da Renda Informal'],
  [/^Ocupação "/, 'Ocupação'],
]

function fieldFor(item: string, knownFields: string[]): string | undefined {
  if (knownFields.includes(baseIncomeField(item))) return item

  const extra = item.match(/^(\d+)ª renda: (.*)$/)
  const field = PHRASE_FIELDS.find(([pattern]) => pattern.test(extra ? extra[2] : item))?.[1]
  return field && extra ? extraIncomeKey(field, Number(extra[1])) : field
}

export type MissingSummary = {
  /** Campos destacados na tela. */
  fields: Set<string>
  /** Campos vazios, só para preencher. */
  toFill: number
  /** Frases que explicam o que conferir (mostradas por extenso). */
  notes: string[]
  /** "Falta preencher 2 campos e conferir 1 ponto" */
  title: string
}

export function summarizeMissing(items: string[], knownFields: string[]): MissingSummary {
  const fields = new Set<string>()
  const notes: string[] = []
  let toFill = 0

  for (const item of new Set(items)) {
    const field = fieldFor(item, knownFields)
    if (field) fields.add(field)
    if (field === item) toFill += 1
    else notes.push(item)
  }

  const count = (total: number, word: string) => `${total} ${word}${total === 1 ? '' : 's'}`
  const parts = [
    toFill > 0 ? `preencher ${count(toFill, 'campo')}` : '',
    notes.length > 0 ? `conferir ${count(notes.length, 'ponto')}` : '',
  ].filter(Boolean)

  return { fields, toFill, notes, title: parts.length > 0 ? `Falta ${parts.join(' e ')}` : '' }
}
