import type { DocumentType } from '../types/certidao'

export function onlyDigits(value: string) {
  return value.replace(/\D/g, '')
}

/** Máscara progressiva: CPF até 11 dígitos, CNPJ a partir do 12º. */
export function formatCpfCnpj(value: string): string {
  const digits = onlyDigits(value).slice(0, 14)

  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
  }

  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

export function detectDocumentType(value: string): DocumentType | null {
  const digits = onlyDigits(value)
  if (digits.length === 11) return 'cpf'
  if (digits.length === 14) return 'cnpj'
  return null
}

function allSameDigits(digits: string) {
  return /^(\d)\1+$/.test(digits)
}

export function isValidCpf(value: string) {
  const digits = onlyDigits(value)
  if (digits.length !== 11 || allSameDigits(digits)) return false

  const checkDigit = (length: number) => {
    let sum = 0
    for (let index = 0; index < length; index += 1) {
      sum += Number(digits[index]) * (length + 1 - index)
    }
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }

  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10])
}

export function isValidCnpj(value: string) {
  const digits = onlyDigits(value)
  if (digits.length !== 14 || allSameDigits(digits)) return false

  const checkDigit = (length: number) => {
    const weights =
      length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const sum = weights.reduce(
      (total, weight, index) => total + Number(digits[index]) * weight,
      0,
    )
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
  }

  return checkDigit(12) === Number(digits[12]) && checkDigit(13) === Number(digits[13])
}

export function validateDocument(value: string): string | null {
  const digits = onlyDigits(value)
  if (!digits) return 'Informe o CPF ou CNPJ.'
  const type = detectDocumentType(digits)
  if (type === 'cpf') return isValidCpf(digits) ? null : 'CPF inválido.'
  if (type === 'cnpj') return isValidCnpj(digits) ? null : 'CNPJ inválido.'
  return 'Digite um CPF (11 dígitos) ou CNPJ (14 dígitos).'
}

/** Valida data de nascimento no formato do `<input type="date">` (aaaa-mm-dd). */
export function validateBirthDate(value: string): string | null {
  if (!value) return 'Informe a data de nascimento.'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const date = new Date(`${value}T00:00:00`)
  if (!match || Number.isNaN(date.getTime())) return 'Data de nascimento inválida.'
  if (Number(match[1]) < 1900 || date.getTime() > Date.now()) {
    return 'Data de nascimento inválida.'
  }
  return null
}

/** Exibe o documento mascarado parcialmente (LGPD) em listas. */
export function maskDocumentForList(document: string) {
  const formatted = formatCpfCnpj(document)
  const digits = onlyDigits(document)
  if (digits.length === 11) {
    return `***.${formatted.slice(4, 11)}-**`
  }
  return formatted
}
