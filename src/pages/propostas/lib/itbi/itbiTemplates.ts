import { EMPTY_PARTY, type ItbiForm, type ItbiParty } from './itbiTypes'

/**
 * Modelos de requerimento de ITBI por prefeitura (PDFs em `public/itbi/`).
 *
 * - `field`: campo de formulário do PDF (preenchível), pelo nome.
 * - `check`: caixa de marcação do PDF.
 * - `page/x/y/w`: texto escrito por cima do PDF (modelos sem campos), em
 *   pontos, com origem no canto inferior esquerdo da página.
 *
 * Corretagem (CPF/CNPJ do corretor, nota, código verificador e
 * "Imobiliária/Construtora/Corretor") fica sempre em branco. Campos da
 * prefeitura (protocolo, nº da DTI, recebimento) também.
 */

type Value = (form: ItbiForm) => string

export type ItbiSlot =
  | { field: string; value: Value }
  | { check: string; when: (form: ItbiForm) => boolean }
  | { page: number; x: number; y: number; w: number; size?: number; value: Value }
  | { page: number; x: number; y: number; mark: (form: ItbiForm) => boolean }

export type ItbiTemplate = {
  id: string
  label: string
  /** Municípios (sem acento, maiúsculas) em que o modelo é o padrão. */
  municipios: string[]
  file: string
  /** Só aparece como opção quando faz sentido (ex.: isenção só para MCMV). */
  onlyWhen?: (form: ItbiForm) => boolean
  slots: ItbiSlot[]
}

// ---- Montagem dos textos -----------------------------------------------------

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

const join = (parts: Array<string | undefined>, separator: string) =>
  parts.map((part) => (part ?? '').trim()).filter(Boolean).join(separator)

const buyer = (form: ItbiForm, index = 0): ItbiParty => form.adquirentes[index] ?? EMPTY_PARTY
const seller = (form: ItbiForm, index = 0): ItbiParty => form.transmitentes[index] ?? EMPTY_PARTY

/** "RUA X, 10 - AP 1" */
export function streetLine(party: { logradouro: string; numero: string; complemento: string }) {
  return join([join([party.logradouro, party.numero], ', '), party.complemento], ' - ')
}

/** Endereço completo de uma pessoa, numa linha. */
export function fullAddress(party: ItbiParty) {
  return join(
    [
      streetLine(party),
      party.bairro,
      join([party.cidade, party.uf], '/'),
      party.cep ? `CEP ${party.cep}` : '',
    ],
    ' - ',
  )
}

/** Endereço sem cidade/CEP (para modelos que pedem esses campos à parte). */
function addressWithoutCity(party: ItbiParty) {
  return join([streetLine(party), party.bairro], ' - ')
}

function cityLine(party: ItbiParty) {
  return join([party.bairro, join([party.cidade, party.uf], '/'), party.cep ? `CEP ${party.cep}` : ''], ' - ')
}

function propertyStreet(form: ItbiForm) {
  return join([form.imovel.logradouro, form.imovel.condominio ? `COND. ${form.imovel.condominio}` : ''], ' - ')
}

function propertyAddress(form: ItbiForm) {
  return join(
    [
      join([form.imovel.logradouro, form.imovel.numero], ', '),
      form.imovel.complemento,
      form.imovel.bairro,
      join([form.imovel.cidade, form.imovel.uf], '/'),
    ],
    ' - ',
  )
}

function quadraLote(form: ItbiForm) {
  return join([form.imovel.quadra && `QD ${form.imovel.quadra}`, form.imovel.lote && `LT ${form.imovel.lote}`], ' / ')
}

function money(value: string) {
  return value ? `R$ ${value}` : ''
}

function area(value: string) {
  return value ? `${value} m²` : ''
}

/** "CNH 0123" quando o documento não é RG; só o número quando é RG. */
function documentNumber(party: ItbiParty) {
  if (!party.documentoNumero) return ''
  return /^rg$/i.test(party.documentoTipo) || !party.documentoTipo
    ? party.documentoNumero
    : `${party.documentoTipo} ${party.documentoNumero}`
}

function documentIssuer(party: ItbiParty) {
  return /tr[âa]nsito/i.test(party.documentoOrgao) ? 'DETRAN' : party.documentoOrgao
}

function dateParts(form: ItbiForm) {
  const match = form.dataRequerimento.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return { day: '', month: '', year: '', year2: '' }
  return { day: match[1], month: MONTHS[Number(match[2]) - 1] ?? '', year: match[3], year2: match[3].slice(2) }
}

const day: Value = (form) => dateParts(form).day
const month: Value = (form) => dateParts(form).month
const year: Value = (form) => dateParts(form).year

// ---- Modelos -----------------------------------------------------------------

/**
 * Parte de cada pessoa quando há mais de uma: o percentual transmitido dividido
 * igualmente (100% com 2 compradores → 50% cada). Uma pessoa só: em branco.
 */
export function sharePercent(form: ItbiForm, list: 'transmitentes' | 'adquirentes'): string {
  const people = form[list].filter((party) => party.nome || party.cpfCnpj).length
  const total = Number((form.percentualTransmitido || '100').replace(/[^\d,.]/g, '').replace(',', '.'))
  if (people < 2 || !Number.isFinite(total) || total <= 0) return ''
  const share = Math.round((total / people) * 100) / 100
  return `${String(share).replace('.', ',')}%`
}

/** Linhas do verso da DTI de Fortaleza: a 1ª pessoa vai na frente, as outras aqui. */
function versoRows(list: 'transmitentes' | 'adquirentes', rows: Array<[string, string, string, string]>) {
  const person = (f: ItbiForm, index: number) => (list === 'transmitentes' ? seller(f, index) : buyer(f, index))
  return rows.flatMap(([cpf, name, email, percent], row) => {
    const index = row + 1
    return [
      { field: cpf, value: (f: ItbiForm) => person(f, index).cpfCnpj },
      { field: name, value: (f: ItbiForm) => person(f, index).nome },
      { field: email, value: (f: ItbiForm) => person(f, index).email.toUpperCase() },
      { field: percent, value: (f: ItbiForm) => (person(f, index).nome || person(f, index).cpfCnpj ? sharePercent(f, list) : '') },
    ]
  })
}

const FORTALEZA: ItbiTemplate = {
  id: 'fortaleza',
  label: 'Fortaleza — Declaração de Transmissão Imobiliária (DTI)',
  municipios: ['FORTALEZA'],
  file: '/itbi/fortaleza.pdf',
  slots: [
    { field: 'Texto1', value: (f) => buyer(f).nome },
    { field: 'CPFCNPJ', value: (f) => buyer(f).cpfCnpj },
    { field: 'Endereço', value: (f) => fullAddress(buyer(f)) },
    { field: 'Email preenchimento obrigatório e em letra de forma', value: (f) => buyer(f).email.toUpperCase() },
    { field: 'Texto2', value: (f) => seller(f).nome },
    { field: 'Texto3', value: (f) => seller(f).cpfCnpj },
    { field: 'Texto4', value: (f) => f.naturezaTransacao },
    { field: 'Texto6', value: (f) => f.imovel.inscricaoIptu },
    { field: 'Endereço_2', value: propertyStreet },
    { field: 'Número', value: (f) => f.imovel.numero },
    { field: 'Complemento', value: (f) => join([f.imovel.complemento, f.imovel.bairro], ' - ') },
    { field: 'QuadraLote', value: quadraLote },
    { field: 'Tipo do imóvel terreno casa apto etc', value: (f) => f.imovel.tipo },
    { field: 'Área do terreno m²', value: (f) => f.imovel.areaTerreno },
    { field: 'Fração ideal', value: (f) => f.imovel.fracaoIdeal },
    { field: 'Área privativa m²', value: (f) => f.imovel.areaPrivativa },
    { field: 'Área comum m²', value: (f) => f.imovel.areaComum },
    { field: 'Área total m²', value: (f) => f.imovel.areaTotal },
    { field: 'Texto7', value: (f) => f.percentualTransmitido },
    { field: 'Valor não financiado', value: (f) => money(f.valores.naoFinanciado) },
    { field: 'Valor financiado SFH', value: (f) => money(f.valores.financiado) },
    { field: 'VALOR TOTAL DECLARADO', value: (f) => money(f.valores.compraVenda) },
    // "Adquirente ou responsável autorizado pelas informações": fica em branco
    // (quem assina preenche à mão).
    { field: 'de', value: day },
    { field: 'de_2', value: month },
    { field: 'undefined', value: year },
    // Verso: demais transmitentes e adquirentes (até 3 de cada), com a parte de cada um.
    ...versoRows('transmitentes', [
      ['Texto9', 'NomeRazão Social', 'Email', 'fill_2'],
      ['CPFCNPJ_2', 'NomeRazão Social_2', 'Email_2', 'fill_6'],
      ['CPFCNPJ_3', 'NomeRazão Social_3', 'Email_3', 'fill_7'],
    ]),
    ...versoRows('adquirentes', [
      ['Texto10', 'NomeRazão Social_4', 'Email_4', 'fill_3'],
      ['CPFCNPJ_4', 'NomeRazão Social_5', 'Email_5', 'fill_8'],
      ['CPFCNPJ_5', 'NomeRazão Social_6', 'Email_6', 'fill_9'],
    ]),
  ],
}

const FORTALEZA_PMCMV: ItbiTemplate = {
  id: 'fortaleza-isencao-pmcmv',
  label: 'Fortaleza — Requerimento de isenção de ITBI (PMCMV)',
  municipios: [],
  file: '/itbi/fortaleza-isencao-pmcmv.pdf',
  onlyWhen: (form) => normalizeCity(form.imovel.cidade) === 'FORTALEZA',
  slots: [
    { field: 'Nome', value: (f) => buyer(f).nome },
    { field: 'CPF', value: (f) => buyer(f).cpfCnpj },
    { field: 'Identidade', value: (f) => join([documentNumber(buyer(f)), documentIssuer(buyer(f))], ' ') },
    { field: 'Estado Civil', value: (f) => buyer(f).estadoCivil },
    { field: 'Endereço', value: (f) => join([streetLine(buyer(f)), buyer(f).bairro, join([buyer(f).cidade, buyer(f).uf], '/')], ' - ') },
    { field: 'CEP 01', value: (f) => buyer(f).cep },
    { field: 'Telefones de contato', value: (f) => buyer(f).telefone },
    { field: 'Email', value: (f) => buyer(f).email.toUpperCase() },
    { field: 'Inscrição IPTU', value: (f) => f.imovel.inscricaoIptu },
    { field: 'Endereço do imóvel', value: (f) => join([f.imovel.logradouro, f.imovel.numero], ', ') },
    {
      field: 'Endereço do imóvel - cont',
      value: (f) => join([f.imovel.complemento, f.imovel.condominio && `COND. ${f.imovel.condominio}`, f.imovel.bairro], ' - '),
    },
    { field: 'CEP 02', value: (f) => f.imovel.cep },
    { field: 'Fortaleza', value: day },
    { field: 'de', value: month },
    { field: 'de_2', value: year },
  ],
}

const CAUCAIA: ItbiTemplate = {
  id: 'caucaia',
  label: 'Caucaia — Declaração de Transação Imobiliária (DTI)',
  municipios: ['CAUCAIA'],
  file: '/itbi/caucaia.pdf',
  slots: [
    { field: 'Nome', value: (f) => buyer(f).nome },
    { field: 'CPFCNPJ', value: (f) => buyer(f).cpfCnpj },
    { field: 'Telefone', value: (f) => buyer(f).telefone },
    { field: 'Endereço', value: (f) => join([streetLine(buyer(f)), buyer(f).bairro, join([buyer(f).cidade, buyer(f).uf], '/')], ' - ') },
    { field: 'Email', value: (f) => buyer(f).email.toUpperCase() },
    { field: 'nome2', value: (f) => seller(f).nome },
    { field: 'CPFCNPJ2', value: (f) => seller(f).cpfCnpj },
    { field: 'Endereço_2', value: (f) => fullAddress(seller(f)) },
    { field: 'Inscrição do IPTU', value: (f) => f.imovel.inscricaoIptu },
    { field: 'ende2', value: (f) => join([propertyStreet(f), f.imovel.bairro], ' - ') },
    { field: 'nu', value: (f) => f.imovel.numero },
    { field: 'qu', value: quadraLote },
    { field: 'tii', value: (f) => f.imovel.tipo },
    { field: 'ci', value: () => 'URBANO' },
    { field: 'mat', value: (f) => f.imovel.matricula },
    { field: 'Área do terreno m²', value: (f) => f.imovel.areaTerreno },
    { field: 'Área privativa m²', value: (f) => f.imovel.areaPrivativa },
    { field: 'Área comum m²', value: (f) => f.imovel.areaComum },
    { field: 'Área total m²', value: (f) => f.imovel.areaTotal },
    { field: 'Complemento', value: (f) => f.imovel.complemento },
    { field: 'Compra Venda etc', value: (f) => f.naturezaTransacao },
    { field: 'Valor Financiado', value: (f) => money(f.valores.financiado) },
    { field: 'Valor Não Financiado', value: (f) => money(f.valores.naoFinanciado) },
    { field: 'Valor Total Declarado', value: (f) => money(f.valores.compraVenda) },
    { check: 'Check Box1', when: (f) => f.pmcmv },
    { check: 'Check Box2', when: (f) => !f.pmcmv },
    { field: 'Caucaia', value: day },
    { field: 'de', value: month },
    { field: 'de_2', value: year },
  ],
}

const EUSEBIO: ItbiTemplate = {
  id: 'eusebio',
  label: 'Eusébio — Declaração de Transação Imobiliária (DTI)',
  municipios: ['EUSEBIO'],
  file: '/itbi/eusebio.pdf',
  slots: [
    { field: 'Adquirente Nome', value: (f) => buyer(f).nome },
    { field: 'Adquirente CPF CNPJ', value: (f) => buyer(f).cpfCnpj },
    { field: 'Adquirente Endereco', value: (f) => fullAddress(buyer(f)) },
    { field: 'Adquirente Email', value: (f) => buyer(f).email.toUpperCase() },
    { field: 'Adquirente Telefone', value: (f) => buyer(f).telefone },
    { field: 'Transmitente Nome', value: (f) => seller(f).nome },
    { field: 'Transmitente CPF CNPJ', value: (f) => seller(f).cpfCnpj },
    { field: 'Transmitente Endereco', value: (f) => fullAddress(seller(f)) },
    { field: 'Transmitente Email', value: (f) => seller(f).email.toUpperCase() },
    { field: 'Transmitente Telefone', value: (f) => seller(f).telefone },
    { field: 'Natureza da Transacao', value: (f) => f.naturezaTransacao },
    { field: 'Inscricao IPTU', value: (f) => f.imovel.inscricaoIptu },
    { field: 'Imovel Endereco', value: (f) => join([f.imovel.logradouro, f.imovel.bairro], ' - ') },
    { field: 'Loteamento Condominio', value: (f) => f.imovel.condominio },
    { field: 'Imovel Numero', value: (f) => f.imovel.numero },
    { field: 'Complemento', value: (f) => f.imovel.complemento },
    { field: 'Quadra', value: (f) => f.imovel.quadra },
    { field: 'Lotes Casas', value: (f) => f.imovel.lote },
    { field: 'Tipo de Imovel', value: (f) => f.imovel.tipo },
    { field: 'Numero Matricula', value: (f) => f.imovel.matricula },
    { field: 'Area Terreno', value: (f) => area(f.imovel.areaTerreno) },
    { field: 'Area Privativa', value: (f) => area(f.imovel.areaPrivativa) },
    { field: 'Area Comum', value: (f) => area(f.imovel.areaComum) },
    { field: 'Area Total', value: (f) => area(f.imovel.areaTotal) },
    { field: 'Percentual Transmitido', value: (f) => f.percentualTransmitido },
    { field: 'Valor Nao Financiado', value: (f) => money(f.valores.naoFinanciado) },
    { field: 'Valor Financiado', value: (f) => money(f.valores.financiado) },
    { field: 'Valor Total Declarado', value: (f) => money(f.valores.compraVenda) },
    { field: 'Responsavel Nome', value: (f) => buyer(f).nome },
    { field: 'Responsavel Telefone', value: (f) => buyer(f).telefone },
    { field: 'Responsavel CPF', value: (f) => buyer(f).cpfCnpj },
    { field: 'Responsavel RG', value: (f) => documentNumber(buyer(f)) },
    { field: 'RG Data Emissao', value: (f) => buyer(f).documentoData },
    { field: 'RG Orgao Expedidor', value: (f) => documentIssuer(buyer(f)) },
    { field: 'RG UF', value: (f) => buyer(f).documentoUf },
    { field: 'Dia Assinatura', value: day },
    { field: 'Mes Assinatura', value: month },
    { field: 'Ano Assinatura', value: year },
  ],
}

// Barreira: os campos do PDF começam em cima dos rótulos; escreve depois deles.
const BARREIRA: ItbiTemplate = {
  id: 'barreira',
  label: 'Barreira — Requerimento para fins de ITBI',
  municipios: ['BARREIRA'],
  file: '/itbi/barreira.pdf',
  slots: [
    { page: 0, x: 210, y: 741, w: 300, value: (f) => join(f.adquirentes.map((p) => p.nome), ' E ') },
    { page: 0, x: 210, y: 719, w: 300, value: (f) => join(f.adquirentes.map((p) => p.cpfCnpj), ' / ') },
    { page: 0, x: 210, y: 697, w: 300, value: (f) => fullAddress(buyer(f)) },
    { page: 0, x: 210, y: 653, w: 300, value: (f) => seller(f).nome },
    { page: 0, x: 210, y: 628, w: 300, value: (f) => seller(f).cpfCnpj },
    { page: 0, x: 210, y: 604, w: 300, value: (f) => seller(f, 1).nome },
    { page: 0, x: 210, y: 580, w: 300, value: (f) => seller(f, 1).cpfCnpj },
    { page: 0, x: 93, y: 537, w: 417, value: (f) => f.naturezaTransacao },
    { page: 0, x: 210, y: 495, w: 300, value: (f) => f.imovel.inscricaoIptu },
    { page: 0, x: 210, y: 473, w: 300, value: (f) => join([propertyStreet(f), f.imovel.bairro], ' - ') },
    { page: 0, x: 210, y: 450, w: 300, value: (f) => f.imovel.numero },
    { page: 0, x: 210, y: 428, w: 300, value: (f) => f.imovel.complemento },
    { page: 0, x: 210, y: 406, w: 300, value: (f) => area(f.imovel.areaTerreno) },
    { page: 0, x: 210, y: 384, w: 300, value: (f) => area(f.imovel.areaPrivativa) },
    { page: 0, x: 210, y: 362, w: 300, value: (f) => area(f.imovel.areaComum) },
    { page: 0, x: 210, y: 340, w: 300, value: (f) => area(f.imovel.areaTotal) },
    { page: 0, x: 210, y: 294, w: 300, value: (f) => f.percentualTransmitido },
    { page: 0, x: 210, y: 272, w: 300, value: (f) => money(f.valores.naoFinanciado) },
    { page: 0, x: 210, y: 250, w: 300, value: (f) => money(f.valores.financiado) },
    { page: 0, x: 210, y: 228, w: 300, value: (f) => money(f.valores.compraVenda) },
    { page: 0, x: 352, y: 186, w: 20, value: day },
    { page: 0, x: 393, y: 186, w: 52, value: month },
    { page: 0, x: 464, y: 186, w: 42, value: year },
  ],
}

// Horizonte: modelo escaneado (sem o carimbo do banco); escreve por cima.
const HORIZONTE: ItbiTemplate = {
  id: 'horizonte',
  label: 'Horizonte — Declaração de Transação Imobiliária (DTI)',
  municipios: ['HORIZONTE'],
  file: '/itbi/horizonte.pdf',
  slots: [
    { page: 0, x: 196, y: 640, w: 312, value: (f) => buyer(f).nome },
    { page: 0, x: 130, y: 619, w: 112, value: (f) => buyer(f).cpfCnpj },
    { page: 0, x: 139, y: 598, w: 369, value: (f) => addressWithoutCity(buyer(f)) },
    { page: 0, x: 107, y: 577, w: 73, value: (f) => buyer(f).cep },
    { page: 0, x: 219, y: 577, w: 98, value: (f) => buyer(f).cidade },
    { page: 0, x: 361, y: 577, w: 103, value: (f) => buyer(f).uf },
    { page: 0, x: 119, y: 556, w: 197, value: (f) => buyer(f).email.toUpperCase() },
    { page: 0, x: 367, y: 556, w: 97, value: (f) => buyer(f).telefone },
    { page: 0, x: 118, y: 459, w: 390, value: (f) => seller(f).nome },
    { page: 0, x: 130, y: 438, w: 107, value: (f) => seller(f).cpfCnpj },
    { page: 0, x: 139, y: 417, w: 369, value: (f) => addressWithoutCity(seller(f)) },
    { page: 0, x: 107, y: 396, w: 73, value: (f) => seller(f).cep },
    { page: 0, x: 219, y: 396, w: 98, value: (f) => seller(f).cidade },
    { page: 0, x: 361, y: 396, w: 103, value: (f) => seller(f).uf },
    { page: 0, x: 119, y: 375, w: 197, value: (f) => seller(f).email.toUpperCase() },
    { page: 0, x: 367, y: 375, w: 97, value: (f) => seller(f).telefone },
    { page: 0, x: 80, y: 285, w: 118, size: 8, value: (f) => f.imovel.inscricaoIptu },
    { page: 0, x: 223, y: 285, w: 245, size: 8, value: propertyStreet },
    { page: 0, x: 472, y: 285, w: 38, size: 8, value: (f) => f.imovel.numero },
    { page: 0, x: 80, y: 254, w: 118, size: 8, value: (f) => f.imovel.bairro },
    { page: 0, x: 223, y: 254, w: 82, size: 8, value: (f) => f.imovel.complemento },
    { page: 0, x: 306, y: 254, w: 32, size: 8, value: (f) => f.imovel.lote },
    { page: 0, x: 341, y: 254, w: 40, size: 8, value: (f) => f.imovel.quadra },
    { page: 0, x: 383, y: 254, w: 128, size: 8, value: (f) => f.imovel.tipo },
    { page: 0, x: 80, y: 223, w: 118, size: 8, value: (f) => area(f.imovel.areaTerreno) },
    { page: 0, x: 223, y: 223, w: 115, size: 8, value: (f) => area(f.imovel.areaTotal) },
    { page: 0, x: 341, y: 223, w: 170, size: 8, value: (f) => f.imovel.matricula },
    { page: 0, x: 341, y: 192, w: 170, size: 8, value: (f) => money(f.valores.naoFinanciado) },
    { page: 0, x: 80, y: 162, w: 118, size: 8, value: (f) => money(f.valores.financiado) },
    { page: 0, x: 223, y: 162, w: 115, size: 8, value: (f) => f.valores.orgaoFinanciador },
    { page: 0, x: 341, y: 162, w: 170, size: 8, value: (f) => money(f.valores.compraVenda) },
    { page: 0, x: 446, y: 148, mark: () => true },
  ],
}

// Itaitinga: formulário com texto, sem campos; rótulo no alto de cada quadro.
const ITAITINGA: ItbiTemplate = {
  id: 'itaitinga',
  label: 'Itaitinga — Formulário de Declaração do ITBI',
  municipios: ['ITAITINGA'],
  file: '/itbi/itaitinga.pdf',
  slots: [
    { page: 0, x: 64, y: 704, w: 510, value: (f) => join(f.adquirentes.map((p) => p.nome), ' E ') },
    { page: 0, x: 64, y: 676, w: 510, value: (f) => streetLine(buyer(f)) },
    { page: 0, x: 64, y: 648, w: 320, value: (f) => cityLine(buyer(f)) },
    { page: 0, x: 394, y: 648, w: 180, value: (f) => join(f.adquirentes.map((p) => p.cpfCnpj), ' / ') },
    { page: 0, x: 64, y: 619, w: 320, value: (f) => buyer(f).email.toUpperCase() },
    { page: 0, x: 394, y: 619, w: 180, value: (f) => buyer(f).telefone },
    { page: 0, x: 64, y: 577, w: 510, value: (f) => seller(f).nome },
    { page: 0, x: 64, y: 549, w: 510, value: (f) => streetLine(seller(f)) },
    { page: 0, x: 64, y: 521, w: 320, value: (f) => cityLine(seller(f)) },
    { page: 0, x: 394, y: 521, w: 180, value: (f) => seller(f).cpfCnpj },
    { page: 0, x: 64, y: 481, w: 510, value: (f) => f.naturezaTransacao },
    { page: 0, x: 64, y: 441, w: 135, value: (f) => f.imovel.inscricaoIptu },
    { page: 0, x: 206, y: 441, w: 368, value: (f) => join([propertyStreet(f), f.imovel.complemento, f.imovel.bairro], ' - ') },
    { page: 0, x: 64, y: 415, w: 135, value: (f) => f.imovel.numero },
    { page: 0, x: 206, y: 415, w: 128, value: (f) => f.imovel.condominio },
    { page: 0, x: 341, y: 415, w: 84, value: (f) => f.imovel.lote },
    { page: 0, x: 431, y: 415, w: 143, value: (f) => f.imovel.quadra },
    { page: 0, x: 64, y: 389, w: 135, value: (f) => f.imovel.tipo },
    { page: 0, x: 206, y: 389, w: 128, value: (f) => area(f.imovel.areaTerreno) },
    { page: 0, x: 341, y: 389, w: 84, value: (f) => f.imovel.fracaoIdeal },
    { page: 0, x: 431, y: 389, w: 143, value: (f) => area(f.imovel.areaTotal) },
    { page: 0, x: 64, y: 325, w: 135, value: (f) => money(f.valores.naoFinanciado) },
    { page: 0, x: 206, y: 325, w: 128, value: (f) => money(f.valores.financiado) },
    { page: 0, x: 341, y: 325, w: 106, value: (f) => money(f.valores.compraVenda) },
    { page: 0, x: 454, y: 325, w: 120, value: (f) => money(f.valores.compraVenda) },
    { page: 0, x: 64, y: 285, w: 382, value: (f) => buyer(f).nome },
    { page: 0, x: 453, y: 285, w: 121, value: (f) => buyer(f).telefone },
    { page: 0, x: 64, y: 257, w: 190, value: (f) => buyer(f).cpfCnpj },
    { page: 0, x: 260, y: 257, w: 112, value: (f) => documentNumber(buyer(f)) },
    { page: 0, x: 379, y: 257, w: 68, value: (f) => buyer(f).documentoData },
    { page: 0, x: 454, y: 257, w: 88, value: (f) => documentIssuer(buyer(f)) },
    { page: 0, x: 548, y: 257, w: 26, value: (f) => buyer(f).documentoUf },
    { page: 0, x: 133, y: 219, w: 34, value: day },
    { page: 0, x: 191, y: 219, w: 68, value: month },
    { page: 0, x: 301, y: 219, w: 18, value: (f) => dateParts(f).year2 },
  ],
}

// Pacajus: guia simples, valor logo depois do rótulo.
const PACAJUS: ItbiTemplate = {
  id: 'pacajus',
  label: 'Pacajus — Guia de informação para cálculo do ITBI',
  municipios: ['PACAJUS'],
  file: '/itbi/pacajus.pdf',
  slots: [
    { page: 0, x: 136, y: 697, w: 390, value: (f) => join(f.adquirentes.map((p) => p.nome), ' E ') },
    { page: 0, x: 212, y: 675, w: 314, value: (f) => join(f.adquirentes.map((p) => p.cpfCnpj), ' / ') },
    { page: 0, x: 147, y: 654, w: 379, value: (f) => seller(f).nome },
    { page: 0, x: 223, y: 632, w: 303, value: (f) => seller(f).cpfCnpj },
    { page: 0, x: 179, y: 610, w: 347, value: (f) => join([f.imovel.logradouro, f.imovel.numero], ', ') },
    { page: 0, x: 69, y: 589, w: 196, value: (f) => join([f.imovel.complemento, f.imovel.condominio && `COND. ${f.imovel.condominio}`], ' - ') },
    { page: 0, x: 357, y: 589, w: 169, value: (f) => f.imovel.bairro },
    { page: 0, x: 141, y: 567, w: 385, value: (f) => buyer(f).telefone },
    { page: 0, x: 364, y: 153, w: 18, size: 8, value: day },
    { page: 0, x: 395, y: 153, w: 70, size: 8, value: month },
    { page: 0, x: 474, y: 153, w: 24, size: 8, value: year },
  ],
}

// Pacatuba: requerimento corrido, valores sobre as linhas.
const PACATUBA: ItbiTemplate = {
  id: 'pacatuba',
  label: 'Pacatuba — Requerimento de ITBI',
  municipios: ['PACATUBA'],
  file: '/itbi/pacatuba.pdf',
  slots: [
    { page: 0, x: 136, y: 637, w: 395, value: (f) => join(f.adquirentes.map((p) => p.nome), ' E ') },
    { page: 0, x: 117, y: 624, w: 120, value: (f) => buyer(f).cpfCnpj },
    { page: 0, x: 389, y: 624, w: 146, value: (f) => join([documentNumber(buyer(f)), documentIssuer(buyer(f))], ' ') },
    { page: 0, x: 123, y: 611, w: 196, value: (f) => buyer(f).logradouro },
    { page: 0, x: 374, y: 611, w: 96, value: (f) => buyer(f).cidade },
    { page: 0, x: 491, y: 611, w: 42, value: (f) => buyer(f).numero },
    { page: 0, x: 122, y: 598, w: 74, value: (f) => buyer(f).complemento },
    { page: 0, x: 237, y: 598, w: 88, value: (f) => buyer(f).bairro },
    { page: 0, x: 356, y: 598, w: 62, value: (f) => buyer(f).cep },
    { page: 0, x: 64, y: 584, w: 18, value: (f) => buyer(f).telefone.match(/\((\d{2})\)/)?.[1] ?? '' },
    { page: 0, x: 92, y: 584, w: 86, value: (f) => buyer(f).telefone.replace(/^\(\d{2}\)\s*/, '') },
    { page: 0, x: 242, y: 584, w: 255, value: (f) => buyer(f).email.toUpperCase() },
    {
      page: 0,
      x: 137,
      y: 429,
      w: 398,
      size: 8,
      value: (f) =>
        join(
          [
            `IMÓVEL: ${propertyAddress(f)}`,
            f.imovel.matricula && `MATRÍCULA ${f.imovel.matricula}`,
          ],
          ' - ',
        ),
    },
    {
      page: 0,
      x: 60,
      y: 416,
      w: 473,
      size: 8,
      value: (f) =>
        join(
          [
            seller(f).nome && `TRANSMITENTE: ${seller(f).nome} (${seller(f).cpfCnpj})`,
            f.valores.compraVenda && `VALOR: ${money(f.valores.compraVenda)}`,
            f.valores.financiado && `FINANCIADO: ${money(f.valores.financiado)}`,
          ],
          ' - ',
        ),
    },
    { page: 0, x: 252, y: 342, w: 24, size: 8, value: day },
    { page: 0, x: 306, y: 342, w: 50, size: 8, value: month },
    { page: 0, x: 385, y: 342, w: 20, size: 8, value: (f) => dateParts(f).year2 },
  ],
}

// Maracanaú: guia escaneada (576 x 824 pt); valor logo depois do rótulo.
const MARACANAU: ItbiTemplate = {
  id: 'maracanau',
  label: 'Maracanaú — Guia de informações para cálculo do ITBI',
  municipios: ['MARACANAU'],
  file: '/itbi/maracanau.pdf',
  slots: [
    { page: 0, x: 123, y: 699, w: 262, value: (f) => buyer(f).nome },
    { page: 0, x: 431, y: 700, w: 102, value: (f) => buyer(f).cpfCnpj },
    { page: 0, x: 140, y: 685, w: 393, value: (f) => addressWithoutCity(buyer(f)) },
    { page: 0, x: 113, y: 670, w: 48, value: (f) => buyer(f).cep },
    { page: 0, x: 202, y: 670, w: 180, value: (f) => buyer(f).cidade },
    { page: 0, x: 428, y: 670, w: 105, value: (f) => buyer(f).uf },
    { page: 0, x: 123, y: 655, w: 260, value: (f) => buyer(f).email.toUpperCase() },
    { page: 0, x: 414, y: 655, w: 119, value: (f) => buyer(f).telefone },
    { page: 0, x: 123, y: 622, w: 262, value: (f) => seller(f).nome },
    { page: 0, x: 431, y: 623, w: 102, value: (f) => seller(f).cpfCnpj },
    { page: 0, x: 140, y: 608, w: 393, value: (f) => addressWithoutCity(seller(f)) },
    { page: 0, x: 113, y: 593, w: 48, value: (f) => seller(f).cep },
    { page: 0, x: 202, y: 593, w: 180, value: (f) => seller(f).cidade },
    { page: 0, x: 428, y: 593, w: 105, value: (f) => seller(f).uf },
    { page: 0, x: 123, y: 578, w: 260, value: (f) => seller(f).email.toUpperCase() },
    { page: 0, x: 414, y: 578, w: 119, value: (f) => seller(f).telefone },
    { page: 0, x: 154, y: 509, w: 26, size: 7, value: (f) => f.imovel.inscricaoIptu },
    { page: 0, x: 240, y: 509, w: 240, size: 8, value: propertyStreet },
    { page: 0, x: 504, y: 509, w: 36, size: 8, value: (f) => f.imovel.numero },
    { page: 0, x: 113, y: 489, w: 66, size: 8, value: (f) => f.imovel.bairro },
    { page: 0, x: 245, y: 489, w: 115, size: 8, value: (f) => f.imovel.complemento },
    { page: 0, x: 478, y: 489, w: 62, size: 8, value: (f) => f.imovel.tipo },
    { page: 0, x: 81, y: 460, w: 98, size: 8, value: (f) => area(f.imovel.areaTerreno) },
    { page: 0, x: 183, y: 460, w: 80, size: 8, value: (f) => f.imovel.fracaoIdeal },
    { page: 0, x: 302, y: 460, w: 56, size: 8, value: (f) => area(f.imovel.areaPrivativa) },
    { page: 0, x: 361, y: 460, w: 179, size: 8, value: (f) => area(f.imovel.areaTotal) },
    { page: 0, x: 166, y: 427, w: 40, size: 8, value: (f) => f.valores.naoFinanciado },
    { page: 0, x: 306, y: 427, w: 52, size: 8, value: (f) => f.valores.financiado },
    { page: 0, x: 428, y: 427, w: 40, size: 8, value: (f) => f.valores.compraVenda },
    { page: 0, x: 127, y: 253, w: 12, size: 7, value: day },
    { page: 0, x: 170, y: 253, w: 70, size: 7, value: month },
    { page: 0, x: 247, y: 253, w: 22, size: 7, value: year },
  ],
}

export const ITBI_TEMPLATES: ItbiTemplate[] = [
  FORTALEZA,
  FORTALEZA_PMCMV,
  CAUCAIA,
  EUSEBIO,
  HORIZONTE,
  ITAITINGA,
  MARACANAU,
  PACAJUS,
  PACATUBA,
  BARREIRA,
]

export function normalizeCity(city: string) {
  return city
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-–]\s*CE$/i, '')
    .trim()
    .toUpperCase()
}

/** Modelos para esta proposta: o do município do imóvel primeiro; isenção PMCMV só em Fortaleza. */
export function templatesFor(form: ItbiForm): { suggested: ItbiTemplate | null; all: ItbiTemplate[] } {
  const city = normalizeCity(form.imovel.cidade)
  const all = ITBI_TEMPLATES.filter((template) => !template.onlyWhen || template.onlyWhen(form))
  return { suggested: all.find((template) => template.municipios.includes(city)) ?? null, all }
}

export function todayBr(now = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`
}
