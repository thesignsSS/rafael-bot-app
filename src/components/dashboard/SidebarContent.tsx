import type { ReactNode } from 'react'
import { useAuth } from '../../contexts/auth-context'
import {
  isBrazilTheme,
  usePreferences,
} from '../../contexts/preferences-context'
import { usePendingInvitationsIndicator } from '../../hooks/usePendingInvitationsIndicator'
import { usePendingProposalIndicator } from '../../hooks/usePendingProposalIndicator'
import { ThemeBrandMark } from '../brand/ThemeBrandMark'
import { Icon } from '../ui/Icon'
import { SidebarNavButton } from './SidebarNavButton'
import { SidebarNavGroup } from './SidebarNavGroup'
import { SidebarNavItem } from './SidebarNavItem'

const LAUDO_PATH = '/engenharia/laudo'

type SidebarContentProps = {
  onNavigate?: () => void
  trailingAction?: ReactNode
  isCollapsed?: boolean
  onToggleCollapse?: () => void
}

export function SidebarContent({
  onNavigate,
  trailingAction,
  isCollapsed = false,
  onToggleCollapse,
}: SidebarContentProps) {
  const { currentUserProfile, isAdmin } = useAuth()
  const { preferences } = usePreferences()
  const { hasPending } = usePendingProposalIndicator({
    brokerUserId: currentUserProfile?.id,
    enabled: !isAdmin,
  })
  const {
    hasPending: hasPendingInvitations,
    pendingCount: pendingInvitationsCount,
  } = usePendingInvitationsIndicator({
    brokerUserId: currentUserProfile?.id,
    enabled: !isAdmin,
  })
  const isBrazucaTheme = isBrazilTheme(preferences.theme)

  return (
    <>
      <div
        className={`dashboard-brand-shell relative mb-8 flex shrink-0 items-center gap-2 ${
          isCollapsed ? 'justify-center px-0 pt-1' : 'justify-between px-2'
        }`}
      >
        <div
          className={`flex min-w-0 items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}
        >
          <ThemeBrandMark size="sm" />
          {!isCollapsed ? (
            <div className="min-w-0">
              <h1 className="text-headline-md font-bold text-on-surface">Effectus</h1>
              <p className="text-body-sm text-on-surface-variant">
                {isBrazucaTheme ? 'Modo Brazuca' : 'Documentos'}
              </p>
            </div>
          ) : null}
        </div>
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
            title={isCollapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
            className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface-variant shadow-[0px_10px_24px_rgba(19,27,46,0.12)] transition-all hover:bg-surface-container-high hover:text-on-surface lg:flex ${
              isCollapsed
                ? 'absolute top-1/2 -right-5 z-10 -translate-y-1/2'
                : 'ml-auto'
            }`}
          >
            <Icon name={isCollapsed ? 'chevron_right' : 'chevron_left'} size={22} />
          </button>
        ) : null}
        {trailingAction}
      </div>

      {/* Tela baixa ou com zoom: só a lista rola; a marca e o contato ficam sempre à vista. */}
      <nav className="-mx-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin] *:shrink-0">
        <SidebarNavItem
          icon="note_add"
          label="Nova Proposta"
          to="/"
          end
          onNavigate={onNavigate}
          isCollapsed={isCollapsed}
        />
        <SidebarNavItem
          icon="description"
          label={isAdmin ? 'Todas as Propostas' : 'Minhas Propostas'}
          to="/propostas"
          showIndicator={!isAdmin && hasPending}
          onNavigate={onNavigate}
          isCollapsed={isCollapsed}
        />
        <SidebarNavGroup
          icon="engineering"
          label="Engenharia"
          basePath="/engenharia"
          items={[
            {
              label: 'Solicitações de engenharia',
              to: '/engenharia',
              activeWhen: (pathname) =>
                (pathname === '/engenharia' || pathname.startsWith('/engenharia/')) &&
                !pathname.startsWith(LAUDO_PATH),
            },
            ...(isAdmin || currentUserProfile?.canConsultLaudo ? [{ label: 'Consulta de laudo', to: LAUDO_PATH }] : []),
          ]}
          onNavigate={onNavigate}
          isCollapsed={isCollapsed}
        />
        {/* Certidões: só administradores. */}
        {isAdmin ? (
          <SidebarNavItem
            icon="fact_check"
            label="Certidões"
            to="/certidoes"
            onNavigate={onNavigate}
            isCollapsed={isCollapsed}
          />
        ) : null}
        <SidebarNavItem
          icon="person"
          label="Meu Perfil"
          to="/perfil"
          onNavigate={onNavigate}
          isCollapsed={isCollapsed}
        />
        {!isAdmin ? (
          <SidebarNavItem
            icon="mail"
            label="Convites"
            to="/convites"
            showIndicator={hasPendingInvitations}
            indicatorCount={pendingInvitationsCount}
            onNavigate={onNavigate}
            isCollapsed={isCollapsed}
          />
        ) : null}
        {isAdmin ? (
          <SidebarNavGroup
            icon="campaign"
            label="Marketing"
            basePath="/marketing"
            items={[{ label: 'Imóveis', to: '/marketing/imoveis' }]}
            onNavigate={onNavigate}
            isCollapsed={isCollapsed}
          />
        ) : null}
        {isAdmin ? (
          <>
            <SidebarNavItem
              icon="table_view"
              label="Controle"
              to="/admin/controle"
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              icon="manage_accounts"
              label="Gerenciar Perfis"
              to="/admin"
              end
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              icon="smartphone"
              label="Bot do WhatsApp"
              to="/admin/whatsapp"
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              icon="menu_book"
              label="Normativos"
              to="/admin/normativos"
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              icon="report"
              label="Falhas do sistema"
              to="/admin/falhas"
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              icon="smart_toy"
              label="Sala dos agentes"
              to="/admin/agentes"
              onNavigate={onNavigate}
              isCollapsed={isCollapsed}
            />
          </>
        ) : null}
        <SidebarNavButton icon="history" label="Histórico" isCollapsed={isCollapsed} />
        <SidebarNavButton icon="help" label="Ajuda" isCollapsed={isCollapsed} />
      </nav>

      <div className="mt-auto shrink-0 border-t border-outline-variant pt-4">
        <div
          className={`dashboard-support-card rounded-xl bg-surface-container-low ${isCollapsed ? 'p-3' : 'p-4'}`}
        >
          {isCollapsed ? (
            <a
              href="https://wa.me/5585988686633"
              target="_blank"
              rel="noreferrer"
              aria-label="Falar com o administrador"
              title="Falar com o administrador"
              className="flex items-center justify-center text-primary"
            >
              <Icon name="call" size={18} />
            </a>
          ) : (
            <>
              <p className="mb-2 text-body-sm text-on-surface-variant">
                Dúvidas? Fale com o administrador
              </p>
              <a
                href="https://wa.me/5585988686633"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-body-sm font-semibold text-primary"
              >
                <Icon name="call" size={18} />
                (85) 9 8868-6633
              </a>
            </>
          )}
        </div>
      </div>
    </>
  )
}
