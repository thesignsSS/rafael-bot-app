import {
  caixaStatusTone,
  type CaixaBadgeTone,
  type CaixaRegistrationStatus,
  type CaixaRobotStatus,
} from '../lib/caixaRegistrationApi'

// Mesmo padrão dos selos de certidão: fundo translúcido, texto on-surface,
// cor funcional no ponto e na borda.
const TONE_STYLE: Record<CaixaBadgeTone, { badge: string; dot: string }> = {
  emerald: { badge: 'border-emerald-500/30 bg-emerald-500/10', dot: 'bg-emerald-500' },
  sky: { badge: 'border-sky-500/30 bg-sky-500/10', dot: 'bg-sky-500' },
  error: { badge: 'border-error/30 bg-error/10', dot: 'bg-error' },
  amber: { badge: 'border-amber-500/30 bg-amber-500/10', dot: 'bg-amber-500' },
  primary: { badge: 'border-primary/30 bg-primary/10', dot: 'bg-primary' },
  neutral: { badge: 'border-outline-variant bg-surface-container', dot: 'bg-on-surface-variant' },
}

const PULSING: CaixaRegistrationStatus[] = ['extracting', 'running']

export function CaixaStatusBadge({
  status,
  label,
  compact = false,
}: {
  status: CaixaRegistrationStatus
  label: string
  compact?: boolean
}) {
  const style = TONE_STYLE[caixaStatusTone(status)]

  return (
    <span
      title={`Cadastro CAIXA: ${label}`}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold text-on-surface ${style.badge} ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot} ${PULSING.includes(status) ? 'animate-pulse' : ''}`}
        aria-hidden
      />
      {compact ? `CAIXA: ${label}` : label}
    </span>
  )
}

function describeRobotStatus(robot: CaixaRobotStatus | null): {
  tone: CaixaBadgeTone
  label: string
  detail: string
} {
  if (!robot || robot.state === 'never_seen') {
    return {
      tone: 'neutral',
      label: 'Robô CAIXA: nunca conectado',
      detail: 'Instale e inicie o robô no computador dele.',
    }
  }

  if (!robot.online) {
    return {
      tone: 'neutral',
      label: 'Robô CAIXA: desligado',
      detail: `Último sinal em ${new Date(robot.lastSeenAt).toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      })}. Os cadastros esperam na fila.`,
    }
  }

  if (robot.state === 'logged_out') {
    return {
      tone: 'error',
      label: 'Robô CAIXA: sessão caiu',
      detail: 'Clique em "Entrar no CAIXA Aqui" e entre com o seu operador.',
    }
  }

  if (robot.state === 'busy') {
    return { tone: 'primary', label: 'Robô CAIXA: cadastrando', detail: robot.message ?? '' }
  }

  return {
    tone: 'emerald',
    label: robot.operator ? `Robô CAIXA: online (${robot.operator})` : 'Robô CAIXA: online',
    detail: 'Logado e esperando cadastros.',
  }
}

export function CaixaRobotStatusPill({ robot }: { robot: CaixaRobotStatus | null }) {
  const { tone, label, detail } = describeRobotStatus(robot)
  const style = TONE_STYLE[tone]

  return (
    <span
      title={detail}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold text-on-surface ${style.badge}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot} ${tone === 'error' ? 'animate-gentle-pulse' : ''}`}
        aria-hidden
      />
      {label}
    </span>
  )
}
