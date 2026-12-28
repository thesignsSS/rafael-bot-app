import { EMPTY_PARTY, type ItbiForm, type ItbiParty } from '../src/pages/propostas/lib/itbi/itbiTypes'

/** Só dados inventados: o repositório é público. */
export const party = (data: Partial<ItbiParty>): ItbiParty => ({ ...EMPTY_PARTY, ...data })

export const MARIA = party({
  nome: 'MARIA TESTE',
  cpfCnpj: '111.111.111-11',
  documentoTipo: 'RG',
  documentoNumero: '123456',
  documentoOrgao: 'SSP',
  documentoUf: 'CE',
  documentoData: '01/02/2010',
  telefone: '(85) 90000-0000',
  email: 'maria@exemplo.com',
  logradouro: 'RUA EXEMPLO',
  numero: '10',
  complemento: 'AP 1',
  bairro: 'CENTRO',
  cidade: 'FORTALEZA',
  uf: 'CE',
  cep: '60000-000',
})
export const JOAO = party({ nome: 'JOAO EXEMPLO DA SILVA', cpfCnpj: '222.222.222-22' })
export const CONSTRUTORA = party({ nome: 'CONSTRUTORA FICTICIA LTDA', cpfCnpj: '11.111.111/0001-11' })

type Changes = {
  imovel?: Partial<ItbiForm['imovel']>
  valores?: Partial<ItbiForm['valores']>
} & Partial<Omit<ItbiForm, 'imovel' | 'valores'>>

export function itbiForm({ imovel, valores, ...rest }: Changes = {}): ItbiForm {
  return {
    numeroProposta: '1',
    produto: '',
    pmcmv: true,
    naturezaTransacao: 'COMPRA E VENDA',
    adquirentes: [MARIA],
    transmitentes: [CONSTRUTORA],
    dataRequerimento: '05/03/2027',
    percentualTransmitido: '100%',
    ...rest,
    imovel: {
      matricula: '9999',
      cartorio: '',
      inscricaoIptu: '7777',
      logradouro: 'RUA DO IMOVEL',
      numero: '22',
      complemento: 'CASA 2',
      bairro: 'BAIRRO NOVO',
      cidade: 'PACAJUS',
      uf: 'CE',
      cep: '62870-000',
      tipo: 'CASA',
      categoria: '',
      descricao: '',
      condominio: '',
      quadra: '3',
      lote: '4',
      areaTerreno: '100,00',
      areaPrivativa: '60,00',
      areaComum: '',
      areaTotal: '60,00',
      fracaoIdeal: '',
      ...imovel,
    },
    valores: {
      compraVenda: '200.000,00',
      financiado: '160.000,00',
      naoFinanciado: '40.000,00',
      recursosProprios: '',
      fgts: '',
      subsidio: '',
      orgaoFinanciador: 'CAIXA',
      avaliacao: '210.000,00',
      ...valores,
    },
  }
}
