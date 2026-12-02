export type DocumentType = 'cpf' | 'cnpj'

export type CertidaoTipo =
  | 'federal'
  | 'trabalhista'
  | 'fgts'
  | 'estadual'
  | 'municipal'

export type CertidaoSituacao =
  | 'negativa'
  | 'positiva_efeito_negativa'
  | 'positiva'
  | 'regular'
  | 'irregular'
  | 'processando'
  | 'erro'

export type Certidao = {
  id: string
  type: CertidaoTipo
  document: string
  documentType: DocumentType
  holderName: string | null
  status: CertidaoSituacao
  /** Mensagem do órgão ou do fornecedor (ex.: motivo do erro). */
  statusDetail: string | null
  /** Código de controle impresso na certidão, para validação no site do órgão. */
  controlCode: string | null
  issuedAt: string | null
  expiresAt: string | null
  hasPdf: boolean
  proposalId: string | null
  requestedByName: string | null
  createdAt: string
}

export type CertidoesListResponse = {
  items: Certidao[]
  total: number
  page: number
  pageSize: number
}

export type RequestCertidoesPayload = {
  document: string
  documentType: DocumentType
  holderName?: string
  /** aaaa-mm-dd. Obrigatória para emitir a Federal de CPF (exigência da Receita). */
  birthDate?: string
  types: CertidaoTipo[]
  proposalId?: string
  /** Quando true, ignora certidões ainda válidas e força nova emissão. */
  forceRefresh?: boolean
}

export type RequestCertidoesResponse = {
  items: Certidao[]
  /** IDs devolvidos do histórico (ainda válidos) em vez de nova consulta paga. */
  reusedIds: string[]
}
