import { afterEach, describe, expect, it, vi } from 'vitest'
import { caixaDateToMonth, monthToCaixaDate, readFormText } from '../src/pages/home/lib/informalIncome'
import { isIncomeValidationFilling } from '../src/pages/propostas/lib/caixaRegistrationApi'
import {
  formatCurrencyInput,
  incomeSpecificFieldsFor,
  normalizeDocumentFiles,
  resolveIncomeValidationProducts,
} from '../src/pages/propostas/lib/incomeValidation'
import {
  extractIncomeValidationDocumentIds,
  filterProposalDocumentsExcludingIncomeValidation,
} from '../src/pages/propostas/lib/proposalDetailUtils'
import type { ProposalDetail, ProposalDocument } from '../src/pages/propostas/types/proposal-detail'

// Sem login nem rede nos testes.
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

const doc = (id: string) => ({ id }) as ProposalDocument

describe('valor em reais enquanto digita', () => {
  it.each([
    ['', ''],
    ['abc', ''],
    ['5', 'R$ 0,05'],
    ['250000', 'R$ 2.500,00'],
    ['R$ 2.500,00', 'R$ 2.500,00'],
  ])('"%s" vira "%s"', (typed, shown) => {
    expect(formatCurrencyInput(typed).replace(/\s/g, ' ')).toBe(shown)
  })
})

describe('documentos pedidos por tipo de renda', () => {
  const fields = (type: Parameters<typeof incomeSpecificFieldsFor>[0], optional?: boolean) =>
    incomeSpecificFieldsFor(type)
      .filter((field) => optional === undefined || Boolean(field.optional) === optional)
      .map((field) => field.id)

  it('formal: o documento de renda é obrigatório', () => {
    expect(fields('Renda formal')).toEqual(['formal_income_document', 'formal_income_proof_document'])
    expect(fields('Renda formal', false)).toEqual(['formal_income_document'])
  })

  it('informal: os extratos são obrigatórios; PJ e conselho são opcionais', () => {
    expect(fields('Renda informal', false)).toEqual(['informal_income_document'])
    expect(fields('Renda informal', true)).toEqual(['pj_income_document', 'professional_registry_document'])
  })

  it('mista: pede os da formal e os da informal', () => {
    expect(fields('Renda mista')).toEqual([...fields('Renda formal'), ...fields('Renda informal')])
  })
})

describe('produtos marcados', () => {
  const defaults = ['Conta', 'Cartão', 'Seguridade', 'Cadastramento de chave Pix']

  it('validação nova já vem com os produtos padrão', () => {
    expect(resolveIncomeValidationProducts(null)).toEqual(defaults)
    expect(resolveIncomeValidationProducts({ products: ['Produto antigo'] })).toEqual(defaults)
  })

  it('mantém o que foi salvo e ignora o que não existe mais', () => {
    expect(resolveIncomeValidationProducts({ products: ['Investimento', 'Produto antigo'] })).toEqual(['Investimento'])
  })
})

describe('documentos da validação de renda', () => {
  const formData = {
    validacao_renda: {
      documentsByField: {
        formal_income_document: [{ id: 'renda' }, { id: 'da-proposta', source: 'proposal' }, { name: 'sem id' }],
      },
    },
  }

  it('não repete na lista da proposta o que é só da validação', () => {
    const shown = filterProposalDocumentsExcludingIncomeValidation([doc('renda'), doc('da-proposta'), doc('outro')], formData)
    expect(shown.map(({ id }) => id)).toEqual(['da-proposta', 'outro'])
  })

  it('dados vazios ou estragados não quebram a tela', () => {
    for (const data of [undefined, {}, { validacao_renda: null }, { validacao_renda: { documentsByField: { x: 'errado' } } }]) {
      expect(extractIncomeValidationDocumentIds(data).size).toBe(0)
    }
  })

  it('identifica de onde veio cada documento', () => {
    const proposal = { documents: [doc('p')], incomeValidationDocuments: [doc('r'), doc('c')] } as ProposalDetail
    const saved = {
      campo: [{ id: 'p', name: 'p' }, { id: 'r', name: 'r' }, { id: 'c', name: 'c', source: 'proposal_copy' as const }],
    }
    expect(normalizeDocumentFiles(saved, proposal).campo).toEqual([
      { id: 'p', name: 'p', source: 'proposal_reference', sourceProposalDocumentId: 'p' },
      { id: 'r', name: 'r', source: 'income_validation' },
      { id: 'c', name: 'c', source: 'proposal_copy' },
    ])
  })
})

describe('renda informal declarada', () => {
  it('converte o mês da tela para o da CAIXA e de volta', () => {
    expect(monthToCaixaDate('2021-05')).toBe('05/2021')
    expect(caixaDateToMonth('05/2021')).toBe('2021-05')
    expect(caixaDateToMonth('15/05/2021')).toBe('2021-05')
  })

  it('valor inválido fica vazio', () => {
    expect(monthToCaixaDate('05/2021')).toBe('')
    expect(caixaDateToMonth(undefined)).toBe('')
    expect(readFormText({ renda: 1500 }, 'renda')).toBe('')
  })
})

describe('aviso "preenchendo a validação"', () => {
  afterEach(() => vi.useRealTimers())

  it('trava a tela por no máximo 5 minutos', () => {
    vi.useFakeTimers({ now: new Date('2027-01-10T12:05:00Z') })
    const since = (time: string) => isIncomeValidationFilling({ _preenchendoValidacaoRenda: time })
    expect(since('2027-01-10T12:00:01Z')).toBe(true)
    expect(since('2027-01-10T12:00:00Z')).toBe(false)
    expect(isIncomeValidationFilling({})).toBe(false)
  })
})
