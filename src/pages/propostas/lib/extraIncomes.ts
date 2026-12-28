/**
 * Pessoa com mais de uma renda formal (ex.: contracheques de empresas diferentes):
 * a Caixa cadastra cada fonte pagadora em separado. A 1ª renda usa os campos de sempre;
 * as outras, os mesmos campos com "(2ª renda)", "(3ª renda)"... (iguais aos do servidor).
 */
export const EXTRA_INCOME_FIELDS = [
  'Tipo de Fonte',
  'CPF/CNPJ da Fonte Pagadora',
  'Nome da Fonte Pagadora',
  'Ocupação da Renda Formal',
  'Data de Admissão',
  'Renda Bruta',
  'Renda Líquida',
  'Documento de Comprovante de Renda',
  'Data do Comprovante de Renda',
]

/** Limite do servidor: a principal e mais 4. */
export const MAX_FORMAL_INCOMES = 5

type Draft = Record<string, string>

export const extraIncomeKey = (field: string, number: number) => `${field} (${number}ª renda)`

/** "Renda Bruta (2ª renda)" → "Renda Bruta" (para a lista da Caixa e a dica do campo). */
export const baseIncomeField = (field: string) => field.replace(/ \(\d+ª renda\)$/, '')

/** Número da última renda formal com algum dado (1: só a principal). */
export function lastFormalIncome(draft: Draft): number {
  for (let number = MAX_FORMAL_INCOMES; number > 1; number--) {
    if (EXTRA_INCOME_FIELDS.some((field) => (draft[extraIncomeKey(field, number)] ?? '').trim())) return number
  }
  return 1
}

/** Tira uma renda: as seguintes descem uma posição e a última fica vazia (o servidor apaga os vazios). */
export function removeExtraIncome(draft: Draft, removed: number): Draft {
  const result = { ...draft }

  for (let number = removed; number <= MAX_FORMAL_INCOMES; number++) {
    for (const field of EXTRA_INCOME_FIELDS) {
      result[extraIncomeKey(field, number)] = draft[extraIncomeKey(field, number + 1)] ?? ''
    }
  }

  return result
}
