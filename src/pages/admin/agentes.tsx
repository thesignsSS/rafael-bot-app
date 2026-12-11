import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  fetchAgentActivity,
  type AgentActivity,
} from './lib/agentActivityApi'

/**
 * Sala dos agentes: os agentes da Effectus (leitura de documentos, robô CAIXA
 * e leitor de e-mails) trabalhando num escritório animado, com dados reais.
 * Somente administradores.
 */

const POLL_MS = 5000
const WALK_MS = 1800

type AgentId = 'leitora' | 'robo' | 'carteiro'
type Mood = 'working' | 'idle' | 'off' | 'error'

type Desk = { x: number; y: number }
const DESKS: Record<AgentId, Desk> = {
  leitora: { x: 125, y: 262 },
  robo: { x: 340, y: 262 },
  carteiro: { x: 555, y: 262 },
}
/** Sentado ao lado do monitor, com as mãos no teclado. */
const SEAT_OFFSET = { x: -44, y: -22 }

type AgentView = {
  mood: Mood
  bubble: string | null
  /** Para onde está andando (outra mesa) ou null quando sentado. */
  walkTo: AgentId | null
  carrying: boolean
}

const AGENT_INFO: Record<AgentId, { name: string; color: string; dark: string }> = {
  leitora: { name: 'Leitora de documentos', color: '#7F77DD', dark: '#3C3489' },
  robo: { name: 'Robô CAIXA Aqui', color: '#1D9E75', dark: '#085041' },
  carteiro: { name: 'Leitor de e-mails', color: '#D85A30', dark: '#712B13' },
}

function firstNames(name: string, count = 2) {
  return name
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, count)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ')
}

function timeLabel(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

/** O que cada agente está fazendo, a partir dos dados do servidor. */
function describe(activity: AgentActivity): Record<AgentId, Pick<AgentView, 'mood' | 'bubble'>> {
  const { robot, running, reading, email, counts } = activity

  const robo: Pick<AgentView, 'mood' | 'bubble'> =
    robot.state === 'never_seen' || !robot.online
      ? { mood: 'off', bubble: 'Desligado: ligue o robô no computador' }
      : robot.state === 'logged_out'
        ? { mood: 'error', bubble: 'Sessão da Caixa caiu: entre pelo site' }
        : running
          ? {
              mood: 'working',
              bubble: `Cadastrando ${firstNames(running.clientName)}${
                running.person !== 'Proponente principal' ? ` (${running.person.toLowerCase()})` : ''
              }`,
            }
          : counts.queued > 0
            ? { mood: 'working', bubble: `Pegando o próximo da fila (${counts.queued})` }
            : { mood: 'idle', bubble: 'Esperando cadastros' }

  const leitora: Pick<AgentView, 'mood' | 'bubble'> =
    reading.length > 0
      ? {
          mood: 'working',
          bubble: `Lendo documentos de ${firstNames(reading[0].clientName)}${
            reading.length > 1 ? ` (+${reading.length - 1})` : ''
          }`,
        }
      : { mood: 'idle', bubble: 'Esperando documentos' }

  const carteiro: Pick<AgentView, 'mood' | 'bubble'> = !email || !email.configured
    ? { mood: 'off', bubble: 'E-mail não configurado' }
    : email.running
      ? { mood: 'working', bubble: 'Procurando respostas da agência' }
      : email.lastError
        ? { mood: 'error', bubble: 'Não consegui ler a caixa de e-mail' }
        : {
            mood: 'idle',
            bubble: email.lastFinishedAt
              ? `Última busca ${timeLabel(email.lastFinishedAt)}: ${email.lastRecorded ?? 0} resposta(s)`
              : 'Esperando a próxima busca (07h às 20h)',
          }

  return { leitora, robo, carteiro }
}

const SCENE_CSS = `
.sala-typing .arm-l{animation:sala-tap .32s ease-in-out infinite}
.sala-typing .arm-r{animation:sala-tap .32s ease-in-out infinite .16s}
.sala-walking .agent-body{animation:sala-step .36s ease-in-out infinite}
.sala-walking .arm-l{animation:sala-tap .36s ease-in-out infinite}
.sala-walking .arm-r{animation:sala-tap .36s ease-in-out infinite .18s}
.sala-idle .agent-body{animation:sala-breathe 3s ease-in-out infinite}
.sala-screen-on{animation:sala-flicker 1.4s ease-in-out infinite}
.sala-alert{animation:sala-blink 1s steps(2) infinite}
@keyframes sala-tap{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
@keyframes sala-step{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes sala-breathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}
@keyframes sala-flicker{0%,100%{opacity:.9}50%{opacity:.65}}
@keyframes sala-blink{0%{opacity:1}100%{opacity:.25}}
@media (prefers-reduced-motion: reduce){.sala-typing *,.sala-walking *,.sala-idle *,.sala-screen-on,.sala-alert{animation:none!important}}
`

/** Quebra o texto do balão em até duas linhas. */
function wrap(text: string, max = 28): string[] {
  const lines: string[] = []
  let line = ''

  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max && line) {
      lines.push(line)
      line = word
    } else {
      line = (line + ' ' + word).trim()
    }
  }

  lines.push(line)
  return lines.length > 2 ? [lines[0], `${lines[1].slice(0, max - 1)}…`] : lines
}

function Bubble({ x, y, text, tone }: { x: number; y: number; text: string; tone: 'normal' | 'error' }) {
  const lines = wrap(text)
  const width = Math.max(...lines.map((line) => line.length)) * 6.2 + 18
  const height = lines.length * 15 + 10
  const top = y + 24 - height
  const left = Math.min(Math.max(x - width / 2, 6), 680 - width - 6)
  const fill = tone === 'error' ? '#FCEBEB' : '#FFFFFF'
  const stroke = tone === 'error' ? '#E24B4A' : '#B4B2A9'
  const color = tone === 'error' ? '#791F1F' : '#2C2C2A'

  return (
    <g transform={`translate(${left} ${top})`}>
      <rect width={width} height={height} rx={8} fill={fill} stroke={stroke} />
      <path
        d={`M${x - left - 6} ${height} L${x - left} ${height + 8} L${x - left + 6} ${height}`}
        fill={fill}
        stroke={stroke}
      />
      <rect x={x - left - 5} y={height - 2} width={10} height={3} fill={fill} />
      {lines.map((line, index) => (
        <text key={index} x={9} y={17 + index * 15} fontSize={11.5} fill={color}>
          {line}
        </text>
      ))}
    </g>
  )
}

function DeskShape({ desk, name, color, screenOn, stack }: {
  desk: Desk
  name: string
  color: string
  screenOn: boolean
  stack: number
}) {
  return (
    <g transform={`translate(${desk.x} ${desk.y})`}>
      <rect x={-26} y={-30} width={52} height={34} rx={3} fill="#2C2C2A" />
      <rect
        x={-22}
        y={-26}
        width={44}
        height={26}
        rx={2}
        fill={screenOn ? color : '#5F5E5A'}
        className={screenOn ? 'sala-screen-on' : undefined}
      />
      {screenOn
        ? [0, 1, 2].map((line) => (
            <rect key={line} x={-18} y={-22 + line * 7} width={12 + ((line * 7) % 16)} height={3} rx={1} fill="#fff" opacity={0.8} />
          ))
        : null}
      <rect x={-4} y={4} width={8} height={5} fill="#444441" />
      <rect x={-62} y={8} width={124} height={34} rx={4} fill="#BA7517" />
      <rect x={-62} y={8} width={124} height={6} rx={2} fill="#854F0B" />
      <rect x={-56} y={42} width={6} height={20} fill="#854F0B" />
      <rect x={50} y={42} width={6} height={20} fill="#854F0B" />
      <rect x={-58} y={9} width={28} height={4} rx={1} fill="#F1EFE8" />
      {Array.from({ length: Math.min(stack, 6) }).map((_, index) => (
        <rect key={index} x={32} y={4 - index * 3} width={22} height={4} rx={1} fill="#fff" stroke="#B4B2A9" />
      ))}
      <text x={0} y={78} textAnchor="middle" fontSize={12} fontWeight={600} fill="currentColor">
        {name}
      </text>
    </g>
  )
}

function Person({ id, view, position }: { id: AgentId; view: AgentView; position: { x: number; y: number } }) {
  const { color, dark } = AGENT_INFO[id]
  const sitting = view.walkTo === null
  const className = !sitting
    ? 'sala-walking'
    : view.mood === 'working'
      ? 'sala-typing'
      : view.mood === 'off'
        ? ''
        : 'sala-idle'

  return (
    <g
      style={{
        transform: `translate(${position.x}px, ${position.y}px)`,
        transition: `transform ${WALK_MS}ms ease-in-out`,
        opacity: view.mood === 'off' ? 0.45 : 1,
      }}
    >
      <g className={className}>
        <g className="agent-body">
          <rect x={-13} y={-2} width={26} height={30} rx={9} fill={color} />
          {id === 'robo' ? (
            <>
              <rect x={-12} y={-28} width={24} height={22} rx={5} fill="#9FE1CB" stroke={dark} />
              <circle cx={-5} cy={-18} r={3} fill={view.mood === 'off' ? '#888780' : dark} />
              <circle cx={5} cy={-18} r={3} fill={view.mood === 'off' ? '#888780' : dark} />
              <line x1={0} y1={-28} x2={0} y2={-35} stroke={dark} strokeWidth={2} />
              <circle
                cx={0}
                cy={-36}
                r={3}
                fill={view.mood === 'error' ? '#E24B4A' : view.mood === 'working' ? '#97C459' : '#B4B2A9'}
                className={view.mood === 'working' || view.mood === 'error' ? 'sala-alert' : undefined}
              />
            </>
          ) : (
            <>
              <circle cx={0} cy={-16} r={12} fill="#F5C4B3" />
              <path d="M-12 -18 Q0 -34 12 -18 Q6 -26 -12 -18" fill={dark} />
              <circle cx={-4} cy={-15} r={1.6} fill="#2C2C2A" />
              <circle cx={4} cy={-15} r={1.6} fill="#2C2C2A" />
              {id === 'carteiro' ? <rect x={-13} y={-31} width={26} height={6} rx={2} fill={dark} /> : null}
            </>
          )}
          <rect className="arm-l" x={-19} y={2} width={7} height={18} rx={3} fill={dark} />
          <rect className="arm-r" x={12} y={2} width={7} height={18} rx={3} fill={dark} />
          {view.carrying ? (
            <g>
              <rect x={-9} y={6} width={18} height={22} rx={2} fill="#fff" stroke="#B4B2A9" />
              <line x1={-5} y1={12} x2={5} y2={12} stroke="#B4B2A9" />
              <line x1={-5} y1={17} x2={5} y2={17} stroke="#B4B2A9" />
            </g>
          ) : null}
        </g>
      </g>
    </g>
  )
}

export default function AdminAgentesPage() {
  const { currentUserProfile } = useAuth()
  const [activity, setActivity] = useState<AgentActivity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const [walks, setWalks] = useState<Partial<Record<AgentId, { to: AgentId; back: boolean; note: string }>>>({})
  const [stacks, setStacks] = useState<Record<AgentId, number>>({ leitora: 0, robo: 0, carteiro: 0 })
  const [flash, setFlash] = useState<Partial<Record<AgentId, string>>>({})
  const previous = useRef<AgentActivity | null>(null)
  const timers = useRef<number[]>([])

  useDocumentTitle('Sala dos agentes | Effectus')

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  function later(ms: number, run: () => void) {
    timers.current.push(window.setTimeout(run, ms))
  }

  /** Um agente leva um papel até a mesa de outro e volta. */
  function deliver(from: AgentId, to: AgentId, note: string) {
    setWalks((current) => (current[from] ? current : { ...current, [from]: { to, back: false, note } }))
    later(WALK_MS + 200, () => {
      setStacks((current) => ({ ...current, [to]: current[to] + 1 }))
      setFlash((current) => ({ ...current, [to]: 'Recebido!' }))
      setWalks((current) => (current[from] ? { ...current, [from]: { ...current[from]!, back: true } } : current))
    })
    later(WALK_MS * 2 + 400, () => {
      setWalks((current) => {
        const next = { ...current }
        delete next[from]
        return next
      })
      setFlash((current) => ({ ...current, [to]: undefined }))
    })
    later(15_000, () => setStacks((current) => ({ ...current, [to]: Math.max(0, current[to] - 1) })))
  }

  function say(agent: AgentId, text: string, ms = 5000) {
    setFlash((current) => ({ ...current, [agent]: text }))
    later(ms, () => setFlash((current) => (current[agent] === text ? { ...current, [agent]: undefined } : current)))
  }

  useEffect(() => {
    const userId = currentUserProfile?.id
    if (!userId) return
    let alive = true

    async function load() {
      try {
        const next = await fetchAgentActivity(userId!)
        if (!alive) return
        const before = previous.current

        if (before) {
          const statusById = new Map(next.recent.map((job) => [job.id, job]))

          // Leitura terminou e foi para a fila do robô: a leitora leva o papel.
          for (const job of before.reading) {
            const now = statusById.get(job.id)
            if (now && (now.status === 'queued' || now.status === 'running')) {
              deliver('leitora', 'robo', `Documentos de ${firstNames(job.clientName)}`)
            } else if (now && now.status === 'missing_data') {
              say('leitora', `Faltam dados de ${firstNames(job.clientName)}`)
            }
          }

          // O robô terminou o cadastro que estava fazendo.
          if (before.running && before.running.id !== next.running?.id) {
            const done = statusById.get(before.running.id)
            if (done) {
              say('robo', done.status === 'completed' || done.status === 'already_registered'
                ? `Concluído: ${firstNames(before.running.clientName)}!`
                : `${done.statusLabel}: ${firstNames(before.running.clientName)}`)
            }
          }

          // Chegou resposta da agência por e-mail.
          if (
            next.email?.lastFinishedAt &&
            next.email.lastFinishedAt !== before.email?.lastFinishedAt &&
            (next.email.lastRecorded ?? 0) > 0
          ) {
            deliver('carteiro', 'leitora', 'Resposta da agência')
          }
        }

        previous.current = next
        setActivity(next)
        setError(null)
      } catch (loadError) {
        if (alive) setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar os agentes.')
      }
    }

    void load()
    const id = window.setInterval(() => void load(), POLL_MS)
    return () => {
      alive = false
      window.clearInterval(id)
    }
    // deliver/say só mexem em estado local; a busca depende apenas do usuário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserProfile?.id])

  const described = activity ? describe(activity) : null
  const agents = (Object.keys(DESKS) as AgentId[]).map((id) => {
    const walk = walks[id]
    const base = described?.[id] ?? { mood: 'idle' as Mood, bubble: 'Carregando…' }
    const view: AgentView = {
      mood: base.mood,
      bubble: flash[id] ?? (walk && !walk.back ? `Levando: ${walk.note}` : base.bubble),
      walkTo: walk && !walk.back ? walk.to : null,
      carrying: Boolean(walk && !walk.back),
    }
    const target = view.walkTo ? DESKS[view.walkTo] : DESKS[id]
    const position = view.walkTo
      ? { x: target.x + (target.x > DESKS[id].x ? -78 : 78), y: target.y - 26 }
      : { x: target.x + SEAT_OFFSET.x, y: target.y + SEAT_OFFSET.y }
    return { id, view, position }
  })

  const hour = (now.getHours() % 12) * 30 + now.getMinutes() / 2
  const minute = now.getMinutes() * 6
  const counts = activity?.counts

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6">
      <style>{SCENE_CSS}</style>
      <section className="rounded-[28px] border border-outline-variant bg-[linear-gradient(135deg,var(--color-surface-container-lowest)_0%,var(--color-surface-container-low)_100%)] p-6 shadow-[0px_10px_32px_rgba(19,27,46,0.08)] sm:p-8">
        <p className="text-label-sm font-semibold uppercase tracking-[0.16em] text-primary/80">Administração</p>
        <h1 className="mt-2 text-headline-xl font-semibold text-on-surface">Sala dos agentes</h1>
        <p className="mt-3 max-w-3xl text-body-md text-on-surface-variant">
          Os agentes da Effectus trabalhando ao vivo: a leitura dos documentos das propostas, o robô que
          cadastra no CAIXA Aqui e o leitor das respostas da agência por e-mail. Atualiza a cada 5 segundos.
        </p>
      </section>

      {error ? (
        <div className="rounded-2xl border border-error/30 bg-error-container/40 p-4 text-body-sm text-on-error-container">
          {error}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-[28px] border border-outline-variant bg-surface-container-lowest p-3 text-on-surface sm:p-4">
        <svg viewBox="0 0 680 430" className="block h-auto w-full rounded-2xl" role="img" aria-label="Escritório com os agentes da Effectus trabalhando">
          <rect width={680} height={430} fill="#F1EFE8" />
          <rect width={680} height={120} fill="#D3D1C7" />
          <rect y={118} width={680} height={3} fill="#B4B2A9" />
          {[60, 500].map((x) => (
            <g key={x}>
              <rect x={x} y={22} width={120} height={70} rx={4} fill="#B5D4F4" stroke="#85B7EB" />
              <line x1={x + 60} y1={22} x2={x + 60} y2={92} stroke="#85B7EB" />
              <line x1={x} y1={57} x2={x + 120} y2={57} stroke="#85B7EB" />
            </g>
          ))}
          <circle cx={160} cy={38} r={8} fill="#FAC775" />
          <g transform="translate(340 52)">
            <circle r={24} fill="#FFFFFF" stroke="#888780" strokeWidth={2} />
            <line x1={0} y1={0} x2={0} y2={-12} stroke="#2C2C2A" strokeWidth={3} strokeLinecap="round" transform={`rotate(${hour})`} />
            <line x1={0} y1={0} x2={0} y2={-18} stroke="#5F5E5A" strokeWidth={2} strokeLinecap="round" transform={`rotate(${minute})`} />
          </g>
          <text x={340} y={106} textAnchor="middle" fontSize={11} fill="#5F5E5A">Effectus</text>
          {[
            { x: 214, label: 'Fila', value: counts?.queued ?? 0, color: '#2C2C2A' },
            { x: 262, label: 'Faltam', value: counts?.missingData ?? 0, color: '#854F0B' },
            { x: 386, label: 'Conferir', value: (counts?.toReview ?? 0) + (counts?.failed ?? 0), color: '#A32D2D' },
            { x: 434, label: 'Hoje', value: counts?.doneToday ?? 0, color: '#0F6E56' },
          ].map((board) => (
            <g key={board.label} transform={`translate(${board.x} 34)`}>
              <rect width={40} height={56} rx={3} fill="#FFFFFF" stroke="#B4B2A9" />
              <text x={20} y={15} textAnchor="middle" fontSize={9} fill="#5F5E5A">{board.label}</text>
              <text x={20} y={42} textAnchor="middle" fontSize={20} fontWeight={600} fill={board.color}>{board.value}</text>
            </g>
          ))}
          {[24, 656].map((x) => (
            <g key={x} transform={`translate(${x} 380)`}>
              <rect x={-10} width={20} height={22} rx={3} fill="#D85A30" />
              <ellipse cx={-6} cy={-6} rx={7} ry={12} fill="#639922" />
              <ellipse cx={6} cy={-8} rx={7} ry={13} fill="#3B6D11" />
            </g>
          ))}
          <g color="#2C2C2A">
            {(Object.keys(DESKS) as AgentId[]).map((id) => {
              const agent = agents.find((item) => item.id === id)!
              return (
                <DeskShape
                  key={id}
                  desk={DESKS[id]}
                  name={AGENT_INFO[id].name}
                  color={AGENT_INFO[id].color}
                  screenOn={agent.view.mood === 'working' && agent.view.walkTo === null}
                  stack={stacks[id] + (id === 'robo' ? Math.min(counts?.queued ?? 0, 4) : 0)}
                />
              )
            })}
          </g>
          {agents.map((agent) => (
            <Person key={agent.id} id={agent.id} view={agent.view} position={agent.position} />
          ))}
          {agents.map((agent) =>
            agent.view.bubble ? (
              <Bubble
                key={agent.id}
                x={agent.position.x}
                y={agent.position.y - (agent.view.walkTo ? 112 : 78)}
                text={agent.view.bubble}
                tone={agent.view.mood === 'error' && !flash[agent.id] ? 'error' : 'normal'}
              />
            ) : null,
          )}
        </svg>
      </section>

      <section className="rounded-[28px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
        <h2 className="text-title-lg font-semibold text-on-surface">Últimas 24 horas</h2>
        {activity && activity.recent.length === 0 ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">Nenhum cadastro mexido nas últimas 24 horas.</p>
        ) : null}
        <ul className="mt-3 divide-y divide-outline-variant">
          {(activity?.recent ?? []).map((job) => (
            <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
              <Link to={`/propostas/${job.proposalId}`} className="min-w-0 truncate text-body-md text-on-surface hover:text-primary">
                {firstNames(job.clientName, 3)}
              </Link>
              <span className="flex shrink-0 items-center gap-3 text-body-sm text-on-surface-variant">
                <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-sm text-on-surface">
                  {job.statusLabel}
                </span>
                {timeLabel(job.updatedAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
