import { useEffect, useState } from 'react'
import { Icon } from '../../../../components/ui/Icon'
import { fetchCaixaRegistration, type PersonIncomeChecks } from '../../lib/caixaRegistrationApi'

/**
 * "Conferir:" da validação de renda (etapa 4 dos normativos): pelo comprovante
 * lido no cadastro, o que olhar antes de mandar à agência, com o item do
 * normativo. Só aviso; não bloqueia nem muda nada.
 */
export function IncomeValidationChecks({ proposalId, userId }: { proposalId: string; userId: string | undefined }) {
  const [checks, setChecks] = useState<PersonIncomeChecks[]>([])

  useEffect(() => {
    if (!userId) return
    let active = true
    fetchCaixaRegistration(proposalId, userId)
      .then((data) => {
        if (active) setChecks(data.incomeChecks ?? [])
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [proposalId, userId])

  if (checks.length === 0) return null

  return (
    <div className="mt-4 rounded-xl border border-amber-300/60 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex items-center gap-2">
        <Icon name="fact_check" size={18} className="text-amber-700 dark:text-amber-300" />
        <p className="text-label-md font-semibold text-on-surface">Conferir pelo normativo</p>
      </div>
      <p className="mt-1 text-body-sm text-on-surface-variant">
        Pelo comprovante de renda lido no cadastro. É só um lembrete: não bloqueia nem muda nenhum valor.
      </p>
      {checks.map((entry) => (
        <div key={entry.person} className="mt-3">
          {checks.length > 1 || entry.name ? (
            <p className="text-body-sm font-semibold text-on-surface">
              {entry.person}
              {entry.name ? ` — ${entry.name}` : ''}
            </p>
          ) : null}
          <ul className="mt-1 space-y-1.5 text-body-sm text-on-surface">
            {entry.items.map((item, index) => (
              <li key={index} className="flex gap-2">
                <Icon
                  name={item.problem ? 'error' : 'check_box_outline_blank'}
                  size={16}
                  className={item.problem ? 'mt-0.5 text-error' : 'mt-0.5 text-on-surface-variant'}
                />
                <span>
                  <span className="font-semibold">Conferir:</span> {item.text}
                  {item.reference ? (
                    <span className="text-on-surface-variant"> ({item.reference})</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
