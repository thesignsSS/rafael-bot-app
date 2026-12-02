import { EXPIRY_WARNING_DAYS, getDaysUntilExpiry } from '../lib/certidoesCatalog'

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('pt-BR')
}

export function CertidaoValidade({ expiresAt }: { expiresAt: string | null }) {
  const days = getDaysUntilExpiry(expiresAt)

  if (!expiresAt || days === null) {
    return <span className="text-body-sm text-on-surface-variant">—</span>
  }

  const hint =
    days < 0
      ? { text: 'Vencida', className: 'text-error font-semibold' }
      : days === 0
        ? { text: 'Vence hoje', className: 'text-amber-600 font-semibold' }
        : days <= EXPIRY_WARNING_DAYS
          ? { text: `Vence em ${days} dia(s)`, className: 'text-amber-600 font-semibold' }
          : { text: `${days} dias restantes`, className: 'text-on-surface-variant' }

  return (
    <div className="flex flex-col">
      <span className="text-body-md text-on-surface">{formatDate(expiresAt)}</span>
      <span className={`text-body-sm ${hint.className}`}>{hint.text}</span>
    </div>
  )
}
