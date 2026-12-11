-- Aviso no sino dos ADMs quando chega uma nova solicitação de engenharia:
-- novo tipo de notificação e o vínculo com a solicitação (para o clique abrir ela).

alter table public.notifications
  add column if not exists engineering_request_id uuid
    references public.engineering_requests (id) on delete cascade;

alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check
  check (
    type in (
      'proposal_submitted',
      'proposal_status_changed',
      'proposal_comment_added',
      'proposal_resubmitted',
      'proposal_collaborator_added',
      'proposal_invitation_received',
      'proposal_email_reply_received',
      'caixa_registration_completed',
      'caixa_registration_attention',
      'caixa_robot_session_lost',
      'engineering_request_submitted',
      'chat_message'
    )
  );
