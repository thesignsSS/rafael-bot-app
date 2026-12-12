/**
 * Renda informal declarada pelo cliente (cliente sem comprovante de renda).
 * Fica no form_data da proposta e o backend usa no cadastro CAIXA.
 */
export const INFORMAL_INCOME_KEY = 'Renda Mensal Informal Declarada'
export const INFORMAL_START_KEY = 'Início da Atividade Informal'

/** "2021-05" (campo de mês) → "05/2021" (mês/ano guardado na proposta). */
export function monthToCaixaDate(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  return match ? `${match[2]}/${match[1]}` : ''
}

/** "05/2021" (ou "15/05/2021") guardado na proposta → "2021-05" (campo de mês). */
export function caixaDateToMonth(value: unknown): string {
  const match = typeof value === 'string' ? value.trim().match(/^(?:\d{1,2}\/)?(\d{1,2})\/(\d{4})$/) : null
  return match ? `${match[2]}-${match[1].padStart(2, '0')}` : ''
}

export function readFormText(formData: Record<string, unknown> | undefined, key: string): string {
  const value = formData?.[key]
  return typeof value === 'string' ? value.trim() : ''
}
