/** Dados do requerimento de ITBI. Espelha `ItbiData` do backend (itbi-espelho.ts). */

export type ItbiParty = {
  nome: string
  cpfCnpj: string
  estadoCivil: string
  documentoTipo: string
  documentoNumero: string
  documentoOrgao: string
  documentoUf: string
  documentoData: string
  telefone: string
  email: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
  cep: string
}

export type ItbiProperty = {
  matricula: string
  cartorio: string
  inscricaoIptu: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
  cep: string
  tipo: string
  categoria: string
  descricao: string
  condominio: string
  quadra: string
  lote: string
  areaTerreno: string
  areaPrivativa: string
  areaComum: string
  areaTotal: string
  fracaoIdeal: string
}

export type ItbiValues = {
  compraVenda: string
  financiado: string
  naoFinanciado: string
  recursosProprios: string
  fgts: string
  subsidio: string
  orgaoFinanciador: string
  /** "Valor Atribuído" da Avaliação de Engenharia no espelho. */
  avaliacao: string
}

export type ItbiData = {
  numeroProposta: string
  produto: string
  pmcmv: boolean
  naturezaTransacao: string
  adquirentes: ItbiParty[]
  transmitentes: ItbiParty[]
  imovel: ItbiProperty
  valores: ItbiValues
}

/** O que a tela de conferência edita e o PDF usa. */
export type ItbiForm = ItbiData & {
  /** Data que vai no "Cidade, __ de ____ de ____" (DD/MM/AAAA); vazio deixa em branco. */
  dataRequerimento: string
  percentualTransmitido: string
}

export type ItbiSource = {
  espelho: { filename: string } | null
  warnings: string[]
  data: ItbiData
}

export const EMPTY_PARTY: ItbiParty = {
  nome: '',
  cpfCnpj: '',
  estadoCivil: '',
  documentoTipo: '',
  documentoNumero: '',
  documentoOrgao: '',
  documentoUf: '',
  documentoData: '',
  telefone: '',
  email: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
  cep: '',
}
