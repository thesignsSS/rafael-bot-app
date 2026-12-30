import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { AuthContextValue } from '../contexts/auth-context'
import {
  CurrentUserProfileNotFoundError,
  fetchCurrentUserProfile,
  type CurrentUserProfile,
} from '../lib/current-user-profile'
import {
  isAdminRole,
  isCorretorRole,
  parseUserRole,
} from '../lib/auth/roles'
import { clearDeviceFiles } from '../lib/deviceFiles'
import { supabase } from '../lib/supabase'
import type { AuthChangeEvent } from '@supabase/supabase-js'
import { stopPushOnSignOut } from '../lib/pushNotices'
import { clearProposalDraft } from '../pages/home/lib/proposalDraft'

const PROFILE_CACHE_STORAGE_PREFIX = 'effectus-current-user-profile:'
// Busca o perfil de novo sem a pessoa sair e entrar: a cada 5 minutos com a aba
// aberta e ao voltar para a aba (no máximo 1 vez por minuto). Assim um acesso
// liberado ou retirado na Administração vale logo.
const PROFILE_REFRESH_INTERVAL_MS = 5 * 60_000
const PROFILE_REFRESH_MIN_GAP_MS = 60_000

function buildFallbackProfile(user: User): CurrentUserProfile {
  const role = parseUserRole(user)
  const fullName =
    typeof user.user_metadata.full_name === 'string' && user.user_metadata.full_name
      ? user.user_metadata.full_name
      : user.email ?? 'Corretor'

  return {
    id: user.id,
    fullName,
    role,
    isAdmin: isAdminRole(role),
    isActive: true,
    appearsInChat: true,
    avatarPath: null,
    canViewPreferencesInsights: isAdminRole(role),
    canConsultLaudo: isAdminRole(role),
    updatedAt: null,
  }
}

function getProfileCacheStorageKey(userId: string) {
  return `${PROFILE_CACHE_STORAGE_PREFIX}${userId}`
}

function readStoredProfile(userId: string): CurrentUserProfile | null {
  const rawValue = window.sessionStorage.getItem(getProfileCacheStorageKey(userId))

  if (!rawValue) {
    return null
  }

  try {
    const parsedValue = JSON.parse(rawValue) as CurrentUserProfile

    if (
      typeof parsedValue.id !== 'string' ||
      typeof parsedValue.fullName !== 'string' ||
      typeof parsedValue.role !== 'string' ||
      typeof parsedValue.isAdmin !== 'boolean' ||
      typeof parsedValue.isActive !== 'boolean' ||
      typeof parsedValue.appearsInChat !== 'boolean' ||
      typeof parsedValue.canViewPreferencesInsights !== 'boolean' ||
      typeof parsedValue.canConsultLaudo !== 'boolean' ||
      !(
        parsedValue.avatarPath === null ||
        typeof parsedValue.avatarPath === 'string'
      ) ||
      !(
        parsedValue.updatedAt === null ||
        typeof parsedValue.updatedAt === 'string'
      )
    ) {
      return null
    }

    return parsedValue
  } catch {
    return null
  }
}

function storeProfile(userId: string, profile: CurrentUserProfile) {
  window.sessionStorage.setItem(
    getProfileCacheStorageKey(userId),
    JSON.stringify(profile),
  )
}

function clearStoredProfile(userId: string) {
  window.sessionStorage.removeItem(getProfileCacheStorageKey(userId))
}

export function useAuthSession(): AuthContextValue {
  const [session, setSession] = useState<Session | null>(null)
  const [currentUserProfile, setCurrentUserProfile] =
    useState<CurrentUserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const sessionRef = useRef<Session | null>(null)
  const requestIdRef = useRef(0)
  const profileCacheRef = useRef(new Map<string, CurrentUserProfile>())
  const pendingProfileRequestsRef = useRef(
    new Map<string, Promise<CurrentUserProfile>>(),
  )

  const loadProfileForSession = useCallback(async (
    nextSession: Session | null,
    options?: {
      force?: boolean
    },
  ) => {
    requestIdRef.current += 1
    const requestId = requestIdRef.current

    sessionRef.current = nextSession
    setSession(nextSession)

    if (!nextSession?.user) {
      setCurrentUserProfile(null)
      setProfileError(null)
      setIsLoading(false)
      return
    }

    const userId = nextSession.user.id
    const cachedProfile =
      profileCacheRef.current.get(userId) ?? readStoredProfile(userId)

    if (cachedProfile && !options?.force) {
      profileCacheRef.current.set(userId, cachedProfile)
      setCurrentUserProfile(cachedProfile)
      setProfileError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)

    try {
      let profileRequest = pendingProfileRequestsRef.current.get(userId)

      if (!profileRequest || options?.force) {
        profileRequest = fetchCurrentUserProfile(userId)
        pendingProfileRequestsRef.current.set(userId, profileRequest)
      }

      const profile = await profileRequest

      if (pendingProfileRequestsRef.current.get(userId) === profileRequest) {
        pendingProfileRequestsRef.current.delete(userId)
      }

      if (requestId !== requestIdRef.current) {
        return
      }

      if (!profile.isActive) {
        profileCacheRef.current.delete(userId)
        clearStoredProfile(userId)
        setCurrentUserProfile(null)
        setProfileError('Seu perfil está inativo. Entre em contato com um administrador.')
        setIsLoading(false)
        await supabase.auth.signOut()
        return
      }

      profileCacheRef.current.set(userId, profile)
      storeProfile(userId, profile)
      setCurrentUserProfile(profile)
      setProfileError(null)
    } catch (error) {
      pendingProfileRequestsRef.current.delete(userId)

      if (requestId !== requestIdRef.current) {
        return
      }

      if (error instanceof CurrentUserProfileNotFoundError) {
        const fallbackProfile = buildFallbackProfile(nextSession.user)
        profileCacheRef.current.set(userId, fallbackProfile)
        storeProfile(userId, fallbackProfile)
        setCurrentUserProfile(fallbackProfile)
        setProfileError(null)
      } else {
        setCurrentUserProfile(null)
        setProfileError(
          error instanceof Error
            ? error.message
            : 'Não foi possível carregar o perfil atual.',
        )
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      void loadProfileForSession(currentSession)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, nextSession) => {
      const currentUserId = sessionRef.current?.user?.id ?? null
      const nextUserId = nextSession?.user?.id ?? null
      const isSameUser = currentUserId !== null && currentUserId === nextUserId

      if (
        isSameUser &&
        (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') &&
        profileCacheRef.current.has(nextUserId)
      ) {
        sessionRef.current = nextSession
        setSession(nextSession)
        setIsLoading(false)
        return
      }

      void loadProfileForSession(nextSession)
    })

    return () => subscription.unsubscribe()
  }, [loadProfileForSession])

  const refreshProfile = useCallback(async () => {
    const currentUserId = sessionRef.current?.user?.id

    if (currentUserId) {
      profileCacheRef.current.delete(currentUserId)
      clearStoredProfile(currentUserId)
      pendingProfileRequestsRef.current.delete(currentUserId)
    }

    await loadProfileForSession(sessionRef.current, { force: true })
  }, [loadProfileForSession])

  // Atualização silenciosa: não mostra carregando nem tira a tela; se der erro,
  // fica o perfil que já estava. Perfil desativado: sai, como no login.
  const lastSilentRefreshRef = useRef(Date.now())

  useEffect(() => {
    const refreshSilently = async () => {
      const userId = sessionRef.current?.user?.id

      if (!userId || Date.now() - lastSilentRefreshRef.current < PROFILE_REFRESH_MIN_GAP_MS) {
        return
      }

      lastSilentRefreshRef.current = Date.now()

      try {
        const profile = await fetchCurrentUserProfile(userId)

        if (sessionRef.current?.user?.id !== userId) {
          return
        }

        if (!profile.isActive) {
          profileCacheRef.current.delete(userId)
          clearStoredProfile(userId)
          setCurrentUserProfile(null)
          setProfileError('Seu perfil está inativo. Entre em contato com um administrador.')
          await supabase.auth.signOut()
          return
        }

        const previous = profileCacheRef.current.get(userId)

        if (previous && JSON.stringify(previous) === JSON.stringify(profile)) {
          return
        }

        profileCacheRef.current.set(userId, profile)
        storeProfile(userId, profile)
        setCurrentUserProfile(profile)
      } catch {
        // Sem conexão ou servidor reiniciando: tenta de novo na próxima vez.
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshSilently()
      }
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSilently()
      }
    }, PROFILE_REFRESH_INTERVAL_MS)

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  const signOut = useCallback(async () => {
    const currentUserId = sessionRef.current?.user?.id

    if (currentUserId) {
      profileCacheRef.current.delete(currentUserId)
      clearStoredProfile(currentUserId)
      pendingProfileRequestsRef.current.delete(currentUserId)
    }

    // O rascunho e os documentos guardados no celular são de quem está saindo.
    await Promise.all([clearProposalDraft(), clearDeviceFiles()]).catch(() => undefined)
    // Antes de sair: o servidor só aceita desligar o aparelho de quem está logado.
    await stopPushOnSignOut()
    await supabase.auth.signOut()
  }, [])

  return useMemo(() => {
    const user = session?.user ?? null
    const role = currentUserProfile?.role ?? parseUserRole(user)
    const isAdmin = currentUserProfile?.isAdmin ?? isAdminRole(role)

    return {
      session,
      user,
      currentUserProfile,
      role,
      isAdmin,
      isCorretor: isCorretorRole(role),
      isLoading,
      profileError,
      refreshProfile,
      signOut,
    }
  }, [
    currentUserProfile,
    isLoading,
    profileError,
    refreshProfile,
    session,
    signOut,
  ])
}
