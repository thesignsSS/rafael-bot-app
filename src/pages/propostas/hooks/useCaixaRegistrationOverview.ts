import { useEffect, useMemo, useState } from 'react'
import {
  fetchCaixaRegistrationStatuses,
  fetchCaixaRobotStatus,
  type CaixaRegistrationStatus,
  type CaixaRobotStatus,
} from '../lib/caixaRegistrationApi'

const REFRESH_MS = 60_000

export type CaixaStatusByProposal = Map<string, { status: CaixaRegistrationStatus; statusLabel: string }>

/**
 * Selos "Cadastro CAIXA" do quadro e situação do robô (somente admin).
 * Falhas são silenciosas: o quadro funciona igual sem os selos.
 */
export function useCaixaRegistrationOverview(
  userId: string | undefined,
  proposalIds: string[],
  enabled: boolean,
) {
  const [statuses, setStatuses] = useState<CaixaStatusByProposal>(new Map())
  const [robot, setRobot] = useState<CaixaRobotStatus | null>(null)
  const idsKey = useMemo(() => [...proposalIds].sort().join(','), [proposalIds])

  useEffect(() => {
    if (!enabled || !userId) {
      return
    }

    let isCancelled = false
    const ids = idsKey ? idsKey.split(',') : []

    const load = () => {
      fetchCaixaRegistrationStatuses(userId, ids)
        .then((items) => {
          if (!isCancelled) {
            setStatuses(new Map(items.map((item) => [item.proposalId, item])))
          }
        })
        .catch(() => undefined)
      fetchCaixaRobotStatus(userId)
        .then((status) => {
          if (!isCancelled) {
            setRobot(status)
          }
        })
        .catch(() => undefined)
    }

    load()
    const intervalId = window.setInterval(load, REFRESH_MS)

    return () => {
      isCancelled = true
      window.clearInterval(intervalId)
    }
  }, [enabled, idsKey, userId])

  return { statuses, robot }
}
