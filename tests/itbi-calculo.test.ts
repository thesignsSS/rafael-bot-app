import { describe, expect, it } from 'vitest'
import { computeOficioItbi, formatBrMoney, needsOficioSfh, parseBrMoney } from '../src/pages/propostas/lib/itbi/oficioSfh'
import {
  buyersSentence,
  declaracaoPropertyAddress,
  modalidade,
  needsDeclaracaoCaixa,
  plainMoney,
} from '../src/pages/propostas/lib/itbi/declaracaoItbiCaixa'
import { sharePercent, templatesFor, todayBr } from '../src/pages/propostas/lib/itbi/itbiTemplates'
import { CONSTRUTORA, JOAO, MARIA, itbiForm, party } from './itbi-form'

const itbi = (compraVenda: string, financiado: string) => computeOficioItbi(itbiForm({ valores: { compraVenda, financiado } }))

describe('ITBI de Pacajus: 0,5% do financiado + 2% do resto', () => {
  it('soma as duas partes', () => {
    expect(itbi('200.000,00', '160.000,00')).toEqual({
      financiado: 160000,
      naoFinanciado: 40000,
      itbiFinanciado: 800,
      itbiNaoFinanciado: 800,
      total: 1600,
    })
  })

  it('arredonda cada parte para centavos', () => {
    // 139.195,55 × 0,5% = 695,97775 e 40.804,45 × 2% = 816,089
    expect(itbi('180.000,00', '139.195,55')).toMatchObject({
      naoFinanciado: expect.closeTo(40804.45, 2),
      itbiFinanciado: 695.98,
      itbiNaoFinanciado: 816.09,
      total: 1512.07,
    })
  })

  it('sem financiamento, cobra 2% de tudo', () => {
    expect(itbi('100.000,00', '')).toMatchObject({ itbiFinanciado: 0, itbiNaoFinanciado: 2000, total: 2000 })
  })

  it('financiado maior que a venda não gera parte negativa', () => {
    expect(itbi('100.000,00', '120.000,00')).toMatchObject({ financiado: 100000, naoFinanciado: 0, total: 500 })
  })

  it('valor digitado com ponto nos centavos dá o mesmo imposto', () => {
    expect(itbi('200000.00', '160000.00')).toEqual(itbi('200.000,00', '160.000,00'))
    expect(plainMoney('200000.00')).toBe('200.000,00')
  })

  it('sem o valor de compra e venda, não calcula', () => {
    expect(itbi('', '160.000,00')).toBeNull()
  })
})

describe('valores em reais', () => {
  it.each([
    ['139.195,55', 139195.55],
    ['R$ 1.234.567,89', 1234567.89],
    ['200.000', 200000],
    ['1.200.000', 1200000],
    // Centavos com ponto: antes, 200000.00 virava 20 milhões.
    ['200000.00', 200000],
    ['139195.5', 139195.5],
    ['200.000.00', 200000],
    ['1,234,567.89', 1234567.89],
    ['0,00', 0],
    ['', null],
    ['a definir', null],
  ])('lê "%s"', (text, value) => expect(parseBrMoney(text)).toBe(value))

  it('escreve com ponto e vírgula', () => {
    expect(formatBrMoney(1512.07)).toBe('R$ 1.512,07')
    expect(plainMoney('R$ 200000,5')).toBe('200.000,50')
    expect(plainMoney('')).toBe('')
  })
})

describe('qual papel cada cidade pede', () => {
  const city = (cidade: string) => itbiForm({ imovel: { cidade } })

  it('ofício só em Pacajus', () => {
    expect(needsOficioSfh(city('Pacajus'))).toBe(true)
    expect(needsOficioSfh(city('FORTALEZA'))).toBe(false)
  })

  it('declaração da CAIXA em Itaitinga, Eusébio, Maracanaú e Caucaia, com ou sem acento', () => {
    for (const name of ['Itaitinga', 'EUSÉBIO', 'Eusebio', 'Maracanaú', 'CAUCAIA']) {
      expect(needsDeclaracaoCaixa(city(name)), name).toBe(true)
    }
    expect(needsDeclaracaoCaixa(city('PACAJUS'))).toBe(false)
  })

  it.each([
    ['Fortaleza', 'fortaleza'],
    ['EUSÉBIO', 'eusebio'],
    ['Maracanaú - CE', 'maracanau'],
    ['CAUCAIA', 'caucaia'],
    ['ITAITINGA', 'itaitinga'],
    ['HORIZONTE', 'horizonte'],
    ['PACAJUS', 'pacajus'],
    ['PACATUBA', 'pacatuba'],
    ['BARREIRA', 'barreira'],
  ])('sugere o modelo de %s', (name, id) => expect(templatesFor(city(name)).suggested?.id).toBe(id))

  it('cidade sem modelo não sugere nenhum', () => expect(templatesFor(city('SOBRAL')).suggested).toBeNull())

  it('isenção do PMCMV só aparece em Fortaleza', () => {
    const ids = (name: string) => templatesFor(city(name)).all.map((template) => template.id)
    expect(ids('FORTALEZA')).toContain('fortaleza-isencao-pmcmv')
    expect(ids('CAUCAIA')).not.toContain('fortaleza-isencao-pmcmv')
  })
})

describe('parte de cada pessoa', () => {
  const buyers = (count: number, percentualTransmitido = '100%') =>
    sharePercent(itbiForm({ adquirentes: [MARIA, JOAO, CONSTRUTORA].slice(0, count), percentualTransmitido }), 'adquirentes')

  it('divide igualmente', () => {
    expect(buyers(2)).toBe('50%')
    expect(buyers(3)).toBe('33,33%')
    expect(buyers(2, '25%')).toBe('12,5%')
  })

  it('fica em branco com uma pessoa só', () => expect(buyers(1)).toBe(''))

  it('não conta pessoa vazia', () => {
    expect(sharePercent(itbiForm({ adquirentes: [MARIA, party({})] }), 'adquirentes')).toBe('')
  })
})

describe('textos da declaração', () => {
  it('concorda com o número de compradores', () => {
    expect(buyersSentence({ adquirentes: [MARIA] })).toBe('o(a) Sr(a). MARIA TESTE – CPF 111.111.111-11, está pleiteando')
    expect(buyersSentence({ adquirentes: [MARIA, JOAO] })).toBe(
      'os(as) Srs(as). MARIA TESTE – CPF 111.111.111-11 e JOAO EXEMPLO DA SILVA – CPF 222.222.222-22, estão pleiteando',
    )
  })

  it('escolhe a modalidade', () => {
    expect(modalidade({ pmcmv: true, produto: 'X' })).toBe('programa Minha Casa Minha Vida')
    expect(modalidade({ pmcmv: false, produto: 'SBPE' })).toBe('SBPE')
    expect(modalidade({ pmcmv: false, produto: ' ' })).toBe('Sistema Financeiro da Habitação - SFH')
  })

  it('monta o endereço sem pedaços vazios', () => {
    expect(declaracaoPropertyAddress(itbiForm({ imovel: { complemento: '', cidade: 'CAUCAIA' } }))).toBe(
      'RUA DO IMOVEL, 22 - BAIRRO NOVO - CAUCAIA, CE - CEP 62870-000',
    )
  })

  it('data no formato do requerimento', () => expect(todayBr(new Date(2027, 2, 5))).toBe('05/03/2027'))
})
