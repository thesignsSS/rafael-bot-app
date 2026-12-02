import { CERTIDAO_SITUACAO_LABEL } from '../lib/certidoesCatalog'
import type { CertidaoSituacao } from '../types/certidao'

// Fundo translúcido + texto `on-surface` para funcionar em todos os temas;
// a cor funcional fica no ponto e na borda.
const SITUACAO_STYLE: Record<CertidaoSituacao, { badge: string; dot: string }> = {
  negativa: { badge: 'border-emerald-500/30 bg-emerald-500/10', dot: 'bg-emerald-500' },
  positiva_efeito_negativa: { badge: 'border-sky-500/30 bg-sky-500/10', dot: 'bg-sky-500' },
  positiva: { badge: 'border-error/30 bg-error/10', dot: 'bg-error' },
  regular: { badge: 'border-emerald-500/30 bg-emerald-500/10', dot: 'bg-emerald-500' },
  irregular: { badge: 'border-error/30 bg-error/10', dot: 'bg-error' },
  processando: { badge: 'border-primary/30 bg-primary/10', dot: 'bg-primary animate-pulse' },
  erro: { badge: 'border-amber-500/30 bg-amber-500/10', dot: 'bg-amber-500' },
}

export function CertidaoSituacaoBadge({ status }: { status: CertidaoSituacao }) {
  const style = SITUACAO_STYLE[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold text-on-surface ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden />
      {CERTIDAO_SITUACAO_LABEL[status]}
    </span>
  )
}
