import { useEffect, useState } from 'react'
import { Icon } from '../../../../components/ui/Icon'
import { useAuth } from '../../../../contexts/auth-context'
import { fetchCaixaRegistration } from '../../lib/caixaRegistrationApi'

type Props = {
  proposalId: string
  /** Muda quando os documentos da proposta mudam: busca de novo. */
  refreshKey?: unknown
}

/**
 * O que falta mandar (ou está vencido), visto na última leitura dos documentos.
 * O corretor anexa tudo junto pelo celular; o sistema confere depois e avisa aqui.
 */
export function ProposalDocumentIssues({ proposalId, refreshKey }: Props) {
  const { user } = useAuth()
  const userId = user?.id
  const [issues, setIssues] = useState<string[]>([])
  const [checkedAt, setCheckedAt] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) {
      return
    }

    let cancelled = false
    fetchCaixaRegistration(proposalId, userId)
      .then((data) => {
        if (cancelled) return
        // Ainda lendo: a lista antiga pode não valer mais.
        const reading = data.registration?.status === 'extracting'
        setIssues(reading ? [] : (data.registration?.documentIssues ?? []))
        setCheckedAt(data.registration?.updatedAt ?? null)
      })
      .catch(() => {
        if (!cancelled) setIssues([])
      })

    return () => {
      cancelled = true
    }
  }, [proposalId, userId, refreshKey])

  if (issues.length === 0) {
    return null
  }

  return (
    <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4">
      <div className="flex items-start gap-3">
        <Icon name="assignment_late" size={22} className="mt-0.5 text-amber-700" />
        <div className="min-w-0">
          <p className="text-label-lg font-bold text-on-surface">Documentos pendentes</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-body-sm text-on-surface">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <p className="mt-2 text-body-sm text-on-surface-variant">
            Anexe o que falta aqui na proposta, do jeito de sempre.
            {checkedAt
              ? ` Conferido na leitura dos documentos de ${new Date(checkedAt).toLocaleDateString('pt-BR')}.`
              : ''}
          </p>
        </div>
      </div>
    </div>
  )
}
