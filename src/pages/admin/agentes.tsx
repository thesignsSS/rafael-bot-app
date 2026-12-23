import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/auth-context'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { fetchAgentActivity, type AgentActivity } from './lib/agentActivityApi'
import { CaixaWeeklySummarySection } from './components/CaixaWeeklySummarySection'
import { createCopaTalk, type Chat } from './lib/copaChats'
import {
  createSims,
  deliver,
  chatting,
  endCoffeeBreak,
  idleForBreak,
  onBreak,
  refillCoffee,
  startCoffeeBreak,
  renderOffice,
  step,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  type AgentId,
  type AgentTarget,
} from './lib/isoOffice'

/**
 * Sala dos agentes: escritório isométrico com os agentes da Effectus
 * (leitura de documentos, robô CAIXA, leitor de e-mails, validador de renda e
 * agente de triagem de falhas e assistente virtual) movidos pelos
 * dados reais. Quem está trabalhando fica na mesa; quem está parado vai
 * para a copa. Somente administradores.
 */

const POLL_MS = 5000
const MIN_ZOOM = 1
const MAX_ZOOM = 4
const ZOOM_STEP = 1.4

type View = { zoom: number; cx: number; cy: number }
const FULL_VIEW: View = { zoom: 1, cx: VIEW_WIDTH / 2, cy: VIEW_HEIGHT / 2 }

/** Mantém o pedaço visível dentro do escritório. */
function clampView(view: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom))
  const halfW = VIEW_WIDTH / zoom / 2
  const halfH = VIEW_HEIGHT / zoom / 2
  return {
    zoom,
    cx: Math.min(VIEW_WIDTH - halfW, Math.max(halfW, view.cx)),
    cy: Math.min(VIEW_HEIGHT - halfH, Math.max(halfH, view.cy)),
  }
}
const FLASH_MS = 5000
const PAPER_MS = 15_000
/** Sem trabalho por esse tempo, quem está parado vai para a roda de café da copa. */
const CHAT_AFTER_IDLE_MS = 15_000
const CHAT_TICK_MS = 1_000
const CHAT_LINE_MS = 5_000
/** A cada tantas conversas, alguém vai encher a xícara de novo. */
const REFILL_EVERY = 3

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
function describe(activity: AgentActivity): Record<AgentId, Omit<AgentTarget, 'flash'>> {
  const { robot, running, reading, email, counts } = activity

  const robo: Omit<AgentTarget, 'flash'> =
    robot.state === 'never_seen' || !robot.online
      ? { mood: 'off', task: 'desligado: ligue o robô no computador' }
      : robot.state === 'logged_out'
        ? { mood: 'error', task: 'sessão da Caixa caiu: entre pelo site' }
        : running
          ? {
              mood: 'working',
              task: `cadastrando ${firstNames(running.clientName)}${
                running.person !== 'Proponente principal' ? ` (${running.person.toLowerCase()})` : ''
              }`,
            }
          : counts.queued > 0
            ? { mood: 'working', task: `pegando o próximo da fila (${counts.queued})` }
            : { mood: 'idle', task: 'na copa · esperando cadastros' }

  const leitora: Omit<AgentTarget, 'flash'> =
    reading.length > 0
      ? {
          mood: 'working',
          task: `lendo documentos de ${firstNames(reading[0].clientName)}${
            reading.length > 1 ? ` (+${reading.length - 1})` : ''
          }`,
        }
      : { mood: 'idle', task: 'na copa · esperando documentos' }

  const carteiro: Omit<AgentTarget, 'flash'> =
    !email || !email.configured
      ? { mood: 'off', task: 'e-mail não configurado' }
      : email.running
        ? { mood: 'working', task: 'procurando respostas da agência' }
        : email.lastError
          ? { mood: 'error', task: 'não consegui ler a caixa de e-mail' }
          : {
              mood: 'idle',
              task: email.lastFinishedAt
                ? `na copa · última busca ${timeLabel(email.lastFinishedAt)}`
                : 'na copa · busca das 07h às 20h',
            }

  const validation = activity.validation
  const validador: Omit<AgentTarget, 'flash'> =
    validation && validation.filling.length > 0
      ? {
          mood: 'working',
          task: `preenchendo a validação de ${firstNames(validation.filling[0].clientName)}${
            validation.filling.length > 1 ? ` (+${validation.filling.length - 1})` : ''
          }`,
        }
      : {
          mood: 'idle',
          task:
            validation && validation.doneToday > 0
              ? `na copa · ${validation.doneToday} ${validation.doneToday === 1 ? 'validação' : 'validações'} hoje`
              : 'na copa · esperando validações',
        }

  const triage = activity.triage
  const lastAgent = triage?.lastAgentAt ? new Date(triage.lastAgentAt).getTime() : 0
  const triagem: Omit<AgentTarget, 'flash'> = !triage
    ? { mood: 'off', task: 'monitor de falhas desligado' }
    : Date.now() - lastAgent < TRIAGE_ACTIVE_MS
      ? { mood: 'working', task: triage.lastAgentAction ?? 'investigando falhas' }
      : triage.fresh > 0
        ? {
            mood: 'idle',
            task: `na copa · ${triage.fresh} ${triage.fresh === 1 ? 'falha nova' : 'falhas novas'} (8h e 14h)`,
          }
        : triage.proposed > 0
          ? {
              mood: 'idle',
              task: `na copa · ${triage.proposed} ${triage.proposed === 1 ? 'correção' : 'correções'} p/ aprovar`,
            }
          : { mood: 'idle', task: 'na copa · nenhuma falha nova' }

  const chat = activity.assistant
  const assistente: Omit<AgentTarget, 'flash'> =
    chat && chat.answering.length > 0
      ? {
          mood: 'working',
          task: `respondendo ${chat.answering[0]}${chat.answering.length > 1 ? ` (+${chat.answering.length - 1})` : ''}`,
        }
      : {
          mood: 'idle',
          task:
            chat && chat.answeredToday > 0
              ? `na copa · ${chat.answeredToday} ${chat.answeredToday === 1 ? 'resposta' : 'respostas'} hoje`
              : 'na copa · esperando perguntas',
        }

  const security = activity.security
  const lastSecurityAgent = security?.lastAgentAt ? new Date(security.lastAgentAt).getTime() : 0
  const seguranca: Omit<AgentTarget, 'flash'> = !security
    ? { mood: 'off', task: 'vigia de segurança desligado' }
    : Date.now() - lastSecurityAgent < TRIAGE_ACTIVE_MS
      ? { mood: 'working', task: security.lastAgentAction ?? 'procurando brechas' }
      : security.fresh > 0
      ? {
          mood: 'error',
          task: `${security.fresh} ${security.fresh === 1 ? 'alerta novo' : 'alertas novos'}: veja em Falhas`,
        }
      : security.watching
        ? { mood: 'working', task: security.open > 0 ? `vigiando · ${security.open} em análise` : 'vigiando o servidor' }
        : { mood: 'idle', task: 'na copa · vigia parado' }

  return { leitora, robo, carteiro, validador, triagem, assistente, seguranca }
}

/** O agente de triagem roda no PC do robô às 8h e 14h; trabalhando = falou com o servidor há pouco. */
const TRIAGE_ACTIVE_MS = 3 * 60_000

/** O que o validador fez em cada validação preenchida. */
function validationSummary(run: { documents: number; fields: number; failed: boolean }) {
  if (run.failed) return 'Não consegui preencher'
  const parts = []
  if (run.documents > 0) parts.push(`${run.documents} ${run.documents === 1 ? 'documento' : 'documentos'}`)
  if (run.fields > 0) parts.push(`${run.fields} ${run.fields === 1 ? 'campo' : 'campos'}`)
  return parts.length > 0 ? parts.join(' · ') : 'Preenchida'
}

type AdminAgentesPageProps = {
  /** Aba separada (/admin/agentes/tela): só o escritório e os números, em tela cheia. */
  standalone?: boolean
}

export default function AdminAgentesPage({ standalone = false }: AdminAgentesPageProps) {
  const { currentUserProfile } = useAuth()
  const [activity, setActivity] = useState<AgentActivity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>(FULL_VIEW)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const drag = useRef<{ x: number; y: number; view: View } | null>(null)
  const sceneRef = useRef<SVGGElement | null>(null)
  const sims = useRef(createSims())
  const targets = useRef<Record<AgentId, AgentTarget>>({
    leitora: { mood: 'idle', task: 'carregando…', flash: null },
    robo: { mood: 'idle', task: 'carregando…', flash: null },
    carteiro: { mood: 'idle', task: 'carregando…', flash: null },
    validador: { mood: 'idle', task: 'carregando…', flash: null },
    triagem: { mood: 'idle', task: 'carregando…', flash: null },
    assistente: { mood: 'idle', task: 'carregando…', flash: null },
    seguranca: { mood: 'idle', task: 'carregando…', flash: null },
  })
  const papers = useRef<Record<AgentId, number>>({
    leitora: 0,
    robo: 0,
    carteiro: 0,
    validador: 0,
    triagem: 0,
    assistente: 0,
    seguranca: 0,
  })
  const previous = useRef<AgentActivity | null>(null)
  const timers = useRef<number[]>([])
  const ready = useRef(false)

  useDocumentTitle('Sala dos agentes | Effectus')

  // Sem trabalho: quem está parado vai para a mesinha da copa, toma café e bate papo
  // até chegar trabalho. Os papos são montados na hora (lib/copaChats), sobre todos os
  // processos da Effectus e o movimento real do sistema.
  useEffect(() => {
    let idleSince: number | null = null
    const talk = createCopaTalk()
    let script: Chat | null = null
    let line = 0
    let nextLineAt = 0
    let chatsDone = 0
    const pending: number[] = []
    const ids = Object.keys(targets.current) as AgentId[]

    const say = (id: AgentId, text: string) => {
      targets.current[id].flash = text
      pending.push(
        window.setTimeout(() => {
          if (targets.current[id].flash === text) targets.current[id].flash = null
        }, CHAT_LINE_MS - 300),
      )
    }

    const tick = () => {
      if (!ready.current) return
      const now = Date.now()
      const sims_ = sims.current
      const onBreakNow = ids.filter((id) => onBreak(sims_, id))
      const free = idleForBreak(sims_, targets.current)

      // Só um sobrou na roda (os outros foram trabalhar): volta para o sofá.
      if (onBreakNow.length === 1 && free.length === 0) {
        endCoffeeBreak(sims_)
        return
      }

      // Começa a roda (ou entra nela) depois de um tempinho sem trabalho.
      if (free.length > 0 && free.length + onBreakNow.length >= 2) {
        idleSince ??= now
        if (onBreakNow.length > 0 || now - idleSince >= CHAT_AFTER_IDLE_MS) {
          startCoffeeBreak(sims_, free)
          nextLineAt = Math.max(nextLineAt, now + 2_000)
        }
      } else if (onBreakNow.length === 0) {
        idleSince = null
      }

      // Fala a próxima frase quando pelo menos dois já estão na roda.
      const inCircle = ids.filter((id) => chatting(sims_, id))
      if (inCircle.length < 2 || now < nextLineAt) return

      script ??= talk.next(previous.current)
      const [who, text] = script[line]
      say(inCircle[who % inCircle.length], text)
      line += 1
      nextLineAt = now + CHAT_LINE_MS

      if (line >= script.length) {
        // Fim do assunto: uma pausa e outro assunto (sem repetir o mesmo em seguida).
        line = 0
        script = null
        chatsDone += 1
        nextLineAt = now + CHAT_LINE_MS * 2
        if (chatsDone % REFILL_EVERY === 0) {
          const thirsty = inCircle[Math.floor(Math.random() * inCircle.length)]
          say(thirsty, 'vou pegar mais café')
          pending.push(window.setTimeout(() => refillCoffee(sims.current, thirsty), 1_500))
        }
      }
    }

    const id = window.setInterval(tick, CHAT_TICK_MS)
    return () => {
      window.clearInterval(id)
      pending.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  // Animação: um quadro por vez, direto no SVG (sem re-render do React).
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let time = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      time += reduced ? 0 : dt
      if (ready.current) step(sims.current, targets.current, reduced ? 1 : dt)
      if (sceneRef.current) {
        sceneRef.current.innerHTML = renderOffice(sims.current, targets.current, papers.current, time)
      }
      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    const pending = timers.current
    return () => {
      cancelAnimationFrame(frame)
      pending.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  useEffect(() => {
    const userId = currentUserProfile?.id
    if (!userId) return
    let alive = true

    const later = (ms: number, run: () => void) => {
      timers.current.push(window.setTimeout(run, ms))
    }

    const say = (agent: AgentId, text: string) => {
      targets.current[agent].flash = text
      later(FLASH_MS, () => {
        if (targets.current[agent].flash === text) targets.current[agent].flash = null
      })
    }

    const handOver = (from: AgentId, to: AgentId) => {
      deliver(sims.current, from, to, targets.current[from].mood, () => {
        papers.current[to] += 1
        say(to, 'recebido, obrigado!')
        later(PAPER_MS, () => {
          papers.current[to] = Math.max(0, papers.current[to] - 1)
        })
      })
    }

    async function load() {
      try {
        const next = await fetchAgentActivity(userId!)
        if (!alive) return
        const described = describe(next)

        for (const id of Object.keys(described) as AgentId[]) {
          targets.current[id] = { ...described[id], flash: targets.current[id].flash }
        }

        const before = previous.current
        if (before) {
          const byId = new Map(next.recent.map((job) => [job.id, job]))

          // Leitura terminou e foi para a fila do robô: a leitora leva o papel.
          for (const job of before.reading) {
            const now = byId.get(job.id)
            if (now && (now.status === 'queued' || now.status === 'running')) {
              handOver('leitora', 'robo')
            } else if (now && now.status === 'missing_data') {
              say('leitora', `faltam dados de ${firstNames(job.clientName)}`)
            }
          }

          // O robô terminou o cadastro que estava fazendo.
          if (before.running && before.running.id !== next.running?.id) {
            const done = byId.get(before.running.id)
            if (done) {
              say(
                'robo',
                done.status === 'completed' || done.status === 'already_registered'
                  ? `concluído: ${firstNames(before.running.clientName)}!`
                  : `${done.statusLabel.toLowerCase()}: ${firstNames(before.running.clientName)}`,
              )
            }
          }

          // Chegou resposta da agência por e-mail.
          if (
            next.email?.lastFinishedAt &&
            next.email.lastFinishedAt !== before.email?.lastFinishedAt &&
            (next.email.lastRecorded ?? 0) > 0
          ) {
            handOver('carteiro', 'leitora')
          }

          // O validador terminou de preencher uma validação de renda.
          const lastRun = next.validation?.recent[0]
          if (lastRun && lastRun.finishedAt !== before.validation?.recent[0]?.finishedAt) {
            say(
              'validador',
              lastRun.failed
                ? `não consegui: ${firstNames(lastRun.clientName)}`
                : `validação pronta: ${firstNames(lastRun.clientName)}!`,
            )
          }

          // O agente de triagem gravou correção para o escritório aprovar.
          if ((next.triage?.proposed ?? 0) > (before.triage?.proposed ?? 0)) {
            say('triagem', 'correção proposta: veja em Falhas')
          } else if ((next.triage?.fresh ?? 0) > (before.triage?.fresh ?? 0)) {
            say('triagem', 'anotei uma falha nova')
          }

          // O vigia de segurança anotou um alerta novo.
          if ((next.security?.fresh ?? 0) > (before.security?.fresh ?? 0)) {
            say('seguranca', 'alerta de segurança: veja em Falhas')
          }

          // O assistente virtual terminou de responder alguém.
          const answeredBefore = before.assistant?.answeredToday ?? 0
          const answeredNow = next.assistant?.answeredToday ?? 0
          if (answeredNow > answeredBefore && before.assistant?.answering[0]) {
            say('assistente', `respondi ${before.assistant.answering[0]}!`)
          }
        }

        previous.current = next
        ready.current = true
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
  }, [currentUserProfile?.id])

  const counts = activity?.counts
  const boards = [
    { label: 'Na fila do robô', value: counts?.queued ?? 0, tone: 'text-on-surface' },
    { label: 'Faltam dados', value: counts?.missingData ?? 0, tone: 'text-amber-600' },
    { label: 'Para conferir', value: (counts?.toReview ?? 0) + (counts?.failed ?? 0), tone: 'text-error' },
    { label: 'Cadastrados hoje', value: counts?.doneToday ?? 0, tone: 'text-emerald-600' },
    { label: 'Validações hoje', value: activity?.validation?.doneToday ?? 0, tone: 'text-sky-600' },
    { label: 'Falhas abertas', value: activity?.triage?.open ?? 0, tone: 'text-rose-600' },
    { label: 'Alertas de segurança', value: activity?.security?.open ?? 0, tone: 'text-slate-600' },
  ]

  /** Ponto do escritório sob o mouse (coordenadas do desenho). */
  const pointAt = (clientX: number, clientY: number, current: View) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: current.cx, y: current.cy }
    const scale = Math.max(VIEW_WIDTH / current.zoom / rect.width, VIEW_HEIGHT / current.zoom / rect.height)
    return {
      x: current.cx + (clientX - (rect.left + rect.width / 2)) * scale,
      y: current.cy + (clientY - (rect.top + rect.height / 2)) * scale,
    }
  }

  const zoomBy = (factor: number, at?: { x: number; y: number }) => {
    setView((current) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor))
      if (!at) return clampView({ ...current, zoom })
      // Aproxima mantendo o ponto do mouse no mesmo lugar da tela.
      const ratio = current.zoom / zoom
      return clampView({ zoom, cx: at.x + (current.cx - at.x) * ratio, cy: at.y + (current.cy - at.y) * ratio })
    })
  }

  // Rodinha do mouse: na aba separada, sempre; na página, só com Ctrl (para não travar a rolagem).
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      if (!standalone && !event.ctrlKey) return
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
      setView((current) => {
        const at = pointAt(event.clientX, event.clientY, current)
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor))
        const ratio = current.zoom / zoom
        return clampView({ zoom, cx: at.x + (current.cx - at.x) * ratio, cy: at.y + (current.cy - at.y) * ratio })
      })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [standalone])

  const viewW = VIEW_WIDTH / view.zoom
  const viewH = VIEW_HEIGHT / view.zoom
  const zoomed = view.zoom > 1.001
  const zoomButton =
    'flex h-9 min-w-9 items-center justify-center rounded-full border border-white/15 bg-[#232326]/90 px-3 text-body-md font-semibold text-[#F1EFE8] hover:bg-[#33333a] disabled:opacity-40'

  const scene = (
    <div className="relative h-full">
      <svg
        ref={svgRef}
        viewBox={`${(view.cx - viewW / 2).toFixed(1)} ${(view.cy - viewH / 2).toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}`}
        className={`${standalone ? 'block h-full max-h-full w-full' : 'block h-auto w-full'} touch-none select-none ${
          zoomed ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Escritório isométrico com os agentes da Effectus trabalhando"
        onDoubleClick={(event) => zoomBy(ZOOM_STEP, pointAt(event.clientX, event.clientY, view))}
        onPointerDown={(event) => {
          if (!zoomed) return
          drag.current = { x: event.clientX, y: event.clientY, view }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const start = drag.current
          const rect = svgRef.current?.getBoundingClientRect()
          if (!start || !rect || rect.width === 0) return
          const scale = Math.max(VIEW_WIDTH / start.view.zoom / rect.width, VIEW_HEIGHT / start.view.zoom / rect.height)
          setView(
            clampView({
              ...start.view,
              cx: start.view.cx - (event.clientX - start.x) * scale,
              cy: start.view.cy - (event.clientY - start.y) * scale,
            }),
          )
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        <g ref={sceneRef} />
      </svg>
      <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
        <button type="button" className={zoomButton} onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={!zoomed} aria-label="Afastar">
          −
        </button>
        <button
          type="button"
          className={zoomButton}
          onClick={() => zoomBy(ZOOM_STEP)}
          disabled={view.zoom >= MAX_ZOOM - 0.001}
          aria-label="Aproximar"
        >
          +
        </button>
        <button type="button" className={`${zoomButton} text-body-sm`} onClick={() => setView(FULL_VIEW)} disabled={!zoomed}>
          Ver tudo
        </button>
      </div>
    </div>
  )

  if (standalone) {
    return (
      <div className="flex h-screen flex-col gap-3 bg-[#141414] p-3 text-[#F1EFE8] sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-title-md font-semibold">Sala dos agentes · Effectus</p>
          <div className="flex flex-wrap gap-2">
            {boards.map((board) => (
              <span key={board.label} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-body-sm">
                {board.label}: <strong>{board.value}</strong>
              </span>
            ))}
          </div>
        </div>
        {error ? <p className="text-body-sm text-red-300">{error}</p> : null}
        <div className="min-h-0 flex-1">{scene}</div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6">
      <section className="rounded-[28px] border border-outline-variant bg-[linear-gradient(135deg,var(--color-surface-container-lowest)_0%,var(--color-surface-container-low)_100%)] p-6 shadow-[0px_10px_32px_rgba(19,27,46,0.08)] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-label-sm font-semibold uppercase tracking-[0.16em] text-primary/80">Administração</p>
            <h1 className="mt-2 text-headline-xl font-semibold text-on-surface">Sala dos agentes</h1>
          </div>
          <a
            href="/admin/agentes/tela"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface px-4 py-2 text-body-sm font-semibold text-on-surface hover:bg-surface-container-high"
          >
            Abrir em outra aba
          </a>
        </div>
        <p className="mt-3 max-w-3xl text-body-md text-on-surface-variant">
          Quem tá trabalhando fica na mesa; quem está parado vai para a copa. A leitura dos documentos, o robô
          do CAIXA Aqui, o leitor das respostas da agência, o validador de renda, o agente de triagem de falhas, o agente de segurança e o assistente virtual, ao vivo. Atualiza a cada 5 segundos. Use o + e o − (ou
          Ctrl + rodinha do mouse, ou dois cliques) para dar zoom, e arraste para andar pela sala.
        </p>
      </section>

      {error ? (
        <div className="rounded-2xl border border-error/30 bg-error-container/40 p-4 text-body-sm text-on-error-container">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
        {boards.map((board) => (
          <div key={board.label} className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4">
            <p className="text-body-sm text-on-surface-variant">{board.label}</p>
            <p className={`mt-1 text-headline-md font-semibold ${board.tone}`}>{board.value}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-[28px] border border-outline-variant bg-[#141414] p-2 sm:p-3">
        {scene}
      </section>

      <section className="rounded-[28px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
        <h2 className="text-title-lg font-semibold text-on-surface">Últimas 24 horas</h2>
        {activity && activity.recent.length === 0 ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">Nenhum cadastro mexido nas últimas 24 horas.</p>
        ) : null}
        <ul className="mt-3 divide-y divide-outline-variant">
          {(activity?.recent ?? []).map((job) => (
            <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
              <Link
                to={`/propostas/${job.proposalId}`}
                className="min-w-0 truncate text-body-md text-on-surface hover:text-primary"
              >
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

      {activity?.validation && activity.validation.recent.length > 0 ? (
        <section className="rounded-[28px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
          <h2 className="text-title-lg font-semibold text-on-surface">Validações de renda preenchidas</h2>
          <p className="mt-1 text-body-sm text-on-surface-variant">Desde o último deploy do servidor.</p>
          <ul className="mt-3 divide-y divide-outline-variant">
            {activity.validation.recent.map((run) => (
              <li key={`${run.proposalId}-${run.finishedAt}`} className="flex items-center justify-between gap-3 py-2.5">
                <Link
                  to={`/propostas/${run.proposalId}`}
                  className="min-w-0 truncate text-body-md text-on-surface hover:text-primary"
                >
                  {firstNames(run.clientName, 3)}
                </Link>
                <span className="flex shrink-0 items-center gap-3 text-body-sm text-on-surface-variant">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-label-sm ${
                      run.failed ? 'bg-error-container text-on-error-container' : 'bg-surface-container-high text-on-surface'
                    }`}
                  >
                    {validationSummary(run)}
                  </span>
                  {timeLabel(run.finishedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <CaixaWeeklySummarySection userId={currentUserProfile?.id} />
    </div>
  )
}
