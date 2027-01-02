import { Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { GuestRoute } from '../components/auth/GuestRoute'
import { ProtectedRoute } from '../components/auth/ProtectedRoute'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { PRIVACY_PATH } from '../lib/company'
import { lazyPage } from './lazyPage'
import { PageLoading } from './PageLoading'

// Cada tela é baixada só quando é aberta (o site não vem mais num arquivo único).
const AdminPage = lazyPage(() => import('../pages/admin'))
const AdminAgentesPage = lazyPage(() => import('../pages/admin/agentes'))
const AdminFalhasPage = lazyPage(() => import('../pages/admin/falhas'))
const AdminNormativosPage = lazyPage(() => import('../pages/admin/normativos'))
const AdminWhatsAppPage = lazyPage(() => import('../pages/admin/whatsapp'))
const CadastroPage = lazyPage(() => import('../pages/cadastro'))
const CertidoesPage = lazyPage(() => import('../pages/certidoes'))
const EngenhariaRequestsPage = lazyPage(() => import('../pages/engenharia'))
const EngenhariaRequestDetailPage = lazyPage(() => import('../pages/engenharia/detail'))
const EngenhariaNovaPage = lazyPage(() => import('../pages/engenharia/nova'))
const ControlePage = lazyPage(() => import('../pages/controle'))
const LaudoConsultaPage = lazyPage(() => import('../pages/engenharia/laudo'))
const MarketingPage = lazyPage(() => import('../pages/marketing'))
const HomePage = lazyPage(() => import('../pages/home'))
const LoginPage = lazyPage(() => import('../pages/login'))
const PerfilPage = lazyPage(() => import('../pages/perfil'))
const PrivacidadePage = lazyPage(() => import('../pages/privacidade'))
const ConvitesPage = lazyPage(() => import('../pages/propostas/convites'))
const PropostasPage = lazyPage(() => import('../pages/propostas'))
const ProposalSharePage = lazyPage(() => import('../pages/propostas/compartilhar'))
const ProposalDetailPage = lazyPage(() => import('../pages/propostas/detail'))
const ProposalDocumentsPage = lazyPage(() => import('../pages/propostas/documentos'))
const ReceberDocumentosPage = lazyPage(() => import('../pages/receber'))
const RecuperarSenhaPage = lazyPage(() => import('../pages/recuperar-senha'))
const RedefinirSenhaPage = lazyPage(() => import('../pages/redefinir-senha'))

export function AppRoutes() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        {/* Auth-only — qualquer usuário logado */}
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/engenharia" element={<EngenhariaRequestsPage />} />
            {/* Admin ou usuário liberado em Administração (a página confere). */}
            <Route path="/engenharia/laudo" element={<LaudoConsultaPage />} />
            <Route path="/engenharia/nova" element={<EngenhariaNovaPage />} />
            <Route path="/engenharia/:requestId" element={<EngenhariaRequestDetailPage />} />
            <Route path="/perfil" element={<PerfilPage />} />
            {/* "Compartilhar → Effectus" do celular (public/sw.js). */}
            <Route path="/receber-documentos" element={<ReceberDocumentosPage />} />
            <Route path="/convites" element={<ConvitesPage />} />
            <Route path="/propostas" element={<PropostasPage />} />
            <Route
              path="/propostas/compartilhar/:shareToken"
              element={<ProposalSharePage />}
            />
            <Route
              path="/propostas/:proposalId/documentos"
              element={<ProposalDocumentsPage />}
            />
            <Route path="/propostas/:proposalId" element={<ProposalDetailPage />} />
          </Route>
        </Route>
  
        <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/admin/controle" element={<ControlePage />} />
            {/* Certidões: só administradores. */}
            <Route path="/certidoes" element={<CertidoesPage />} />
            <Route path="/admin/whatsapp" element={<AdminWhatsAppPage />} />
            <Route path="/admin/agentes" element={<AdminAgentesPage />} />
            <Route path="/admin/normativos" element={<AdminNormativosPage />} />
            <Route path="/admin/falhas" element={<AdminFalhasPage />} />
            <Route path="/marketing/imoveis" element={<MarketingPage />} />
          </Route>
          {/* Abas separadas (controle e sala dos agentes): sem menu, em tela cheia. */}
          <Route path="/admin/controle/tela" element={<ControlePage standalone />} />
          <Route path="/admin/agentes/tela" element={<AdminAgentesPage standalone />} />
        </Route>
  
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cadastro" element={<CadastroPage />} />
          <Route path="/recuperar-senha" element={<RecuperarSenhaPage />} />
        </Route>
        <Route path="/redefinir-senha" element={<RedefinirSenhaPage />} />
        {/* Pública, com ou sem login. */}
        <Route path={PRIVACY_PATH} element={<PrivacidadePage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  )
}
