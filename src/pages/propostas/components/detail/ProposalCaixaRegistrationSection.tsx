import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Icon } from '../../../../components/ui/Icon'
import { useAuth } from '../../../../contexts/auth-context'
import {
  CAIXA_EDITABLE_STATUSES,
  CAIXA_FIELD_GROUPS,
  CAIXA_FIELD_HINTS,
  caixaOptionsFor,
  type CaixaFieldOptions,
  fetchCaixaRegistration,
  fetchCaixaRegistrationScreenshot,
  fetchCaixaRobotStatus,
  markCaixaRegistrationReviewed,
  reextractCaixaRegistration,
  removeCaixaRegistrationPerson,
  requestCaixaConsult,
  retryCaixaRegistration,
  saveCaixaRegistrationData,
  type CaixaRegistration,
  type CaixaRobotStatus,
} from '../../lib/caixaRegistrationApi'
import { summarizeMissing } from '../../lib/caixaMissing'
import {
  baseIncomeField,
  EXTRA_INCOME_FIELDS,
  extraIncomeKey,
  lastFormalIncome,
  MAX_FORMAL_INCOMES,
  removeExtraIncome,
} from '../../lib/extraIncomes'
import { CaixaRobotStatusPill, CaixaStatusBadge } from '../CaixaRegistrationBadges'
import { CaixaConsultPanel } from './CaixaConsultPanel'

/** Resultados em que dá para pedir ao robô outra tentativa com os dados salvos. */
const RETRYABLE_STATUSES: CaixaRegistration['status'][] = [
  'completed',
  'already_registered',
  'needs_review',
  'failed',
  'blocked',
]

type FieldGroup = {
  title: string
  fields: string[]
  /** Número da renda formal extra (2, 3...), que dá para tirar. */
  income?: number
  /** Última renda formal: mostra o botão de adicionar outra. */
  lastFormal?: boolean
}

const ACTIVE_REFRESH_MS = 15_000
const IDLE_REFRESH_MS = 60_000

/** Dados de uma pessoa: 0 = proponente principal; 1, 2... = cônjuge / 2º proponente. */
function personData(registration: CaixaRegistration | null, person: number) {
  if (!registration) {
    return {}
  }

  return person === 0
    ? registration.registrationData ?? {}
    : registration.people?.[person - 1]?.registrationData ?? {}
}

function personMissing(registration: CaixaRegistration | null, person: number) {
  if (!registration) {
    return []
  }

  return person === 0 ? registration.missingFields ?? [] : registration.people?.[person - 1]?.missingFields ?? []
}

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return ''
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

type ProposalCaixaRegistrationSectionProps = {
  proposalId: string
  onOpenEmailTab: () => void
}

/**
 * Aba de administradores: acompanha o robô que cadastra o cliente no CAIXA Aqui,
 * mostra/edita os dados lidos dos documentos e o print da última tela.
 */
export function ProposalCaixaRegistrationSection({
  proposalId,
  onOpenEmailTab,
}: ProposalCaixaRegistrationSectionProps) {
  const { user } = useAuth()
  const userId = user?.id
  const [registration, setRegistration] = useState<CaixaRegistration | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [robot, setRobot] = useState<CaixaRobotStatus | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [fieldOptions, setFieldOptions] = useState<CaixaFieldOptions | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  /** Quantas rendas formais mostrar, contando a que o admin abriu e ainda não preencheu. */
  const [openIncomes, setOpenIncomes] = useState(1)
  const [activePerson, setActivePerson] = useState(0)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null)

  const applyRegistration = useCallback((next: CaixaRegistration | null, person?: number) => {
    setRegistration(next)
    setActivePerson((current) => {
      const wanted = person ?? current
      const valid = wanted <= (next?.people?.length ?? 0) ? wanted : 0
      setDraft(personData(next, valid))
      setOpenIncomes(1)
      return valid
    })
    setIsDirty(false)
  }, [])

  const choosePerson = (person: number) => {
    if (
      person !== activePerson &&
      isDirty &&
      !window.confirm('Há alterações nos dados que não foram salvas e serão descartadas. Trocar de pessoa mesmo assim?')
    ) {
      return
    }

    setActivePerson(person)
    setDraft(personData(registration, person))
    setOpenIncomes(1)
    setIsDirty(false)
  }

  const load = useCallback(
    async (options: { keepDraft: boolean }) => {
      if (!userId) {
        return
      }

      try {
        const [data, robotStatus] = await Promise.all([
          fetchCaixaRegistration(proposalId, userId),
          fetchCaixaRobotStatus(userId).catch(() => null),
        ])
        setEnabled(data.enabled)
        setFieldOptions(data.options ?? null)
        setRobot(robotStatus)
        setLoadError(null)

        if (options.keepDraft) {
          setRegistration(data.registration)
        } else {
          applyRegistration(data.registration)
        }
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o cadastro CAIXA.')
      } finally {
        setIsLoading(false)
      }
    },
    [applyRegistration, proposalId, userId],
  )

  useEffect(() => {
    void load({ keepDraft: false })
  }, [load])

  const status = registration?.status
  const consultPending =
    registration?.caixaConsult?.status === 'queued' || registration?.caixaConsult?.status === 'running'
  const isActive = status === 'extracting' || status === 'queued' || status === 'running' || consultPending

  // Atualiza sozinho; enquanto o admin edita, não sobrescreve o rascunho.
  useEffect(() => {
    const intervalId = window.setInterval(
      () => void load({ keepDraft: isDirty }),
      isActive ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS,
    )
    return () => window.clearInterval(intervalId)
  }, [isActive, isDirty, load])

  useEffect(() => {
    if (!screenshotUrl) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setScreenshotUrl(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [screenshotUrl])

  useEffect(
    () => () => {
      if (screenshotUrl) {
        URL.revokeObjectURL(screenshotUrl)
      }
    },
    [screenshotUrl],
  )

  const runAction = async (
    name: string,
    action: () => Promise<CaixaRegistration>,
    success: string,
    /** Pessoa a mostrar depois da ação (padrão: a mesma). */
    person?: number,
  ) => {
    try {
      setBusyAction(name)
      applyRegistration(await action(), person)
      toast.success(success)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir a ação.')
    } finally {
      setBusyAction(null)
    }
  }

  const openScreenshot = async (consult = false) => {
    if (!userId) {
      return
    }

    try {
      setBusyAction('print')
      setScreenshotUrl(await fetchCaixaRegistrationScreenshot(proposalId, userId, consult))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o print.')
    } finally {
      setBusyAction(null)
    }
  }

  const canEdit = Boolean(status && CAIXA_EDITABLE_STATUSES.includes(status))
  // Também depois de cadastrado: a leitura nova para em "Conferir" e só vai ao robô se o admin pedir.
  const canReextract =
    !registration || canEdit || status === 'extracting' || status === 'completed' || status === 'already_registered'
  const canRetry = Boolean(status && RETRYABLE_STATUSES.includes(status))

  const retry = () => {
    if (!userId) {
      return
    }

    if (
      isDirty &&
      !window.confirm('Há alterações nos dados que não foram salvas e serão descartadas. Tentar de novo mesmo assim?')
    ) {
      return
    }

    if (
      status === 'completed' &&
      !window.confirm(
        'O robô já concluiu este cadastro. Tentar de novo vai abrir o cadastro no CAIXA Aqui e gravar os dados do site outra vez. Continuar?',
      )
    ) {
      return
    }

    void runAction(
      'retry',
      () => retryCaixaRegistration(proposalId, userId),
      'Pedido enviado: o robô tenta de novo na próxima volta.',
    )
  }
  const people = registration?.people ?? []
  const personLabels = ['Proponente principal', ...people.map((person) => person.label)]
  const currentPerson = registration?.currentPerson ?? 0
  const missing = summarizeMissing(
    personMissing(registration, activePerson),
    CAIXA_FIELD_GROUPS.flatMap((group) => group.fields),
  )
  const formalIncomes = Math.max(openIncomes, lastFormalIncome(draft))
  const fieldGroups = CAIXA_FIELD_GROUPS.flatMap((group): FieldGroup[] =>
    group.title === 'Renda formal'
      ? [
          { ...group, title: formalIncomes > 1 ? '1ª renda formal' : group.title, lastFormal: formalIncomes === 1 },
          ...Array.from({ length: formalIncomes - 1 }, (_, index) => ({
            title: `${index + 2}ª renda formal`,
            fields: EXTRA_INCOME_FIELDS.map((field) => extraIncomeKey(field, index + 2)),
            income: index + 2,
            lastFormal: index + 2 === formalIncomes,
          })),
        ]
      : [group],
  )
  const missingOthers = personLabels.filter(
    (_, index) => index !== activePerson && personMissing(registration, index).length > 0,
  )
  const personDone = (index: number) =>
    index === 0
      ? currentPerson > 0 || ((status === 'completed' || status === 'already_registered') && people.length === 0)
      : Boolean(people[index - 1]?.completed)

  const removePerson = () => {
    if (!userId || activePerson === 0) {
      return
    }

    if (
      !window.confirm(
        `Tirar "${personLabels[activePerson]}" do cadastro? O robô vai cadastrar só as outras pessoas. Para trazer de volta, use "Ler documentos de novo".`,
      )
    ) {
      return
    }

    void runAction(
      'remove-person',
      () => removeCaixaRegistrationPerson(proposalId, userId, activePerson),
      'Pessoa retirada do cadastro.',
      0,
    )
  }

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-[0px_1px_3px_rgba(0,0,0,0.05)]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="how_to_reg" size={22} />
          <h3 className="text-headline-md font-semibold text-on-surface">Cadastro no CAIXA Aqui</h3>
        </div>
        <CaixaRobotStatusPill robot={robot} />
      </div>
      <p className="text-body-md text-on-surface-variant">
        O robô lê os documentos da proposta, cadastra o cliente no CAIXA Aqui e avisa no sino.
        Se o CPF já tiver dados na Caixa, o robô completa o que falta. Visível apenas para administradores.
      </p>

      {isLoading ? (
        <p className="mt-6 text-body-md text-on-surface-variant">Carregando…</p>
      ) : loadError ? (
        <div className="mt-6 rounded-xl border border-error/30 bg-error/10 px-4 py-3 text-body-md text-on-surface">
          {loadError}
        </div>
      ) : (
        <>
          {!enabled ? (
            <div className="mt-6 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
              <Icon name="info" size={20} className="mt-0.5 shrink-0 text-amber-500" />
              <span>
                O cadastro automático está desligado no servidor: propostas novas não entram na fila
                sozinhas. Ainda dá para enviar esta proposta manualmente.
              </span>
            </div>
          ) : null}

          {!registration ? (
            <div className="mt-6 rounded-xl border border-outline-variant bg-surface-container-low p-4">
              <p className="text-body-md text-on-surface">
                Esta proposta ainda não passou pelo robô (provavelmente foi enviada antes dele existir).
              </p>
              <button
                type="button"
                disabled={busyAction !== null || !userId}
                onClick={() =>
                  void runAction(
                    'reextract',
                    () => reextractCaixaRegistration(proposalId, userId!),
                    'Lendo os documentos da proposta…',
                  )
                }
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="document_scanner" size={18} />
                Ler documentos e cadastrar
              </button>
            </div>
          ) : (
            <>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <CaixaStatusBadge status={registration.status} label={registration.statusLabel} />
                {registration.attempts ? (
                  <span className="text-body-sm text-on-surface-variant">
                    {registration.attempts} tentativa{registration.attempts === 1 ? '' : 's'}
                  </span>
                ) : null}
                {registration.finishedAt ? (
                  <span className="text-body-sm text-on-surface-variant">
                    Robô terminou em {formatDateTime(registration.finishedAt)}
                  </span>
                ) : null}
                {registration.reviewedAt ? (
                  <span className="inline-flex items-center gap-1 text-body-sm font-semibold text-emerald-600">
                    <Icon name="verified" size={16} />
                    Conferido em {formatDateTime(registration.reviewedAt)}
                  </span>
                ) : null}
              </div>

              {registration.resultMessage ? (
                <p className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-container-low px-4 py-3 text-body-md text-on-surface">
                  {registration.resultMessage}
                </p>
              ) : null}

              {status === 'blocked' ? (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-error/30 bg-error/10 px-4 py-3 text-body-md text-on-surface">
                  <span>Cadastro bloqueado na Caixa. Peça o desbloqueio e, depois, envie de novo ao robô.</span>
                  <button
                    type="button"
                    onClick={onOpenEmailTab}
                    className="inline-flex items-center gap-1 rounded-lg border border-outline px-3 py-1.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container"
                  >
                    <Icon name="mail" size={16} />
                    E-mail "Desbloquear Cadastro"
                  </button>
                </div>
              ) : null}

              {missingOthers.length > 0 ? (
                <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
                  Também faltam dados de: {missingOthers.join(', ')}. Abra a aba da pessoa em "Dados que o robô vai usar".
                </div>
              ) : null}

              {missing.title ? (
                <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-body-md text-on-surface">
                  <p className="font-semibold">
                    {missing.title} para o robô cadastrar
                    {people.length > 0 ? ` (${personLabels[activePerson]})` : ''}
                  </p>
                  <p className="mt-1 text-body-sm text-on-surface-variant">
                    Complete os campos destacados abaixo (ou anexe o documento que falta na proposta e
                    use "Ler documentos de novo").
                  </p>
                  {missing.notes.length > 0 ? (
                    <>
                      <p className="mt-2 text-body-sm font-semibold">Conferir:</p>
                      <ul className="list-disc pl-5 text-body-sm text-on-surface-variant">
                        {missing.notes.map((note) => (
                          <li key={note}>{note.replace(/^Conferir: /, '')}</li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-3">
                {registration.hasScreenshot ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void openScreenshot()}
                    className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:opacity-50"
                  >
                    <Icon name="screenshot_monitor" size={18} />
                    Ver print do robô
                  </button>
                ) : null}
                {(status === 'completed' || status === 'already_registered') && !registration.reviewedAt ? (
                  <button
                    type="button"
                    disabled={busyAction !== null || !userId}
                    onClick={() =>
                      void runAction(
                        'reviewed',
                        () => markCaixaRegistrationReviewed(proposalId, userId!),
                        'Cadastro marcado como conferido.',
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:opacity-50"
                  >
                    <Icon name="task_alt" size={18} />
                    Marcar como conferido
                  </button>
                ) : null}
                {canRetry ? (
                  <button
                    type="button"
                    disabled={busyAction !== null || !userId}
                    onClick={retry}
                    className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:opacity-50"
                  >
                    <Icon name="replay" size={18} />
                    {busyAction === 'retry' ? 'Enviando…' : 'Tentar cadastrar de novo no CAIXA Aqui'}
                  </button>
                ) : null}
                {canReextract ? (
                  <button
                    type="button"
                    disabled={busyAction !== null || !userId || status === 'extracting'}
                    onClick={() =>
                      void runAction(
                        'reextract',
                        () => reextractCaixaRegistration(proposalId, userId!),
                        'Lendo os documentos de novo…',
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-outline px-4 py-2.5 text-label-md font-semibold text-primary transition-all hover:bg-surface-container disabled:opacity-50"
                  >
                    <Icon name="document_scanner" size={18} />
                    Ler documentos de novo
                  </button>
                ) : null}
              </div>

              <CaixaConsultPanel
                consult={registration.caixaConsult}
                busy={busyAction !== null}
                disabled={!userId || status === 'running' || status === 'extracting'}
                onRequest={() =>
                  void runAction(
                    'consult',
                    () => requestCaixaConsult(proposalId, userId!),
                    'Pedido enviado: o robô consulta o CPF no CAIXA Aqui quando estiver livre (não altera nada lá).',
                  )
                }
                onOpenScreenshot={() => void openScreenshot(true)}
              />

              <div className="mt-8 border-t border-outline-variant pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-label-lg font-bold text-on-surface">Dados que o robô vai usar</h4>
                  {registration.extractionEngine ? (
                    <span className="text-body-sm text-on-surface-variant">
                      Lidos por: {registration.extractionEngine}
                    </span>
                  ) : null}
                </div>
                {people.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-body-sm text-on-surface-variant">
                      O robô cadastra primeiro o proponente principal (quem tem a renda ou a maior renda) e, ao
                      concluir, passa para a próxima pessoa.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2" role="tablist">
                      {personLabels.map((label, index) => {
                        const done = personDone(index)
                        const isCurrent = !done && index === currentPerson
                        const personHasMissing = personMissing(registration, index).length > 0

                        return (
                          <button
                            key={label + index}
                            type="button"
                            role="tab"
                            aria-selected={activePerson === index}
                            onClick={() => choosePerson(index)}
                            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-label-md font-semibold transition-all ${
                              activePerson === index
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'
                            }`}
                          >
                            <span>
                              {index + 1}º {label}
                            </span>
                            {done ? <Icon name="check_circle" size={16} className="text-emerald-600" /> : null}
                            {isCurrent && status === 'running' ? (
                              <span className="text-[11px] font-medium text-sky-600">cadastrando</span>
                            ) : null}
                            {!done && personHasMissing ? <span className="text-[11px] text-amber-600">• falta</span> : null}
                          </button>
                        )
                      })}
                    </div>
                    {activePerson > 0 && people[activePerson - 1]?.resultMessage ? (
                      <p className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-container-low px-4 py-3 text-body-sm text-on-surface">
                        {people[activePerson - 1]?.resultMessage}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {!canEdit ? (
                  <p className="mt-1 text-body-sm text-on-surface-variant">
                    {status === 'running' || status === 'extracting'
                      ? 'Aguarde o robô terminar para editar.'
                      : 'Edição fechada: o cadastro já passou pela Caixa.'}
                  </p>
                ) : null}

                <div className="mt-4 space-y-6">
                  {fieldGroups.map((group) => (
                    <fieldset key={group.title} disabled={!canEdit || busyAction !== null}>
                      <legend className="mb-3 text-label-md font-semibold text-on-surface-variant">
                        {group.title}
                        {group.income && canEdit ? (
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((current) => removeExtraIncome(current, group.income!))
                              setOpenIncomes(formalIncomes - 1)
                              setIsDirty(true)
                            }}
                            className="ml-3 text-label-sm font-semibold text-error hover:underline disabled:opacity-50"
                          >
                            Tirar esta renda
                          </button>
                        ) : null}
                      </legend>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {group.fields.map((field) => {
                          const choices = caixaOptionsFor(fieldOptions, baseIncomeField(field), draft)
                          const value = (draft[field] ?? '').trim()
                          // Fora da lista da Caixa: o robô escolheria outra opção no CAIXA Aqui.
                          const offList =
                            choices.length > 0 &&
                            value !== '' &&
                            // Ocupação FORMAL: a lista da Caixa também tem DO LAR, ESTUDANTE...; só sugere.
                            (field !== 'Ocupação' || (draft['Tipo de Ocupação'] ?? '').trim().toUpperCase() === 'INFORMAL') &&
                            !choices.some((option) => option === value.toUpperCase())
                          const listId = choices.length > 0 ? `caixa-opcoes-${field.replace(/[^A-Za-z0-9]+/g, '-')}` : undefined
                          const isMissing =
                            missing.fields.has(field) || offList

                          return (
                            <label key={field} className="flex flex-col gap-1">
                              <span className="text-label-sm font-medium text-on-surface-variant">
                                {field}
                                {isMissing ? (
                                  <span className="ml-1 text-amber-600">• {value ? 'conferir' : 'falta'}</span>
                                ) : null}
                              </span>
                              <input
                                list={listId}
                                value={draft[field] ?? ''}
                                onChange={(event) => {
                                  setDraft((current) => ({ ...current, [field]: event.target.value }))
                                  setIsDirty(true)
                                }}
                                className={`h-10 rounded-lg border bg-surface px-3 text-body-md text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-70 ${
                                  isMissing ? 'border-amber-500/60 bg-amber-500/5' : 'border-outline-variant'
                                }`}
                              />
                              {listId ? (
                                <datalist id={listId}>
                                  {choices.map((option) => (
                                    <option key={option} value={option} />
                                  ))}
                                </datalist>
                              ) : null}
                              {offList ? (
                                <span className="text-[11px] font-medium text-amber-700">
                                  Fora da lista da Caixa: escolha uma das opções sugeridas
                                </span>
                              ) : null}
                              {CAIXA_FIELD_HINTS[baseIncomeField(field)] && canEdit ? (
                                <span className="text-[11px] text-on-surface-variant">
                                  {CAIXA_FIELD_HINTS[baseIncomeField(field)]}
                                </span>
                              ) : null}
                            </label>
                          )
                        })}
                      </div>
                      {group.lastFormal && canEdit && formalIncomes < MAX_FORMAL_INCOMES ? (
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenIncomes(formalIncomes + 1)
                              // Com edição aberta, a atualização automática não fecha a renda nova.
                              setIsDirty(true)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container disabled:opacity-50"
                          >
                            <Icon name="add" size={18} />
                            Adicionar outra renda formal
                          </button>
                          <span className="text-[11px] text-on-surface-variant">
                            Contracheque de outra empresa da mesma pessoa: uma renda para cada fonte pagadora, sem somar
                          </span>
                        </div>
                      ) : null}
                    </fieldset>
                  ))}
                </div>

                {canEdit ? (
                  <div className="mt-6 flex flex-wrap justify-end gap-3">
                    {activePerson > 0 ? (
                      <button
                        type="button"
                        disabled={busyAction !== null || !userId}
                        onClick={removePerson}
                        className="mr-auto rounded-xl border border-error/40 px-4 py-2.5 text-label-md font-semibold text-error transition-all hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Tirar esta pessoa do cadastro
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busyAction !== null || !isDirty || !userId}
                      onClick={() =>
                        void runAction(
                          'save',
                          () => saveCaixaRegistrationData(proposalId, userId!, draft, false, activePerson),
                          'Dados salvos.',
                        )
                      }
                      className="rounded-xl border border-outline px-4 py-2.5 text-label-md font-semibold text-on-surface transition-all hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Salvar dados
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null || !userId}
                      onClick={() =>
                        void runAction(
                          'send',
                          () => saveCaixaRegistrationData(proposalId, userId!, draft, true, activePerson),
                          'Dados salvos. Se nada faltar, o robô cadastra na próxima volta.',
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary transition-all hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Icon name="smart_toy" size={18} />
                      {busyAction === 'send' ? 'Enviando…' : 'Salvar e enviar ao robô'}
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </>
      )}

      {screenshotUrl
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/55 p-4 backdrop-blur-[2px]"
              onClick={() => setScreenshotUrl(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Print da tela do CAIXA Aqui"
                onClick={(event) => event.stopPropagation()}
                className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_20px_40px_rgba(0,0,0,0.18)]"
              >
                <div className="flex items-center justify-between gap-4 border-b border-outline-variant px-6 py-4">
                  <h3 className="text-title-lg font-semibold text-on-surface">Última tela do robô</h3>
                  <button
                    type="button"
                    onClick={() => setScreenshotUrl(null)}
                    aria-label="Fechar"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant transition-all hover:bg-surface-container hover:text-on-surface"
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <div className="overflow-auto p-4">
                  <img src={screenshotUrl} alt="Print da tela do CAIXA Aqui" className="w-full rounded-lg" />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
